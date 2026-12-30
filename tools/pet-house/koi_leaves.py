"""錦鯉池睡蓮浮葉。葉緣為實際輪廓，葉脈、斑色與露珠共用一張封裝貼圖。"""

from math import cos, radians, sin, tau

import bpy
from mathutils import Vector
import numpy as np

from study_desk import finish


# 相對池面原點的毫米座標、長半徑、寬長比、缺口朝向、半開角及貼圖格。
PADS = (
    (1128, 565,  99, .93, -15, 15, 1),
    ( 982, 452,  83, .96,  72,  8, 0),
    (1023, 799,  66, .90, 241,  9, 2),
    ( 719, 461, 105, .91, 145,  9, 3),
    ( 817, 583,  54, .94,  24, 18, 2),
    ( 844, 833,  77, .88, 296, 11, 1),
    ( 690, 714, 117, .95, 205, 14, 0),
    ( 961, 650,  88, .92, 278, 12, 3),
)
NAMES = tuple(f'1f_koi_bank_leaf_{i+1}' for i in range(len(PADS)))
SECTORS = 15


def _dew(rgb, x, y, cx, cy, radius):
    # 露珠的透光、暗邊和小反光直接畫在葉面，不需要額外球體。
    dx, dy = (x-cx)/radius, (y-cy)/radius
    r = np.hypot(dx, dy)
    shadow = np.exp(-2*((dx-.22)**2+(dy+.35)**2))
    rgb *= 1-.42*shadow[:, :, None]
    light = np.exp(-5*((dx-.24)**2+(dy+.51)**2))
    shine = np.exp(-14*((dx+.37)**2+(dy-.4)**2))
    rim = np.exp(-90*(r-.88)**2)*np.maximum(0, dy)
    bead = rgb*(1-.33*r[:, :, None]) + (light+.25*rim)[:, :, None]*[119, 157, 107]
    bead += shine[:, :, None]*[245, 240, 225]
    rgb += (bead-rgb)*np.clip((1-r)*radius*116, 0, 1)[:, :, None]


def _blade(index, shade, sun, drops):
    rng = np.random.default_rng(807+index)
    y, x = (np.mgrid[:256, :256]+.5-128)/117
    r, a = np.hypot(x, y), np.arctan2(y, x)
    # 每一扇的主脈向兩側分岔。細脈在抵達外緣前逐漸淡出。
    phase = a*(13+index)/tau + .133*np.sin(a*4+index) + .36*r*np.cos(3*a+index)
    rib = (phase+.5) % 1-.5
    distance = abs(rib)*r
    thickness = .022-.014*np.minimum(1, r)
    # 左右支脈錯開，越靠近葉柄越細。
    sector = np.floor(phase+.5) % (13+index)
    jitter = .42*np.sin(2.45*sector+index) + .13*np.cos(5*a+15*r)
    fork = (r*(7+.65*np.sin(3*a)) - abs(rib)*1.15 + jitter + .5) % 1-.5
    branch = np.exp(-(fork/.064)**2)*np.maximum(0, np.sin(abs(rib)*tau))**.82
    branch *= np.clip((r-.10)*3.7, 0, 1)
    # 葉綠素濃淡、脈側陰影、波紋狀外緣與細斑。
    vein = np.exp(-(distance/thickness)**2)
    relief = np.exp(-((rib*r+.021)/.023)**2)
    mottled = np.sin(18*x+7*y)*np.cos(17*y-9*x) + .5*np.sin(31*y+15*x)
    tone = .255 + .29*r + .17*y - .11*x + .093*np.cos(tau*rib)
    tone += .062*mottled + .026*np.sin(57*r+9*a)*np.cos(23*y)
    tone += .38*np.exp(-30*r*r) - .24*relief
    rgb = shade + np.clip(tone, 0, 1)[:, :, None]*(np.array(sun)-shade)
    network = (vein*.48+branch*.23)*np.clip((1-r)*3.6, 0, 1)
    rgb += network[:, :, None]*[105, 90, 43]
    rim = .57*np.exp(-((r-.983)/.015)**2) + .19*np.exp(-((r-.94)/.05)**2)
    rgb += rim[:, :, None]*[100, 77, 26]
    for _ in range(27):
        angle, rad = rng.uniform(0, tau), rng.uniform(.67, .94)
        spot = ((x-rad*cos(angle))**2+(y-rad*sin(angle))**2)/rng.uniform(.005,.025)**2
        rgb += np.exp(-spot)[:, :, None]*[18, -24, -13]
    for drop in drops:
        _dew(rgb, x, y, *drop)
    return rgb


def _material():
    mat = finish('睡蓮 ・ 葉脈與朝露', '6B9944', .50)
    pixels = np.ones((512, 512, 4), dtype=np.float32)
    for i, (shade, sun, drops) in enumerate((
            ([21, 84, 57], [138, 188, 73], [(-.24, .30, .089), (-.41, .36, .033), (.39, -.48, .051)]),
            ([38, 91, 39], [179, 202, 74], [(.18, .57, .063), (.04, .53, .029)]),
            ([70, 105, 41], [203, 214, 84], []),
            ([19, 82, 57], [105, 177, 99], [(-.52, -.26, .064)]))):
        row, col = 256*(i//2), 256*(i%2)
        pixels[row:row+256, col:col+256, :3] = (_blade(i, shade, sun, drops)/255).clip(0, 1)
    image = bpy.data.images.new(mat.name, width=512, height=512, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.filepath_raw = '//koi-lily-pads.png'
    image.pack()
    tree = mat.node_tree
    texture = tree.nodes.new('ShaderNodeTexImage')
    texture.image = image
    texture.location = (-420, 250)
    tree.nodes.active = texture
    tree.links.new(texture.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
    return mat


def _leaf(obj, mat, index, radius, aspect, heading, opening, tile):
    # 從葉柄連接點向外鋪兩圈。缺口不封面，兩側能各自彎曲，正反面共用一層。
    verts, coords, pressed, faces = [], [], [], []
    hub = .13

    def point(r, angle):
        x, y = r*cos(angle), r*sin(angle)
        ripple = sin(5*angle+index)+.55*cos(8*angle-index)
        width = 1+.022*ripple+.022*sin(3*angle+index)
        reach = width*((1-(hub*sin(angle))**2)**.5 - hub*cos(angle))
        u, v = hub+x*reach, y*reach*aspect
        z = 1.2 + r*r*(3.3+1.3*ripple) + .56*r*cos(3*angle)
        a = radians(heading)
        co = Vector((radius*(u*cos(a)-v*sin(a)), radius*(u*sin(a)+v*cos(a)), z))*.001
        verts.append(co)
        # 保持平面輪廓和 UV 不變，受壓處向下沉，外緣保留浮力。
        pressed.append(co + Vector((0, 0, -.006*(1-.83*r*r)*(1+.36*y))))
        coords.append(((256*(tile%2)+128+117*x)/512, (256*(tile//2)+128+117*y)/512))

    point(0, 0)
    gap = radians(opening)
    for j in range(SECTORS+1):
        point(.51, gap*.65+(tau-gap*1.30)*j/SECTORS)
    outer = len(verts)
    for j in range(2*SECTORS+1):
        angle = gap+(tau-2*gap)*j/(2*SECTORS)
        point(.86 if j in (0, 2*SECTORS) else 1, angle)
    for j in range(SECTORS):
        a, b = 1+j, outer+2*j
        faces.extend(((0, a, a+1), (a, b, b+1), (a, b+1, a+1), (a+1, b+1, b+2)))

    old = obj.data
    mesh = bpy.data.meshes.new(obj.name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        uv.uv[loop.index].vector = coords[loop.vertex_index]
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.update()
    obj.data = mesh
    if not old.users:
        bpy.data.meshes.remove(old)
    mesh.name = obj.name
    obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name='Press', from_mix=False)
    key.value = 0.
    for vertex, position in zip(key.data, pressed, strict=True):
        vertex.co = position


def refine(scene):
    mat = _material()
    origin = scene.objects['1f_koi_pond'].location
    for i, (name, spec) in enumerate(zip(NAMES, PADS, strict=True)):
        x, y, *shape = spec
        obj = scene.objects[name]
        obj.location = origin+Vector((x, -y, 0))*.001
        _leaf(obj, mat, i, *shape)
