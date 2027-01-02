"""側庭的野點傘。傘桿、傘骨和傘面可整支移動，石座固定在木台下方。"""

from math import cos, sin, sqrt, tau

import bpy
import numpy as np


NAME = '1f_side_parasol'
RIBS = 24
STEPS = 5
FOOT = .034
RECESS = .227  # 石座肩部高 126 mm，上接 101 mm 厚的木板
SOCKET_FLOOR = -.118  # 傘桿穿過板面，插入板底下 17 mm 的止擋
EXTENSION = .026 - SOCKET_FLOOR  # 補足插入深度，維持原本的傘面高度
SLEEVE = .053
YAW = 2.51
# 竹牆遠離音樂室的一端，避開室內通往庭院的視線。相對傘桿原點的位移，Blender 的 Z 朝上。
HOLDER_OFFSET = (1.360, -2.120, -.196)
STORAGE_HINT = '先收合，再提離插座，直立收進竹牆邊的傘筒。調回 0 裝回木台'
HOLDER_STOP = .066
HOLDER_HEIGHT = .506


def silk():
    """每四根傘骨重複一幅梅花，金線與花紋跟著傘布收摺。"""
    size = 512
    v, u = (np.mgrid[:size, :size] + .5) / size
    rgba = np.ones((size, size, 4), dtype=np.float32)
    cloth = rgba[:, :, :3]
    cloth[:] = (205, 45, 42)
    ivory, gold = (255, 233, 186), (237, 174, 80)
    for start, end, color in (
        (0, .128, (110, 26, 34)), (.115, .134, gold),
        (.31, .319, gold), (.339, .445, ivory), (.464, .472, gold),
        (.906, .915, gold), (.934, .955, ivory), (.955, 1, (106, 27, 37)),
    ):
        cloth[(v >= start) & (v < end)] = color

    # 五瓣梅與散落花瓣以傘面實際弧長校正寬高。
    def blossom(x, y, r, rotation, color):
        a, b = (u-x)*y, v-y
        for j in range(5):
            t = rotation + j*tau/5
            mask = ((a*cos(t)+b*sin(t)-.58*r)/(.49*r))**2 + ((b*cos(t)-a*sin(t))/(.44*r))**2
            cloth[mask < 1] = color
        cloth[a*a+b*b < (.22*r)**2] = (182, 49, 38)
        for j in range(5):
            t = rotation + (j+.5)*tau/5
            cloth[(a-.31*r*cos(t))**2+(b-.31*r*sin(t))**2 < (.074*r)**2] = gold

    blossom(.32, .774, .088, .34, ivory)
    blossom(.174, .641, .045, .71, gold)
    blossom(.74, .628, .056, .08, (255, 183, 139))
    for x, y, t in ((.53, .70, .6), (.60, .74, -.2), (.85, .81, .9), (.38, .566, -.6)):
        a, b = (u-x)*y, v-y
        cloth[((a*cos(t)+b*sin(t))/.027)**2 + ((b*cos(t)-a*sin(t))/.014)**2 < 1] = ivory
    pleat = abs((u*4 + .5) % 1 - .5)
    cloth *= (1.05 - .18*pleat - .18*(pleat < .016) - .06*np.cos(v*tau))[..., None]
    np.clip(cloth/255, 0, 1, out=cloth)
    image = bpy.data.images.new('側庭和傘 ・ 梅紋', width=size, height=size, alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    mat = bpy.data.materials.new('朱染め ・ 梅紋')
    if not mat.node_tree:
        mat.use_nodes = True
    mat.diffuse_color = (.65, .028, .022, 1)
    tree = mat.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-400, 260)
    shader = tree.nodes.get('Principled BSDF')
    tree.links.new(tex.outputs['Color'], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = .67
    return mat


class Shape:
    def __init__(self):
        self.vertices, self.faces, self.colors, self.uv = [], [], [], []

    def face(self, color, indices, uv=None):
        self.faces.append(tuple(indices))
        self.colors.append(color)
        self.uv.extend(uv or [(0, 0)]*len(self.faces[-1]))

    def lathe(self, rows, n=16):
        # 輪廓由底往上走，越過口緣後可以往下折回形成插孔。
        for j, (h, r, color) in enumerate(rows):
            start = len(self.vertices)
            self.vertices.extend((r*cos(tau*i/n), r*sin(tau*i/n), h) for i in range(n))
            if not j:
                self.face(color, reversed(range(start, start+n)))
            else:
                for i in range(n):
                    a, b = start+i, start+(i+1) % n
                    self.face(color, (a-n, b-n, b, a))
        self.face(color, range(start, start+n))

    def object(self, group, name, label, origin, materials):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        ids = {}
        for key in dict.fromkeys(self.colors):
            ids[key] = len(ids)
            mesh.materials.append(materials[key])
        mesh.polygons.foreach_set('material_index', [ids[k] for k in self.colors])
        if 'silk' in ids:
            mesh.uv_layers.new().data.foreach_set('uv', np.asarray(self.uv, dtype=np.float32).ravel())
        mesh.update()
        if mesh.validate():
            raise ValueError(name)
        obj = bpy.data.objects.new(name, mesh)
        group.objects.link(obj)
        obj['id'], obj['label'] = name, label
        obj.location = origin
        return obj


def stand():
    base = Shape()
    base.lathe([
        (0, .217, 'tile'), (.018, .239, 'tile'), (.060, .239, 'stone'),
        (.067, .236, 'gold'), (.092, .216, 'stone'), (.106, .164, 'stone'),
        (.106, .114, 'tile'), (.117, .107, 'gold'), (.126, .083, 'wood'),
        (.126, SLEEVE, 'dark'), (RECESS, SLEEVE, 'gold'), (RECESS, .070, 'gold'),
        (.230, .073, 'gold'), (.241, .073, 'gold'), (.246, .064, 'gold'),
        (.246, .044, 'gold'), (.239, .041, 'gold'), (.213, .041, 'gold'),
        (RECESS+SOCKET_FLOOR, .041, 'ink'),
    ])
    return base


def bore_socket(deck, x, y, top):
    # 插口跨板縫，一次切穿兩片木板，孔壁與套管之間留 1 mm 間隙。
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=SLEEVE+.001, depth=.15,
                                       location=(x, -y, top-.05))
    cutter = bpy.context.object
    mesh = cutter.data
    mesh.materials.append(deck.data.materials[0])
    cut = deck.modifiers.new('黃銅套管通孔', 'BOOLEAN')
    cut.operation, cut.solver, cut.object = 'DIFFERENCE', 'EXACT', cutter
    with bpy.context.temp_override(object=deck, active_object=deck):
        bpy.ops.object.modifier_apply(modifier=cut.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    bpy.data.meshes.remove(mesh)


def umbrella(fold):
    shape = Shape()
    shape.lathe([
        (0, FOOT, 'gold'), (.134, FOOT, 'ink'), (.141, .035, 'gold'),
        (.163, .035, 'gold'), (.169, .032, 'gold'),
    ] + [(h+EXTENSION, r, mat) for h, r, mat in (
        (.914, .032, 'wood'),
        (.917, .033, 'gold'), (.931, .033, 'gold'), (.933, .032, 'dark'),
        (2.332, .032, 'wood'), (2.351, .055, 'dark'), (2.391, .059, 'gold'),
        (2.414, .066, 'dark'), (2.425, .083, 'ink'), (2.448, .064, 'ink'),
        (2.451, .048, 'gold'), (2.475, .048, 'gold'), (2.482, .034, 'ink'),
        (2.518, .032, 'ink'), (2.527, .020, 'gold'),
    )])
    angle = .365 + 1.145*fold
    c, s = cos(angle), sin(angle)

    def section(t):
        bend = (.052-.029*fold)*4*t*(1-t)
        return .057 + 1.24*t*c + bend*s, 2.413 + EXTENSION - 1.24*t*s + bend*c

    # 摺谷和傘骨交錯，用同一圈頂點封合接縫。內側竹骨隨傘面一起轉動。
    rows = (0, .18, .46, .68, .86, 1)
    n = 2*RIBS
    for j, t in enumerate(rows):
        radius, height = section(t)
        start = len(shape.vertices)
        for i in range(n):
            a = tau*i/n
            dip = (.009-.036*fold)*t*(i % 2)
            r = radius-dip*s
            shape.vertices.append((r*cos(a), r*sin(a), height-dip*c))
            if j:
                u = (i % 8)/8
                l, m = start+i, start+(i+1) % n
                shape.face('silk', (l-n, l, m, m-n),
                           [(u, rows[j-1]), (u, t), (u+.125, t), (u+.125, rows[j-1])])

    # 下轆轤的高度由支骨長度反算，接點全程留在主骨上。
    r, h = section(.46)
    joint = (r-.009*s, h-.009*c)
    runner = joint[1] - sqrt(.602**2 - (joint[0]-.049)**2)
    shape.lathe([(runner+h, radius, key) for h, radius, key in (
        (-.099, .043, 'dark'), (-.089, .047, 'gold'), (-.036, .047, 'dark'),
        (-.025, .058, 'gold'), (.008, .058, 'wood'), (.014, .051, 'gold'))], 12)
    for i in range(RIBS):
        a = i*tau/RIBS
        for path, width, color in (
            ([section(t) for t in rows] + [section(1.012)], .007, 'bamboo'),
            ([(.049, runner), joint], .005, 'wood'),
        ):
            # 三角截面沿徑向延伸，末端露出傘緣一小段黑漆骨尖。
            dr, dh = path[-1][0]-path[0][0], path[-1][1]-path[0][1]
            length = sqrt(dr*dr+dh*dh)
            for j, (r, h) in enumerate(path):
                start = len(shape.vertices)
                for across, depth in ((-width, .001), (0, 1.7*width), (width, .001)):
                    radius = r+depth*dh/length
                    shape.vertices.append((radius*cos(a)-across*sin(a),
                                           radius*sin(a)+across*cos(a), h-depth*dr/length))
                if not j:
                    shape.face(color, (start+2, start+1, start))
                else:
                    mat = 'ink' if j == len(rows) else color
                    for k in range(3):
                        l, m = start+k, start+(k+1) % 3
                        shape.face(mat, (l-3, m-3, m, l))
            shape.face(mat, (start, start+1, start+2))
    return shape


def drive(obj, curve, expr, opening=False):
    driver = curve.driver
    for key in (('detach', 'open') if opening else ('detach',)):
        var = driver.variables.new()
        var.name = key[0]
        var.type = 'SINGLE_PROP'
        var.targets[0].id = obj
        var.targets[0].data_path = f'["{key}"]'
    driver.expression = expr


def build(group, deck, x, y, top, palette):
    bore_socket(deck, x, y, top)
    materials = dict(palette, silk=silk())
    stand().object(group, NAME+'_base', '野點傘石座', (x, -y, top-RECESS), materials)
    obj = umbrella(0).object(group, NAME, '側庭野點傘', (x, -y, top+SOCKET_FLOOR), materials)
    obj.rotation_euler.z = YAW
    for key, value, text in (('open', 1., '開傘程度，0 收合、1 展開'),
                             ('detach', 0., '收納程度，0 在台上、1 在傘筒')):
        obj[key] = value
        obj.id_properties_ui(key).update(min=0., max=1., description=text)

    # 依角度分段插值，避免收傘時傘骨縮短。只用 Blender 可直接求值的簡單運算式。
    obj.shape_key_add(name='Basis')
    for i in range(1, STEPS+1):
        closed = umbrella(i/STEPS)
        key = obj.shape_key_add(name=f'Fold_{i}', from_mix=False)
        key.data.foreach_set('co', np.asarray(closed.vertices, dtype=np.float32).ravel())
        drive(obj, key.driver_add('value'),
              f'max(0,1-abs({STEPS}*max(1-o,smoothstep(0,.32,d))-{i}))', True)

    storage(group, obj, materials)


def slide(axis):
    # 先沿木台外緣移動，再靠近竹牆，繞開第四叢竹葉。
    if axis == 0:
        return f'{HOLDER_OFFSET[0]}*(.34*smoothstep(.47,.65,d)+.66*smoothstep(.65,.83,d))'
    return f'{HOLDER_OFFSET[1]}*smoothstep(.47,.72,d)'


def storage(group, obj, materials):
    """獨立加重木筒，銅箍和內管共用筒身網格。移動整組時沿用相對位置。"""
    holder = Shape()
    holder.lathe([
        (0, .141, 'tile'), (.013, .156, 'tile'), (.052, .156, 'tile'),
        (.064, .141, 'gold'), (.072, .134, 'dark'), (.095, .134, 'gold'),
        (.098, .129, 'gold'), (.448, .129, 'slat'), (.452, .135, 'dark'),
        (.479, .135, 'gold'), (.482, .132, 'gold'), (.500, .132, 'wood'),
        (HOLDER_HEIGHT, .122, 'bamboo'), (HOLDER_HEIGHT, .080, 'bamboo'),
        (.498, .069, 'gold'), (.477, .063, 'gold'), (HOLDER_STOP, .063, 'dark'),
    ])
    # 只在筒身長木條交錯深淺木色，保留筒口與銅箍的連續材質。
    slats = [i for i, key in enumerate(holder.colors) if key == 'slat']
    for j, index in enumerate(slats):
        holder.colors[index] = 'bamboo' if j % 2 else 'wood'
    origin = tuple(a+b for a,b in zip(obj.location, HOLDER_OFFSET))
    holder.object(group, NAME+'_holder', '側庭木製收傘筒', origin, materials)
    obj.id_properties_ui('detach').update(description=STORAGE_HINT)
    # 兩端先直提、再平移、最後垂直入孔。沿途遠離木台的休息點。
    lift = .43
    for axis in range(2):
        drive(obj, obj.driver_add('delta_location', axis), slide(axis))
    drive(obj, obj.driver_add('delta_location', 2),
          f'{lift}*smoothstep(.32,.47,d)-{lift-HOLDER_OFFSET[2]-HOLDER_STOP}*smoothstep(.83,1,d)')
    drive(obj, obj.driver_add('rotation_euler', 1),
          '.046*(smoothstep(.48,.65,d)-smoothstep(.65,.82,d))')


def export_actions(obj):
    """GLB 將收合與拔出分為兩段。只改匯出時的狀態，原檔保留可調控制項。"""
    keys = obj.data.shape_keys
    folds = list(keys.key_blocks)[1:]
    for key in folds:
        key.driver_remove('value')
        for i in range(STEPS+1):
            key.value = float(key == keys.key_blocks[i])
            key.keyframe_insert('value', frame=1+5*i)
        key.value = 0.
    close = keys.animation_data.action
    close.name = NAME+'_close'
    # 逐段線性插值，和原檔的連續角度控制相同。
    for curve in close.layers[0].strips[0].channelbags[0].fcurves:
        for point in curve.keyframe_points:
            point.interpolation = 'LINEAR'
    keys.animation_data.action = None
    track = keys.animation_data.nla_tracks.new()
    track.name = close.name
    track.strips.new(track.name, 1, close)
    track.mute = True

    positions = []
    for i in range(41):
        obj['detach'] = .32 + .68*i/40
        obj.update_tag()
        bpy.context.view_layer.update()
        positions.append((obj.matrix_world.translation.copy(), obj.rotation_euler.y))
    obj['detach'] = 0.
    for axis in range(3):
        obj.driver_remove('delta_location', axis)
    obj.driver_remove('rotation_euler', 1)
    obj.delta_location = (0, 0, 0)
    for i, (location, tilt) in enumerate(positions):
        obj.location, obj.rotation_euler.y = location, tilt
        obj.keyframe_insert('location', frame=i+1)
        obj.keyframe_insert('rotation_euler', frame=i+1)
    anim = obj.animation_data
    action = anim.action
    action.name = NAME+'_detach'
    anim.action = None
    track = anim.nla_tracks.new()
    track.name = action.name
    track.strips.new(track.name, 1, action)
    track.mute = True
    obj.location, obj.rotation_euler.y = positions[0]
