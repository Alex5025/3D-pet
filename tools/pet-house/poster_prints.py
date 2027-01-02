"""將山景與日輪印在各自的一個四邊面上，保留原畫框、裱框與掛條。"""

from math import atan2

import bpy
import numpy as np
from mathutils import Matrix, Vector

from house_assets_b import islands
from study_desk import finish


SIZE = 512
PAD = 4


def _bounds(mesh, group):
    points = [mesh.vertices[i].co for i in {i for face in group for i in face.vertices}]
    return [(min(axis), max(axis)) for axis in zip(*points)]


def _print(mesh, layers, bounds, horizontal, width, height, *, stars_behind=False):
    # 直接取建屋時的色票與圖形座標，保留原有的星點排列。
    left, right = bounds[horizontal]
    bottom, top = bounds[2]
    samples = 4
    u = (np.arange(width*samples, dtype=np.float32)+.5)/samples
    v = (np.arange(height*samples, dtype=np.float32)+.5)/samples
    x = left + (u-PAD)*(right-left)/(width-2*PAD)
    z = bottom + (v[:, None]-PAD)*(top-bottom)/(height-2*PAD)
    rgb = np.empty((len(v), len(u), 3), dtype=np.float32)
    # 書房與音樂室原有少數星點藏在日輪背後，轉為印刷時仍由日輪遮住。
    if stars_behind:
        layers = layers[:1]+layers[5:]+layers[1:5]
    for i, group in enumerate(layers):
        face = group[0]
        color = mesh.materials[face.material_index].diffuse_color[:3]
        if i == 0:
            rgb[:] = color
        elif len(group) == 1:
            # 每層山巒是一個凹多邊形，依原本的前後次序覆印。
            poly = [mesh.vertices[j].co for j in face.vertices]
            mask = np.zeros(rgb.shape[:2], dtype=bool)
            for a, b in zip(poly, poly[1:]+poly[:1]):
                if a.z != b.z:
                    edge = a[horizontal]+(z-a.z)*(b[horizontal]-a[horizontal])/(b.z-a.z)
                    mask ^= ((a.z > z) != (b.z > z)) & (x < edge)
            rgb[mask] = color
        else:
            shape = _bounds(mesh, group)
            (a, b), (c, d) = shape[horizontal], shape[2]
            if face.material_index == layers[0][0].material_index:
                color = tuple(channel*.78 for channel in color)
            rgb[(x-(a+b)/2)**2 + (z-(c+d)/2)**2 <= ((d-c)/2)**2] = color
    # 線性空間取樣後轉為 sRGB。每格四周留出背景色，縮小時不會串色。
    linear = rgb.reshape(height, samples, width, samples, 3).mean(axis=(1, 3))
    return np.clip(1.055*linear**(1/2.4)-.055, 0, 1)


def _frame(obj, frame, rail, bounds, paper, tile, horizontal):
    mesh = obj.data
    # 橫向沿 X 的山景朝 -Y，沿 Y 的茶室掛軸朝 +X。
    normal = 1-horizontal
    sign = 1 if horizontal else -1
    front, = [face for face in frame if sign*face.normal[normal] > .9999]
    keep = [face for face in frame+rail if face.index != front.index]
    ids = sorted({i for face in keep for i in face.vertices})
    index = {i: j for j, i in enumerate(ids)}
    verts = [mesh.vertices[i].co.copy() for i in ids]
    faces = [tuple(index[i] for i in face.vertices) for face in keep]

    # 沿框正面的四角收邊，畫紙比框面低 6 毫米，與內緣共用四條邊。
    xs, zs = bounds[horizontal], bounds[2]
    corners = [(int(mesh.vertices[i].co[horizontal] > front.center[horizontal]),
                int(mesh.vertices[i].co.z > front.center.z)) for i in front.vertices]
    ring = [index[i] for i in front.vertices]
    for bevel, depth in ((.003, 0), (0, .006)):
        inner = list(range(len(verts), len(verts)+4))
        for u, v in corners:
            point = front.center.copy()
            point[horizontal] = xs[u]+(2*u-1)*bevel
            point[normal] -= sign*depth
            point.z = zs[v]+(2*v-1)*bevel
            verts.append(point)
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
    x, y, w, h = tile
    for loop, (u, v) in zip(canvas.loop_indices, corners):
        uv.data[loop].uv = ((x+PAD+u*(w-2*PAD))/SIZE, (y+PAD+v*(h-2*PAD))/SIZE)
    mesh.update()
    if mesh.validate() or sign*canvas.normal[normal] < .9999:
        raise ValueError(f'請核對畫紙的網格與朝向 {obj.name}')


def _atlas(scene, material, title, entries):
    paper = finish(material, 'FFFFFF', rough=.72)
    pixels = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    for name, tile, horizontal, has_rail in entries:
        obj = scene.objects[name]
        groups = islands(obj.data)
        rail = groups.pop() if has_rail else []
        if obj.data.users != 1 or len(groups) != (3 if horizontal else 15):
            raise ValueError(f'請核對畫框、畫面與掛條的拆件方式 {name}')
        bounds = _bounds(obj.data, groups[1])
        x, y, w, h = tile
        pixels[y:y+h, x:x+w, :3] = _print(obj.data, groups[1:], bounds, horizontal, w, h,
                                           stars_behind=not has_rail and len(groups)==15)
        _frame(obj, groups[0], rail, bounds, paper, tile, horizontal)
    image = bpy.data.images.new(title, width=SIZE, height=SIZE, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    tree = paper.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-400, 260)
    tree.nodes.active = tex
    tree.links.new(tex.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])


def _rest_on_easel(canvas):
    """畫框背面貼著兩根斜桿，底邊落在托板上，保留原物件定位點。"""
    stand = canvas.parent.data
    left, right, _, ledge = islands(stand)
    caps = [f.center for f in left if len(f.vertices) > 4]
    low, high = sorted(caps, key=lambda p: p.z)
    angle = -atan2(high.y-low.y, high.z-low.z)
    rotation = Matrix.Rotation(angle, 4, 'X')
    normal = rotation.to_3x3() @ Vector((0, -1, 0))
    rest = max(normal.dot(stand.vertices[i].co) for f in left+right for i in f.vertices)
    frame = [canvas.location + rotation @ v.co for v in canvas.data.vertices]
    dz = _bounds(stand, ledge)[2][1] - min(p.z for p in frame)
    dy = (rest-min(normal.dot(p) for p in frame)-normal.z*dz)/normal.y
    canvas.data.transform(Matrix.Translation((0, dy, dz)) @ rotation)
    canvas.data.update()


def refine(scene):
    # 每格指定左下角、寬高、橫向軸及是否帶有掛條。保留電玩室原有的貼圖與 UV。
    _atlas(scene, '電玩室山景印刷', '紫霞與青空', [
        ('2f_posters', (0, 0, 256, 512), 0, True),
        ('2f_posters_right', (256, 0, 256, 512), 0, True),
    ])
    _atlas(scene, '山景與日輪印刷', '日輪掛軸、音樂室與書房山景', [
        ('1f_tokonoma_scroll', (0, 0, 224, 512), 1, False),
        ('1f_vinyl_shelf_art', (224, 0, 288, 256), 0, False),
        ('2f_easel_canvas', (224, 256, 288, 256), 0, False),
    ])
    _rest_on_easel(scene.objects['2f_easel_canvas'])
