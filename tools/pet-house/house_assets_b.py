"""二樓及戶外的拆件。保留建屋器的原始造型與隨機序列，先拆件再同步。"""

from math import exp, sin

import bpy
from mathutils import Vector


DESK = '2f_side_desk'
# 順序沿用 upstairs 的桌、椅、稿紙、三本書、桌燈。數字是各自的獨立封閉幾何數。
DESK_PARTS = (
    ('', '書房寫字桌', 5),
    ('_chair', '書房木椅', 6),
    ('_paper', '寫字桌稿紙', 1),
    ('_book_1', '寫字桌藏書 1 靛藍', 1),
    ('_book_2', '寫字桌藏書 2 赤陶', 1),
    ('_book_3', '寫字桌藏書 3 青綠', 1),
    ('_lamp', '寫字桌青綠檯燈', 2),
)


def islands(mesh):
    """依頂點首次出現順序分組，保留每面的順序、法線方向及材質。"""
    parent = list(range(len(mesh.vertices)))

    def find(i):
        while i != parent[i]:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for edge in mesh.edges:
        a, b = edge.vertices
        parent[find(a)] = find(b)
    groups = {find(i): [] for i in range(len(parent))}
    for face in mesh.polygons:
        groups[find(face.vertices[0])].append(face)
    return list(groups.values())


def local_material(material, offset, name, palette):
    """原木紋採物件座標。移動原點後補回偏移量，讓紋理在成組及單件中一致。"""
    if offset.length == 0 or not material.node_tree:
        return material
    if not any(n.type == 'TEX_COORD' and n.outputs['Object'].is_linked
               for n in material.node_tree.nodes):
        return material
    result = material.copy()
    result.name = material.name + ' · ' + name
    tree = result.node_tree
    for node in list(tree.nodes):
        if node.type != 'TEX_COORD':
            continue
        coord = node.outputs['Object']
        if not coord.is_linked:
            continue
        add = tree.nodes.new('ShaderNodeVectorMath')
        add.operation = 'ADD'
        add.location = node.location
        node.location.x -= 200
        add.inputs[1].default_value = offset
        for link in list(coord.links):
            tree.links.new(add.outputs[0], link.to_socket)
        tree.links.new(coord, add.inputs[0])
    if palette is not None:
        palette[result.name] = result
    return result


def piece(source, name, faces, keep_origin, palette, *, origin=None):
    indices = sorted({i for f in faces for i in f.vertices})
    remap = {idx: i for i, idx in enumerate(indices)}
    points = [source.vertices[i].co.copy() for i in indices]
    pivot = Vector()
    if origin is not None:
        pivot = Vector(origin)
    elif not keep_origin:
        lo, hi = (Vector([fn(axis) for axis in zip(*points)]) for fn in (min, max))
        pivot = (lo + hi) / 2
        pivot.z = lo.z
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([p - pivot for p in points], [],
                     [[remap[i] for i in f.vertices] for f in faces])
    slots = sorted({f.material_index for f in faces})
    for i in slots:
        mesh.materials.append(local_material(source.materials[i], pivot, name, palette))
    mesh.polygons.foreach_set('material_index', [slots.index(f.material_index) for f in faces])
    mesh.polygons.foreach_set('use_smooth', [f.use_smooth for f in faces])
    for layer in source.uv_layers:
        uv = mesh.uv_layers.new(name=layer.name)
        uv.data.foreach_set('uv', [v for f in faces for i in f.loop_indices for v in layer.data[i].uv])
    mesh.update()
    if mesh.validate():
        raise ValueError(f'拆件後的網格無效 {name}')
    return mesh, pivot


def split_side_desk(scene, palette=None):
    """由建屋器在同步前呼叫。保留桌子的平面圖欄位與原點，其餘零件以底面為原點。"""
    root = scene.objects[DESK]
    source = root.data
    groups = islands(source)
    names = [DESK + suffix for suffix, _, _ in DESK_PARTS]
    if (len(groups) != sum(n for _, _, n in DESK_PARTS)
            or [len(g) for g in groups] != [26] * 15 + [22, 22]
            or len(source.vertices) != 560 or source.users != 1
            or source.uv_layers or source.color_attributes or source.shape_keys
            or any(name in bpy.data.objects for name in names[1:])):
        raise ValueError('側桌非原建屋器的合件或已拆件，請比對來源')
    bpy.context.view_layer.update()
    target = root.matrix_world @ Vector((-.567, -.165, 1.153))
    lamps = [o for o in scene.objects if o.type == 'LIGHT' and not o.parent
             and (o.matrix_world.translation - target).length < .00001]
    if len(lamps) != 1:
        raise ValueError('側桌光源定位不唯一')
    start = 0
    for name, (_, label, count) in zip(names, DESK_PARTS):
        faces = [f for group in groups[start:start + count] for f in group]
        mesh, pivot = piece(source, name, faces, name == DESK, palette)
        start += count
        if name == DESK:
            root.data = mesh
            root['label'] = label
        else:
            ob = bpy.data.objects.new(name, mesh)
            root.users_collection[0].objects.link(ob)
            ob['id'], ob['label'] = name, label
            ob.parent, ob.location = root, pivot
    bpy.data.meshes.remove(source)
    root.data.name = DESK
    light = lamps[0]
    lamp = scene.objects[DESK + '_lamp']
    bpy.context.view_layer.update()
    local = lamp.matrix_world.inverted() @ light.matrix_world
    light.parent = lamp
    light.matrix_basis = local
    bpy.context.view_layer.update()
    return names


def prepare_entries(entries):
    """於建庫 plan() 回傳前呼叫。保留原分類，將輔助光源及可同步的網格分開列帳。"""
    by_id = {e['id']: e for e in entries}
    if DESK + '_lamp' in by_id:
        kit = by_id[DESK + '_set']
        kit['title'] = '書房寫字桌椅、稿紙、藏書與檯燈'
        kit['category'] = '組合/家具與器物'
        kit['file'] = f"{kit['category']}/{kit['id']}.blend"
        kit['members'] = [DESK + suffix for suffix, _, _ in DESK_PARTS]
        lamp = bpy.context.scene.objects[DESK + '_lamp']
        kit['lights'] = [o.name for o in lamp.children if o.type == 'LIGHT']
        if len(kit['lights']) != 1:
            raise ValueError('側桌組合應有一盞配套光源')
    _regional_entries(entries, by_id)
    return entries


def attach_lights(entry, source, collection):
    """於 create() 的成員檢查後、存檔前呼叫。光源沿用原始資料和相對變換。"""
    names = entry.get('lights', [])
    if not names:
        return
    with bpy.data.libraries.load(str(source), link=False) as (_, dest):
        dest.objects = names[:]
    for light in dest.objects:
        if not light or light.type != 'LIGHT' or not light.parent:
            raise ValueError(f"組合缺少配套光源 {entry['id']}")
        # 附加光源時 Blender 也讀入其父件。改接同一組合中的網格，釋放重複資料。
        parent = collection.objects.get(light.parent['id'])
        if not parent:
            raise ValueError(f'配套光源無法對應 {light.name}')
        if light.data.animation_data:
            for driver in light.data.animation_data.drivers:
                for variable in driver.driver.variables:
                    for target in variable.targets:
                        if target.id == light.parent:
                            target.id = parent
                        elif target.id:
                            raise ValueError(f'光源有其他連動物件 {light.name}')
        light.parent = parent
        collection.objects.link(light)
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.view_layer.update()


def _partition(root, groups, specs, palette, *, peers=False, pivots=None):
    """依幾何索引完整分配。可獨立拿走的並列物件不互相綁定。"""
    source = root.data
    names = [name for name, _, _ in specs]
    assigned = [i for _, _, indices in specs for i in indices]
    if (not groups or root.name != names[0] or root.parent or source.users != 1
            or source.shape_keys or source.color_attributes or source.has_custom_normals
            or root.modifiers or root.animation_data or root.children
            or len(names) != len(set(names)) or any(n in bpy.data.objects for n in names[1:])
            or any(not indices for _, _, indices in specs)
            or sorted(assigned) != list(range(len(groups)))):
        raise ValueError(f'{root.name} 結構有變動，請重新核對分件')
    matrix = root.matrix_world.copy()
    for name, title, indices in specs:
        faces = sorted((f for i in indices for f in groups[i]), key=lambda f: f.index)
        mesh, pivot = piece(source, name, faces, name == root.name, palette,
                            origin=(pivots or {}).get(name))
        if name == root.name:
            ob = root
            ob.data = mesh
        else:
            ob = bpy.data.objects.new(name, mesh)
            root.users_collection[0].objects.link(ob)
            ob['id'] = name
            if peers:
                ob.matrix_world = matrix
                ob.location = matrix @ pivot
            else:
                ob.parent, ob.location = root, pivot
        ob['label'] = title
    bpy.data.meshes.remove(source)
    root.data.name = root.name
    return names


def _consecutive(root, specs, palette, **kwargs):
    groups = islands(root.data)
    start = 0
    parts = []
    for name, label, count in specs:
        parts.append((name, label, range(start, start + count)))
        start += count
    return _partition(root, groups, parts, palette, **kwargs)


def _follow_light(scene, owner, offset, parent):
    bpy.context.view_layer.update()
    pos = owner.matrix_world @ Vector(offset)
    match = [o for o in scene.objects if o.type == 'LIGHT' and not o.parent
             and (o.matrix_world.translation - pos).length < .00001]
    if len(match) != 1:
        raise ValueError(f'{owner.name} 光源無法對位')
    light = match[0]
    local = parent.matrix_world.inverted() @ light.matrix_world
    light.parent = parent
    light.matrix_basis = local


def inlay_spine_band(item, *, depth_axis):
    """將真鍮飾條嵌入朝向局部負 X 的書背或負 Y 的唱片封脊，沿用分件原點。"""
    width_axis = 1 - depth_axis
    mesh = item.data
    cover, band = islands(mesh)
    spine, = [f for f in cover if f.normal[depth_axis] < -.999]
    if len(spine.vertices) != 4 or mesh.materials[band[0].material_index].name != '真鍮':
        raise ValueError(f'{item.name} 脊面或飾條形狀已變更')

    # 以原凸條的正面範圍定位，兩端至少留 2 mm，避免切入封面的倒角。
    points = [mesh.vertices[i].co for f in band for i in f.vertices]
    low, high = min(p.z for p in points), max(p.z for p in points)
    left, right = min(p[width_axis] for p in points), max(p[width_axis] for p in points)
    corners = [mesh.vertices[i].co for i in spine.vertices]
    left = max(left, min(p[width_axis] for p in corners) + .002)
    right = min(right, max(p[width_axis] for p in corners) - .002)
    if not (left < right and min(p.z for p in corners) < low < high < max(p.z for p in corners)):
        raise ValueError(f'{item.name} 飾條超出脊面')

    # 外圈與內圈共用四個連接面。原脊面的整片面和凸條都不保留。
    ids = sorted({i for f in cover for i in f.vertices})
    remap = {v: i for i, v in enumerate(ids)}
    verts = [mesh.vertices[i].co.copy() for i in ids]
    outer = [remap[i] for i in spine.vertices]
    inner = list(range(len(verts), len(verts) + 4))
    for corner in corners:
        point = corner.copy()
        point[width_axis] = left if corner[width_axis] < spine.center[width_axis] else right
        point.z = low if corner.z < spine.center.z else high
        verts.append(point)
    faces = [[remap[i] for i in f.vertices] for f in cover if f.index != spine.index]
    faces.extend((outer[i-1], outer[i], inner[i], inner[i-1]) for i in range(4))
    faces.append(inner)
    slots = [spine.material_index] * (len(faces)-1) + [band[0].material_index]
    mesh.clear_geometry()
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set('material_index', slots)
    mesh.update()
    if mesh.validate():
        raise ValueError(f'{item.name} 脊面色帶網格無效')


def _bookshelf(root, palette):
    groups = islands(root.data)
    boards, books = [], []
    i = level = 0
    after_board = False
    counters = {}
    while i < len(groups):
        face = groups[i][0]
        if root.data.materials[face.material_index].name == '栗木':
            boards.append(i)
            after_board = True
            i += 1
            continue
        if i+1 >= len(groups) or root.data.materials[groups[i+1][0].material_index].name != '真鍮':
            raise ValueError('書本與書脊未成對')
        # 新版內層板分成兩跨。只在每組層板後的第一本書進層，兼容舊版通長板。
        if after_board:
            level += 1
            after_board = False
        side = 'l' if face.center.y > 0 else 'r'
        row = f'{level}{side}'
        number = counters[row] = counters.get(row, 0) + 1
        label = '左' if side == 'l' else '右'
        books.append((f'{root.name}_book_{row}_{number:02}', f'書櫃第 {level} 層{label}格 藏書 {number:02}',
                      [i, i+1]))
        i += 2
    if len(boards) not in (10, 14) or set(counters) != {
            f'{n}{side}' for n in range(1, 6) for side in 'lr'}:
        raise ValueError('請核對五層雙座書櫃')
    names = _partition(root, groups, [(root.name, '雙座高木書櫃 空櫃', boards), *books], palette)
    for name in names[1:]:
        inlay_spine_band(bpy.data.objects[name], depth_axis=0)
    return names


def add_quilt_sleep_shape(quilt):
    """沿床頭至床尾撐起掛布團，保留原本的縫邊與平鋪網格。"""
    mesh = quilt.data
    if mesh.shape_keys or mesh.users != 1 or quilt.get('kind') != 'quilt':
        raise ValueError(f'請先確認掛布團網格與形狀鍵 {quilt.name}')
    quilt.shape_key_add(name='Basis', from_mix=False)
    sleep = quilt.shape_key_add(name='sleep', from_mix=False)
    half_width = max(abs(v.co.x) for v in mesh.vertices)
    half_length = max(abs(v.co.y) for v in mesh.vertices)

    def bell(x):
        return exp(-x*x)

    # 被口讓出頸肩，背部最高，腿和腳背較低。上下兩層在同一位置一起抬升，
    # 讓內側真的有空間，並在靠近肩線與膝側的兩邊留下斜褶。
    for p in sleep.data:
        x, y, z = p.co
        u = x / half_width
        v = (1 - y / half_length) * .5
        shoulder = bell((v - .145) / .16)
        hip = bell((v - .405) / .18)
        knees = bell((v - .62) / .15)
        feet = bell((v - .815) / .092)
        height = .09*bell(v/.12) + .229*shoulder + .166*hip + .102*knees + .089*feet
        width = .495 + .125*shoulder + .072*hip - .035*feet
        across = u - .029*sin(8*v)*bell((v-.4)/.35)
        arch = exp(-(across/width)**4) * (1 - .33*across**2)
        fall = max(0, 1 - abs(u)**6) * max(0, 1 - v**14)
        side = abs(across)
        pleat = (v - .22 - .21*(side-.5) + .038*u)
        fold = (.021*bell((pleat+.055)/.047) - .018*bell(pleat/.034)
                + .014*bell((v-.47+.17*side+.04*u)/.044)
                - .015*bell((v-.53+.17*side+.04*u)/.047)
                + .012*bell((v-.58-.17*side+.025*u)/.052))
        drape = fold * bell((side-.56)/.27) * min(1, max(0, z/.115))
        lift = (height*arch + drape) * fall
        p.co.z += lift
        p.co.x -= .028*u*(shoulder + .64*hip + .33*knees + .20*feet)
        p.co.y -= .042*bell(v/.145)*bell(across/.47)
    quilt.active_shape_key_index = 1
    sleep.value = 0.0


def split_b1(scene, palette=None):
    """書房、臥室和電玩室。側桌範例由 split_side_desk 單獨處理。"""
    bpy.context.view_layer.update()
    objects = scene.objects
    result = {'2f_bookshelf': _bookshelf(objects['2f_bookshelf'], palette)}
    easel = '2f_easel'
    obj = objects[easel]
    result[easel] = _partition(obj, islands(obj.data), [
        (easel, '木製畫架', [0, 1, 2, 18]),
        (easel+'_canvas', '畫架上的山景畫', range(3, 18)),
    ], palette)
    bed = '2f_bed_side_table'
    result[bed] = _consecutive(objects[bed], [
        (bed, '床頭小櫃', 8), (bed+'_lamp', '床頭方燈', 7),
    ], palette)
    _follow_light(scene, objects[bed], (0, -.162*.83, .55+.162*1.44), objects[bed+'_lamp'])
    mobile = '2f_star_mobile'
    # 每串繩星共用繩頂的懸掛點，旋轉不會離開橫架。
    top = objects[mobile].data.vertices[1].co.z
    pivots = {f'{mobile}_{i+1}': ((i-3)*.327, -.212*(i % 3)-.287, top) for i in range(7)}
    result[mobile] = _consecutive(objects[mobile], [
        (mobile, '星飾固定橫架', 1),
        *((name, f'星形吊飾 {i}', 2) for i, name in enumerate(pivots, 1)),
    ], palette, pivots=pivots)
    _follow_light(scene, objects[mobile], (0, -.365, 1.727), objects[mobile])
    posters = '2f_posters'
    result[posters] = _consecutive(objects[posters], [
        (posters, '電玩室海報 紫霞', 15), (posters+'_right', '電玩室海報 青空', 15),
    ], palette, peers=True)
    for name, title, counts in [('2f_ps5_games', 'PS5', [2, 2, 3]),
                                ('2f_switch2_games', 'Switch 2', [3, 2, 2, 2])]:
        result[name] = _consecutive(objects[name], [
            (name if i == 1 else f'{name}_{i}', f'{title} 遊戲盒 {i}', count)
            for i, count in enumerate(counts, 1)
        ], palette, peers=True)
    tatami = '2f_bedroom_tatami'
    result[tatami] = _consecutive(objects[tatami], [
        (tatami if i == 1 else f'{tatami}_{i}', f'臥室榻榻米 {i}', 2)
        for i in range(1, 7)
    ], palette, peers=True)
    for name in ('2f_arcade', '2f_tv_unit'):
        owner = objects[name]
        matched = [o for o in objects if o.type == 'LIGHT' and o.data.animation_data
                   and any(t.id == owner for f in o.data.animation_data.drivers
                           for var in f.driver.variables for t in var.targets)]
        if len(matched) != 1:
            raise ValueError(f'{name} 補光與機身無法對應')
        offset = owner.matrix_world.inverted() @ matched[0].matrix_world.translation
        _follow_light(scene, owner, offset, owner)
    bpy.context.view_layer.update()
    return result


def _regional_entries(entries, by_id):
    def kit(key, title, members, category='家具與器物'):
        code = key + '_set'
        entry = by_id.get(code)
        if entry is None:
            entry = {'id': code, 'image': f'previews/{code}.png'}
            entries.append(entry)
            by_id[code] = entry
        root = members[0]
        entry.update(title=title, category='組合/'+category, members=members,
                     active=root, room=by_id[root]['room'], file=f'組合/{category}/{code}.blend')
        return entry

    def lights(code, owners):
        objects = bpy.context.scene.objects
        ids = [child.name for name in owners for child in objects[name].children if child.type == 'LIGHT']
        if len(ids) != len(owners):
            raise ValueError(f'{code} 配套光源有誤')
        by_id[code]['lights'] = ids

    for i, tone in enumerate(('麥穗', '淺縹', '若葉'), 1):
        bed = f'2f_futon_{i}'
        quilt = bpy.context.scene.objects.get(bed+'_quilt')
        if quilt and quilt.data.shape_keys and 'sleep' in quilt.data.shape_keys.key_blocks:
            day = by_id[bed+'_set']
            day['title'] = tone+'布團（平鋪）'
            kit(bed+'_sleep', tone+'布團（睡眠）', day['members'][:], '起居與寢室')

    if '2f_easel_canvas' in by_id:
        shelf = '2f_bookshelf'
        books = sorted(n for n in by_id if n.startswith(shelf+'_book_') and not n.endswith('_set'))
        kit(shelf, '雙座五層書櫃與藏書', [shelf]+books)
        for level in range(1, 6):
            for side, label in [('l', '左'), ('r', '右')]:
                row = f'{level}{side}'
                kit(f'{shelf}_row_{row}', f'書櫃第 {level} 層{label}格 整排藏書',
                    [n for n in books if n.startswith(f'{shelf}_book_{row}_')])
        mat = '2f_bedroom_tatami'
        kit(mat, '臥室六疊榻榻米', [mat]+[f'{mat}_{n}' for n in range(2, 7)], '起居與寢室')
        kit('2f_posters', '電玩室雙幅海報', ['2f_posters', '2f_posters_right'])
        by_id['2f_easel_set']['title'] = '木製畫架與山景畫'
        by_id['2f_bed_side_table_set']['title'] = '床頭櫃與方燈'
        by_id['2f_star_mobile_set']['title'] = '星形天花掛飾與橫架'
        lights('2f_bed_side_table_set', ['2f_bed_side_table_lamp'])
        lights('2f_star_mobile_set', ['2f_star_mobile'])
        lights('2f_arcade_set', ['2f_arcade'])
        lights('2f_tv_unit_set', ['2f_tv_unit'])
        lights('2f_game_tv_set', ['2f_tv_unit'])
        for base, label, count in [('2f_ps5', 'PS5', 3), ('2f_switch2', 'Switch 2', 4)]:
            first = base + '_games'
            members = [first]+[f'{first}_{i}' for i in range(2, count+1)]
            kit(first, label+' 遊戲盒組', members)
            for group in [base+'_set', '2f_game_tv_set']:
                items = by_id[group]['members']
                for name in members[1:]:
                    if name not in items:
                        items.append(name)

    if '2f_bamboo_planter_cluster_1' in by_id:
        by_id['2f_bamboo_planter_set']['title'] = '花槽與三叢翠竹'
        by_id['2f_telescope_set']['title'] = '天文望遠鏡與三腳架'
        # 組合直接引用共用單件，二樓的實例仍保留原 ID 供房屋定位。
        if '2f_wagasa_base' in by_id and bpy.context.scene.objects['2f_wagasa_base'].get('asset_source') == '1f_side_parasol_base':
            entries.remove(by_id.pop('2f_wagasa_base'))
            by_id['1f_side_parasol_base']['instances'] = ['2f_wagasa_base']
            kit('2f_wagasa', '紅白和傘與黃銅插口石座', ['2f_wagasa', '1f_side_parasol_base'], '庭園與露台')
        else:
            kit('2f_wagasa', '紅白和傘與圓座', ['2f_wagasa', '2f_wagasa_base'], '庭園與露台')
        rack = '2f_string_lights'
        kit(rack, '三根燈柱與兩串暖光燈', [rack, rack+'_post_2', rack+'_post_3',
                                      rack+'_strand_1', rack+'_strand_2'], '庭園與露台')
        lights('2f_deck_lamp', ['2f_deck_lamp'])
    if '1f_yard_step_1' in by_id:
        _garden_entries(by_id, kit, lights)


def split_b2(scene, palette=None):
    """只處理兩座露台的非結構件，保留兩版躺椅墊。"""
    bpy.context.view_layer.update()
    obs = scene.objects
    result = {}
    planter = '2f_bamboo_planter'
    result[planter] = _consecutive(obs[planter], [
        (planter, '露台木花槽與土面', 2),
        *((f'{planter}_cluster_{i}', f'花槽翠竹 {i}', 155) for i in range(1, 4)),
    ], palette)
    rack = '2f_string_lights'
    result[rack] = _consecutive(obs[rack], [
        (rack, '暖光燈柱 1', 2), (rack+'_post_2', '暖光燈柱 2', 2), (rack+'_post_3', '暖光燈柱 3', 2),
        (rack+'_strand_1', '暖光串燈 橫向', 32), (rack+'_strand_2', '暖光串燈 縱向', 32),
    ], palette, peers=True)
    shade = '2f_wagasa'
    # 兩把傘共用石座網格及材質，擺位和收傘動作依舊獨立。
    canopy = obs[shade]
    source = obs['1f_side_parasol_base']
    base = bpy.data.objects.new(shade+'_base', source.data)
    canopy.users_collection[0].objects.link(base)
    base.matrix_world = canopy.matrix_world.copy()
    base['id'], base['label'], base['asset_source'] = base.name, '黃銅插口與石座', source.name
    result[shade] = [shade, base.name]
    scope = '2f_telescope'
    result[scope] = _consecutive(obs[scope], [
        (scope, '天文望遠鏡三腳架', 4), (scope+'_tube', '望遠鏡筒', 6),
    ], palette, pivots={scope+'_tube': (0, 0, 1.45)})
    lamp = obs['2f_deck_lamp']
    _follow_light(scene, lamp, (0, -.219*.83, .219*1.44), lamp)
    bpy.context.view_layer.update()
    return result


YARD = '飛石、下草與砂紋'
STEPS = '湯前 ・ 沓脫石與飛石'
GROVE = '湯口 ・ 若竹與苔庭'
BANK = '溫泉側 ・ 池畔草地'
AZALEA = '池畔 ・ 白花杜鵑'


def _yard(root, palette):
    """八道長砂紋、九道短砂紋各成一片，草叢連同腳下苔丘，固定白牆不移位。"""
    groups = islands(root.data)
    # 牆腳、瓦座各一件，四段牆各有一片牆身和四片瓦。
    wall_start = len(groups) - (2 + 4*5)
    parts = [(YARD, '庭園南側瓦頂白牆', range(wall_start, len(groups)))]
    for i in range(6):
        parts.append((f'1f_yard_step_{i+1}', f'枯山水飛石 {i+1}', [i]))
    start = 6
    for key, title, count in [('south', '南側波紋砂庭', 8*29), ('north', '北側直紋砂庭', 9*15)]:
        parts.append(('1f_yard_sand_'+key, title, range(start, start+count)))
        start += count
    index = 1
    while start < wall_start and len(groups[start]) == 36:
        parts.append((f'1f_yard_creek_rock_{index}', f'橋下溪石 {index}', [start]))
        index += 1
        start += 1
    for i, first in enumerate(range(start, wall_start, 10), 1):
        if [len(g) for g in groups[first:first+10]] != [5]*9+[32]:
            raise ValueError('下草與苔丘的排列已變動')
        parts.append((f'1f_yard_grass_{i:02}', f'庭園下草 {i:02}', range(first, first+10)))
    return _partition(root, groups, parts, palette, peers=True)


def _koi_bank(root, palette):
    groups = islands(root.data)
    parts = [(root.name, '錦鯉池底與池壁', [0])]
    i, rock, tuft = 1, 0, 0
    while i < len(groups)-8:
        if len(groups[i]) == 36:
            rock += 1
            parts.append((f'1f_koi_bank_rock_{rock:02}', f'錦鯉池岸石 {rock:02}', [i]))
            i += 1
        elif [len(g) for g in groups[i:i+9]] == [5]*9:
            tuft += 1
            parts.append((f'1f_koi_bank_grass_{tuft}', f'錦鯉池水草 {tuft}', range(i, i+9)))
            i += 9
        else:
            raise ValueError('錦鯉池岸石與水草的排列已變動')
    if [len(g) for g in groups[i:]] != [18]*8:
        raise ValueError('浮葉數量有變動')
    for j in range(8):
        parts.append((f'1f_koi_bank_leaf_{j+1}', f'錦鯉池浮葉 {j+1}', [i+j]))
    return _partition(root, groups, parts, palette, peers=True)


def _moss_banks(start, count, prefix, label):
    """一座苔丘有九塊小苔石，每三塊伴一叢可另取的草。"""
    for i in range(count):
        base = start + 37*i
        body = [base]
        grass = []
        for j in range(3):
            pos = base + j*12
            body.extend((pos+1, pos+11, pos+12))
            grass.append((f'{prefix}_grass_{i*3+j+1:02}', f'{label}下草 {i*3+j+1:02}',
                          range(pos+2, pos+11)))
        yield f'{prefix}_moss_{i+1:02}', f'{label}苔丘 {i+1:02}', body
        yield from grass


def koi_members(objects):
    """魚和隨魚移動的水紋共用一組，水面與池岸都不隨魚移動。"""
    members = []
    for i in range(1, 6):
        fish = objects[f'1f_koi_{i}']
        if fish.parent or fish.get('kind') != 'koi':
            raise ValueError(f'錦鯉的父件或種類有變動 {fish.name}')
        members.append(fish.name)
        ripple = objects.get(f'{fish.name}_ripple')
        if ripple:
            if ripple.parent != fish:
                raise ValueError(f'水紋未連到對應的錦鯉 {ripple.name}')
            members.append(ripple.name)
    return members


def split_koi_collections(scene):
    """在庭園內分列魚群及池塘，不改變原位、物件、親子與形狀鍵。"""
    objects = scene.objects
    members = koi_members(objects)
    pond, = objects['1f_koi_pond'].users_collection
    garden, = (c for c in [scene.collection, *scene.collection.children_recursive]
               if pond.name in c.children)
    school = garden.children.get('錦鯉群')
    if any(len(objects[n].users_collection) != 1
           or objects[n].users_collection[0] not in (pond, school) for n in members):
        raise ValueError('錦鯉或水紋已另行分組，請先核對集合')
    if school is None:
        if '錦鯉群' in bpy.data.collections:
            raise ValueError('另一個集合已使用錦鯉群的名稱')
        school = bpy.data.collections.new('錦鯉群')
        garden.children.link(school)
    for name in members:
        if name in pond.objects:
            school.objects.link(objects[name])
            pond.objects.unlink(objects[name])
    bpy.context.view_layer.update()


def split_b3(scene, palette=None):
    """庭園、魚池及湯池。保留固定的池體與原水面邊界，分離水紋、植栽與石材。"""
    bpy.context.view_layer.update()
    objects = scene.objects
    result = {YARD: _yard(objects[YARD], palette)}

    def series(key, specs, peers=True):
        result[key] = _consecutive(objects[key], specs, palette, peers=peers)

    def parts(key, specs):
        obj = objects[key]
        result[key] = _partition(obj, islands(obj.data), specs, palette, peers=True)

    path = '1f_path_stones'
    series(path, [(path if i == 1 else f'{path}_{i}', f'玄關踏步石 {i}', 1) for i in range(1, 7)])
    series(STEPS, [(STEPS, '湯前沓脫石', 1),
                   *((f'1f_bath_path_{i:02}', f'湯前飛石 {i:02}', 1) for i in range(1, 12))])
    series('1f_side_bamboo', [('1f_side_bamboo', '側庭竹籬', 62),
                              *((f'1f_side_bamboo_{i}', f'側庭竹叢 {i}', 155) for i in range(1, 5))])
    series('1f_side_bonsai', [('1f_side_bonsai', '側庭盆景 花盆與土', 2),
                              ('1f_side_bonsai_tree', '側庭盆景 松樹', 484)], peers=False)
    maple = '1f_maple'
    parts(maple, [(maple, '紅楓樹', range(1, len(islands(objects[maple].data)))),
                  ('1f_maple_mound', '紅楓苔丘', [0])])
    series('1f_moss_island', [
        ('1f_moss_island', '苔石島 苔丘', 1), ('1f_moss_rock_1', '苔石島 主石', 1),
        ('1f_moss_rock_2', '苔石島 副石', 1), ('1f_moss_grass', '苔石島 下草', 9),
        ('1f_moss_sand', '苔石島 環形砂紋', 4*36),
    ])
    result['1f_koi_bank'] = _koi_bank(objects['1f_koi_bank'], palette)
    split_koi_collections(scene)
    parts('1f_onsen_pool', [
        ('1f_onsen_pool', '露天溫泉池', [0]),
        ('1f_onsen_inlet_ripple', '湯口落水紋與水珠', [*range(1, 113), *range(225, 239)]),
        ('1f_onsen_tray_ripple', '浮盆水紋', range(113, 169)),
        ('1f_onsen_bubbles', '湯池氣泡與水紋', [*range(169, 225), *range(239, 243)]),
    ])
    series('1f_bamboo_spout', [('1f_bamboo_spout', '流泉竹筒', 11),
                               ('1f_bamboo_spout_stream', '竹筒流水', 14)], peers=False)
    parts(GROVE, [(GROVE, '湯口若竹 1', range(155)), ('1f_inlet_bamboo_2', '湯口若竹 2', range(155, 310)),
                  *_moss_banks(310, 4, '1f_inlet', '湯口')])
    parts(BANK, [(BANK, '池畔碎石帶', range(376, 436)),
                 *_moss_banks(0, 10, '1f_spring', '池畔'),
                 *((f'1f_spring_stone_{i+1}', f'池畔景石 {i+1}', [370+i]) for i in range(6))])
    series(AZALEA, [(AZALEA if i == 1 else f'1f_spring_azalea_{i}', f'白花杜鵑 {i}', 68)
                     for i in range(1, 5)])
    for name in ('1f_yard_lantern', '1f_onsen_lantern'):
        _follow_light(scene, objects[name], (0, -.381*.58, .381*1.66), objects[name])
    bpy.context.view_layer.update()
    return result


def _garden_entries(by_id, kit, lights):
    def singles(*prefixes):
        return sorted(name for name, entry in by_id.items()
                      if name.startswith(prefixes) and entry['category'].startswith('單件/'))

    def group(key, title, root, *prefixes, category='庭園與動物'):
        kit(key, title, [root]+[n for n in singles(*prefixes) if n != root], category)

    def include(code, names):
        current = by_id[code]['members']
        for n in names:
            if n not in current:
                current.append(n)

    group('1f_yard_landscape', '庭園白牆、飛石、下草與砂紋', YARD, '1f_yard_step_', '1f_yard_creek_',
          '1f_yard_sand_', '1f_yard_grass_')
    group('1f_path_stones', '玄關參道踏步石', '1f_path_stones', '1f_path_stones_', category='玄關與洗浴')
    group('1f_bath_path', '湯前沓脫石與飛石', STEPS, '1f_bath_path_')
    group('1f_side_bamboo', '側庭竹叢與竹籬', '1f_side_bamboo', '1f_side_bamboo_')
    by_id['1f_side_bonsai_set']['title'] = '側庭松樹盆景'
    include('1f_maple_set', ['1f_maple_mound'])
    group('1f_moss_island', '苔石島與砂紋', '1f_moss_island', '1f_moss_')
    by_id['1f_koi_bank']['title'] = '錦鯉池底與池壁'
    for name in singles('1f_koi_bank_'):
        by_id[name].update(category='單件/溫泉與池塘', file=f'單件/溫泉與池塘/{name}.blend')
    group('1f_koi_bank', '錦鯉池底、岸石、水草與浮葉', '1f_koi_bank', '1f_koi_bank_')
    by_id['1f_bamboo_spout_set']['title'] = '竹筒流泉'
    include('1f_onsen_pool_set', ['1f_bamboo_spout_stream', '1f_onsen_inlet_ripple',
                                  '1f_onsen_tray_ripple', '1f_onsen_bubbles'])
    group('1f_inlet_grove', '湯口若竹與苔庭', GROVE, '1f_inlet_')
    group('1f_spring_bank', '池畔苔丘、下草與碎石', BANK, '1f_spring_moss_', '1f_spring_grass_',
          '1f_spring_stone_')
    group('1f_spring_azalea', '池畔白花杜鵑', AZALEA, '1f_spring_azalea_')
    for name in ('1f_yard_lantern', '1f_onsen_lantern'):
        lights(name, [name])
