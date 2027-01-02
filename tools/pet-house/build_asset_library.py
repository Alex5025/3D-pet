"""從已儲存的箱庭原檔建立單件與組合素材。用 Blender 背景模式執行。"""

import argparse
import hashlib
import json
import re
import sys
import uuid
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import garden_walk
import house_assets_a
import house_assets_b
import koi
import onsen_maple
import wind_chime
from pet_house_asset_sync import signature

SOURCE = ROOT / 'docs/design/pet-house-diorama.blend'
LIBRARY = ROOT / 'models/pet-house/asset-library'
CATALOG = 'blender_assets.cats.txt'
TEMPLATE = Path(__file__).with_name('asset_gallery.html')
ROOMS = {
    '廚房與餐具': ('開放式廚房', '中島', '暖桌'),
    '茶席與酒器': ('方茶几', '圓茶几', '露台茶櫃', '溫泉浮盤'),
    '玄關與洗浴': ('玄關', '湯前緩衝廊道', '沖洗間', '更衣區', '花園 ・ 晾曬'),
    '起居與寢室': ('星飾臥室', '榻榻米茶室', '木製緣側'),
    '書房與娛樂': ('加大圓窗書房', '電玩室', '黑膠音樂室', '樂器與琴架'),
    '庭園與露台': ('枯山水前庭', '側庭', '中央花園', '空中茶座露台', '觀星露台', '02 ・'),
    '溫泉與池塘': ('錦鯉池', '擴大露天溫泉區', '溫泉水面'),
}
LABELS = {
    '2f_low_desk': '圓窗書房長矮桌',
    '1f_koi_bank': '池岸、池底與浮葉', '1f_bath_slide_door_noren': '浴場暖簾',
    '1f_koi_2_ripple': '錦鯉水紋 2', '1f_koi_4_ripple': '錦鯉水紋 4',
    '1f_instruments': '樂器架', '1f_kotatsu': '紅色暖桌', '1f_side_parasol': '梅紋野點傘',
    '1f_side_parasol_base': '黃銅插口與石座', '1f_buffer_fridge': '牛奶冰箱櫃體',
    '1f_washer': '洗衣機機身', '1f_basket': '竹編空衣籃',
    '1f_bath_slide_door_post': '浴場門柱', '1f_changing_shoji_door_post': '更衣室門柱',
    '1f_stairs_shoji_post': '樓梯間門柱', '1f_kitchen_shoji_post': '廚房門柱',
    '1f_music_shoji_post': '音樂室門柱', '1f_music_window_post': '音樂室窗柱',
    '2f_game_shoji_post': '遊戲室門柱', '2f_stargaze_shoji_post': '觀星露台門柱',
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def category(room, name):
    if '門框' in room:
        return '拉門與窗'
    if name.startswith(('1f_milk_', '1f_juice_', '1f_coffee_milk_', '1f_buffer_fridge')):
        return '冰箱與飲料'
    if name.startswith(('1f_cat', '1f_koi_')) and name not in ('1f_koi_bank', '1f_koi_pond'):
        return '動物與水紋'
    for group, keys in ROOMS.items():
        if room.startswith(keys):
            return group
    return '建築與地面'


def plan():
    """單件以原始物件為界。組合保留父子關係，再補上共用控制項或成套使用的道具。"""
    objects = {o.name: o for o in bpy.context.scene.objects
               if o.type == 'MESH' and o.name != '無縫背景'}
    labels = {n: LABELS.get(n, o.get('label', n)) for n, o in objects.items()}
    entries = []

    def add(code, title, group, members, root=None):
        root = root or members[0]
        room = objects[root].users_collection[0].name
        kind = '組合' if len(members) > 1 else '單件'
        path = f'{kind}/{group or category(room, root)}'
        slug = re.sub(r'[ ・]+', '-', code)
        entries.append(dict(id=code, title=title, category=path, room=room, members=members,
                            active=root, file=f'{path}/{slug}.blend', image=f'previews/{slug}.png'))

    def family(name):
        return [name] + sorted(o.name for o in objects[name].children_recursive if o.name in objects)

    def prefix(*starts):
        return [name for name in objects if name.startswith(starts)]

    def kit(code, title, group, members):
        add(code+'_set', title, group, list(dict.fromkeys(members)))

    kit('1f_side_parasol', '梅紋野點傘與木棧台', '互動道具',
        ['1f_side_parasol', '1f_side_parasol_base', '1f_side_deck'] +
        (['1f_side_parasol_holder'] if '1f_side_parasol_holder' in objects else []))
    kit('1f_buffer_fridge', '牛奶冰箱與三款飲料', '互動道具', family('1f_buffer_fridge'))
    kit('1f_washer', '洗衣機與透明門', '互動道具', family('1f_washer'))
    kit('1f_floating_tray', '溫泉浮盆與酒器', '互動道具', prefix('1f_floating_tray'))
    kit('1f_koi_pond', '錦鯉池（水面與池岸，不含魚）', '庭園與動物',
        ['1f_koi_pond', '1f_koi_bank', *sorted(prefix('1f_koi_bank_'))])
    kit('1f_koi_school', '錦鯉群（五尾錦鯉與水紋）', '動物與水紋',
        house_assets_b.koi_members(objects))
    kit('1f_cat', '橘虎斑與坐墊', '庭園與動物', ['1f_cat', '1f_cat_pad'])
    kit('1f_kitchen_pot', '湯鍋、鍋蓋、筑前煮與味噌湯', '家具與器物', family('1f_kitchen_pot'))
    kit('1f_basket', '衣籃與換洗衣物', '家具與器物', family('1f_basket'))
    if '2f_arcade_display' in objects:
        kit('2f_arcade', '貓咪格鬥街機 ・ 雙人對戰', '互動道具', family('2f_arcade'))
    if '2f_tv_display' in objects:
        kit('2f_tv_unit', '壁掛電視 ・ 節目與雙人遊戲', '互動道具', family('2f_tv_unit'))
        devices = []
        if '2f_ps5' in objects:
            pads = ['2f_ps5','2f_ps5_pad_1','2f_ps5_pad_2','2f_ps5_games']
            switch = family('2f_switch2') + ['2f_switch2_dock','2f_switch2_games']
            kit('2f_ps5', 'PS5 與雙人控制器', '家具與器物', pads)
            kit('2f_switch2', 'Switch 2、Joy-Con 2 與底座', '家具與器物', switch)
            devices = pads + switch
        kit('2f_game_tv', '電玩室電視、木櫃與主機', '家具與器物',
            family('2f_tv_unit') + ['2f_tv_cabinet'] + devices)
    if '2f_laptop' in objects:
        kit('2f_low_desk', '圓窗矮桌、筆電與貓紋拿鐵', '家具與器物',
            ['2f_low_desk'] + family('2f_laptop') + family('2f_study_mug'))
        if '2f_laptop_lid' in objects:
            kit('2f_laptop', '霧銀筆電 ・ 開合與動態螢幕', '互動道具', family('2f_laptop'))
        kit('2f_study_mug', '橘貓馬克杯與拉花拿鐵', '家具與器物', family('2f_study_mug'))
    kit('1f_laundry', '晾衣桿、毛巾與木夾', '家具與器物', family('1f_laundry'))
    kit('1f_island', '中島與蔬果', '家具與器物',
        ['1f_island', '1f_cutting_board', '1f_fruit_bowl'] + prefix('1f_mandarin_', '1f_cucumber'))
    kit('1f_kotatsu', '暖桌、茶具與蜜柑', '家具與器物', prefix('1f_kotatsu'))
    kit('1f_instruments', '吉他、三味線與琴架', '家具與器物',
        ['1f_acoustic_guitar', '1f_shamisen', '1f_instruments'])
    kit('1f_maple', '紅楓與庭園落葉', '庭園與動物', ['1f_maple'] + prefix('1f_yard_maple_leaf_'))
    kit('1f_onsen_pool', '露天湯池與竹筒流泉', '庭園與動物',
        ['1f_onsen_pool', '1f_bamboo_spout'] + prefix('1f_onsen_rock_', '1f_onsen_maple_leaf_'))
    for name, title in [('2f_tea_cab', '備茶櫃與茶器'), ('2f_tea_table', '方茶几與青瓷茶具'),
                        ('2f_round_table', '圓茶几與青釉茶具')]:
        kit(name, title, '家具與器物', prefix(name))
    for name, ob in objects.items():
        if name == '2f_laptop_lid':
            # 螢幕的動畫需要機身控制，僅建立整機組合。
            continue
        children = family(name)
        if len(children) > 1 and not any(e['id'] == name+'_set' for e in entries):
            door = 'slide' in ob
            items = children + [n for n in (name+'_post', name+'_noren') if n in objects]
            title = labels[name]
            if door:
                title = title.removesuffix('（乾區）')
                if '門' not in title:
                    title += '推窗' if 'window' in name else '拉門'
            elif name.startswith('1f_koi_'):
                title += ' 與水紋'
            kit(name, title, '拉門與窗' if door else category(ob.users_collection[0].name, name), items)

    for name, title in labels.items():
        if name.startswith(('1f_milk_', '1f_juice_', '1f_coffee_milk_', '1f_onsen_rock_')):
            title += ' ' + name.rsplit('_', 1)[-1].upper()
        elif name.startswith(('1f_kotatsu_mandarin_', '1f_kotatsu_fruit_bowl')):
            title = '暖桌' + title
        elif name.startswith(('1f_mandarin_', '1f_fruit_bowl')):
            title = '中島' + title
        elif name.startswith(('1f_zabuton_', '1f_fence_')) and name[-1] in 'lrws':
            title += '（' + dict(l='左', r='右', w='西', s='南')[name[-1]] + '）'
        if name=='2f_egg_chair':
            title += ' 固定支架'
        if name=='2f_laptop' and '2f_laptop_lid' in objects:
            title += ' 鍵盤機身'
        if name=='2f_arcade' and '2f_arcade_display' in objects:
            title += ' 機身'
        if name=='2f_tv_unit' and '2f_tv_display' in objects:
            title += ' 機身'
        if 'slide' in objects[name]:
            title = title.replace('（乾區）', '') + '門框'
        add(name, title, None, [name])
        if name == '2f_side_desk_lamp' and 'power' in objects[name]:
            bulb, = (child for child in objects[name].children if child.type == 'LIGHT')
            entries[-1]['lights'] = [bulb.name]
    house_assets_a.prepare_entries(entries)
    house_assets_b.prepare_entries(entries)
    assert len({e['id'] for e in entries}) == len(entries)
    return entries


def isolate(objects):
    """單件拆下後不引用檔外的門框或機身。依賴其他物件的驅動器保留在組合檔。"""
    for ob in objects:
        garden_walk.isolate(ob)
        if ob.name == '1f_basket' and len(objects) == 1 and 'empty_basket' in ob:
            del ob['empty_basket']
        if ob.parent and ob.parent not in objects:
            ob.parent = None
        for target in (ob, ob.data.shape_keys):
            if not target or not target.animation_data:
                continue
            for curve in list(target.animation_data.drivers):
                if any(t.id and isinstance(t.id, bpy.types.Object) and t.id not in objects
                       for v in curve.driver.variables for t in v.targets):
                    # 只附加整疊衣物時，籃身的總開關不隨衣物帶入。
                    basket_switch = (ob.name.startswith('1f_basket_clothes')
                                     and curve.data_path in ('hide_viewport', 'hide_render')
                                     and all(t.id and t.id.name == '1f_basket' and t.data_path == '["empty_basket"]'
                                             for v in curve.driver.variables for t in v.targets))
                    if len(objects) != 1 and not basket_switch:
                        raise ValueError(f'缺少連動零件 {ob.name}')
                    target.animation_data.drivers.remove(curve)
        if len(objects) == 1:
            if ob.name == '1f_kitchen_pot':
                for key in ('dish', 'lid_open'):
                    if key in ob:
                        del ob[key]
            elif ob.name == '1f_kitchen_pot_lid':
                ob.delta_location = (0,0,0)
            elif ob.name in ('1f_kitchen_pot_chikuzenni', '1f_kitchen_pot_miso'):
                ob.delta_scale = (1,1,1)
        elif ob.name == '1f_kitchen_pot_lid' and ob.animation_data:
            # 組合可直接擺在平面上，不套用左爐口的高度差。
            for f in ob.animation_data.drivers:
                if f.data_path == 'delta_location' and f.array_index == 2:
                    f.driver.expression = '-.171*v'


def direction(code, size):
    if code == '2f_side_desk_lamp':
        return (.37, 1, .49)
    if code in ('1f_yard_lantern', '1f_onsen_lantern'):
        return (.43, -1, .35)
    if code in ('1f_kitchen_pot_set', '1f_kitchen_pot_chikuzenni', '1f_kitchen_pot_miso'):
        return (.16, -1, 1.58)
    if code.startswith('1f_wind_chime'):
        return (.14, -1, -.13)
    if code.startswith('2f_ps5_pad_'):
        return (1, -.24, 1.4)
    if code.startswith('2f_ps5'):
        return (1, -.31, .39)
    if code.startswith('2f_switch2_joycon_'):
        return (-.28, -1, .2)
    if code.startswith('2f_switch2'):
        return (1, -.37, .25)
    if code.startswith('2f_arcade'):
        return (-.45, -1, .24) if code!='2f_arcade_display' else (0, -1, .19)
    if code in ('2f_tv_unit_set', '2f_tv_unit', '2f_tv_display', '2f_game_tv_set', '2f_tv_cabinet'):
        return (1, -.22, .18)
    if code == '2f_laptop_display':
        return (0,0,1)
    if code.startswith(('2f_laptop', '2f_study_mug')) or code == '2f_low_desk_set':
        return (.25, -1, .82)
    if code == '2f_study_coffee':
        return (0, -.44, 1)
    if code.startswith(('1f_koi_', '1f_onsen_', '1f_side_', '1f_floating_', '1f_cat')):
        return (-.46, -1, 1.08)
    if code in ('1f_shoe_rack', '1f_music_pad'):
        return (-1, -.45, .49)
    if code.startswith(('1f_buffer_', '1f_washer', '1f_juice_', '1f_coffee_', '1f_milk_')):
        return (-.38, -1, .36)
    if size.z < .26*max(size.x, size.y):
        return (-.43, -1, 1.36)
    if size.y > size.x*1.5:
        return (-1, -.44, .54)
    return (-.57, -1, .58)


def bounds(points):
    lo, hi = (Vector([f(axis) for axis in zip(*points)]) for f in (min, max))
    return (lo+hi)*.5, hi-lo


def frame(entry, objects):
    bpy.context.view_layer.update()
    if entry['id'].startswith('2f_futon_') and entry['id'].endswith('_sleep_set'):
        # 以鼓起後的實際外框取景，避免被口超出縮圖。
        graph = bpy.context.evaluated_depsgraph_get()
        samples = [o.evaluated_get(graph) for o in objects]
    else:
        samples = objects
    points = [o.matrix_world @ v.co for o in samples for v in o.data.vertices]
    middle, size = bounds(points)
    # 落點位於底面中央；移動最上層的物件，保留原點、鉸鏈與子件的局部座標。
    origin = entry.pop('_pond_origin', middle - Vector((0, 0, size.z/2)))
    for o in objects:
        if not o.parent:
            o.location -= origin
    center = middle - origin
    q = (-Vector(direction(entry['id'], size)).normalized()).to_track_quat('-Z', 'Y')
    inverse = q.inverted()
    offset, span = bounds([inverse @ (p-middle) for p in points])
    scale = max(span.x, span.y)*1.16
    entry['size'] = [round(value, 4) for value in size]
    return center + q @ offset, q, scale


def preview(scene, entry, collection, output):
    objects = list(collection.objects)
    center, q, scale = frame(entry, objects)
    scene.frame_set(1)
    cam = bpy.data.objects.new('預覽', bpy.data.cameras.new('預覽'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale
    cam.data.clip_start = .0001
    cam.location = center + q @ Vector((0, 0, 2*scale))
    cam.rotation_euler = q.to_euler()
    scene.render.filepath = str(output)
    # 體積材質在實體模式僅顯示邊界，改以柔光照亮霧體。
    mist = entry['id'].endswith('湯煙')
    lantern = entry['id'] in ('1f_yard_lantern', '1f_onsen_lantern', '2f_side_desk_lamp')
    if mist or lantern:
        scene.render.engine = 'CYCLES'
        previous = scene.cycles.samples, scene.cycles.use_denoising
        scene.cycles.samples = 8 if lantern else 32
        scene.cycles.use_denoising = True
        light = bpy.data.objects.new('霧光', bpy.data.lights.new('霧光', 'SUN'))
        light.data.energy = 4 if lantern else 5
        if lantern:
            # 保留燈罩自發光，斜向柔光顯出外框與材質。
            light.data.angle = .94
            dy = -.76 if entry['id'] == '2f_side_desk_lamp' else .76
            light.rotation_euler = Vector((-.36, dy, -.95)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(light)
    bpy.ops.render.render(write_still=True)
    if mist or lantern:
        scene.cycles.samples, scene.cycles.use_denoising = previous
        bpy.data.objects.remove(light, do_unlink=True)
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.filepath = '//'
    scene.camera = None
    bpy.data.objects.remove(cam, do_unlink=True)
    with bpy.context.temp_override(id=collection):
        bpy.ops.ed.lib_id_load_custom_preview(filepath=str(output))
    if not collection.preview.image_size[0]:
        raise ValueError(entry['id'])
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.shading.color_type = 'TEXTURE'
            space.shading.show_cavity = True
            space.shading.show_specular_highlight = False
            space.clip_start = .001
            view = space.region_3d
            view.view_perspective = 'ORTHO'
            view.view_rotation = q
            view.view_location = center
            if entry['id'] == '1f_koi_school_set':
                view.view_location = (0, 0, 0)
                view.view_distance = 5.2
            else:
                view.view_distance = scale*1.36


def create(entry, source, output, catalog):
    scene = bpy.context.scene
    with bpy.data.libraries.load(str(source), link=False) as (_, dest):
        dest.objects = entry['members'][:]
    objects = dest.objects
    isolate(objects)
    # 只有整群附加時沿用池中路線。單魚和附水紋的單魚保留擺尾，可任意擺放。
    school = entry['id'] == '1f_koi_school_set'
    if not school:
        for ob in objects:
            if ob.get('kind') == 'koi':
                ob.animation_data_clear()
                ob.delta_location = 0, 0, 0
    if entry['id'] == '2f_wagasa_set' and '1f_side_parasol_base' in entry['members']:
        # 共用單件原點在石座底面，和傘原點在露台板面。
        members = {o.name: o for o in objects}
        members['1f_side_parasol_base'].matrix_basis = members['2f_wagasa'].matrix_basis.copy()
    title = entry['title']
    if title != entry['id']:
        title += ' ｜ ' + entry['id']
    collection = bpy.data.collections.new(title)
    scene.collection.children.link(collection)
    for ob in objects:
        collection.objects.link(ob)
    # 睡眠組合沿用原床褥、枕頭和掛布團，只有開檔時的形狀鍵數值不同。
    if entry['id'].startswith('2f_futon_') and entry['id'].endswith('_sleep_set'):
        quilt = scene.objects[entry['active']+'_quilt']
        quilt.data.shape_keys.key_blocks['sleep'].value = 1.0
    bpy.context.view_layer.update()
    active = scene.objects[entry['active']]
    bpy.context.view_layer.objects.active = active
    active.select_set(True)
    collection.asset_mark()
    data = collection.asset_data
    data.catalog_id = catalog
    data.description = f"{entry['title']}　{entry['room']}　{entry['id']}"
    for tag in dict.fromkeys([*entry['category'].split('/'), entry['room'], entry['id']]):
        data.tags.new(tag)
    preview(scene, entry, collection, output / entry['image'])
    # 清除從來源檔間接帶進來的未使用物件，不把其他房間寫進單件檔。
    bpy.data.orphans_purge(do_recursive=True)
    if {o.name for o in bpy.data.objects} != set(entry['members']):
        raise ValueError(f"物件不符 {entry['id']}")
    if any(i.source=='FILE' and not i.packed_file for i in bpy.data.images):
        raise ValueError(f"有外部貼圖 {entry['id']}")
    # 配套光源僅在組合內隨燈具移動，不列入網格同步簽章。
    house_assets_b.attach_lights(entry, source, collection)
    entry['baseline'] = {o.name: signature(o) for o in objects}
    path = output / entry['file']
    path.parent.mkdir(parents=True, exist_ok=True)
    end = scene.frame_end
    if school:
        scene.frame_end = koi.PERIOD
    elif any(name in onsen_maple.LEAVES for name in entry['members']):
        scene.frame_end = onsen_maple.PERIOD
    elif entry['id'].startswith('1f_wind_chime'):
        scene.frame_end = wind_chime.PERIOD
    bpy.ops.wm.save_as_mainfile(filepath=str(path), copy=True, compress=True)
    scene.frame_end = end
    entry['sha256'] = digest(path)
    bpy.data.collections.remove(collection)
    bpy.data.orphans_purge(do_recursive=True)


def build(output, source):
    checksum = digest(source)
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    entries = plan()
    # 兩組分開附加到同一落點時，魚群仍位於原來的水深和池面範圍。
    for entry in entries:
        if entry['id'] == '1f_koi_school_set':
            bpy.context.view_layer.update()
            points = [o.matrix_world @ v.co for o in bpy.context.scene.objects
                      if o.name in ('1f_koi_pond', '1f_koi_bank') or o.name.startswith('1f_koi_bank_')
                      for v in o.data.vertices]
            middle, size = bounds(points)
            entry['_pond_origin'] = middle - Vector((0, 0, size.z/2))
    paths = sorted({e['category'] for e in entries})
    catalogs = {p:str(uuid.uuid5(uuid.NAMESPACE_URL, '3D-pet/assets/'+p)) for p in paths}
    (output / 'previews').mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.render.fps = 24
    scene.frame_end = 60
    scene.render.resolution_x = scene.render.resolution_y = 288
    scene.render.resolution_percentage = 100
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = True
    scene.display.shading.color_type = 'TEXTURE'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = 'BOTH'
    scene.display.shading.show_specular_highlight = False
    scene.view_settings.view_transform = 'Standard'
    scene.display.render_aa = '8'
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type=='FILE_BROWSER' and space.params:
                    space.params.directory = b'/'*130
                    space.params.directory = b'//'
    for entry in entries:
        create(entry, source, output, catalogs[entry['category']])
    if digest(source) != checksum:
        raise RuntimeError('輸出期間場景有變更，請從最新原檔重新產生。')
    lines = [f'{uid}:{path}:{path.replace("/", "-")}' for path, uid in catalogs.items()]
    (output/CATALOG).write_text('VERSION 1\n\n'+'\n'.join(lines)+'\n', encoding='utf-8')
    manifest = dict(source=checksum, assets=entries)
    (output/'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    gallery(output, manifest)
    print('完成', len(entries), '項素材', len(catalogs), '個分類')


def gallery(output, manifest):
    records = [{k:v for k,v in item.items() if k not in ('baseline', 'sha256')} for item in manifest['assets']]
    raw = json.dumps(records, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    page = TEMPLATE.read_text(encoding='utf-8').replace('/*ASSETS*/', raw)
    (output/'index.html').write_text(page, encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--output', type=Path, default=LIBRARY)
    parser.add_argument('--gallery-only', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    output = args.output.resolve()
    if args.gallery_only:
        gallery(output, json.loads((output/'manifest.json').read_text(encoding='utf-8')))
    elif output.exists() and any(output.iterdir()):
        parser.error('請指定全新的輸出目錄，以免覆蓋已單獨編輯的素材。')
    else:
        build(output, args.source.resolve())
