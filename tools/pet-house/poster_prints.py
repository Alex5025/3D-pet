"""電玩室雙幅山景。保留木框與掛條，將原構圖印在各自的一個四邊面上。"""

import bpy
import numpy as np

from house_assets_b import islands
from study_desk import finish


SIZE = 512
PAD = 4


def _bounds(mesh, group):
    points = [mesh.vertices[i].co for i in {i for face in group for i in face.vertices}]
    return [(min(axis), max(axis)) for axis in zip(*points)]


def _print(mesh, groups, bounds):
    # 直接取建屋時的色票與圖形座標，兩幅各自保留原有的星點排列。
    (left, right), _, (bottom, top) = bounds
    width = SIZE//2
    samples = 4
    u = (np.arange(width*samples, dtype=np.float32)+.5)/samples
    v = (np.arange(SIZE*samples, dtype=np.float32)+.5)/samples
    x = left + (u-PAD)*(right-left)/(width-2*PAD)
    z = bottom + (v[:, None]-PAD)*(top-bottom)/(SIZE-2*PAD)
    rgb = np.empty((len(v), len(u), 3), dtype=np.float32)
    for i, group in enumerate(groups[1:-1], 1):
        face = group[0]
        color = mesh.materials[face.material_index].diffuse_color[:3]
        if i == 1:
            rgb[:] = color
        elif len(group) == 1:
            # 每層山巒是一個凹多邊形，依原本的前後次序覆印。
            poly = [mesh.vertices[j].co for j in face.vertices]
            mask = np.zeros(rgb.shape[:2], dtype=bool)
            for a, b in zip(poly, poly[1:]+poly[:1]):
                if a.z != b.z:
                    mask ^= ((a.z > z) != (b.z > z)) & (x < a.x+(z-a.z)*(b.x-a.x)/(b.z-a.z))
            rgb[mask] = color
        else:
            (a, b), _, (c, d) = _bounds(mesh, group)
            rgb[(x-(a+b)/2)**2 + (z-(c+d)/2)**2 <= ((d-c)/2)**2] = color
    # 線性空間取樣後轉為 sRGB。每格四周留出背景色，縮小時不會串色。
    linear = rgb.reshape(SIZE, samples, width, samples, 3).mean(axis=(1, 3))
    return np.clip(1.055*linear**(1/2.4)-.055, 0, 1)


def _frame(obj, groups, bounds, paper, slot):
    mesh = obj.data
    frame, rail = groups[0], groups[-1]
    front, = [face for face in frame if face.normal.y < -.9999]
    keep = [face for face in frame+rail if face.index != front.index]
    ids = sorted({i for face in keep for i in face.vertices})
    index = {i: j for j, i in enumerate(ids)}
    verts = [mesh.vertices[i].co.copy() for i in ids]
    faces = [tuple(index[i] for i in face.vertices) for face in keep]

    # 沿胡桃木框正面的四角收邊，畫紙比框面低 6 毫米，與內緣共用四條邊。
    xs, _, zs = bounds
    corners = [(int(mesh.vertices[i].co.x > front.center.x),
                int(mesh.vertices[i].co.z > front.center.z)) for i in front.vertices]
    ring = [index[i] for i in front.vertices]
    for bevel, depth in ((.003, 0), (0, .006)):
        inner = list(range(len(verts), len(verts)+4))
        verts.extend((xs[u]+(2*u-1)*bevel, front.center.y+depth, zs[v]+(2*v-1)*bevel)
                     for u, v in corners)
        faces.extend((ring[j-1], ring[j], inner[j], inner[j-1]) for j in range(4))
        ring = inner
    faces.append(ring)
    wood = mesh.materials[front.material_index]
    mesh.clear_geometry()
    mesh.materials.clear()
    mesh.materials.append(wood)
    mesh.materials.append(paper)
    mesh.from_pydata(verts, [], faces)
    canvas = mesh.polygons[-1]
    canvas.material_index = 1
    uv = mesh.uv_layers.new(name='UVMap', do_init=False)
    margin = PAD/SIZE
    for loop, (u, v) in zip(canvas.loop_indices, corners):
        uv.data[loop].uv = (slot/2+margin+u*(.5-2*margin), margin+v*(1-2*margin))
    mesh.update()
    if mesh.validate() or canvas.normal.y > -.9999:
        raise ValueError(f'請核對畫紙的網格與朝向 {obj.name}')


def refine(scene):
    paper = finish('電玩室山景印刷', 'FFFFFF', rough=.72)
    pixels = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    for slot, name in enumerate(('2f_posters', '2f_posters_right')):
        obj = scene.objects[name]
        groups = islands(obj.data)
        if obj.data.users != 1 or len(groups) != 16:
            raise ValueError(f'請核對畫框、畫面與掛條的拆件方式 {name}')
        bounds = _bounds(obj.data, groups[1])
        pixels[:, slot*SIZE//2:(slot+1)*SIZE//2, :3] = _print(obj.data, groups, bounds)
        _frame(obj, groups, bounds, paper, slot)
    image = bpy.data.images.new('紫霞與青空', width=SIZE, height=SIZE, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    tree = paper.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-400, 260)
    tree.nodes.active = tex
    tree.links.new(tex.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
