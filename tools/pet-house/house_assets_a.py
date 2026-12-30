"""一樓室內與緣側。先依建屋時的幾何順序拆出可移動單件，再同步素材庫。"""

import bpy

from mathutils import Vector
from house_assets_b import inlay_spine_band, islands, piece


def split_parts(root, groups, specs, palette, *, pivots=None, peers=False):
    """各列為物件名稱、標題及幾何索引。每個幾何塊必須恰好分配一次。"""
    source = root.data
    names = [name for name, _, _ in specs]
    pivots = pivots or {}
    assigned = [i for _, _, indices in specs for i in indices]
    if (root.parent or root.children or root.modifiers or root.animation_data
            or not groups or any(not g for g in groups) or names[0] != root.name
            or len(set(names)) != len(names) or any(n in bpy.data.objects for n in names[1:])
            or any(not indices for _, _, indices in specs)
            or sorted(assigned) != list(range(len(groups)))
            or source.users != 1 or source.shape_keys or source.color_attributes):
        raise ValueError(f'{root.name} 非建屋器的原始合件，請核對來源')
    origin = root.location.copy()
    for name, label, indices in specs:
        faces = sorted((f for i in indices for f in groups[i]), key=lambda f: f.index)
        mesh, pivot = piece(source, name, faces, name == root.name, palette, origin=pivots.get(name))
        if name == root.name:
            root.data = mesh
            root['label'] = label
            root.location = origin + pivot
        else:
            obj = bpy.data.objects.new(name, mesh)
            root.users_collection[0].objects.link(obj)
            obj['id'], obj['label'] = name, label
            if peers:
                obj.location = origin + pivot
            else:
                obj.parent = root
                obj.location = pivot - Vector(pivots.get(root.name, (0, 0, 0)))
    bpy.data.meshes.remove(source)
    root.data.name = root.name
    bpy.context.view_layer.update()
    return names


def split_watermelon(scene, palette=None):
    """保留盤子原點。每片含一個封閉瓜體與 24 粒籽，切片原點在瓜皮底部。"""
    plate = scene.objects['1f_watermelon']
    groups = islands(plate.data)
    if [len(g) for g in groups] != [642] + ([700] + [24]*24)*2:
        raise ValueError('西瓜盤的盤面、瓜體或籽數已變動，請核對切片')
    return split_parts(plate, groups, [
        (plate.name, '西瓜盤 ・ 空瓷盤', [0]),
        (plate.name+'_slice_1', '西瓜切片 1 ・ 寬片', range(1, 26)),
        (plate.name+'_slice_2', '西瓜切片 2 ・ 窄片', range(26, 51)),
    ], palette)


def _split(scene, palette, code, specs, *, pivots=None, peers=False):
    root = scene.objects[code]
    return split_parts(root, islands(root.data),
                       [(code+suffix, title, indices) for suffix, title, indices in specs],
                       palette, pivots=pivots, peers=peers)


def _attach(scene, parent, child):
    owner, obj = scene.objects[parent], scene.objects[child]
    local = owner.matrix_world.inverted() @ obj.matrix_world
    obj.parent = owner
    obj.matrix_basis = local


def _mats(scene, palette, code, title, count):
    # 各疊按平面圖順序獨立，藺草與收邊一起拿起。第一張保留原區域左上角定位。
    return _split(scene, palette, code, [
        (f'_mat_{i+1:02}' if i else '', f'{title}榻榻米 {i+1:02}', [2*i, 2*i+1])
        for i in range(count)
    ], peers=True)


def split_a1(scene, palette=None, *, wall_face=.07):
    """緣側西瓜盤以外的茶室與廚房。在素材同步前執行。"""
    pieces = {}
    code = '1f_tea_cabinet'
    # 下櫃、層板、三支立柱保留一體。由下而上每排六件陶器，瓶口隨瓶身。
    shelf = list(range(14)) + [14, 15, 28, 29, 42, 43, 56, 57, 58]
    specs = [('', '茶室後牆木櫃', shelf)]
    for row in range(3):
        for col in range(6):
            start = 16 + row*14 + col*2
            specs.append((f'_jar_{row*6+col+1:02}', f'茶罐 ・ 第 {row+1} 層 {col+1}', [start, start+1]))
    pieces[code] = _split(scene, palette, code, specs)
    code = '1f_tokonoma'
    pieces[code] = _split(scene, palette, code, [
        ('', '床之間木台', [0]), ('_scroll', '日輪掛軸', [1, 2, 3]),
        ('_vase', '青瓷花器', [4, 5]), ('_flowers', '珊瑚色插花', range(6, 16)),
    ])
    _attach(scene, code+'_vase', code+'_flowers')
    code = '1f_tea_tatami'
    pieces[code] = _mats(scene, palette, code, '茶室', 10)
    code = '1f_fridge'
    # 現有冰箱是兩塊實心箱體，沒有獨立門片。只拆前方的三枚磁貼。
    pieces[code] = _split(scene, palette, code, [('', '白色雙層冰箱', range(4))] + [
        (f'_magnet_{i+1}', f'{tone}冰箱磁貼', [4+i]) for i, tone in enumerate(('靛藍', '赤陶', '青綠'))
    ])
    code = '1f_kitchen_counter'
    pieces[code] = _split(scene, palette, code, [
        ('', '流理台下櫃', range(14)), ('_worktop', '水槽開孔檯面', [14]),
        ('_sink', '不鏽鋼水槽與濾網', range(15, 26)), ('_faucet', '廚房水龍頭', [26]),
        ('_stove', '雙口瓦斯爐', range(27, 32)), ('_wall_unit', '廚房吊櫃', range(32, 46)),
    ], pivots={code+'_faucet': (-.61100006, .15633845, .98749995)})
    # 分件後再將櫃身與頂板的後緣推至牆面，保留櫃門、把手、倒角和原本的組合原點。
    unit = scene.objects[code+'_wall_unit']
    wall_y = -wall_face - unit.matrix_world.translation.y
    groups = islands(unit.data)
    for board in (groups[0], groups[-1]):
        vertices = [unit.data.vertices[i] for i in {i for f in board for i in f.vertices}]
        rear = max(v.co.y for v in vertices)
        middle = (rear + min(v.co.y for v in vertices)) / 2
        for v in vertices:
            if v.co.y > middle:
                v.co.y += wall_y - rear
    unit.data.update()
    bpy.context.view_layer.update()
    return pieces


def _kit(entries, key, title, members, category):
    name = key + '_set'
    root = next(e for e in entries if e['id'] == members[0])
    entries.append(dict(id=name, title=title, category='組合/'+category, room=root['room'],
                        members=members, active=members[0], file=f'組合/{category}/{name}.blend',
                        image=f'previews/{name}.png'))


def prepare_entries(entries):
    titles = {
        '1f_watermelon_set': '緣側西瓜盤與兩片西瓜',
        '1f_tea_cabinet_set': '茶室木櫃與十八件茶罐',
        '1f_tokonoma_set': '床之間木台、日輪掛軸與插花',
        '1f_tokonoma_vase_set': '青瓷花器與插花',
        '1f_fridge_set': '白色冰箱與三色磁貼',
        '1f_kitchen_counter_set': '流理台、水槽、龍頭、瓦斯爐與吊櫃',
        '1f_wind_chime_set': '玻璃風鈴與短冊',
    }
    keys = {e['id'] for e in entries}
    for entry in entries:
        if entry['id'] in titles:
            entry['title'] = titles[entry['id']]
    code = '1f_tea_tatami'
    if code+'_mat_02' in keys:
        _kit(entries, code, '茶室榻榻米十疊', [code]+[f'{code}_mat_{i:02}' for i in range(2, 11)], '起居與寢室')
    _more_entries(entries, keys)
    return entries


LANTERNS = '茶室與緣側 ・ 提燈'


def _lamp(scene, owner, position):
    lights = [o for o in scene.objects if o.type == 'LIGHT' and not o.parent
              and (o.matrix_world.translation - Vector(position)).length < .00001]
    if len(lights) != 1:
        raise ValueError(f'{owner} 的配套燈光位置不唯一')
    _attach(scene, owner, lights[0].name)


def split_a2(scene, palette=None):
    bpy.context.view_layer.update()
    result = {}
    code = '1f_shoe_rack'
    specs = [('', '玄關木製鞋櫃', [0, 1, 2, 3, 4, 5, 22, 39])]
    for pair in range(12):
        for i, side in enumerate(('左', '右')):
            start = 6 + 17*(pair//4) + 4*(pair%4) + i*2
            specs.append((f'_pair_{pair+1:02}_{"lr"[i]}', f'玄關拖鞋 {pair+1:02} ・ {side}腳', [start, start+1]))
    result[code] = _split(scene, palette, code, specs)

    code = '1f_vinyl_shelf'
    # 封套與凸條先成對拆出，再將飾條嵌回封脊。唱盤、唱臂可各自轉動，轉軸落在唱片中心與唱臂支座。
    specs = [('', '雙層黑膠唱片櫃', [0, 1, 2, 3, 4, 51, 52, 103])]
    for row, (start, count) in enumerate([(5, 23), (53, 25)], 1):
        for i in range(count):
            p = start + 2*i
            specs.append((f'_sleeve_{row}_{i+1:02}', f'唱片封套 ・ 第 {row} 層 {i+1:02}', [p, p+1]))
    specs += [('_player', '黑膠唱機底座', [104]), ('_record', '黑膠唱片與中心標', [105, 106]),
              ('_arm', '唱機拾音臂', [107]), ('_art', '音樂室山景畫', range(108, 123))]
    result[code] = _split(scene, palette, code, specs, pivots={
        code+'_arm': (.319, .218, 1.244), code+'_record': (-.109, 0, 1.179)})
    for name in result[code]:
        if name.startswith(code+'_sleeve_'):
            inlay_spine_band(scene.objects[name], depth_axis=1)
    for suffix in ('_record', '_arm'):
        _attach(scene, code+'_player', code+suffix)

    code = '1f_towel_rack'
    # 毛巾架直接生成可獨立拿取的毛巾。
    result[code] = [code] + sorted(child.name for child in scene.objects[code].children)
    code = '1f_music_tatami'
    result[code] = _mats(scene, palette, code, '音樂室', 6)
    for side, label in zip(('l', 'r'), ('左', '右')):
        code = '1f_faucet_'+side
        result[code] = _split(scene, palette, code, [
            ('', label+'側洗面盆', [3, *range(7, 13)]), ('_mirror', label+'側洗沐鏡與背板', [0, 1]),
            ('_lamp', label+'側鏡燈', [2, 5, 6]), ('_tap', label+'側洗沐龍頭', [4])],
            # 一體彎管沿用舊龍頭的定位點，替換素材時保留原有的相對位置。
            pivots={code+'_mirror': (0, .17, .73), code+'_lamp': (0, .08, 1.838),
                    code+'_tap': (0, .076711655, .61)})
    code = '1f_noren'
    width = scene.objects[code]['w']
    result[code] = _split(scene, palette, code, [
        ('', '玄關暖簾桿', [2]), ('_left', '靛藍暖簾左幅', [0, *range(3, 19)]),
        ('_right', '靛藍暖簾右幅', [1, *range(19, 35)])],
        pivots={code:(0, 0, 2.32), code+'_left':(-width*.247, 0, 2.265), code+'_right':(width*.247, 0, 2.265)})
    code = '1f_basket_clothes'
    stack = scene.objects[code]
    basket = stack.parent
    stack.parent = None
    result[code] = _split(scene, palette, code, [
        ('', '衣籃內底層織物', [0]), ('_fold_1', '藍灰摺衣', [1]), ('_fold_2', '藍色摺衣', [2])])
    stack.parent = basket
    # Blender 的物件隱藏不會沿父子階層傳遞，保留一個整疊切換入口。
    basket['empty_basket'] = False
    basket.id_properties_ui('empty_basket').update(description='勾選顯示空衣籃，取消勾選可放回整疊衣物')
    basket.update_tag()
    for name in result[code]:
        for path in ('hide_viewport', 'hide_render'):
            driver = scene.objects[name].driver_add(path).driver
            var = driver.variables.new()
            var.type = 'SINGLE_PROP'
            var.name = 'empty'
            var.targets[0].id = basket
            var.targets[0].data_path = '["empty_basket"]'
            driver.expression = 'empty'
    code = '1f_buffer_fridge_signs'
    signs = scene.objects[code]
    body = signs.parent
    signs.parent = None
    signs['id'] = code
    result[code] = _split(scene, palette, code, [
        ('', '牛乳燈箱面板', [0]), ('_vent', '冷藏櫃散熱柵', [1]),
        *((f'_label_{i+1}', f'冷藏櫃層架牌 {i+1}', [i+2]) for i in range(3))], peers=True)
    # 這些貼片原來都在櫃身的局部座標下。
    for name in result[code]:
        scene.objects[name].parent = body
    for child in body.children:
        if 'take_out' in child and child.data.users > 1:
            child.data = child.data.copy()
            child.data.name = child.name
    for lamp, dz in [('1f_music_lamp', 1.425), ('1f_genkan_lantern', 3-1.008-.27*1.36)]:
        _lamp(scene, lamp, scene.objects[lamp].location + Vector((0, 0, dz)))
    bpy.context.view_layer.update()
    return result


def split_a3(scene, palette=None):
    """五盞提燈各自以吊桿上端為轉軸。保留第一盞的原始識別字。"""
    bpy.context.view_layer.update()
    root = scene.objects[LANTERNS]
    groups = islands(root.data)
    if [len(g) for g in groups] != ([22, 288] + [9]*198 + [22, 22])*5:
        raise ValueError('茶室提燈排布已更動')
    root['id'] = LANTERNS
    specs, pivots, positions = [], {}, {}
    for i in range(5):
        name = f'1f_engawa_lantern_{i+1}' if i else LANTERNS
        start = i*202
        specs.append((name, f'茶室與緣側提燈 {i+1}', range(start, start+202)))
        body = groups[start+1]
        base = min((root.data.vertices[v].co for f in body for v in f.vertices), key=lambda p:p.z)
        center = Vector((base.x, base.y, base.z+.229*1.21))
        positions[name] = root.matrix_world @ (center - Vector((0, 0, .229*1.36)))
        pivots[name] = center + Vector((0, 0, .767))
    names = split_parts(root, groups, specs, palette, peers=True, pivots=pivots)
    for name in names:
        _lamp(scene, name, positions[name])
    bpy.context.view_layer.update()
    return {LANTERNS:names}


def _more_entries(entries, keys):
    if '1f_shoe_rack_pair_01_l' in keys:
        code = '1f_music_tatami'
        _kit(entries, code, '音樂室榻榻米六疊', [code]+[f'{code}_mat_{i:02}' for i in range(2, 7)], '起居與寢室')
        for i in range(1, 13):
            pair = f'1f_shoe_rack_pair_{i:02}'
            _kit(entries, pair, f'玄關拖鞋一雙 {i:02}', [pair+'_l', pair+'_r'], '玄關與洗浴')
        for row, count in [(1, 23), (2, 25)]:
            _kit(entries, f'1f_vinyl_shelf_row_{row}', f'黑膠唱片第 {row} 層整排',
                 [f'1f_vinyl_shelf_sleeve_{row}_{i+1:02}' for i in range(count)], '書房與娛樂')
        titles = {'1f_shoe_rack_set':'鞋櫃與十二雙拖鞋', '1f_music_lamp':'音樂室落地燈',
                  '1f_towel_rack_set':'更衣室毛巾架與三條毛巾', '1f_noren_set':'靛藍暖簾與掛桿',
                  '1f_vinyl_shelf_set':'音樂室唱片櫃、唱機、唱片與掛畫', '1f_vinyl_shelf_player_set':'唱機、唱片與拾音臂',
                  '1f_faucet_l_set':'左側洗沐台與鏡燈', '1f_faucet_r_set':'右側洗沐台與鏡燈',
                  '1f_basket_clothes_set':'籃內整疊衣物', '1f_buffer_fridge_signs':'牛乳燈箱面板'}
        for e in entries:
            if e['id'] in titles:
                e['title'] = titles[e['id']]
    if '1f_engawa_lantern_2' in keys:
        names = [LANTERNS]+[f'1f_engawa_lantern_{i}' for i in range(2, 6)]
        _kit(entries, '1f_engawa_lanterns', '茶室與緣側五盞提燈', names, '家具與器物')
    for e in entries:
        if e['id'] in ('1f_buffer_fridge_set', '1f_genkan_lantern', '1f_music_lamp',
                       '1f_engawa_lanterns_set', LANTERNS) or e['id'].startswith('1f_engawa_lantern_'):
            lights = [o.name for n in e['members'] for o in bpy.context.scene.objects[n].children if o.type=='LIGHT']
            if lights and (e['id'] != '1f_buffer_fridge_set' or '1f_buffer_fridge_signs_vent' in keys):
                e['lights'] = lights
