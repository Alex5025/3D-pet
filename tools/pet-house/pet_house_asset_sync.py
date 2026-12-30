"""將已儲存的素材套到箱庭。只處理已登錄素材庫旁的兩份房屋，不自動寫入房屋檔。"""

import array
import hashlib
import json
from pathlib import Path

import bpy
from bpy.app.handlers import persistent

bl_info = {
    'name': '3D-pet 日式箱庭素材同步',
    'author': '3D-pet',
    'version': (1, 0, 0),
    'blender': (5, 3, 0),
    'category': 'Import-Export',
    'description': '儲存素材後更新箱庭中的模型及材質，保留場景擺位與互動',
}

LIBRARY_NAME = '3D-pet 日式箱庭'
STATE = '_pet_house_assets'
_cache = {}


def signature(obj):
    """比較造型與外觀，不把庫內擺位、當前開合程度或 Blender 自動補上的名稱尾碼算入。"""
    mesh = obj.data
    digest = hashlib.sha256()

    def put(value):
        digest.update(repr(value).encode('utf-8') + b'\0')

    def column(items, name, count=1, kind='f'):
        data = array.array(kind, [0]) * (count*len(items))
        items.foreach_get(name, data)
        digest.update(data)

    put(tuple(obj.scale))
    column(mesh.vertices, 'co', 3)
    column(mesh.edges, 'vertices', 2, 'i')
    column(mesh.loops, 'vertex_index', 1, 'i')
    column(mesh.polygons, 'loop_total', 1, 'i')
    column(mesh.polygons, 'material_index', 1, 'i')
    column(mesh.polygons, 'use_smooth', 1, 'b')
    for uv in mesh.uv_layers:
        column(uv.data, 'uv', 2)
    for attr in mesh.color_attributes:
        put((attr.name, attr.domain))
        column(attr.data, 'color', 4)
    if mesh.shape_keys:
        for key in mesh.shape_keys.key_blocks:
            put(key.name)
            column(key.data, 'co', 3)
    for slot in obj.material_slots:
        mat = slot.material
        if not mat:
            put(None)
            continue
        put((tuple(mat.diffuse_color), mat.roughness, mat.metallic, mat.surface_render_method))
        tree = mat.node_tree
        if not tree:
            continue
        for node in tree.nodes:
            put((node.bl_idname, node.name, node.mute))
            for prop in ('operation', 'blend_type', 'interpolation', 'projection', 'extension'):
                if hasattr(node, prop):
                    put(getattr(node, prop))
            for socket in node.inputs:
                val = getattr(socket, 'default_value', None)
                if isinstance(val, (float, int, str)):
                    put(val)
                elif hasattr(val, '__iter__') or hasattr(val, '__len__'):
                    put(tuple(val))
            if hasattr(node, 'color_ramp'):
                put([(e.position, tuple(e.color)) for e in node.color_ramp.elements])
            image = getattr(node, 'image', None)
            if image:
                put(image.colorspace_settings.name)
                if image.packed_file:
                    digest.update(image.packed_file.data)
                else:
                    put(image.filepath)
        put([(l.from_node.name, l.from_socket.identifier, l.to_node.name,
              l.to_socket.identifier) for l in tree.links])
    return digest.hexdigest()


def project_library():
    """只接受偏好設定明確登錄的本機目錄，素材檔本身不會觸發同步。"""
    if not bpy.data.filepath:
        return None
    library = bpy.context.preferences.filepaths.asset_libraries.get(LIBRARY_NAME)
    if not library or not library.enabled or not library.path:
        return None
    base = Path(library.path).resolve()
    if base.parts[-3:] != ('models', 'pet-house', 'asset-library'):
        return None
    if Path(bpy.data.filepath).resolve() in (
            base.parents[2]/'docs/design/pet-house-diorama.blend', base.parent/'pet-house.blend'):
        return base
    return None


def stamp(path):
    stat = path.stat()
    return stat.st_mtime_ns, stat.st_size, stat.st_ino


def sources(folder, cache, state):
    manifest = folder/'manifest.json'
    revision = stamp(manifest)
    if cache.get('revision') != revision:
        cache.clear()
        data = json.loads(manifest.read_text(encoding='utf-8'))
        paths = {}
        for item in data['assets']:
            if not item.get('baseline'):
                raise ValueError('請使用支援同步的版本重新建立箱庭素材庫')
            path = (folder/item['file']).resolve()
            if not path.is_relative_to(folder) or path.suffix != '.blend':
                raise ValueError('素材路徑超出本機素材庫')
            paths[path] = item
        cache.update(revision=revision, paths=paths, files={})
    files = cache['files']
    changed = False
    for path, entry in cache['paths'].items():
        try:
            version = stamp(path)
            if files.get(path, (None,))[0] != version:
                modified = hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']
                if stamp(path) != version:
                    raise RuntimeError('素材尚未儲存完成')
                files[path] = version, modified
                changed = True
        except FileNotFoundError:
            # 換檔或暫時移走素材時，保留房屋中原來的版本。
            files.pop(path, None)
    if not changed and not cache.get('retry'):
        return []
    saved = {record['asset'] for record in state.values()}
    return sorted(((version[0], path, cache['paths'][path]) for path, (version, modified) in files.items()
                   if modified or cache['paths'][path]['id'] in saved), reverse=True)


def preserve_keys(old, new):
    """動畫綁在房屋裡的物件上，更新網格後仍用原來的開關、形狀鍵驅動與動作。"""
    if not old or not old.animation_data:
        return
    if not new or old.key_blocks.keys() != new.key_blocks.keys():
        raise ValueError('形狀鍵結構改變，保留原有動畫')
    new.animation_data_clear()
    animation = new.animation_data_create()
    if old.animation_data.action:
        animation.action = old.animation_data.action
        animation.action_slot = old.animation_data.action_slot
    for driver in old.animation_data.drivers:
        animation.drivers.from_existing(src_driver=driver)


def apply_asset(scene, path, entry, state, claimed, force, updated, problems):
    # 只釋放這次讀入且未被採用的資料，絕不對使用中的房屋執行全域清除。
    blocks = (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.node_groups,
              bpy.data.images, bpy.data.actions)
    before = [set(group) for group in blocks]
    try:
        with bpy.data.libraries.load(str(path), link=False) as (src, dst):
            names = [n for n in entry['members'] if n not in claimed]
            if any(n not in src.objects for n in names):
                raise ValueError('原始物件名稱遺失或變更')
            dst.objects = names[:]
        for name, obj in zip(names, dst.objects):
            target = scene.objects.get(name)
            if not target or not obj or target.type != 'MESH' or obj.type != 'MESH':
                problems.append(name+' 找不到原有物件')
                continue
            previous = state.get(name, {})
            baseline = entry['baseline'][name]
            incoming = signature(obj)
            if incoming == baseline and previous.get('asset') != entry['id']:
                continue
            if name in claimed:
                continue
            claimed.add(name)
            current = signature(target)
            if incoming != current:
                if not force and current not in (baseline, previous.get('signature')):
                    problems.append(name+' 在房屋也有修改，已保留房屋版本')
                    continue
                if obj.modifiers:
                    problems.append(name+' 含未套用的修改器，請先套用再儲存')
                    continue
                old = target.data
                try:
                    preserve_keys(old.shape_keys, obj.data.shape_keys)
                except ValueError as err:
                    problems.append(name+' '+str(err))
                    continue
                # 僅同步明確登記、仍然共用原網格的實例。自行拆開的副本保持獨立。
                if old.users > 1:
                    for instance in scene.objects:
                        if instance.data == old and instance.get('asset_source') == name:
                            instance.data = obj.data
                            if instance.scale == target.scale:
                                instance.scale = obj.scale
                            instance.update_tag()
                            updated.append(instance.name)
                target.data = obj.data
                target.scale = obj.scale
                for slot, source in zip(target.material_slots, obj.material_slots):
                    if source.link == 'OBJECT':
                        slot.link = 'OBJECT'
                    slot.material = source.material
                target.update_tag()
                updated.append(name)
                if not old.users:
                    bpy.data.meshes.remove(old)
            if incoming == baseline:
                state.pop(name, None)
            else:
                state[name] = {'asset':entry['id'], 'signature':incoming}
    finally:
        for group, prior in zip(blocks, before):
            for block in list(group):
                if block not in prior and (group == bpy.data.objects or block.users == 0):
                    group.remove(block, do_unlink=True)


def sync(scene, folder, cache=None, force=False):
    """僅更新有差異的成員。單件和組合都改過同一件模型時，優先採用最後存檔的來源。"""
    if cache is None:
        cache = {}
    state = json.loads(scene.get(STATE, '{}'))
    try:
        todo = sources(folder.resolve(), cache, state)
    except (KeyError, ValueError, OSError) as err:
        cache.clear()
        return [], [f'無法讀取素材索引，保留目前房屋。{err}']
    updated, problems, claimed = [], [], set()
    cache['retry'] = False
    for _, path, entry in todo:
        try:
            apply_asset(scene, path, entry, state, claimed, force, updated, problems)
        except (OSError, RuntimeError, ValueError) as err:
            cache['retry'] = True
            problems.append(f"{entry['id']} {err}")
    if updated or (todo and (state or STATE in scene)):
        scene[STATE] = json.dumps(state, separators=(',', ':'), ensure_ascii=False)
    if updated:
        bpy.context.view_layer.update()
    return updated, problems


class PET_HOUSE_OT_sync(bpy.types.Operator):
    bl_idname = 'scene.pet_house_asset_sync'
    bl_label = '同步日式箱庭素材'
    bl_description = '重新比對素材。可選擇用素材版本取代同一物件在房屋內的造型修改'
    bl_options = {'UNDO'}

    force: bpy.props.BoolProperty(name='衝突時採用素材庫造型', default=False)

    @classmethod
    def poll(cls, context):
        return context.mode == 'OBJECT' and project_library() is not None

    def invoke(self, context, event):
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        _cache.clear()
        updated, problems = sync(context.scene, project_library(), _cache, self.force)
        if problems:
            self.report({'WARNING'}, '、'.join(problems[:3]))
        else:
            self.report({'INFO'}, f'已更新 {len(updated)} 件箱庭素材')
        return {'FINISHED'}


def refresh():
    try:
        folder = project_library()
        if not folder or not (folder/'manifest.json').is_file():
            return 3.
        context = bpy.context
        if (context.mode != 'OBJECT' or not context.scene or
                (context.screen and context.screen.is_animation_playing) or
                getattr(context.window_manager, 'is_interface_locked', False) or
                any(bpy.app.is_job_running(kind) for kind in ('RENDER', 'RENDER_PREVIEW'))):
            return 2.
        updated, problems = sync(context.scene, folder, _cache)
        if updated:
            print('3D-pet 已同步', ', '.join(updated))
            for window in context.window_manager.windows:
                for area in window.screen.areas:
                    area.tag_redraw()
        if problems and problems != _cache.get('reported'):
            print('3D-pet', problems)
            if not bpy.app.background:
                message = problems[0]
                context.window_manager.popup_menu(
                    lambda self, ctx: self.layout.label(text=message),
                    title='部分箱庭素材尚未同步', icon='INFO')
            _cache['reported'] = problems
    except Exception as err:
        print('3D-pet 素材同步暫停，稍後重試', err)
        _cache.clear()
        return 10.
    return 2.


@persistent
def loaded(_):
    _cache.clear()
    if bpy.app.background and project_library():
        refresh()


def register():
    bpy.utils.register_class(PET_HOUSE_OT_sync)
    bpy.app.handlers.load_post.append(loaded)
    if not bpy.app.background:
        bpy.app.timers.register(refresh, first_interval=1., persistent=True)


def unregister():
    if bpy.app.timers.is_registered(refresh):
        bpy.app.timers.unregister(refresh)
    bpy.app.handlers.load_post.remove(loaded)
    bpy.utils.unregister_class(PET_HOUSE_OT_sync)
    _cache.clear()
