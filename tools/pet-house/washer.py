"""洗衣機的透明門及兩張內嵌圖。貼片與面板共用同一組動畫，無須建立滾筒內構。"""

from math import cos, sin, tau

import bpy
import numpy as np

from water_surfaces import wash_window


def paint_panel(pixels, running):
    """旋鈕刻度、啟動鍵和七段顯示器都直接印在面板上。"""
    y, x = np.mgrid[:120, :640]
    pixels[:] = np.array([206, 214, 210]) + (y[..., None] - 60) * .18

    def rect(cx, cy, w, h, color, r=0):
        a = np.maximum(abs(x - cx) - w/2 + r, 0)
        b = np.maximum(abs(y - cy) - h/2 + r, 0)
        pixels[a*a + b*b <= r*r] = color

    slate = (55, 79, 86)
    mint = (118, 255, 228)
    for i in range(11):
        t = tau * (i - 1) / 16
        rect(165 + 49*cos(t), 60 + 49*sin(t), 5, 5, slate, 2)
    # 左側洗劑盒的嵌入式拉手，以及右側啟動／暫停鍵。
    rect(58, 64, 81, 59, (155, 172, 172), 6)
    rect(58, 65, 78, 56, (213, 221, 216), 5)
    rect(58, 45, 46, 6, slate, 3)
    rect(586, 60, 52, 52, (37, 159, 153) if running else slate, 26)
    if running:
        for u in (580, 592):
            rect(u, 60, 6, 20, mint, 2)
    else:
        pixels[(x >= 580) & (abs(y-60) < .62 * (598-x))] = (226, 233, 228)
    rect(394, 60, 280, 86, (138, 154, 156), 12)
    rect(394, 60, 274, 80, (18, 34, 45), 10)
    if not running:
        rect(509, 60, 6, 6, (252, 174, 98), 3)
        return
    for i, segments in enumerate(('abcdef', 'abcdg', 'abcdefg')):
        u = (383, 435, 474)[i]
        for letter, (dx, dy) in zip('abcdefg', ((0, 22), (13, 11), (13, -11),
                                                (0, -22), (-13, -11), (-13, 11), (0, 0))):
            if letter in segments:
                rect(u+dx, 60+dy, 23 if not dx else 5, 5 if not dx else 18, mint, 2)
    for v in (51, 69):
        rect(409, v, 5, 5, mint, 2)
    wave = 3*np.sin((x-282)*tau/28)
    for v in (65, 77):
        pixels[(x > 282) & (x < 338) & (abs(y-v-wave) < 2)] = mint
    rect(310, 42, 60, 7, (40, 100, 108), 3)
    rect(509, 60, 7, 7, mint, 3)


def drum(pixels, running):
    """同心圓、沖孔及衣料只佔貼圖像素。使用自下往上的 UV 座標。"""
    y, x = (np.mgrid[:640, :640] - 319.5) / 312
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    if running:
        # 散開的衣褶與兩道毛巾滾邊隨布料轉動。
        winding = a + 1.55*r + .2*np.sin(4*a + 3*r) + .18*np.cos(7*y+5*x)
        cloth = np.array([(83, 160, 192), (250, 177, 114), (242, 234, 202),
                          (63, 129, 163), (106, 206, 193)])
        phase = winding*5/tau
        f = phase % 1
        shade = (.67 + .33*np.sin(f*2.7) + .12*np.sin(10*f+r*5)) * (1 - .4*r**5)
        section = np.floor(phase).astype(int) % 5
        pixels[:] = cloth[section] * shade[..., None]
        seam = r + .11*np.sin(5*a+.4) + .07*np.cos(x*14)
        stripes = (abs(seam-.72) < .018) | (abs(seam-.62) < .033)
        pixels[(section == 0) & stripes] = (209, 240, 234)
        pixels[(section == 2) & stripes] = (180, 133, 91)
        pixels[(f < .032) & (r > .25)] *= .76
        pixels[(f > .74) & (f < .79) & (r > .29)] *= 1.18
        pixels[:] *= np.minimum(.48 + 2.3*r, 1)[..., None]
        for u, v, radius in ((.4, .57, .042), (.31, .65, .018), (-.56, .22, .075),
                             (-.47, .32, .026), (-.36, -.68, .045), (.71, -.29, .04)):
            pixels[abs(np.hypot(x-u, y-v)-radius) < .008] = (196, 249, 248)
        return

    # 靜止時的深色橡膠圈、沖孔內壁及三條導流筋。
    sheen = 18*np.cos(2*a+.8) + 8*np.sin(5*a)
    pixels[:] = (32, 47, 59)
    for radius, color, shine in ((.96, (63, 84, 93), .5), (.918, (22, 36, 47), .25),
                                 (.85, (94, 123, 139), 1), (.802, (45, 70, 88), .8),
                                 (.56, (109, 145, 156), 1), (.535, (69, 99, 117), .65)):
        mask = r < radius
        pixels[mask] = color + shine*sheen[mask, None]
    for i, count in enumerate((8, 14, 20, 27, 34, 44, 50, 56)):
        radius = (.118, .21, .302, .395, .487, .603, .68, .756)[i]
        sep = tau / count
        d = np.hypot(r-radius, radius*((a + (i % 2)*.061 + sep/2) % sep - sep/2))
        pixels[d < .023] = (121, 155, 165)
        pixels[d < .018] = (23, 44, 60)
    rib = abs((a+.25+tau/6) % (tau/3) - tau/6)
    pixels[(rib < .115) & (r > .49) & (r < .81)] = (44, 62, 76)
    pixels[(rib < .076) & (r > .525) & (r < .81)] = (147, 174, 178)
    pixels[r < .063] = (37, 62, 78)
    pixels[:] *= np.clip(.93-.27*y-.15*r, .5, 1.13)[..., None]


def sheet(running):
    # 每張圖同時容納圓窗及面板。運轉圖另留一條水面，隨洗衣物翻滾而起伏。
    name = '1f_washer_' + ('wash' if running else 'idle')
    height = 1040 if running else 784
    rgba = np.ones((height, 640, 4), dtype=np.float32)
    rgb = rgba[:, :, :3]
    drum(rgb[:640], running)
    paint_panel(rgb[648:768], running)
    if running:
        water = rgb[784:]
        y, x = np.mgrid[:256, :640]
        wash_window(water)
        rng = np.random.default_rng(42)
        for u, v, r in rng.integers((17, 65, 3), (623, 232, 18), (34, 3)):
            dist = np.hypot(x-u, y-v)
            water[abs(dist-r) < 1.6] = (169, 236, 242)
            water[np.hypot(x-u+r*.34, y-v-r*.38) < r*.22] = (242, 255, 255)
        rgb[772:780] = (145, 255, 231)
    rgb[:] = np.clip(rgb / 255, 0, 1)
    img = bpy.data.images.new(name, width=640, height=height, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    m = bpy.data.materials.new(name)
    if not m.node_tree:
        m.use_nodes = True
    tree = m.node_tree
    texture = tree.nodes.new('ShaderNodeTexImage')
    texture.location = (-380, 260)
    texture.image = img
    bsdf = tree.nodes.get('Principled BSDF').inputs
    tree.links.new(texture.outputs['Color'], bsdf['Base Color'])
    bsdf['Roughness'].default_value = .43
    if running:
        tree.links.new(texture.outputs['Color'], bsdf['Emission Color'])
        bsdf['Emission Strength'].default_value = .38
    return m


def child(body, suffix, label, verts, faces, materials, indices):
    name = body.name + '_' + suffix
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for m in materials:
        mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index', indices)
    mesh.update()
    if mesh.validate():
        raise ValueError(name)
    ob = bpy.data.objects.new(name, mesh)
    body.users_collection[0].objects.link(ob)
    ob.parent = body
    ob['id'], ob['label'], ob['kind'] = name, label, suffix
    return ob


def door_mesh(body, front, steel, rubber, glass):
    # 左側鉸鏈為原點。門框是中空的一圈，透視窗只需一個面。
    n = 28
    profile = [(.217, .012), (.293, .012), (.308, .024), (.308, .051),
               (.287, .068), (.251, .068), (.217, .048)]
    angles = [tau*i/n for i in range(n)]
    verts = [(.318 + r*cos(t), .044-depth, r*sin(t)) for r, depth in profile for t in angles]
    faces, indices = [], []
    for j, mat in enumerate((1, 1, 0, 0, 0, 1, 1)):
        a, b = j*n, ((j+1) % len(profile))*n
        for i in range(n):
            k = (i+1) % n
            faces.append((a+i, a+k, b+k, b+i))
            # 右側把手以窄深色凹槽表現。
            indices.append(1 if j == 3 and i in (0, 1, n-2, n-1) else mat)
    faces.append(tuple(range(len(verts), len(verts)+n)))
    verts.extend((.318 + .217*cos(t), -.003, .217*sin(t)) for t in angles)
    indices.append(2)
    door = child(body, 'door', '洗衣機透明門', verts, faces, [steel, rubber, glass], indices)
    door.location = (-.318, -front-.044, .445)
    return door


def inlay_mesh(body, front):
    mats = [sheet(False), sheet(True)]
    verts, faces, indices, uv = [], [], [], []
    center = .445
    angle = [tau*i/28 for i in range(28)]

    def patch(layer, depth, points):
        start = len(verts)
        for x, z, u, v in points:
            verts.append((x, -depth, z))
            uv.append((u/640, v/(1040 if layer else 784)))
        faces.append(tuple(range(start, len(verts))))
        indices.append(layer)
        return range(start, len(verts))

    def panel(layer, depth):
        patch(layer, depth, [(.375*i, .917+.067*j, 320+316*i, 708+56*j)
                             for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))])

    def circle(layer, depth, radius):
        return patch(layer, depth, [(radius*cos(t), center+radius*sin(t),
                                     320+312*cos(t), 320+312*sin(t)) for t in angle])

    circle(0, .002, .276)
    panel(0, .026)
    # 待機時運轉圖收在面板內，切換時只把同一張圖移到最前面。
    rotor = circle(1, -.004, .24)
    panel(1, .02)
    lamp = patch(1, .021, [(-.036+.009*i, .896+.003*j, 18+6*i, 776+2*j)
                            for i, j in ((-1,-1), (1,-1), (1,1), (-1,1))])
    # 水面獨立於旋轉中心，沿下半圈裁切，避免跟著衣物倒轉。
    water = len(verts)
    for i in range(13):
        t = i / 12
        x = -.23*cos(t*tau/2)
        z = center-.047+.013*sin(t*tau*1.5)
        verts.extend([(x, .002, center-.051-.179*sin(t*tau/2)), (x, .002, z)])
        u = (320+x*1350)/640
        uv.extend([(u, 786/1040), (u, 1038/1040)])
        if i:
            a = len(verts)-4
            faces.append((a, a+2, a+3, a+1))
            indices.append(1)

    plate = child(body, 'inlay', '洗衣機裝飾片與顯示面板', verts, faces, mats, indices)
    plate.location.y = -front
    mesh = plate.data
    layer = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]

    # 利用三個形狀鍵同時控制切圖、圓盤旋轉、水波與指示燈。
    plate.shape_key_add(name='Basis')
    show, turn, wave = [plate.shape_key_add(name=key, from_mix=False)
                        for key in ('Running', 'Turn', 'Wave')]
    wave.slider_min = -1
    for i in range(rotor.start, len(verts)):
        show.data[i].co.y -= .009
    for i in rotor:
        x, y, z = verts[i]
        turn.data[i].co = (-x, y, 2*center-z)
        wave.data[i].co = (x-z+center, y, z+x)
    for i in lamp:
        turn.data[i].co.x += .048
    for i in range(water+1, len(verts), 2):
        x = verts[i][0]
        wave.data[i].co.z += .019*sin(x*17)*(1-(x/.23)**2)
    return plate


def controls(body, door, plate):
    """Blender 檔只需調整機身的兩個屬性。用簡單運算式，免執行外部腳本。"""
    body['door_angle'] = 0.0
    body.id_properties_ui('door_angle').update(min=0., max=95., description='左側鉸鏈開門角度（度）')
    body['running'] = False
    body.id_properties_ui('running').update(description='關門後顯示運轉畫面，播放時間軸即可看動態')

    def drive(curve, expression, names):
        driver = curve.driver
        for name in names:
            v = driver.variables.new()
            v.name = name
            v.type = 'SINGLE_PROP'
            v.targets[0].id = body
            v.targets[0].data_path = f'["{name}"]'
        driver.expression = expression

    drive(door.driver_add('rotation_euler', 2), '-radians(door_angle)', ['door_angle'])
    phase = f'((frame-1)*{tau/60})'
    for key, fn in zip(plate.data.shape_keys.key_blocks[1:],
                       ('1', f'(1-cos({phase}))/2', f'sin({phase})')):
        drive(key.driver_add('value'), fn+' if running and door_angle == 0 else 0',
              ['running', 'door_angle'])


def export_actions(door, plate):
    """另為 GLB 烘焙標準旋轉與權重動畫，動作未播放時維持關門待機。"""
    keys = plate.data.shape_keys
    door.driver_remove('rotation_euler', 2)
    for key in keys.key_blocks[1:]:
        key.driver_remove('value')
    for frame in range(1, 62):
        phase = (frame-1)*tau/60
        for key, value in zip(keys.key_blocks[1:], (1., (1-cos(phase))/2, sin(phase))):
            key.value = value
            key.keyframe_insert('value', frame=frame)
    for frame in (1, 19):
        door.rotation_euler.z = 0 if frame == 1 else -95*tau/360
        door.keyframe_insert('rotation_euler', index=2, frame=frame)
    for data, name in ((door, '1f_washer_open'), (keys, '1f_washer_run')):
        anim = data.animation_data
        action = anim.action
        action.name = name
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        track.mute = True
    door.rotation_euler.z = 0
    for key in keys.key_blocks[1:]:
        key.value = 0
