"""用 Blender 在背景重建小屋骨架庫。只讀取清冊指定的 VRMA，無須啟動小屋。"""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2] / 'models/pet-house/rig-library'
CATALOG = json.loads((ROOT / 'catalog.json').read_text())
C = Matrix.Rotation(math.pi / 2, 3, 'X')
FPS = 30


def read_clip(file):
    data = (ROOT / file).read_bytes()
    magic, version, size, count, tag = struct.unpack_from('<5I', data)
    assert (magic, version, size, tag) == (0x46546C67, 2, len(data), 0x4E4F534A)
    gltf = json.loads(data[20:20+count])
    nodes = gltf['nodes']
    animation, = gltf['animations']

    def array(i):
        a = gltf['accessors'][i]
        v = gltf['bufferViews'][a['bufferView']]
        dim = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        assert a['componentType'] == 5126
        return list(struct.iter_unpack('<' + str(dim) + 'f', data[
            28+count+v['byteOffset']:28+count+v['byteOffset']+v['byteLength']]))

    tracks = {}
    for ch in animation['channels']:
        s = animation['samplers'][ch['sampler']]
        name = nodes[ch['target']['node']]['name']
        tracks[name, ch['target']['path']] = ([1+t*FPS for t, in array(s['input'])], array(s['output']))
    return nodes, tracks


def start(title, end):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    scene.name = title
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = round(end*FPS)+1
    scene.unit_settings.system = 'METRIC'
    scene['用途'] = '小屋離線編輯用的人形骨架。物件位置為局部展示座標，原場景定位請讀取清冊。'
    return scene


def save(file, center, distance, tilt=.16, yaw=.26):
    for area in bpy.context.screen.areas:
        if area.type != 'VIEW_3D':
            continue
        view = area.spaces.active
        view.overlay.show_floor = False
        view.overlay.show_axis_x = view.overlay.show_axis_y = False
        view.overlay.show_cursor = view.overlay.show_relationship_lines = False
        region = view.region_3d
        region.view_location = center
        region.view_distance = distance
        region.view_perspective = 'ORTHO'
        region.view_rotation = Quaternion((0, 0, 1), yaw) @ Quaternion((1, 0, 0), math.pi/2-tilt)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / file), compress=True, check_existing=False)


def armature(clip, title, origin, palette='THEME04', single=False):
    nodes, tracks = read_clip(clip['file'])
    data = bpy.data.armatures.new(title)
    rig = bpy.data.objects.new(title, data)
    rig['vrma'] = clip['file']
    rig['anchor'] = clip.get('origin', [0., 0., 0.])
    rig.location = origin
    rig.scale = [clip.get('scale', 1.)]*3
    data.display_type = 'OCTAHEDRAL'
    data.show_names = False
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones = []
    parent = {k:i for i,n in enumerate(nodes) for k in n.get('children', [])}
    for i, node in enumerate(nodes):
        name = node['name']
        b = data.edit_bones.new(name)
        b.parent = bones[parent[i]] if i in parent else None
        b.head = C @ Vector(node['translation'])
        if b.parent:
            b.head += b.parent.head
        kids = node.get('children', [])
        if name == 'head':
            d = Vector((0, 0, .164))
        elif name == 'upperChest':
            d = C @ Vector(next(n['translation'] for n in nodes if n['name']=='neck'))
        elif name.endswith('Hand'):
            d = C @ Vector(next(n['translation'] for n in nodes if n['name']==name[:-4]+'MiddleProximal'))
        elif kids:
            d = C @ Vector(nodes[kids[0]]['translation'])
        elif name.endswith(('Eye', 'Toes')):
            d = Vector((0, -.029, 0))
        else:
            d = (b.parent.tail-b.parent.head).normalized()*.017
        b.tail = b.head + d
        bones.append(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in data.bones:
        b.color.palette = palette
    action = bpy.data.actions.new(title)
    rig.animation_data_create().action = action
    action.asset_mark()
    action.asset_data.description = '小屋人形骨架 · ' + title
    for (name, kind), (frames, values) in tracks.items():
        bone = data.bones[name]
        basis = bone.matrix_local.to_3x3().inverted() @ C
        if kind == 'translation':
            assert name == 'hips'
            prop = 'location'
            offset = C.inverted() @ bone.head_local
            samples = [basis @ (Vector(v) - offset) for v in values]
        else:
            prop = 'rotation_quaternion'
            turn = basis.to_quaternion()
            samples = [turn @ Quaternion((w, x, y, z)) @ turn.inverted() for x,y,z,w in values]
        if single:
            frames, samples = frames[:1], samples[:1]
        for axis in range(len(samples[0])):
            path = rig.pose.bones[name].path_from_id(prop)
            curve = action.fcurve_ensure_for_datablock(rig, path, index=axis, group_name=name)
            keys = curve.keyframe_points
            keys.add(len(frames))
            keys.foreach_set('co', [c for f, v in zip(frames, samples) for c in (f, v[axis])])
            for k in keys:
                k.interpolation = 'LINEAR'
            curve.update()
    return rig


def chair(base, height):
    lines = bpy.data.curves.new('椅面參考', 'CURVE')
    lines.dimensions = '3D'
    lines.bevel_depth = .006
    lines.bevel_resolution = 0
    lines.resolution_u = 1
    corners = [(-.255, -.22), (.255, -.22), (.255, .17), (-.255, .17)]
    def line(pts):
        s = lines.splines.new('POLY')
        s.points.add(len(pts)-1)
        for p, xyz in zip(s.points, pts):
            p.co = *xyz, 1.
    line([(x, y, height) for x, y in corners+[corners[0]]])
    for x,y in corners:
        line([(x,y,0), (x,y,.9 if y>0 else height)])
    line([(-.255,.17,.9),(.255,.17,.9)])
    guide = bpy.data.objects.new('椅面參考', lines)
    guide.location = base
    guide.hide_render = True
    guide.hide_select = True
    bpy.context.scene.collection.objects.link(guide)


def label(text, base):
    font = bpy.data.curves.new(text,'FONT')
    font.body = text
    font.size = .082
    font.align_x = 'CENTER'
    obj = bpy.data.objects.new(text,font)
    obj.rotation_euler.x = math.pi/2
    obj.location = Vector(base) + Vector((0,-.1,-.123))
    obj.hide_render = True
    obj.hide_select = True
    bpy.context.scene.collection.objects.link(obj)


def build():
    for key, cols, spacing, h in [('seats',4,1.25,1.66),('basic',3,1.65,2.15)]:
        items = CATALOG[key]
        sitting = key == 'seats'
        scene = start('共用椅坐' if sitting else '共用基礎動作', max(p.get('seconds',0) for p in items))
        for i, p in enumerate(items):
            base = ((i%cols-(cols-1)/2)*spacing, 0, -(i//cols)*h)
            armature(p, p['id']+' · '+p['title'], base, single=sitting)
            if sitting:
                chair(base, p['seat'])
            label(p['id'],base)
        scene.frame_set(1)
        save('shared/'+('chairs' if sitting else 'basic')+'.blend',
             (0,-.1,-1.02 if sitting else -.3), 7.15 if sitting else 5.75, .13, .23)
    for group in CATALOG['pairs']:
        clips = group['clips']
        scene = start(group['title'], group['seconds'])
        midpoint = sum((Vector(c['origin']) for c in clips), Vector()) / len(clips)
        for clip, role, color in zip(clips, 'ABC', ('THEME04','THEME03','THEME06')):
            armature(clip, group['id']+'-'+role, C @ (Vector(clip['origin'])-midpoint), color)
        points = []
        for t in range(1,scene.frame_end+1,6):
            scene.frame_set(t)
            for rig in scene.objects:
                points.extend(rig.matrix_world @ rig.pose.bones[k].head
                              for k in ('hips','head','leftFoot','rightFoot','leftHand','rightHand'))
        scene.frame_set(1)
        center = Vector([(min(axis)+max(axis))*.5 for axis in zip(*points)])
        radius = max((v-center).length for v in points)
        save(str(Path(clips[0]['file']).parent / (group['id']+'.blend')), center, max(2.4,2.12*radius), .31, .46)


if __name__ == '__main__':
    build()
