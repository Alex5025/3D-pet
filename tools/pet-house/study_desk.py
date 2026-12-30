"""書房寫字桌檯燈以公尺繪製。圓窗矮桌的筆電與拿鐵從毫米轉為公尺。"""

from math import cos, pi, sin, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

import laptop_display


def finish(name, color, rough=.38, metal=0., art=None, glow=0.):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    mat.diffuse_color = (*(((c/255+.055)/1.055)**2.4 for c in bytes.fromhex(color)), 1)
    mat.roughness, mat.metallic = rough, metal
    tree = mat.node_tree
    shader = tree.nodes['Principled BSDF'].inputs
    shader['Base Color'].default_value = mat.diffuse_color
    shader['Metallic'].default_value = metal
    shader['Roughness'].default_value = rough
    if art:
        path = art if isinstance(art, Path) else Path(__file__).with_name('study') / (art+'.png')
        image = bpy.data.images.load(str(path))
        image.name = name
        image.pack()
        image.filepath = '//' + path.name
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.location = (-410, 260)
        tex.image = image
        tree.nodes.active = tex
        tree.links.new(tex.outputs['Color'], shader['Base Color'])
        if glow:
            tree.links.new(tex.outputs['Color'], shader['Emission Color'])
            shader['Emission Strength'].default_value = glow
    return mat


def rectangle(x, y, width, depth, radius, steps=4):
    """逆時針沿圓角走一圈。不同高度的輪廓使用同一頂點順序。"""
    return [(x+sx*(width/2-radius)+radius*cos(t), y+sy*(depth/2-radius)+radius*sin(t))
            for i, (sx, sy) in enumerate(((1,1), (-1,1), (-1,-1), (1,-1)))
            for j in range(steps+1) for t in ((i+j/steps)*pi/2,)]


class Mesh:
    def __init__(self):
        self.verts, self.faces, self.uv = [], [], []
        self.materials, self.slots, self.smooth = {}, [], []

    def face(self, indices, mat, smooth=False, uv=None):
        self.faces.append(indices)
        self.slots.append(self.materials.setdefault(mat, len(self.materials)))
        self.smooth.append(smooth)
        self.uv.extend(uv or [(0, 0)]*len(indices))

    def loft(self, rows, *, smooth=False, cap=None, mapping=None, wrap=None):
        """依序連接截面。杯身從外壁經杯唇折回內底，接縫處使用不同的 UV。"""
        n = len(rows[0][1])
        start = len(self.verts)
        self.face(tuple(reversed(range(start, start+n))), rows[0][0])
        for k, (mat, points) in enumerate(rows):
            assert len(points) == n
            self.verts.extend(points)
            if k:
                offset = start+(k-1)*n
                for i in range(n):
                    a, b = offset+i, offset+(i+1)%n
                    uv = None
                    if wrap and mat == wrap[0]:
                        u, v = i/n, (i+1)/n
                        low, high = (wrap[1](self.verts[j][2]) for j in (a, a+n))
                        uv = [(u,low), (v,low), (v,high), (u,high)]
                    self.face((a,b,b+n,a+n), mat, smooth, uv)
        self.face(tuple(range(len(self.verts)-n,len(self.verts))), cap or mat,
                  uv=[mapping(p) for p in points] if mapping else None)

    def block(self, mat, x, y, w, d, radius, z, h, bevel=0, *, steps=4, cap=None,
              uv=None, transform=None):
        levels = [(z,0), (z+h,0)]
        if bevel:
            levels = [(z,0), (z+h-bevel,0), (z+h,bevel)]
        rows = [(mat, [(a,b,t) for a,b in rectangle(x,y,w-2*r,d-2*r,radius-r,steps)])
                for t,r in levels]
        if transform:
            rows = [(m,[transform(*p) for p in row]) for m,row in rows]
        self.loft(rows, cap=cap, mapping=uv)

    def object(self, col, name, title, pos, parent=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([Vector(p)*.001 for p in self.verts], [], self.faces)
        for m in self.materials:
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index', self.slots)
        mesh.polygons.foreach_set('use_smooth', self.smooth)
        uv = mesh.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', [c for point in self.uv for c in point])
        mesh.update()
        if mesh.validate():
            raise ValueError(name)
        ob = bpy.data.objects.new(name, mesh)
        col.objects.link(ob)
        ob.parent = parent
        ob.location = pos
        ob['id'], ob['label'] = name, title
        return ob


def keyboard(mesh, alloy, shadow):
    keys = finish('筆電 ・ 墨藍鍵帽', '26303E', .43)
    print_mat = finish('筆電 ・ 鍵面印字', '35404E', .45, art='legends')
    orange = finish('筆電 ・ 朱紅跳脫鍵', 'CF5B35', .43)
    grille = finish('筆電 ・ 揚聲器微孔', '89979E', .5, .34, 'grille')
    mesh.block(shadow, 0,54,578,226,9,23.8,1.4,.4)
    for x in (-309,309):
        mesh.block(alloy,x,54,24,208,3,23.9,.25,cap=grille,
                   uv=lambda p: ((p[0]-x)/24+.5, (p[1]-54)/208+.5))

    # 鍵距 38 × 37。由同一張圖集取得所有鍵面及兩枚半高方向鍵。
    def key(x, y, w, h=1):
        cx, cy = (x+w/2-7.5)*38, 54+(3-y-h/2)*37
        edge = orange if x==y==0 else keys
        mesh.block(edge,cx,cy,38*w-4.3,37*h-4.3,4.2,25,6.1,1.65,
                   steps=2, cap=print_mat,
                   uv=lambda p: (p[0]/570+.5, (p[1]-54)/222+.5))

    for row, widths in enumerate((
            [1.5]+[1]*12+[1.5], [1]*13+[2], [1.5]+[1]*12+[1.5],
            [1.75]+[1]*11+[2.25], [2.25]+[1]*10+[2.75],
            [1,1,1,1.25,5.5,1.25,1,1])):
        left = 0
        for unit in widths:
            key(left, row, unit)
            left += unit
    key(13,5,1,.5)
    key(13,5.5,1,.5)
    key(14,5,1)


def laptop(col, pos):
    alloy = finish('筆電 ・ 霧銀鋁殼', 'BCC7CF', .34, .62)
    graphite = finish('筆電 ・ 石墨轉軸', '495563', .34, .53)
    glint = finish('筆電 ・ 切削亮邊', 'E4EBEC', .23, .73)
    shadow = finish('筆電 ・ 深色接縫', '151D29', .5)
    bezel = finish('筆電 ・ 玻璃黑邊', '101722', .22)
    glass = finish('筆電 ・ 鏡頭鍍膜', '3D80A2', .14, .32)
    pad = finish('筆電 ・ 觸控玻璃', 'A8B6C1', .42, .35)
    lake = finish('筆電 ・ 夕照湖畔', '45888E', .36, art='evening-lake', glow=.52)
    atlas = finish('筆電 ・ 螢幕動圖', '293A57', .4, art='screen-atlas', glow=.55)
    mesh = Mesh()
    # 底殼、分模線、掌托與觸控板的磨邊。
    mesh.loft([(m,[(x,y,z) for x,y in rectangle(0,0,w,d,r,6)]) for z,w,d,r,m in (
        (2,662,426,17,alloy), (5,674,438,20,alloy), (8,680,444,22,alloy),
        (10,680,444,22,alloy), (10.6,679,443,22,graphite), (11.5,680,444,22,shadow),
        (22.4,680,444,22,alloy), (24,676.8,440.8,20.4,glint))], cap=alloy)
    for x in (-285,285):
        for y in (-178,178):
            mesh.block(graphite,x,y,40,24,11,0,2.3,.65)
    mesh.block(graphite,0,-137,248,132,11,23.8,.72,.28)
    mesh.block(pad,0,-137,244,128,9,24.4,.53,.29)
    mesh.block(graphite,0,17,119,8,3.5,221.9,.38,
               transform=lambda x,z,t: (x,-t,z))
    keyboard(mesh, alloy, shadow)

    # 轉軸與插孔。轉換後截面法向沿機身 X 軸。
    def side(sign):
        return lambda a,b,t: (t*sign, a*sign,b)
    for s in (-1,1):
        for y in (78,116):
            mesh.block(shadow,s*y,16.8,23,8.4,4.1,339.8,.52,transform=side(s))
            mesh.block(graphite,s*y,16.8,15,2.2,1,340.2,.39,transform=side(s))
        mesh.block(graphite,s*157,16.8,9.6,9.6,4.77,339.8,.52,transform=side(s))
        mesh.block(shadow,s*157,16.8,7,7,3.48,340.2,.49,transform=side(s))
        for x in (173,278):
            mesh.block(graphite,s*x,206,15,21,4,23,17,1.5)
            mesh.block(alloy,s*206,41,23,23,11.48,x-8,16,steps=5,transform=side(s))
    body = mesh.object(col, '2f_laptop', '霧銀筆電', pos)

    # 上蓋原點設於左右軸心連線，闔蓋時面板與最高鍵帽保留間隙。
    mesh = Mesh()
    for s in (-1,1):
        for x,w,m in ((181.4,4,glint),(185.4,80.2,graphite),(265.6,4,glint)):
            mesh.block(m,0,0,23,23,11.48,x,w,steps=5,transform=side(s))
        mesh.block(graphite,s*225.5,12,79,10,2,-5,10,1)
    def panel(mat, w, d, r, z, h, b=0):
        mesh.block(mat,0,220,w,d,r,z,h,b,steps=6)
    panel(alloy,672,415,17,-7,11,1.8)
    panel(shadow,668,411,15,3.9,2.2,.9)
    panel(bezel,665,408,11,6,1.2,.6)
    for x,r,m in ((0,3.85,graphite),(0,2.6,shadow),(-.6,1.4,glass),(11,1.1,graphite),(-11,1.1,graphite)):
        mesh.block(m,x,419.5,2*r,2*r,r*.99,7.15,.66-.1*r)
    # 機背的日出與雙峰，從窗外看也與桌布呼應。
    mesh.block(glint,13,229,28,28,13.99,-7.35,.5,steps=7)
    for x,y,w,h in ((-10,196,29,31),(22,196,18,19)):
        mesh.loft([(graphite, [(x-w,y,t),(x+w,y,t),(x,y+h,t)]) for t in (-7.4,-6.9)])
    lid = mesh.object(col, '2f_laptop_lid', '筆電上蓋與轉軸', laptop_display.PIVOT, parent=body)
    plate = laptop_display.display(Mesh(), lid, lake, atlas)
    laptop_display.controls(body, lid, plate)
    return body


def handle(mesh, mat):
    # 握把中心線使用兩段三次曲線。兩端略扁且增厚，埋進釉面但不穿過杯子內壁。
    rows = []
    for seg, controls in enumerate((
            ((78,122), (115,142), (135,124), (135,99)),
            ((135,99), (135,70), (102,51), (73,44)))):
        a,b,c,d = map(Vector, controls)
        for i in range(seg, 13):
            t = i/12
            u = 1-t
            x, z = a*u**3 + b*3*u*u*t + c*3*u*t*t + d*t**3
            dx, dz = ((b-a)*u*u + (c-b)*2*u*t + (d-c)*t*t).normalized()
            flare = abs(seg+t-1)**6
            row = []
            for j in range(12):
                f = tau*j/12
                r = (10+4*flare)*sin(f)
                along = x - dz*r
                if (seg+t) in (0,2):
                    along = x
                across = (12+3*flare)*cos(f)
                row.append((along*cos(.23)+across*sin(.23), across*cos(.23)-along*sin(.23), z+dx*r))
            rows.append((mat, row))
    mesh.loft(rows, smooth=True)


def cup(col, pos):
    clay = finish('馬克杯 ・ 粗陶足圈', 'C58651', .7)
    celadon = finish('馬克杯 ・ 松石青釉', '236567', .22)
    honey = finish('馬克杯 ・ 蜂蜜金線', 'D89945', .27, .28)
    ivory = finish('馬克杯 ・ 乳白釉', 'FFF1D8', .24)
    cat = finish('馬克杯 ・ 午睡橘貓', 'FFF1D8', .26, art='sleepy-tabby')
    foam = finish('拿鐵 ・ 葉心奶泡', 'BF6F36', .24, art='rosetta')
    espresso = finish('拿鐵 ・ 咖啡油脂', '803914', .22)

    def ring(radius, height):
        return [(radius*cos(t),radius*sin(t),height)
                for i in range(48) for t in (pi/2+tau*i/48+.06,)]

    mug = Mesh()
    profile = (
        (47,5,ivory),(51,4,ivory),(52,.9,clay),(54,0,clay),(59,0,clay),(61,1,clay),
        (62,5,celadon),(69,9,celadon),(74,16,celadon),(77,26,celadon),(78,35,celadon),
        (78.2,37,honey),(78.5,40,ivory),(81,70,cat),(83,123,cat),(84,149,cat),
        (84.5,155,ivory),(84.8,158,celadon),(83.8,161,celadon),(81.5,162,celadon),
        (79,161.6,celadon),(77.4,160,celadon),(76.8,157,ivory),(76,149,ivory),
        (75,125,ivory),(73,69,ivory),(70,39,ivory),(67,28,ivory),(62,21,ivory),
        (55,17,ivory),(44,16,ivory))
    mug.loft([(m,ring(r,z)) for r,z,m in profile], smooth=True, wrap=(cat,lambda z:(z-40)/109))
    handle(mug, ivory)
    body = mug.object(col, '2f_study_mug', '橘貓青釉馬克杯', pos)

    # 液面為獨立子件，沿杯壁略微上升。隱藏後可直接看到空杯與內底。
    drink = Mesh()
    drink.loft([(espresso,ring(r,z)) for r,z in ((74,122),(75,131),(74.2,132),(72,130.6))],
               smooth=True, cap=foam, mapping=lambda p: (.5+p[0]/146, .5+p[1]/146))
    drink.object(col, '2f_study_coffee', '葉心拉花拿鐵', (0,0,0), parent=body)
    return body


def add_lamp_base(lamp, brass):
    """從寫字桌燈桿的底面延伸栗木圓座，保持燈罩和配套光源的世界座標。"""
    top = max(v.co.z for v in lamp.parent.data.vertices) - lamp.location.z
    mesh = lamp.data
    trim = len(mesh.materials)
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bottom = min(bm.faces, key=lambda f: f.calc_center_median().z)
        if bottom.normal.z > -.999 or len(bottom.verts) != 20:
            raise ValueError('寫字桌檯燈的燈桿底面已改變')
        mesh.materials.append(brass)
        wood = bottom.material_index
        ring = list(bottom.verts)
        rays = [v.co.xy.normalized() for v in ring]
        bm.faces.remove(bottom)
        for v in ring:
            v.co.z = top + .062
        # 由軸套沿圓弧向外展開，外緣嵌入一條 3 毫米的真鍮細線。
        for radius, height, mat in (
            (.029, .061, trim), (.031, .052, trim), (.041, .042, wood),
            (.093, .034, wood), (.109, .029, wood), (.115, .023, wood),
            (.115, .018, wood), (.115, .015, trim), (.115, .009, wood),
            (.108, .004, wood), (.102, 0, wood),
        ):
            lower = [bm.verts.new((r.x*radius, r.y*radius, top+height)) for r in rays]
            for i, v in enumerate(ring):
                face = bm.faces.new((ring[i-1], v, lower[i], lower[i-1]))
                face.material_index = mat
                face.smooth = True
            ring = lower
        bm.faces.new(ring).material_index = wood
        bm.normal_update()
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.update()


def _shade_glow(teal):
    """燈罩透出的暖光沿高度漸淡，上下收邊保留原布色。"""
    import numpy as np

    mat = teal.copy()
    mat.name = '寫字桌檯燈 ・ 青綠透光布'
    # 薄布在燈芯高度最亮，暖色只加在透光的部分。
    y, x = np.mgrid[0:128, 0:128]
    t = (y+.5)/128
    glow = (.23 + .77*np.exp(-((t-.38)/.50)**2)) * np.sin(pi*t)**.24
    weave = 1 + .034*np.cos(pi*x) + .025*np.sin(tau*y/3.2)
    pixels = np.ones((128,128,4), dtype=np.float32)
    pixels[:,:,:3] = ((glow*weave)**.48)[:,:,None] * (.82, .95, .79)
    image = bpy.data.images.new('寫字桌檯燈 ・ 透光漸層', width=128, height=128, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.filepath_raw = '//desk-shade.png'
    image.pack()
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.location = (-410,-230)
    shader = nodes['Principled BSDF'].inputs
    mat.node_tree.links.new(tex.outputs['Color'], shader['Emission Color'])
    shader['Emission Strength'].default_value = .195
    nodes.active = nodes['Principled BSDF']
    return mat


def lamp_power(lamp, brass, groove):
    """底座滑鈕、燈罩與原來的點光源共用同一盞燈的 power。"""
    from screen_atlas import drive

    mesh = lamp.data
    glow = _shade_glow(mesh.materials['teal'])
    # 滑鈕朝向木椅，順著底座的弧面傾斜。輪廓以毫米繪製。
    switch = Mesh()
    switch.block(brass, 0, 71, 55, 21, 8, 40, 8, 1.5, steps=2)
    switch.block(groove, 0, 71, 49, 15, 6, 46, 3, .6, steps=2)
    start = len(switch.verts)
    switch.block(brass, -14, 71, 16, 13, 4, 48, 6, 1.5, steps=2)
    slots = {}
    for material in (brass, groove, glow):
        if material.name not in mesh.materials:
            mesh.materials.append(material)
        slots[material] = mesh.materials.find(material.name)
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        uv = bm.loops.layers.uv.verify()
        buttons = [bm.verts.new((x*.001, y*.001, (z-.15*(y-71))*.001)) for x,y,z in switch.verts]
        materials = list(switch.materials)
        for indices, slot in zip(switch.faces, switch.slots):
            face = bm.faces.new([buttons[i] for i in indices])
            face.material_index = slots[materials[slot]]
        # 直接取燈罩外壁的頂點，讓透光層貼合原來的二十個斜面。
        shade = mesh.materials.find('teal')
        panels = [f for f in bm.faces if f.material_index == shade and len(f.verts) == 4]
        # 罩面留出窄包邊，內側折回原罩內，避免邊緣漏空。
        sheet = {}
        for panel in panels:
            for v in panel.verts:
                if v not in sheet:
                    low = v.co.z < .48
                    z = v.co.z + (.004 if low else -.004)
                    ray = v.co.xy.normalized()
                    radius = v.co.xy.length + (-.0014 if low else .0014)
                    sheet[v] = [bm.verts.new((ray.x*r, ray.y*r, z))
                                for r in (radius+.001, radius-.001)]
            outer = bm.faces.new([sheet[v][0] for v in panel.verts])
            outer.material_index = slots[glow]
            for i, loop in enumerate(outer.loops):
                loop[uv].uv = (float(i in (1,2)), .004 if loop.vert.co.z < .48 else .996)
            inner = bm.faces.new([sheet[v][1] for v in reversed(list(panel.verts))])
            inner.material_index = shade
            for edge in panel.loops:
                a, b = edge.vert, edge.link_loop_next.vert
                if abs(a.co.z-b.co.z) < .0001:
                    rim = bm.faces.new((sheet[b][0], sheet[a][0], sheet[a][1], sheet[b][1]))
                    rim.material_index = shade
        bm.verts.index_update()
        lit = [v.index for pair in sheet.values() for v in pair]
        knob = [v.index for v in buttons[start:]]
        bm.normal_update()
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.update()
    lamp['power'] = True
    lamp.id_properties_ui('power').update(description='寫字桌檯燈電源，連動底座滑鈕、燈罩透光與桌面暖光')
    lamp.shape_key_add(name='Basis')
    off = lamp.shape_key_add(name='off', from_mix=False)
    for i in lit:
        off.data[i].co = (0, 0, .46)
    for i in knob:
        off.data[i].co.x += .028
    drive(lamp, off.driver_add('value'), 'not power', 'power')
    light, = [o for o in lamp.children if o.type == 'LIGHT']
    light.data.shadow_soft_size = .12
    drive(lamp, light.data.driver_add('energy'), '9 if power else 0', 'power')
    bpy.context.view_layer.update()


def export_lamp_action(lamp):
    """GLB 沿用箱庭燈具的熄燈動作，倒放即可亮燈。"""
    from screen_atlas import store_action

    keys = lamp.data.shape_keys
    off = keys.key_blocks['off']
    off.driver_remove('value')
    for frame, value in ((1,0), (4,1), (10,1)):
        off.value = value
        off.keyframe_insert('value', frame=frame)
    store_action(keys, lamp.name+'_off')
    off.value = 0


def build(col, x, y, top):
    laptop(col, (x-.034, -y-.006, top))
    cup(col, (x+.466, -y-.047, top))
