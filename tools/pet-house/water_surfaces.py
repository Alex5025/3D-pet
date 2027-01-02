"""箱庭的水面、魚波和湯口。以小貼圖及平面內的形狀鍵傳遞水光，岸線與水位固定。"""

from math import cos, pi, sin, tau

import bpy
from mathutils import Vector, geometry
import numpy as np

from study_desk import finish


def _light(x, y):
    """用相同的曲線畫池水及滾筒內的水光。返回寬波、折光與斷續的亮紋。"""
    u = x + .054*np.cos(6*y+3*x) + .027*np.sin(13*y-7*x)
    v = y + .075*np.sin(4*x+2*y) + .023*np.cos(9*x-3*y) + .012*np.sin(17*u+2*y)
    broad = .5*np.sin(7*v+2*np.sin(3*u)) + .28*np.cos(7*u+5*v) + .22*np.sin(16*v-4*u)
    path = np.sin(10*u+4*v)+np.cos(14*v-2*u)+.48*np.sin(12*u-8*v)
    band = np.exp(-13*path**2)*(.5+.5*np.sin(6*u-9*v))**1.6
    flicker = np.sin(22*v+1.4*np.sin(3*u)+.85*np.sin(9*v+4*u))
    mask = np.clip(.54*np.cos(13*u+7*v)+.43*np.sin(5*u-8*v)+.27*np.cos(8*u-13*v), 0, 1)
    shine = np.exp(-22*flicker**2)*mask**2
    return broad, band, shine


def wash_window(water):
    """沿用洗衣機原有的翻轉、波浪、開門和停機控制，只畫運轉貼圖的水層。"""
    y, x = np.mgrid[:256, :640]
    wide, band, gleam = _light(x/285, y/340)
    t = (y/255 + .06*wide + .14*band)[:, :, None]
    water[:] = [22, 99, 125] + t*[64, 108, 79] + gleam[:, :, None]*[144, 77, 62]
    crest = 236 + 3*np.cos(.045*x) + 2*np.sin(.074*x)
    water[y > crest] = (157, 234, 224)
    water[y > crest+10] = (234, 255, 249)


def _paint(pond, size):
    # 青綠水色隨離岸距離漸變。魚池留透明度，只有碎光稍亮，魚群仍在水面下。
    w, h = size
    y, x = (np.mgrid[:512, :512]-255.5)/503
    u, v = w*x, h*y
    if pond:
        v += .3745
        distance = np.minimum(np.hypot(u/1.95, v/1.425), np.hypot((u+.89)/.985, (v-1.319)/.855))
    else:
        distance = np.hypot(2*x, 2*y)
        # 只拉開湯池貼圖的紋路間距，保留原本的深淺漸層及水面運動。
        u, v = .73*u, .73*v
    wide, band, gleam = _light(u, v)
    if not pond:
        band *= .80
        gleam *= .80
    # 近岸與落水處留白，讓細水輪、葉緣和浮盆仍然清晰。
    gleam *= np.clip((1.06-distance)*3, .25, 1)
    depth = 1-np.clip((distance-.21)/.87, 0, 1)**1.8
    tone = (.77*depth+.13*wide+.17*band+.055*np.sin(17*v+3*np.cos(4*u)))[:, :, None]
    rgb = [24, 105, 115] + tone*[75, 102, 85]
    bright = ((.55 if pond else .60)*gleam + .095*band)[:, :, None]
    rgb += (np.array([227, 255, 248])-rgb)*bright
    rgba = np.ones((512, 512, 4), dtype=np.float32)
    rgba[:, :, :3] = (rgb/255).clip(0, 1)
    if pond:
        rgba[:, :, 3] = np.clip(.18+.045*wide+.12*band+.49*gleam, .13, .9)
    mat = finish('碧潭 ・ 橋影' if pond else '青磁 ・ 湯波', '54C3BB', .23)
    image = bpy.data.images.new(mat.name, width=512, height=512, alpha=pond)
    image.pixels.foreach_set(rgba.ravel())
    image.update()
    image.filepath_raw = '//koi-water.png' if pond else '//spring-water.png'
    image.pack()
    tree = mat.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-420, 240)
    tree.nodes.active = tex
    shader = tree.nodes['Principled BSDF'].inputs
    tree.links.new(tex.outputs['Color'], shader['Base Color'])
    if pond:
        mat.surface_render_method = 'BLENDED'
        mat.diffuse_color[3] = .21
        tree.links.new(tex.outputs['Alpha'], shader['Alpha'])
    return mat


def _replace(obj, mat, poses, faces, coords=None):
    """三個相對形狀鍵表達正弦及餘弦。第一幀和第 61 幀相同，可連接魚的游動循環。"""
    base, opposite, ahead, behind = poses
    old = obj.data
    mesh = bpy.data.meshes.new(obj.name)
    mesh.from_pydata(base, [], faces)
    mesh.materials.append(mat)
    if coords is not None:
        uv = mesh.uv_layers.new(name='UVMap')
        for loop in mesh.loops:
            uv.uv[loop.index].vector = coords[loop.vertex_index]
    else:
        for face in mesh.polygons:
            face.use_smooth = True
    mesh.update()
    obj.data = mesh
    if not old.users:
        bpy.data.meshes.remove(old)
    mesh.name = obj.name
    obj.shape_key_add(name='Basis')
    for i, pose in enumerate((opposite, ahead, behind)):
        key = obj.shape_key_add(name=('Tide', 'Surge', 'Ebb')[i], from_mix=False)
        for v, co in zip(key.data, pose, strict=True):
            v.co = co
        for t in range(0, 61, 3):
            angle = tau*(t % 60)/60
            key.value = ((1-cos(angle))/2, max(0, sin(angle)), max(0, -sin(angle)))[i]
            key.keyframe_insert(data_path='value', frame=t+1)
    action = mesh.shape_keys.animation_data.action
    action.name = obj.name + '_flow'
    for curve in action.layers[0].strips[0].channelbags[0].fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
        curve.modifiers.new('CYCLES')


def _surface(obj, pond):
    # 原水面外框做約束，淺溪和主池交界不切開。原有湯池底與側壁照留。
    src = obj.data
    top = max(src.polygons, key=lambda f: f.normal.z)
    level = src.vertices[top.vertices[0]].co.z
    edge = [src.vertices[i].co.xy for i in top.vertices]
    lo, hi = (Vector((f(p.x for p in edge), f(p.y for p in edge))) for f in (min, max))
    size = hi-lo
    points = list(edge)
    count = len(edge)
    sides = [(edge[i-1], edge[i]) for i in range(count)]

    def clearance(point, a, b):
        _, t = geometry.intersect_point_line(point, a, b)
        return (point-a.lerp(b, min(1, max(0, t)))).length

    step = .19
    for j in range(1, int(size.y/step)+1):
        for i in range(1, int(size.x/step)+1):
            p = lo + Vector(((i-.5*(j % 2))*step, j*step))
            if all(clearance(p, a, b) > .112 for a, b in sides):
                points.append(p)
    verts, _, tris, *_ = geometry.delaunay_2d_cdt(points, [], [list(range(count))], 1, 1e-6)
    used = sorted({i for face in tris for i in face})
    index = {i:j for j,i in enumerate(used)}
    faces = [tuple(index[i] for i in face) for face in tris]
    pts = [Vector((*verts[i], level)) for i in used]
    wall = {tuple(p.xy):i for i,p in enumerate(pts)}
    pinned = {wall[tuple(p)] for p in edge}
    if not pond:
        mapping = {}
        for v in src.vertices:
            if v.co.z == level:
                mapping[v.index] = wall[tuple(v.co.xy)]
            else:
                mapping[v.index] = len(pts)
                pinned.add(len(pts))
                pts.append(v.co.copy())
        faces.extend(tuple(mapping[i] for i in f.vertices) for f in src.polygons if f.index!=top.index)
    uv = [(.5 + .9824*((p.x-lo.x)/size.x-.5), .5 + .9824*((p.y-lo.y)/size.y-.5)) for p in pts]

    def pose(c, s):
        for i,p in enumerate(pts):
            if i in pinned:
                yield p
                continue
            x, y = p.xy
            k = 4*x + 4.2*y + .78*sin(4*y)
            u = .033*(cos(k)*c+sin(k)*s)
            v = .036*(sin(3*x-5*y)*c-cos(3*x-5*y)*s)
            yield p+Vector((u, v, 0))
    _replace(obj, _paint(pond, size), [list(pose(*cs)) for cs in PHASES], faces, uv)


PHASES = ((1, 0), (-1, 0), (1, 1), (1, -1))


def _rings(obj, material, origin, radii, ratio, seed, drops=0):
    """水輪外移時反光變寬，回收時收細。各段不同步，避免整圈一齊閃爍。"""
    faces = []
    poses = [[] for _ in PHASES]
    center = origin - obj.location
    fish = obj.parent is not None
    rng = np.random.default_rng(seed)
    for i,radius in enumerate(radii):
        for k in range(3):
            start = k*tau/3 + .86*i + seed*.47 + rng.uniform(-.23,.23)
            length = rng.uniform(1.04, 1.82) if k!=2 else rng.uniform(.47, 1.12)
            steps = max(5, round(length*(5+radius*10)))
            for j in range(steps+1):
                t = j/steps
                a = start + length*t
                radial = Vector((cos(a), sin(a)*ratio, 0))
                phase = 2.2*i + seed*.9 + .58*k + .77*t
                wave = radius*(1+.014*sin(4*a+seed)+.013*cos(3*a))
                stroke = (.0035 if fish else .0068)*(1-.12*i)*(.06+.94*sin(pi*t)**.6)
                motion = min(.029, .124*radius)
                n = len(poses[0])
                for verts,(c,s) in zip(poses, PHASES):
                    r = wave + motion*(s*cos(phase)-c*sin(phase))
                    half = stroke*(1+.89*(c*cos(phase)+s*sin(phase)))
                    verts.extend((center+radial*(r-half), center+radial*(r+half)))
                if j:
                    faces.append((n-2, n-1, n+1, n))

    # 小型泡沫與水輪共用材質。氣泡從水下探出再沉回去。
    for i in range(drops):
        angle = i*2.4 + seed
        r = rng.uniform(.034, .081)
        radius = rng.uniform(.009, .025)
        offset = Vector((r*cos(angle), r*sin(angle), -.007))
        n = len(poses[0])
        for verts,(c,s) in zip(poses, PHASES):
            p = center+offset+Vector((0, 0, radius*.75*(c*cos(angle)+s*sin(angle))))
            verts.append(p+Vector((0,0,radius)))
            for z,scale in ((.57,.81),(-.49,.88)):
                for j in range(7):
                    a = j*tau/7
                    verts.append(p + radius*Vector((scale*cos(a),scale*sin(a),z)))
        for j in range(7):
            a,b = n+1+j,n+1+(j+1)%7
            faces.extend(((n,a,b),(a,a+7,b+7,b)))
    _replace(obj, material, poses, faces)


def refine(scene, tip, offset, level):
    objects = scene.objects
    _surface(objects['1f_koi_pond'], True)
    _surface(objects['1f_onsen_pool'], False)
    glint = finish('水輪 ・ 白藍', 'AAE8DD', .26)
    inlet = objects['1f_bamboo_spout'].location
    tray = objects['1f_floating_tray'].location
    z = objects['1f_onsen_pool'].location.z + level + .0018
    landing = Vector((inlet.x+tip[0]+offset[0], inlet.y-tip[1]-offset[1], z))
    _rings(objects['1f_onsen_inlet_ripple'], glint, landing,
           (.115, .203, .324, .448), 1., 3, 12)
    _rings(objects['1f_onsen_tray_ripple'], glint, Vector((tray.x,tray.y,z)), (.432, .522), 1., 4)
    _rings(objects['1f_onsen_bubbles'], glint, Vector((1.58,-11.26,z)), (.109, .195), .96, 9, 6)
    for i in (2,4):
        obj = objects[f'1f_koi_{i}_ripple']
        # 這兩件以魚身為父物件，水波隨魚一起轉向，保留原有的獨立定位。
        _rings(obj, glint, obj.location+Vector((.09,0,0)), (.154,.221), .78, i)
    scene.frame_set(scene.frame_current)
