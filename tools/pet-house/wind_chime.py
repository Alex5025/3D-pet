"""水色櫻花風鈴。尺寸以毫米繪製，吊線與鈴舌分別以懸點為原點。"""

from math import cos, hypot, pi, radians, sin, tau
from pathlib import Path

from mathutils import Matrix, Vector

from study_desk import Mesh, finish


ART = Path(__file__).with_name('chime')
HINGE = 279.0
PAPER_TOP = 666.0
FPS = 24
PERIOD = 600  # 25 秒，與房屋時間軸等長。
PAPER_LIMIT = 16.

# 微風吹往同一側。每段指定時間（秒）、相對風壓、前後分量及繫繩扭力。
# 穿過側風時，紙面仍能繞線回轉，不隨左右擺角強制換向。
# 大部分時間維持小幅度，只有第 6 秒與第 18 秒附近的兩陣風帶起紙面。
BREEZE = (
    (0., 0., 0., 0.), (1.05, .12, .08, 5.), (2.12, .23, .12, 14.),
    (3.48, .074, -.04, -6.), (4.74, .18, -.11, -15.),
    (5.88, .70, -.39, -51.), (6.52, .50, -.32, -90.),
    (7.42, .12, .06, -40.), (8.91, .24, .11, 13.),
    (10.34, .096, -.05, 5.), (11.98, .20, -.15, -19.),
    (13.12, .055, -.07, -8.), (14.56, .16, .10, 9.),
    (15.82, .26, .16, 22.), (17.09, .11, .06, 6.),
    (18.38, .58, .28, 53.), (19.34, .23, .17, 35.),
    (20.43, .09, -.05, -12.), (21.74, .21, -.11, -20.),
    (22.64, .13, .04, 7.), (23.84, 0., 0., 0.), (PERIOD/FPS, 0., 0., 0.),
)


def _wind(seconds):
    for a, b in zip(BREEZE, BREEZE[1:]):
        if seconds <= b[0]:
            u = (seconds-a[0])/(b[0]-a[0])
            w = u*u*(3-2*u)
            return tuple(x+(y-x)*w for x, y in zip(a[1:], b[1:]))


def _motion():
    """以次格積分阻尼擺。紙先受風，繫繩受拉後帶動較重的玻璃罩。"""
    steps = 5
    dt = 1/(FPS*steps)
    state = {}

    def spring(name, target, frequency, damping):
        angle, speed = state.get(name, (0., 0.))
        omega = tau*frequency
        speed += dt*(omega**2*(target-angle) - 2*damping*omega*speed)
        angle += dt*speed
        state[name] = angle, speed
        return angle

    for step in range(PERIOD*steps+1):
        t = step*dt
        pressure, depth, torque = _wind(t)
        yaw = spring('twist', torque, .60, .52)
        lift = spring('paper', 11.8*pressure, 1.24, .65)
        side = spring('depth', 5.2*depth, 1.18, .62)
        tilt = spring('cord', .90*lift, .86, .48)
        fore = spring('fore', .77*side, .9, .49)
        bell = spring('glass', .043*tilt, .72, .58)
        if step % steps:
            continue

        # 末段風歇，讓殘餘角速度平滑歸零，首尾皆回到建模時的垂掛姿勢。
        u = min(1., (PERIOD/FPS-t)/1.1)
        fade = u*u*(3-2*u)
        yaw, tilt, fore, bell = (radians(v*fade) for v in (yaw, tilt, fore, bell))
        # 先繞繩軸轉面，再沿世界風向擺動。轉到側面時繩子不會跟著畫圓。
        swing = Matrix.Rotation(tilt, 3, 'Y') @ Matrix.Rotation(fore, 3, 'X')
        rotation = (swing @ Matrix.Rotation(yaw, 3, 'Z')).to_euler()
        # 紙相對於繫繩的角度轉回紙面座標。繩子回正時紙尾仍有餘速。
        along = (lift*cos(yaw) - side*sin(yaw))*fade
        across = (lift*sin(yaw) + side*cos(yaw))*fade
        yield step//steps+1, (.035*fore, bell, 0.), rotation, (along, across)


def _paper_keys(strip, first, rows):
    """保留穿線孔。紙面內繞孔擺動，迎風面沿原有橫排逐段彎曲。"""
    strip.shape_key_add(name='Basis')
    eye = _paper_point(0,20)*.001
    for axis, names in (('Y', ('DriftLeft', 'DriftRight')), ('X', ('CurlFront', 'CurlBack'))):
        for sign, name in zip((1, -1), names):
            pose = strip.shape_key_add(name=name, from_mix=False)
            angle = radians(sign*PAPER_LIMIT)
            curl = .54*angle if axis == 'X' else 0.
            turn = Matrix.Rotation(angle-curl, 4, axis)
            transform = Matrix.Translation(eye) @ turn @ Matrix.Translation(-eye)
            for i in range(first, len(pose.data)):
                pose.data[i].co = transform @ strip.data.vertices[i].co
            if curl:
                bend = Matrix.Rotation(2*curl/len(rows), 4, 'X')
                for pivot, indices in rows:
                    transform @= Matrix.Translation(pivot) @ bend @ Matrix.Translation(-pivot)
                    for i in indices:
                        pose.data[i].co = transform @ strip.data.vertices[i].co


def animate(body, strip, first, rows):
    _paper_keys(strip, first, rows)
    keys = strip.data.shape_keys.key_blocks
    for frame, glass, cord, (along, across) in _motion():
        for obj, angles in ((body, glass), (strip, cord)):
            obj.delta_rotation_euler = angles
            obj.keyframe_insert(data_path='delta_rotation_euler', frame=frame)
        for key, value in zip(keys[1:], (along, -along, across, -across)):
            key.value = max(0., value/PAPER_LIMIT)
            key.keyframe_insert(data_path='value', frame=frame)
    for obj in (body, strip):
        action = obj.animation_data.action
        action.name = obj.name + '_flow'
        for bag in action.layers[0].strips[0].channelbags:
            for curve in bag.fcurves:
                curve.modifiers.new('CYCLES')


def prepare_export(scene):
    """兩件的原始局部旋轉均為零，存檔後才將增量曲線轉成 glTF 旋轉。"""
    for name in ('1f_wind_chime', '1f_wind_chime_strip'):
        obj = scene.objects[name]
        action = obj.animation_data.action
        bag = action.layers[0].strips[0].channelbag(obj.animation_data.action_slot)
        for curve in bag.fcurves:
            if curve.data_path == 'delta_rotation_euler':
                curve.data_path = 'rotation_euler'
        obj.delta_rotation_euler = (0, 0, 0)


def _glass():
    glass = finish('風鈴 ・ 水色櫻花琉璃', '69C6EA', .14, art=ART/'bell.png')
    glass.surface_render_method = 'BLENDED'
    tree = glass.node_tree
    inputs = tree.nodes['Principled BSDF'].inputs
    tree.links.new(tree.nodes.active.outputs['Alpha'], inputs['Alpha'])
    inputs['IOR'].default_value = 1.46
    inputs['Coat Weight'].default_value = .42
    inputs['Coat Roughness'].default_value = .095
    wall = finish('風鈴 ・ 透明內壁', 'BDEBFD', .09)
    wall.diffuse_color[3] = .043
    wall.surface_render_method = 'BLENDED'
    wall.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .043
    lip = finish('風鈴 ・ 青瓷玻璃捲邊', '53B5D5', .13, .14)
    lip.diffuse_color[3] = .78
    lip.surface_render_method = 'BLENDED'
    lip.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .78
    return glass, wall, lip


def _bowl(mesh):
    """外壁以輪廓弧長展開，穿線孔、內壁及下緣連成中空的封閉玻璃。"""
    glass, wall, lip = _glass()
    n = 36
    angles = [-.82 + 2.35*i/14 for i in range(15)]
    outer = [(150*cos(t), -396+137*sin(t)) for t in angles]
    arc = [0.]
    for (a, b), (c, d) in zip(outer, outer[1:]):
        arc.append(arc[-1]+hypot(c-a, d-b))
    profile = outer + [(5, -260), (5, -264)]
    profile += [(145*cos(t), -396+132*sin(t)) for t in reversed(angles[::2])]
    profile += [(97,-497), (95,-501), (96,-504), (100,-505), (103,-503), (103,-500)]
    start = len(mesh.verts)
    for r, z in profile:
        mesh.verts.extend((r*sin(t), -r*cos(t), z) for t in (tau*i/n-pi for i in range(n)))
    for j in range(len(profile)):
        lo = start+j*n
        hi = start+(j+1)%len(profile)*n
        mat, v = wall, None
        if j < len(outer)-1:
            mat = glass
            v, w = arc[j]/arc[-1], arc[j+1]/arc[-1]
        elif j >= len(profile)-7:
            mat = lip
        for i in range(n):
            k = (i+1)%n
            uv = None if v is None else [(i/n,v), ((i+1)/n,v), ((i+1)/n,w), (i/n,w)]
            mesh.face((lo+i, lo+k, hi+k, hi+i), mat, True, uv)


def _turn(mesh, mat, profile, x=0, y=0, n=12):
    mesh.loft([(mat, [(x+r*cos(i*tau/n), y+r*sin(i*tau/n), z) for i in range(n)])
               for z,r in profile], smooth=True)


def _bead(mesh, mat, x, y, z, r):
    _turn(mesh, mat, [(z+r*sin(t), r*cos(t)) for t in (-1.44,-1.06,-.7,-.35,0,.35,.7,1.06,1.44)],
          x, y)


def _thread(mesh, mat, points, radius):
    line = list(map(Vector, points))
    normal = Vector((1,0,0))
    rows = []
    for i, p in enumerate(line):
        tangent = (line[min(i+1,len(line)-1)] - line[max(i-1,0)]).normalized()
        normal = (normal - normal.dot(tangent)*tangent).normalized()
        side = tangent.cross(normal)
        rows.append((mat, [p+radius*(normal*cos(t)+side*sin(t)) for t in (k*tau/6 for k in range(6))]))
    mesh.loft(rows, smooth=True)


def _paper_point(x, d):
    """穿線孔對準繩軸。無風時紙張隨重力垂下，末端保留柔和的紙弓。"""
    t = (d-20)/436
    return Vector((x, 3*(x/64)**2 - 19*t + 39*t**3,
                   HINGE-PAPER_TOP - d + 1.9*t**5))


def _paper(mesh, mat, trim):
    # 穿孔周圍先做金色孔環，再沿紙張和孔洞的邊界連接正反兩面。
    points, faces = [], []
    border = [(-64+32*i,0) for i in range(4)] + [(64,10*i) for i in range(4)]
    border += [(64-32*i,40) for i in range(4)] + [(-64,40-10*i) for i in range(4)]
    for rad in (6.,8.):
        points.extend((rad*cos(a),20+rad*sin(a)) for a in (-.75*pi+i*tau/16 for i in range(16)))
    points.extend(border)
    for start in (0,16):
        for i in range(16):
            a, b = start+i, start+(i+1)%16
            faces.append((a,b,b+16,a+16))
    last = [44,43,42,41,40]
    rows = []
    for row in range(1,22):
        new = list(range(len(points),len(points)+5))
        rows.append((_paper_point(0, points[last[2]][1])*.001, new))
        points.extend((-64+32*j,40+416*row/21) for j in range(5))
        for i in range(4):
            faces.append((last[i],new[i],new[i+1],last[i+1]))
        last = new
    start = len(mesh.verts)
    n = len(points)
    for side in (-.62,.62):
        mesh.verts.extend(_paper_point(x,d)+Vector((0,side,0)) for x,d in points)
    boundary = set()
    for i,f in enumerate(faces):
        for a,b in zip(f,f[1:]+f[:1]):
            if (b,a) in boundary:
                boundary.remove((b,a))
            else:
                boundary.add((a,b))
        uv = [(points[j][0]/128+.5, 1-points[j][1]/456) for j in f]
        front = tuple(start+j for j in f)
        face_mat = trim if i<16 else mat
        mesh.face(front, face_mat, True, uv)
        mesh.face(tuple(j+n for j in reversed(front)), face_mat, True, uv[::-1])
    for a,b in sorted(boundary):
        mesh.face((start+b,start+a,start+a+n,start+b+n), mat, False,
                  [(points[j][0]/128+.5, 1-points[j][1]/456) for j in (b,a,a,b)])
    return [(pivot, [start+j+side for side in (0,n) for j in indices])
            for pivot, indices in rows]


def _tube_materials():
    # 用透明度和清漆保留小屋裡的透光效果，不需要額外的折射畫面。
    wall = finish('風鈴 ・ 水晶管壁', 'A5E1EE', .10)
    lip = finish('風鈴 ・ 水晶管口', '83C6DD', .14)
    for mat, alpha in ((wall, .28), (lip, .68)):
        mat.surface_render_method = 'BLENDED'
        mat.diffuse_color[3] = alpha
        inputs = mat.node_tree.nodes['Principled BSDF'].inputs
        inputs['Alpha'].default_value = alpha
        inputs['IOR'].default_value = 1.46
        inputs['Coat Weight'].default_value = .55
        inputs['Coat Roughness'].default_value = .08
    return wall, lip


def _tube(mesh, wall, lip):
    """外壁經圓口折回內壁，上下開口貫通，底端坐落在琉璃珠上。"""
    profile = [(-297, 11.8), (-294, 11.8), (-94, 11.8), (-91, 11.8),
               (-89.6, 10.4), (-89.6, 8.6), (-91, 7.5), (-297, 7.5),
               (-298.6, 8.6), (-298.6, 10.4)]
    n = 12
    start = len(mesh.verts)
    for z, r in profile:
        mesh.verts.extend((r*cos(i*tau/n), r*sin(i*tau/n), z) for i in range(n))
    for j in range(len(profile)):
        a = start+j*n
        b = start+(j+1)%len(profile)*n
        mat = wall if j in (1,6) else lip
        for i in range(n):
            k = (i+1)%n
            mesh.face((a+i,a+k,b+k,b+i), mat, True)


def _pendant(strip, ivory, gold, bead, cord, paper, tube):
    _thread(strip, ivory, [(0,0,0),(0,0,-300)], 1.7)
    _tube(strip, *tube)
    _bead(strip, bead, 0,0,-308,12)
    _turn(strip, gold, [(-325,3),(-321,6),(-317,6)], n=12)
    eye = _paper_point(0,20)
    knot = Vector((0,0,HINGE-PAPER_TOP+16))
    _thread(strip, cord, [(0,0,-321),(0,0,-347),knot], 2.25)
    _thread(strip, cord, [knot,knot+Vector((-4,-11,-12)),eye+Vector((-3,-9,5)),
                          eye+Vector((0,-6,0)),eye,eye+Vector((0,6,0)),eye+Vector((2,9,5)),
                          knot+Vector((4,11,-12)),knot], 2.1)
    _bead(strip, cord, *knot, 4.4)
    return len(strip.verts), _paper(strip,paper,gold)


def build(col, item, anchor):
    gold = finish('風鈴 ・ 淡金', 'E6AE5E', .25, .64)
    bead = finish('風鈴 ・ 琉璃珠', '237FA8', .12, .17)
    cord = finish('風鈴 ・ 藍染絹線', '265681', .54)
    ivory = finish('風鈴 ・ 絹白', 'FFE7BD', .47)
    paper = finish('風鈴 ・ 花筏和紙', '8B8ECF', .78, art=ART/'paper.png')
    bell = Mesh()
    _bowl(bell)
    _turn(bell, gold, [(-14,6),(-8,10),(-6,17),(-4,19),(1,19)], n=24)
    ring = [.4+(tau-.8)*i/14 for i in range(15)]
    _thread(bell, gold, [(10*sin(a),0,-21+10*cos(a)) for a in ring], 2.35)
    _thread(bell, cord, [(0,0,-55),(0,-5,-43),(0,-4,-30),(0,0,-26),
                         (0,4,-30),(0,5,-43),(0,0,-55),(0,0,-267)], 2.65)
    _turn(bell, cord, [(-60,3),(-57,4.5),(-51,4.5),(-49,3)], n=10)
    _turn(bell, gold, [(-264,6),(-259,19),(-256,19),(-253,12),(-248,7),(-244,7)])
    _bead(bell, bead, 0,0,-232,15)
    _turn(bell, gold, [(-220,6),(-217,8),(-213,7),(-212,4)])
    for i in range(3):
        _turn(bell, cord, [(-212+5*i,4),(-209+5*i,6),(-207+5*i,4)], n=10)
    _turn(bell, gold, [(-284,5),(-277,9),(-267,10),(-264,6)])
    body = bell.object(col, item['id'], '玻璃風鈴與吊線', anchor)
    for k in ('x','z','w','d','kind'):
        body[k] = item[k]

    # 鈴舌、下珠和短冊在同一子物件內，轉軸落在罩內頂端的繫點。
    strip = Mesh()
    first, rows = _pendant(strip, ivory, gold, bead, cord, paper, _tube_materials())
    tag = strip.object(col, item['id']+'_strip', '風鈴短冊與繫繩', (0,0,-HINGE/1000), body)
    animate(body, tag, first, rows)
    return body, tag
