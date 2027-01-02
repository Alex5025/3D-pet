"""前庭與湯池石燈籠。以毫米放樣，沿用一件燈體、一盞子光源及原有地面定位。"""

from math import cos, pi, sin, tau

import bpy
from mathutils import Vector
import numpy as np

from screen_atlas import drive, store_action
from study_desk import Mesh, finish


NAMES = ('1f_yard_lantern', '1f_onsen_lantern')


def _surface(mat, filename, rgb, light=0):
    height, width = rgb.shape[:2]
    pixels = np.ones((height, width, 4), dtype=np.float32)
    pixels[:, :, :3] = (rgb / 255).clip(0, 1)
    image = bpy.data.images.new(mat.name, width=width, height=height, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.filepath_raw = '//' + filename + '.png'
    image.pack()
    tree = mat.node_tree
    tint = tree.nodes.new('ShaderNodeTexImage')
    tint.image = image
    tint.location = (-430, 260)
    tree.nodes.active = tint
    shader = tree.nodes['Principled BSDF'].inputs
    tree.links.new(tint.outputs['Color'], shader['Base Color'])
    if light:
        tree.links.new(tint.outputs['Color'], shader['Emission Color'])
        shader['Emission Strength'].default_value = light


def _materials():
    stone = finish('石燈籠 ・ 御影石', '8E8A80', .86)
    paper = finish('石燈籠 ・ 琥珀和紙', 'FFBE62', .76)
    rng = np.random.default_rng(5823)
    y, x = np.mgrid[:512, :512] / 512

    def noise(n):
        # 週期取樣讓石斑越過 UV 邊界仍然連續。
        grid = rng.normal(size=(n, n))
        j, i = (y*n).astype(int), (x*n).astype(int)
        u, v = x*n-i, y*n-j
        u, v = u*u*(3-2*u), v*v*(3-2*v)
        a = grid[j, i]*(1-u) + grid[j, (i+1) % n]*u
        b = grid[(j+1) % n, i]*(1-u) + grid[(j+1) % n, (i+1) % n]*u
        return a*(1-v) + b*v

    patina = noise(5)*.68 + noise(13)*.46 + noise(43)*.25
    crystal = noise(136)*.65 + rng.normal(size=x.shape)*.64
    tone = 8*patina + 4*noise(44) + 11*crystal + 16*np.maximum(0, crystal-1)
    granite = [136, 132, 123] + tone[:, :, None]
    lichen = ((patina + .13*crystal - .96)*2.3).clip(0, 1)
    granite += lichen[:, :, None] * [-29, -17, -47]
    _surface(stone, 'toro-granite', granite)

    y, x = (np.mgrid[:128, :160] + .5) / np.array([128, 160])[:, None, None]
    halo = np.exp(-2.5*((x-.5)**2 + (y-.42)**2))
    warmth = halo * (.74 + .26*np.sin(pi*y))
    fibre = rng.normal(size=x.shape)*4.8 + rng.normal(size=(1, 160))*2.2
    washi = [225, 105, 30] + warmth[:, :, None]*[40, 106, 97] + fibre[:, :, None]
    _surface(paper, 'toro-washi', washi, 1.35)
    return (stone, paper, finish('石燈籠 ・ 陰刻', '59554A', .91),
            finish('石燈籠 ・ 燻銅', '49301E', .46, .38),
            finish('石燈籠 ・ 古金', 'BF8843', .35, .64),
            finish('石燈籠 ・ 素紙', 'ACA28A', .88))


def _turn(mesh, profile, sides=8, angle=pi/8, smooth=False):
    rows = [(mat, [(r*cos(angle+tau*i/sides), r*sin(angle+tau*i/sides), z)
                   for i in range(sides)]) for z, r, mat in profile]
    mesh.loft(rows, smooth=smooth)


def _canopy(mesh, stone, groove):
    # 傘沿分八稜。每面中央下垂，向角端輕挑，石笠由滴水邊往寶珠收束。
    rows = []
    for height, radius, lift, mat in [
            (693, 273, 0, groove), (705, 310, 1, stone), (711, 391, 9, stone),
            (711, 410, 16, groove), (713, 423, 20, stone), (720, 431, 21, stone),
            (723, 429, 21, groove), (727, 434, 21, groove), (730, 438.15, 21, stone),
            (742, 434, 20, stone), (748, 418, 18, stone), (754, 364, 14, stone),
            (773, 286, 10, stone), (804, 200, 6, stone), (848, 121, 2, stone),
            (859, 100, 0, stone)]:
        points = []
        for i in range(24):
            a = tau*i/24
            corner = i % 3 == 0
            r = radius * (1 if corner else .941)
            points.append((r*cos(a), r*sin(a), height + lift*corner))
        rows.append((mat, points))
    mesh.loft(rows)
    _turn(mesh, [(857, 93, stone), (863, 100, stone), (873, 100, stone),
                 (881, 86, stone), (885, 64, groove), (891, 65, stone)], 16)
    _turn(mesh, [(888, 44, stone), (904, 58, stone), (921, 62, stone),
                 (942, 55, stone), (961, 35, stone), (978, 18, stone),
                 (998, 6, stone), (1000.125, 3, stone)], 16, smooth=True)


def _base(mesh, stone, groove):
    _turn(mesh, [(0, 307, stone), (10, 323, stone), (35, 323, stone),
                 (44, 314, stone), (48, 296, groove), (54, 294, groove),
                 (60, 299, stone), (68, 289, stone), (94, 229, stone),
                 (107, 214, stone), (119, 170, stone), (139, 149, stone),
                 (154, 149, stone), (160, 131, stone), (166, 122, groove),
                 (182, 120, stone), (281, 104, stone), (311, 107, stone),
                 (319, 131, stone), (329, 135, stone), (337, 128, stone),
                 (342, 126, groove), (351, 167, stone), (366, 186, stone),
                 (383, 237, stone), (391, 268, stone), (404, 276, stone),
                 (410, 276, stone), (416, 269, groove), (421, 270, groove),
                 (426, 301, stone), (434, 306, stone), (450, 306, stone),
                 (458, 294, stone), (461, 262, stone)])


def _window(mesh, materials, index, panes):
    stone, paper, groove, bronze, brass, linen = materials
    a = index*pi/2
    def place(x, y, z):
        return (x*cos(a)-y*sin(a), x*sin(a)+y*cos(a), z)

    def bar(x, z, w, h, depth=14, mat=bronze, y=-180):
        mesh.block(mat, x, y, w, depth, 1.5, z-h/2, h, steps=1, transform=place)

    # 火袋四角用削角石柱，榫肩包在上下兩片石座內。
    mesh.block(stone, 177, -177, 58, 58, 8, 456, 247, 4, steps=1, transform=place)
    for z in (473, 680):
        mesh.block(stone, 177, -177, 68, 68, 9, z-14, 28, 4, steps=1, transform=place)
    for z in (475, 678):
        bar(0, z, 307, 21, 26)
    for x in (-142, 142):
        bar(x, 576, 14, 190, 23)
    # 明面與素紙分層。關燈時明面收回不透光的燈芯，素紙仍有厚度和陰影。
    first = len(mesh.verts)
    mesh.verts.extend(place(x, -170, z) for x, z in
                      [(-144, 474), (144, 474), (144, 680), (-144, 680)])
    mesh.face(tuple(range(first, first+4)), paper, uv=[(0,0), (1,0), (1,1), (0,1)])
    panes.extend(range(first, first+4))
    if index % 2:
        for x in (-69, 0, 69):
            bar(x, 576, 11, 186)
        bar(0, 554, 277, 10, y=-182)
    else:
        # 正背面為圓月窗，側面為直格窗。
        start = len(mesh.verts)
        count = 24
        for r, y in [(95,-175), (95,-189), (82,-189), (82,-175)]:
            for i in range(count):
                angle = tau*i/count
                mesh.verts.append(place(r*cos(angle), y, 576+r*sin(angle)))
        for j in range(4):
            row = start + j*count
            nxt = start + ((j+1) % 4)*count
            for i in range(count):
                k = (i+1) % count
                mesh.face((row+i, row+k, nxt+k, nxt+i), bronze)
        for side in (-1, 1):
            for z in (552, 600):
                bar(side*115, z, 50, 9)
        # 月窗下緣的薄銅片折成芒草，透出連續的暖色留白。
        for root, bend, tip, width in [
                (-45, (-62, -25), (-64, 21), 4),
                (-41, (-32, 14), (12, 37), 3),
                (-40, (-21, -17), (34, -8), 5),
                (-31, (13, -38), (53, -42), 4)]:
            start = len(mesh.verts)
            for j in range(7):
                t = j/6
                x = root*(1-t)**2 + 2*bend[0]*t*(1-t) + tip[0]*t*t
                z = 501*(1-t)**2 + 2*(576+bend[1])*t*(1-t) + (576+tip[1])*t*t
                dx = (bend[0]-root)*(1-t)+(tip[0]-bend[0])*t
                dz = (bend[1]+75)*(1-t)+(tip[1]-bend[1])*t
                w = (.32 + width*(1-t)**.52)/(dx*dx+dz*dz)**.5
                for sign in (-1, 1):
                    mesh.verts.append(place(x+sign*dz*w, -181, z-sign*dx*w))
                if j:
                    k = start+2*j
                    mesh.face((k-2,k-1,k+1,k), bronze)


def _switch(mesh, bronze, brass):
    # 銅製滑鈕嵌在燈竿前側，右為亮，左為熄。
    mesh.block(brass, 0, -103, 76, 15, 5, 219, 42, 3, steps=2)
    mesh.block(bronze, 0, -110, 68, 5, 2, 223, 34, 1, steps=1)
    mesh.block(brass, 0, -113, 58, 4, 1, 237, 6, steps=1)
    start = len(mesh.verts)
    mesh.block(brass, 19, -119, 23, 17, 5, 225, 30, 3, steps=2)
    return range(start, len(mesh.verts))


def _lantern(obj, materials, variant):
    stone, paper, groove, bronze, brass, linen = materials
    mesh = Mesh()
    _base(mesh, stone, groove)
    _canopy(mesh, stone, groove)
    mesh.block(linen, 0, 0, 330, 330, 12, 458, 242, steps=1)
    panes = []
    for i in range(4):
        _window(mesh, materials, i, panes)
    slider = _switch(mesh, bronze, brass)
    # 將石紋投影到最接近的平面，避免石笠頂面或石柱被拉長。
    loop = 0
    for face, slot in zip(mesh.faces, mesh.slots):
        if slot == mesh.materials[stone]:
            p, q, r = (Vector(mesh.verts[v]) for v in face[:3])
            normal = (q-p).cross(r-p)
            axis = max(range(3), key=lambda k: abs(normal[k]))
            u, v = (axis+1) % 3, (axis+2) % 3
            for i, vertex in enumerate(face):
                pos = mesh.verts[vertex]
                mesh.uv[loop+i] = (pos[u]/760+.5+variant*.34, pos[v]/760+.5+variant*.29)
        loop += len(face)

    old = obj.data
    helper = mesh.object(obj.users_collection[0], obj.name, obj['label'], (0,0,0))
    obj.data = helper.data
    bpy.data.objects.remove(helper, do_unlink=True)
    if not old.users:
        bpy.data.meshes.remove(old)
    obj.data.name = obj.name
    obj['power'] = True
    obj.id_properties_ui('power').update(description='石燈籠電源，控制銅滑鈕、窗紙與暖光')
    obj.shape_key_add(name='Basis')
    off = obj.shape_key_add(name='off', from_mix=False)
    for i in panes:
        # 退入實心燈芯並縮至無面積，熄燈時不再投射間接光。
        off.data[i].co = (0, 0, .576)
    for i in slider:
        off.data[i].co.x -= .038
    drive(obj, off.driver_add('value'), 'not power', 'power')
    lamp, = [child for child in obj.children if child.type == 'LIGHT']
    lamp.location = (.048, -.387, .544)
    lamp.data.color = (1, .48, .15)
    lamp.data.shadow_soft_size = .18
    drive(obj, lamp.data.driver_add('energy'), '3.4 if power else 0', 'power')


def refine(scene):
    materials = _materials()
    for i, name in enumerate(NAMES):
        _lantern(scene.objects[name], materials, i)
    bpy.context.view_layer.update()


def export_actions(scene):
    """沿用箱庭開關慣例，GLB 播放熄燈動作，倒放回亮燈。"""
    for name in NAMES:
        keys = scene.objects[name].data.shape_keys
        key = keys.key_blocks['off']
        key.driver_remove('value')
        for frame, state in [(1, 0), (4, 1), (10, 1)]:
            key.value = state
            key.keyframe_insert('value', frame=frame)
        store_action(keys, name+'_off')
        key.value = 0
