"""側庭盆松。保留既有盆、松樹的兩個原點，與池畔共用松針、樹皮和青苔。"""

from math import cos, sin, tau
from random import Random

import bpy
from mathutils import Vector

from spring_shrubs import PINE, Pine, Z, radial
from study_desk import Mesh, finish


def planter(obj, moss):
    clay = finish('側庭盆景 ・ 孔雀青釉', '26605D', .32)
    lip = finish('側庭盆景 ・ 淡青積釉', '659993', .28)
    foot = finish('側庭盆景 ・ 深青圈足', '193B3A', .40)
    soil = finish('側庭盆景 ・ 赤玉土', '634A38', .98)
    stone = finish('側庭盆景 ・ 川砂石', 'A3947B', .85)
    pot = Mesh()
    # 圈足收在盆腹下，口沿外翻再向內折至土面。
    profile = (
        (.0015, .201, foot), (.026, .214, foot),
        (.031, .231, clay), (.049, .260, clay),
        (.103, .293, clay), (.203, .332, clay), (.211, .334, lip),
        (.234, .338, clay), (.243, .355, foot),
        (.250, .362, clay), (.269, .362, clay), (.278, .356, lip),
        (.280, .335, clay), (.274, .324, clay), (.249, .321, foot),
        (.266, .130, soil),
    )
    angles = [tau*i/32 for i in range(32)]
    pot.loft([(mat, [(r*cos(a), r*sin(a), z) for a in angles])
              for z,r,mat in profile], smooth=True)

    rnd = Random(821)
    def mound(mat, x, y, rx, ry, h, n):
        # 苔頂的紋理限於圖集左側，避開右側的草葉。
        z = .260 - .06*(x*x+y*y)**.5
        phase = rnd.uniform(0, tau)
        rows = []
        profile = ((.79,-.34), (1,.31), (.74,.79), (.38,1))
        for r,t in (profile if mat == moss else (profile[0], profile[1], profile[3])):
            ring = []
            for i in range(n):
                a = i*tau/n+phase
                size = r*(1+.11*sin(3*a+phase)+.054*cos(5*a))
                ring.append((x+rx*size*cos(a), y+ry*size*sin(a), z+h*(t+.12*sin(2*a)*r)))
            rows.append((mat, ring))
        start = len(pot.uv)
        faces = len(pot.faces)
        pot.loft(rows, smooth=mat == moss)
        if mat == moss:
            pot.uv[start:] = [(.375+.305*(pot.verts[j][0]-x)/rx, .5+.42*(pot.verts[j][1]-y)/ry)
                              for face in pot.faces[faces:] for j in face]

    for patch in ((-.135,.059,.158,.140,.057), (.087,.130,.153,.121,.060),
                  (.193,-.020,.101,.115,.043), (-.173,-.100,.111,.091,.039),
                  (-.061,-.174,.084,.068,.033), (.067,-.096,.076,.067,.036)):
        mound(moss, *patch, 10)
    for x,y,r in ((.169,-.150,.054), (.114,-.175,.031), (.153,-.198,.017),
                  (-.232,.109,.040), (-.226,.057,.023)):
        mound(stone, x,y,r,r*.75,r*.91, 6)
    for i in range(8):
        a = rnd.uniform(-2.1,-.36)
        r = rnd.uniform(.223,.284)
        w = rnd.uniform(.006,.015)
        mound(stone, r*cos(a),r*sin(a),w,w*.73,w*.84, 5)

    mesh = bpy.data.meshes.new(obj.name)
    mesh.from_pydata(pot.verts, [], pot.faces)
    for mat in pot.materials:
        mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index', pot.slots)
    mesh.polygons.foreach_set('use_smooth', pot.smooth)
    layer = mesh.uv_layers.new()
    layer.data.foreach_set('uv', [c for pair in pot.uv for c in pair])
    mesh.update()
    if mesh.validate():
        raise ValueError(obj.name)
    old = obj.data
    obj.data = mesh
    if not old.users:
        bpy.data.meshes.remove(old)
    mesh.name = obj.name


def pine(obj, bark):
    tree = Pine(809)
    trunk = list(map(Vector, (
        (0,0,-.04), (-.007,0,.026), (-.057,.013,.143), (-.135,.016,.228),
        (-.145,.017,.301), (-.097,.026,.360), (.065,.063,.442),
        (.117,.065,.532), (.102,.051,.602), (.001,.006,.700),
        (-.038,-.015,.771), (-.013,-.025,.836), (.075,-.018,.918),
    )))
    radii = (.092,.065,.054,.052,.047,.043,.037,.033,.030,.023,.020,.015,.008)
    # 切去每個折角，保留根頸與頂梢的高度。
    path, sizes = [trunk[0]], [radii[0]]
    for k in range(1, len(trunk)-1):
        for j in (k-1, k+1):
            path.append(trunk[k].lerp(trunk[j], .23))
            sizes.append(.77*radii[k]+.23*radii[j])
    tree.stem(path+[trunk[-1]], sizes+[radii[-1]], 10)
    for i in range(6):
        v = radial(i*tau/6+.23+.17*sin(i*5))
        root = v*.105+Z*.002
        tree.stem((trunk[1]+Z*.029, v*.060+Z*.024, root, v*(.177+.024*sin(i*4))-Z*.042),
                  (.033,.028,.018,.005), 6)
    # 主枝先平伸再上揚，次枝托住兩側松針。前方留空，讓曲幹和根盤透出。
    layers = (
        (4, (-.340,-.072,.375), .173,.172,.098),
        (5, (-.138,.280,.458), .195,.179,.094),
        (6, (.307,-.094,.521), .193,.166,.105),
        (7, (.154,.274,.624), .163,.143,.097),
        (8, (-.262,-.089,.680), .179,.148,.095),
        (10, (.223,-.127,.782), .157,.141,.081),
        (11, (.015,.014,.913), .210,.188,.100),
    )
    for k,coords,w,d,h in layers:
        tip = Vector(coords)
        root = trunk[k]
        side = Z.cross(tip-root).normalized()
        a = root.lerp(tip,.42)-Z*.038+side*.021
        b = root.lerp(tip,.80)-Z*.062
        tree.stem((root,a,b,tip),(.024,.019,.012,.006), 6)
        for sign in (1,-1):
            end = tip+side*(d*.61*sign)
            tree.stem((a,b.lerp(end,.47)-Z*.023,end),(.013,.008,.004),5)
        tree.pad(tip,w,d,h)
    # 對齊原樹梢高度，不縮放埋在土裡的根。
    factor = 1.038 / max(v.z for v in tree.verts)
    for v in tree.verts:
        if v.z > 0:
            v.z *= factor
    tree.replace(obj, bark)


def refine(scene):
    planter(scene.objects['1f_side_bonsai'], scene.objects['1f_inlet_moss_01'].active_material)
    pine(scene.objects['1f_side_bonsai_tree'], scene.objects[PINE].active_material)
    bpy.context.view_layer.update()
