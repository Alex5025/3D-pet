"""湯前牛奶冰箱。招牌、層架牌、瓶身與散熱孔共用一張內嵌貼圖。"""

from math import cos, radians, sin, tau

import bpy
import numpy as np

# 從最上層往下排列。瓶身由淺至深的色階保留玻璃底部的厚度。
DRINKS = (
    ('milk', '牛奶', '牛乳', (32, 93, 158), (255, 246, 213)),
    ('coffee_milk', '咖啡牛奶', 'コーヒー牛乳', (118, 55, 33), (198, 135, 79)),
    ('juice', '果汁', '果汁', (210, 70, 17), (255, 159, 25)),
)
LEVELS = (1.176, .842, .508)
BENCH_HEIGHT = .424
LIFT = .028
WIDTH, HEIGHT = 960, 672

# 以格線繪製短招牌，讓不同平台的 Blender 都能重建相同字樣。
GLYPHS = {
    '牛': [[(23, 8), (16, 30), (6, 41)], [(18, 26), (86, 26)],
          [(4, 56), (96, 56)], [(51, 4), (51, 96)]],
    '乳': [[(48, 5), (9, 12)], [(8, 24), (13, 34)], [(27, 21), (30, 31)],
          [(50, 20), (42, 33)], [(8, 45), (48, 45), (30, 60), (30, 92), (19, 92)],
          [(5, 71), (54, 64)], [(66, 7), (66, 85), (69, 91), (90, 91), (95, 74)]],
    'コ': [[(11, 17), (85, 17), (85, 87)], [(11, 80), (85, 80)]],
    'ー': [[(9, 50), (91, 50)]],
    'ヒ': [[(18, 9), (18, 78), (27, 87), (89, 87)], [(20, 46), (83, 25)]],
    '果': [[(15, 8), (85, 8), (85, 45), (15, 45), (15, 8)], [(15, 26), (85, 26)],
          [(50, 8), (50, 96)], [(4, 61), (96, 61)], [(45, 61), (30, 77), (6, 90)],
          [(55, 61), (70, 77), (94, 90)]],
    '汁': [[(9, 9), (24, 19)], [(5, 37), (20, 47)], [(10, 91), (27, 64)],
          [(34, 44), (96, 44)], [(65, 5), (65, 95)]],
}


def artwork():
    ivory, navy, red = (255, 249, 225), (26, 75, 119), (197, 66, 42)
    pixels = np.empty((HEIGHT, WIDTH, 3), dtype=np.float32)
    pixels[:] = ivory

    def stroke(points, width, color):
        for (x, y), (u, v) in zip(points, points[1:]):
            section = np.s_[max(0, int(min(y,v)-width)):int(max(y,v)+width+1),
                            max(0, int(min(x,u)-width)):int(max(x,u)+width+1)]
            yy, xx = np.mgrid[section]
            dx, dy = u-x, v-y
            t = np.clip(((xx-x)*dx + (yy-y)*dy) / (dx*dx + dy*dy), 0, 1)
            pixels[section][(xx-x-t*dx)**2 + (yy-y-t*dy)**2 <= (width/2)**2] = color

    def label(text, cx, cy, size, color):
        x = cx - (len(text)-1)*size*.59
        for ch in text:
            for path in GLYPHS[ch]:
                stroke([(x+size*(u-50)/100, cy+size*(v-50)/100) for u,v in path],
                       size*.104, color)
            x += size*1.18

    # 乳白燈箱、靛藍雙線和紅色溫泉印記。
    pixels[8:14, :768] = pixels[158:164, :768] = navy
    for x in (25, 631):
        for y in (74, 90):
            pixels[y:y+5, x:x+112] = navy
    stroke([(226+56*cos(t), 103+23*sin(t)) for t in np.linspace(-.5, 3.64, 32)], 10, red)
    for x in (204, 226, 248):
        stroke([(x+5*sin(t*tau), 43+t*46) for t in np.linspace(0, 1, 13)], 9, red)
    label('牛乳', 427, 86, 109, navy)
    for i, (_, _, text, color, milk) in enumerate(DRINKS):
        offset = 320*i
        pixels[180:244, offset:offset+320] = color
        label(text, offset+160, 212, 40, ivory)
        # 以瓶身展開圖的正中央對著櫃門，接縫藏在背後。
        strip = pixels[256:512, offset:offset+320]
        y, x = np.mgrid[:256, :320]
        strip[:] = milk
        strip[10:22] = (195, 209, 209)
        strip[10:22, ::4] = (106, 128, 137)
        strip[:10] = color
        strip[22:37] = (202, 221, 219)
        strip[24:28] = ivory
        strip[83:166] = color
        strip[88:91] = strip[158:161] = ivory
        strip[242:] = (179, 204, 201)
        strip[242:246] = ivory
        u, v = x-160, y-125
        r = np.hypot(u, v)
        strip[r < 30] = ivory
        if i == 0:
            strip[((u*u+(v-7)**2 < 13**2) & (v >= 2)) |
                  ((abs(u) < (v+23)*.49) & (v < 4))] = color
        elif i == 1:
            strip[((u+.55*v)**2/13**2 + v*v/19**2 < 1) &
                  (abs(u+.55*v + 3*np.sin(v*.24)) > 1.8)] = color
        else:
            strip[(r < 20) & (r > 16)] = color
            strip[(r < 15) & (abs(np.sin(3*np.arctan2(v, u))) > .18)] = (255, 147, 17)
            strip[((u-12+.8*(v+18))**2 + 5*(v+18)**2 < 69)] = (59, 125, 69)
        strip[:] *= (1-.14*(y/256)**2+.12*np.exp(-((x-114)/5)**2))[..., None]

    # 散熱柵只佔兩個三角面。
    pixels[524:664, :768] = (183, 196, 193)
    for i in range(64):
        x = 32+11*i
        pixels[545:643, x:x+6] = (43, 63, 69)
        pixels[545:643, x+6:x+8] = (232, 235, 225)
    img = bpy.data.images.new('1f_buffer_fridge_print', width=WIDTH, height=HEIGHT, alpha=False)
    rgba = np.ones((HEIGHT, WIDTH, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(pixels[::-1]/255, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    m = bpy.data.materials.new('湯上牛乳 ・ 瓶標與燈箱')
    if not m.node_tree:
        m.use_nodes = True
    tree = m.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.location = (-400, 250)
    tex.image = img
    tree.nodes.active = tex
    inputs = tree.nodes.get('Principled BSDF').inputs
    tree.links.new(tex.outputs['Color'], inputs['Base Color'])
    tree.links.new(tex.outputs['Color'], inputs['Emission Color'])
    inputs['Emission Strength'].default_value = .43
    inputs['Roughness'].default_value = .34
    return m


def bottle_mesh(index, print_mat):
    """圓肩玻璃瓶與金屬瓶蓋共用一個截面，每種飲料只建立一次網格。"""
    n = 12
    profile = [(.047, 0), (.054, .006), (.056, .016), (.056, .117),
               (.054, .144), (.037, .198), (.035, .213), (.040, .217),
               (.040, .231), (.035, .236)]
    verts = [(r*sin(t), -r*cos(t), z) for r, z in profile
             for t in (tau*(i/n-.5) for i in range(n))]
    faces = []
    uv = []

    def coord(i, z):
        return ((320*index+4+312*i/n)/WIDTH, 1-(256+252-248*z/.236)/HEIGHT)

    for j, (_, z) in enumerate(profile[:-1]):
        top = profile[j+1][1]
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            faces.append((a, b, b+n, a+n))
            uv.extend((coord(i, z), coord(i+1, z), coord(i+1, top), coord(i, top)))
    faces.extend((tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))))
    for z in (0, .236):
        uv.extend([coord(6, z)]*n)
    mesh = bpy.data.meshes.new('1f_'+DRINKS[index][0]+'_bottle')
    mesh.from_pydata(verts, [], faces)
    # 「材質」色彩模式只會使用顯示色，瓶身與瓶蓋仍需區分三種口味。
    for suffix, rgb in zip(('瓶身', '瓶蓋'), (DRINKS[index][4], DRINKS[index][3])):
        mat = print_mat.copy()
        mat.name = DRINKS[index][1] + '・' + suffix
        mat.diffuse_color = tuple(((v/255+.055)/1.055)**2.4 for v in rgb) + (1,)
        mesh.materials.append(mat)
    layer = mesh.uv_layers.new(name='UVMap')
    for loop, pair in zip(layer.data, uv):
        loop.uv = pair
    for poly in mesh.polygons:
        poly.use_smooth = n <= poly.index < 6*n
        poly.material_index = int(6*n <= poly.index < 9*n or poly.index == len(faces)-1)
    mesh.update()
    return mesh


def drive(curve, expression, variables):
    driver = curve.driver
    for name, obj, prop in variables:
        var = driver.variables.new()
        var.name = name
        var.type = 'SINGLE_PROP'
        var.targets[0].id = obj
        var.targets[0].data_path = f'["{prop}"]'
    driver.expression = expression


def bench_y(body, bench, row):
    # 上層放在長凳遠端。不同層沿不同高度前進，落下時不會撞到先取出的瓶子。
    return -bench['z']-.16-(len(LEVELS)-1-row)*.19-body.location.y


def stock(body, door, print_mat, bench):
    body['door_angle'] = 0.
    body.id_properties_ui('door_angle').update(min=0., max=90., description='冰箱門開啟角度（度）')
    controls = [('manual', body, 'door_angle')]
    moving = []
    for i, (name, label, *_) in enumerate(DRINKS):
        mesh = bottle_mesh(i, print_mat)
        for j in range(5):
            bottle = bpy.data.objects.new(f'1f_{name}_{j+1}', mesh)
            body.users_collection[0].objects.link(bottle)
            bottle.parent = body
            bottle.location = ((j-2)*.132, -.096, LEVELS[i])
            bottle['id'], bottle['label'], bottle['kind'] = bottle.name, label, name
            travel = bench_y(body, bench, i)-bottle.location.y
            drop = LEVELS[i]+LIFT-BENCH_HEIGHT
            bottle['take_out'] = 0.
            bottle.id_properties_ui('take_out').update(min=0., max=1.,
                description='從冷藏櫃取到長凳，調回 0 即可放回原位')
            params = [('t', bottle, 'take_out')]
            drive(bottle.driver_add('delta_location', 1),
                  f'{travel:.6f}*smoothstep(.26,.75,t)', params)
            drive(bottle.driver_add('delta_location', 2),
                  f'{LIFT}*smoothstep(.19,.26,t)-{drop:.6f}*smoothstep(.75,1,t)', params)
            v = f'v{len(moving)}'
            controls.append((v, bottle, 'take_out'))
            moving.append(f'{v}*(1-{v})')
    # 任一瓶正在穿越門框就維持開門。手動開門角度可在瓶子取出後保留。
    progress = 'max(' + ','.join(moving) + ')'
    drive(door.driver_add('rotation_euler', 2),
          f'-radians(max(manual,min(90,625*{progress})))', controls)


def export_actions(body, door, bench):
    """GLB 以獨立動作控制門和每一瓶，動畫停用時保留原始位置。"""
    def stash(obj, name):
        anim = obj.animation_data
        action = anim.action
        action.name = name
        anim.action = None
        track = anim.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        track.mute = True

    door.driver_remove('rotation_euler', 2)
    for frame, angle in ((1, 0), (13, -90)):
        door.rotation_euler.z = radians(angle)
        door.keyframe_insert('rotation_euler', index=2, frame=frame)
    stash(door, body.name+'_open')
    door.rotation_euler.z = 0
    print_mat = bpy.data.objects[body.name+'_signs'].data.materials[0]
    for i, (name, *_) in enumerate(DRINKS):
        for j in range(5):
            bottle = bpy.data.objects[f'1f_{name}_{j+1}']
            # 同口味各瓶已有獨立網格，依序套用原瓶標圖集。
            bottle.data.materials.clear()
            bottle.data.materials.append(print_mat)
            bottle.driver_remove('delta_location', 1)
            bottle.driver_remove('delta_location', 2)
            bottle.delta_location = (0, 0, 0)
            start = bottle.location.copy()
            end = bench_y(body, bench, i)
            for frame, y, z in ((1, start.y, start.z), (5, start.y, start.z+LIFT),
                                (29, end, start.z+LIFT), (40, end, BENCH_HEIGHT)):
                bottle.location = (start.x, y, z)
                bottle.keyframe_insert('location', frame=frame)
            stash(bottle, bottle.name+'_take')
            bottle.location = start


def signage(body, print_mat, front):
    """獨立 UV 貼片共用瓶身圖，與櫃身一起移動。"""
    panels = [(.736, .16, 1.614, front, (4, 4, 764, 168)),
              (.662, .115, .169, front, (4, 528, 764, 660))]
    for i, level in enumerate(LEVELS):
        panels.append((.238, .047, level-.027, front-.058, (320*i+6, 182, 320*i+314, 242)))
    verts, uv, faces = [], [], []
    for width, height, z, depth, (l, t, r, b) in panels:
        faces.append(tuple(range(len(verts), len(verts)+4)))
        for dx, dz, u, v in ((-1,-1,l,b), (1,-1,r,b), (1,1,r,t), (-1,1,l,t)):
            verts.append((dx*width/2, -depth, z+dz*height/2))
            uv.append((u/WIDTH, 1-v/HEIGHT))
    mesh = bpy.data.meshes.new('1f_buffer_fridge_signs')
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(print_mat)
    layer = mesh.uv_layers.new(name='UVMap')
    for loop, pair in zip(layer.data, uv):
        loop.uv = pair
    mesh.update()
    signs = bpy.data.objects.new(mesh.name, mesh)
    body.users_collection[0].objects.link(signs)
    signs.parent = body
    signs['label'] = '牛乳燈箱、層架牌與散熱柵'
