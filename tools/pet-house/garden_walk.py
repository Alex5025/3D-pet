"""側庭的十個落腳點、可往返的定位物件及草葉撥動。"""

from math import cos, sin

import bpy
from mathutils import Vector


GUIDE = 'spot_side_garden'
CLIP = '1f_side_garden_walk'
TRAIL_GRASS = '1f_yard_grass_28'
STEPS = 16  # 每段分成十六格，24 fps 時九段共六秒。
# 依靠牆、木台、竹籬的方向，葉尖避開鄰件，根部固定。
BENDS = {1: 3.1, 2: .3, 6: -.85, 10: .15, 11: 3.6, 13: 3.0, 15: -1.35,
         17: -1.92, 18: 2.5, 21: -.95, 22: -.95, 23: .25, 25: -1.16, 26: 3.4,
         28: 1.46, 32: -1.3, 33: -1.18, 34: 3.45}


def _variable(fcurve, name, obj, prop):
    var = fcurve.driver.variables.new()
    var.name = name
    var.type = 'SINGLE_PROP'
    var.targets[0].id = obj
    var.targets[0].data_path = f'["{prop}"]'


def _contact(obj, angle, guide):
    obj['brush'] = 0.
    obj.id_properties_ui('brush').update(min=0., max=1., description='撥草程度，歸零時葉片回正')
    obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name='Brush', from_mix=False)
    tip = max(v.co.z for v in obj.data.vertices)
    root = min(v.co.z for v in obj.data.vertices)+.008
    for p in key.data:
        h = max(0, p.co.z-root)
        bend = h*(h/(tip-root))**.65
        p.co += Vector((cos(angle), sin(angle), -.32))*(bend*.52)
    f = key.driver_add('value')
    _variable(f, 'b', obj, 'brush')
    f.driver.expression = 'b'
    if obj.name == TRAIL_GRASS:
        _variable(f, 'w', guide, 'walk')
        f.driver.expression = 'max(b, 1-smoothstep(0,.53,abs(w-7)))'


def isolate(obj):
    """單獨取出下草或整組庭園時只保留該叢的手動撥草。"""
    if obj.name != TRAIL_GRASS or not obj.data.shape_keys or not obj.data.shape_keys.animation_data:
        return
    for f in obj.data.shape_keys.animation_data.drivers:
        for v in list(f.driver.variables):
            if v.name == 'w' and v.targets[0].id and v.targets[0].id.name == GUIDE:
                f.driver.expression = 'b'
                f.driver.variables.remove(v)


def landings(scene):
    """石頭的原點不一，從真正的踏面取中心，局部位移以 glTF 的 X、Y、Z 記錄。"""
    points = []

    def stop(obj, point, key):
        x,y,z = obj.matrix_world.inverted() @ point
        obj[key] = [x,z,-y]
        points.append(point)

    for i in range(1,7):
        obj = scene.objects['1f_path_stones' if i == 1 else f'1f_path_stones_{i}']
        z = max(v.co.z for v in obj.data.vertices)
        top = [v.co for v in obj.data.vertices if v.co.z > z-.00001]
        obj['step_number'] = i
        stop(obj, obj.matrix_world @ (sum(top, Vector())/len(top)), 'step_local')

    deck = scene.objects['1f_side_deck']
    floor = scene.objects['1f_side_garden'].matrix_world.translation.z
    top = max((deck.matrix_world @ v.co).z for v in deck.data.vertices)
    # 沿第六塊外側繞過草叢，從西側跳上木台，在傘座前方停下。
    for x,y,h,key in ((-1.96,-1.41,floor,'grass_local'), (-1.51,-.82,floor,'approach_local'),
                      (-.84,-.65,top,'landing_local'), (-.49,-.37,top,'rest_local')):
        stop(deck, Vector((deck.location.x+x,deck.location.y+y,h)), key)
    return points


def _samples(points):
    for i,(p,q) in enumerate(zip(points,points[1:])):
        for frame in range(STEPS):
            t = frame/STEPS
            pos = p.lerp(q,t)
            # 上台與下石預留前後腳的離地高度，不穿過板緣。
            pos.z += 4*t*(1-t)*(.263 if i==7 else .213 if i==5 else .04 if i in (6,8) else .128)
            yield i*STEPS+frame,pos
    yield (len(points)-1)*STEPS,points[-1]


def build(scene, guides):
    points = landings(scene)
    marker = bpy.data.objects.new(GUIDE, None)
    guides.objects.link(marker)
    marker.empty_display_type = 'CIRCLE'
    marker.empty_display_size = .138
    marker.show_in_front = True
    marker['label'] = '側庭散步 ・ 踏石、撥草、上台、歇腳'
    marker['walk'] = 1.
    marker.id_properties_ui('walk').update(min=1., max=10., description='1 至 6 踏石、7 撥草、8 台前、9 上台、10 傘下休息，往回拉可回程')
    marker['interval_frames'] = STEPS
    marker.location = points[0]
    for axis in range(3):
        f = marker.driver_add('location', axis)
        _variable(f, 'w', marker, 'walk')
        f.driver.type = 'AVERAGE'
        for modifier in list(f.modifiers):
            f.modifiers.remove(modifier)
        for frame, point in _samples(points):
            k = f.keyframe_points.insert(1+frame/STEPS, point[axis], options={'FAST'})
            k.interpolation = 'LINEAR'
        f.update()
    for index,angle in BENDS.items():
        _contact(scene.objects[f'1f_yard_grass_{index:02}'], angle, marker)
    bpy.context.view_layer.update()


def export_action(scene):
    """只在房屋存檔後烘焙定位點，原檔的滑桿與互動維持可編輯。"""
    marker = scene.objects[GUIDE]
    for axis in range(3):
        marker.driver_remove('location', axis)
    points = landings(scene)
    for frame,point in _samples(points):
        marker.location = point
        marker.keyframe_insert('location', frame=frame+1)
    action = marker.animation_data.action
    action.name = CLIP
    for f in action.layers[0].strips[0].channelbags[0].fcurves:
        for p in f.keyframe_points:
            p.interpolation = 'LINEAR'
    marker.animation_data.action = None
    track = marker.animation_data.nla_tracks.new()
    track.name = CLIP
    track.strips.new(CLIP, 1, action)
    track.mute = True
    marker.location = points[0]
