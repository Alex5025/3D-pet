"""箱庭錦鯉。局部 +X 朝魚頭，截面與鰭的座標以毫米表示。"""

from math import cos, sin, tau

import bpy
import bmesh
import numpy as np
from mathutils import Vector


# 尾柄到吻端的截面，依序為位置、半寬、腹線、背線。
SECTIONS = (
    (-129,  5,  -9,  10), (-98, 12, -14,  17), (-60, 22, -22,  29),
    ( -25, 34, -33,  42), ( 11, 43, -42,  52), ( 45, 47, -47,  54),
    (  77, 46, -47,  47), (104, 40, -43,  36), (128, 32, -37,  24),
    ( 149, 19, -27,  11), (158, 10, -19,  -1),
)

# 每列由尾到頭，從背脊向兩側展開。白底、朱斑、墨斑與金斑直接附在網格上。
PATTERNS = (
    ('wrrrrwwrrw', 'wrrkrwwrrw', 'wkkkkrwwww'),
    ('wrrwwrrwrw', 'wwrwwrrwrw', 'wwwwwwrwww'),
    ('kkwrrkwrrw', 'wkkrrwwrww', 'kwkwrkkwww'),
    ('wggwwggggw', 'wwggwgggww', 'wwgwwwggww'),
    ('wwkkwwwrrw', 'wwkwwkwwww', 'wwwwkkwwww'),
)
COLORS = {
    'w': 'FFF6E4', 'r': 'ED3823', 'k': '25293B', 'g': 'FFAC27',
    'a': 'FF6930', 'c': 'F98865', 'p': 'FFD9BE', 'b': 'E6E8EA',
    'i': '100F19', 'm': '954034', 's': 'FFFFFF',
}


def koi_material():
    mat = bpy.data.materials.get('錦鯉・斑紋')
    if mat:
        return mat
    mat = bpy.data.materials.new('錦鯉・斑紋')
    if not mat.node_tree:
        mat.use_nodes = True
    tree = mat.node_tree
    shader = tree.nodes.get('Principled BSDF')
    shader.inputs['Roughness'].default_value = .46
    color = tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Pattern'
    color.location = (-440, 200)
    tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    return mat


def viewport_material(key, color):
    # 實體檢視不會取樣色彩屬性，依照同一份斑紋指定每個面的顯示色。
    name = '錦鯉・實體・' + key
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = koi_material().copy()
        mat.name = name
        mat.diffuse_color = color
    return mat


def prepare_export(scene):
    # GLB 仍由 Pattern 提供顏色，單魚只用一個材質和一次繪製。
    for obj in scene.objects:
        if obj.get('kind') == 'koi':
            _export_route(obj)
            obj.data.materials.clear()
            obj.data.materials.append(koi_material())


def koi_mesh(name, index, height):
    verts, faces, colors = [], [], []

    def add(points):
        start = len(verts)
        verts.extend((x*.001, y*.001, z*.001*height) for x, y, z in points)
        return start

    def face(color, *indices):
        faces.append(indices)
        colors.append(color)

    # 相鄰色帶在不同位置換色，斑紋沿著三角面延伸到側腹。
    bands = PATTERNS[index-1]
    n = 10
    for i, (x, width, low, high) in enumerate(SECTIONS):
        for j in range(n):
            angle = tau*j/n
            z = (low+high + (high-low)*cos(angle))/2
            dx = 0 if i in (0, len(SECTIONS)-1) else 6*sin(2*angle+i*1.7)
            add([(x+dx, width*sin(angle), z)])
        if not i:
            continue
        for j in range(n):
            a = (i-1)*n+j
            b = (i-1)*n+(j+1)%n
            row = min(j, n-1-j)
            col = i-1
            if j < 5 and 1 <= col <= 6 and row == 1:
                col += 1
            main = bands[row][col] if row < 3 else 'w'
            other = bands[row+1][col] if row < 2 else 'w'
            if j == 9 or (i+j)%3 == 1:
                other = main
            if main == 'r' and other == 'r' and (i+j)%3 == 1:
                other = 'a'
            if (i+j)%2:
                face(main, a, a+n, b+n)
                face(main if j < 5 else other, a, b+n, b)
            else:
                face(other if j < 5 else main, a, a+n, b)
                face(main, b, a+n, b+n)
    face('w', *range(n))
    face('p', *range(len(verts)-1, len(verts)-n-1, -1))
    # 吻端的弧線稍向兩側延伸。
    lip = add([(144,-21,-11), (156,-15,-13), (160,-8,-14), (160,8,-14),
               (156,15,-13), (144,21,-11), (146,0,-12), (155,0,-10), (155,0,-17)])
    for j in range(7):
        face('m', lip+7, lip+j, lip+(j+1)%7)
        face('m', lip+8, lip+(j+1)%7, lip+j)

    # 每片鰭由薄邊和兩面的脊線圍成封閉立體，色塊呈現鰭條方向。
    def fan(edge, ridge, normal, shades):
        a = add(edge)
        k = add([Vector(ridge)+Vector(normal), Vector(ridge)-Vector(normal)])
        for j in range(len(edge)):
            b = a+(j+1)%len(edge)
            face(shades[j], k, a+j, b)
            face(shades[j], k+1, b, a+j)

    fan([(-111,0,10), (-143,0,21), (-182,2,37), (-214,6,41), (-226,9,32),
         (-210,7,12), (-186,3,-3), (-215,-5,-37), (-231,-8,-62),
         (-208,-6,-59), (-178,-3,-46), (-140,0,-17), (-111,0,-10)],
        (-149,0,0), (0,10,0), 'cpwbwwbwwbppc')
    fan([(-100,0,10), (-83,0,29), (-43,0,48), (-3,0,63), (12,0,80),
         (29,0,78), (58,0,49), (32,0,37)],
        (10,0,56), (0,5,0), 'bpwbwppc')
    fan([(-39,0,-22), (-85,0,-42), (-80,0,-29), (-66,0,-18)],
        (-62,0,-26), (0,3,0), 'wbpp')
    for side in (-1, 1):
        def pair(edge, ridge, shades):
            fan([(x,y*side,z) for x,y,z in edge], (ridge[0],ridge[1]*side,ridge[2]),
                (0,side*3,4), shades)
        pair([(93,30,-9), (82,63,-10), (63,78,-29), (19,84,-50),
              (26,68,-54), (51,46,-43), (68,29,-24)], (61,58,-24), 'pwbbwpp')
        pair([(24,22,-27), (-3,42,-52), (-39,49,-68), (-33,32,-55),
              (-14,20,-28)], (-8,34,-46), 'pwbwp')

        # 斜向上的眼睛在俯視和側視時均可見。
        center = Vector((129, side*27.2, 5.5))
        normal = Vector((.41, side*.80, .44)).normalized()
        u = Vector((.89, -side*.46, 0)).normalized()
        v = normal.cross(u).normalized()
        for radius, lift in ((8.1, -2.8), (6.4, 2.2)):
            start = add([center+normal*lift+radius*(u*cos(j*tau/8)+v*sin(j*tau/8)) for j in range(8)])
        tip = add([center+normal*3.8])
        for j in range(8):
            a, b = start+j, start+(j+1)%8
            face('g' if j%4 != 2 else 'p', a-8, b-8, b, a)
            face('s' if j == (2 if side < 0 else 5) else 'i', a, b, tip)
        face('i', *range(start-1, start-9, -1))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    attr = mesh.color_attributes.new(name='Pattern', type='BYTE_COLOR', domain='CORNER')
    palette = {key: tuple(v/255 for v in bytes.fromhex(h))+(1,) for key,h in COLORS.items()}
    slots = {}
    for poly, c in zip(mesh.polygons, colors):
        for corner in poly.loop_indices:
            attr.data[corner].color_srgb = palette[c]
        if c not in slots:
            slots[c] = len(mesh.materials)
            mesh.materials.append(viewport_material(c, attr.data[poly.loop_start].color))
        poly.material_index = slots[c]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return mesh


def swim(fish, offset):
    """用四個姿勢把擺動從軀幹傳到尾端。僅動畫化形狀鍵，位置留給場景控制。"""
    fish.shape_key_add(name='Basis')
    for step in range(4):
        pose = fish.shape_key_add(name=f'Fin_{step+1}', from_mix=False)
        phase = tau*step/4
        for v in pose.data:
            x, y, z = v.co
            t = max(0, (.075-x)/.306)
            angle = phase-3.5*t
            slope = -.052/.306*(2*t*sin(angle)-3.5*t*t*cos(angle))
            paddle = max(0, abs(y)-.046)
            v.co = (x-y*slope+.009*t**3, y+.052*t*t*sin(angle),
                    z+.16*paddle*cos(phase))
        for frame in range(0, 61, 5):
            pose.value = max(0, cos(tau*(frame+offset)/60-phase))
            pose.keyframe_insert(data_path='value', frame=frame+1)
    action = fish.data.shape_keys.animation_data.action
    action.name = fish.name+'_swim'
    _loop(action)


# 水平座標相對池心，公尺。各尾的相位錯開交會點與兩圈水紋。
ROUTES = (
    # 從池西繞向浮葉，沿木台向上探入橋下。
    ((-1.22,.50),(-1.50,-.16),(-.96,-.77),(-.04,-.96),(.94,-.78),
     (1.57,-.13),(1.18,.54),(.38,.52),(-.35,.56),(-.31,1.42),
     (-.81,1.86),(-1.33,1.48),(-1.06,.90)),
    # 西半池的緩彎。
    ((-1.36,-.09),(-1.13,.60),(-.73,.86),(-.18,.48),(.07,-.03),
     (.20,-.64),(-.39,-.85),(-1.07,-.49)),
    # 自木台前方回游池心，再往西南繞行。
    ((-1.33,-.41),(-.88,-.75),(-.35,-.71),(.31,-.11),(.91,-.34),
     (1.48,.08),(1.05,.76),(.47,.54),(-.07,.16),(-.87,.27)),
    # 沿木台前方巡遊，避開睡蓮。
    ((-.70,.04),(-.88,.55),(-.43,.87),(.24,.38),(.88,.65),
     (1.33,.29),(1.09,-.05),(.46,-.05),(-.09,-.37)),
    # 由睡蓮下方繞往東岸。
    ((-1.37,.09),(-.78,.78),(-.10,.64),(.16,.12),(.93,.26),
     (1.36,-.18),(.82,-.81),(.02,-.88),(-.54,-.42),(-1.04,-.45)),
)
PHASES = (74, 203, 296, 218, 194)
PERIOD = 600


def _path(index):
    # 週期三次 B 樣條，按弧長重取樣，讓轉彎速度不受控制點疏密影響。
    direction = (1, -1, -1, 1, -1)[index]
    p = np.asarray(ROUTES[index])[::direction]
    u = np.arange(64)[:, None]/64
    weights = np.hstack(((1-u)**3, 3*u**3-6*u**2+4, -3*u**3+3*u**2+3*u+1, u**3))/6
    curve = (weights @ p[(np.arange(len(p))[:, None]+np.arange(4)) % len(p)]).reshape(-1, 2)
    curve = np.vstack((curve, curve[0]))
    lengths = np.r_[0., np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]
    # 路線各自緩加速、滑行。跨越正負半圈時連續轉頭。
    t = (np.arange(PERIOD)+PHASES[index])/PERIOD
    s = t+.18*np.sin(tau*t+index)/tau+.13*np.sin(3*tau*t-index)/(3*tau)
    xy = np.column_stack([np.interp(s % 1, lengths/lengths[-1], a) for a in curve.T])
    tangent = np.roll(xy, -1, axis=0)-np.roll(xy, 1, axis=0)
    yaw = np.arctan2(tangent[:, 1], tangent[:, 0])
    return np.column_stack((np.vstack((xy, xy[0])), np.unwrap(np.r_[yaw, yaw[0]])))


def _loop(action):
    for curve in action.layers[0].strips[0].channelbags[0].fcurves:
        if curve.data_path.startswith('key_blocks['):
            # 固定原擺尾曲線的控制柄，避免循環模式自動重算接點附近的振幅。
            for key in curve.keyframe_points:
                key.handle_left_type = key.handle_right_type = 'FREE'
        repeat = curve.modifiers.new('CYCLES')
        if curve.data_path == 'rotation_euler':
            repeat.mode_before = repeat.mode_after = 'REPEAT_OFFSET'


def route(fish, index, center):
    """位置增量以第一幀為基準，整群重新定位後仍可播放。"""
    # 明確分開物件與形狀鍵動作，避免 Blender 將位移併入擺尾的第二個插槽。
    animation = fish.animation_data_create()
    action = bpy.data.actions.new(fish.name+'_route')
    animation.action = action
    animation.action_slot = action.slots.new(id_type='OBJECT', name=fish.name)
    poses = _path(index)
    fish.location.x, fish.location.y = poses[0, :2]+center
    for frame in range(0, PERIOD+1, 3):
        x, y, yaw = poses[frame]
        fish.delta_location = x-poses[0, 0], y-poses[0, 1], 0
        fish.rotation_euler.z = yaw
        for axis in (0, 1):
            fish.keyframe_insert(data_path='delta_location', index=axis, frame=frame+1)
        fish.keyframe_insert(data_path='rotation_euler', index=2, frame=frame+1)
    _loop(action)
    fish.rotation_euler.z = poses[0, 2]


def _export_route(fish):
    # glTF 沒有增量通道，在儲存 Blender 原檔後轉成世界座標。
    action = fish.animation_data.action
    for curve in action.layers[0].strips[0].channelbags[0].fcurves:
        if curve.data_path == 'delta_location':
            curve.data_path = 'location'
            for key in curve.keyframe_points:
                key.co_ui.y += fish.location[curve.array_index]
            curve.update()
    fish.delta_location = 0, 0, 0
