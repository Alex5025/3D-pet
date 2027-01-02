"""竹筒流泉。以單一網格承載順流的反光，保留原竹口、落水點與父子關係。"""

from math import cos, sin, tau

import bpy
import numpy as np
from mathutils import Vector

from study_desk import finish


# 反光直接織入斷面。每道亮紋佔一條窄面，水流彎曲時不會與表面分離。
STREAKS = {0: .00, 2: .48, 5: .29, 8: .71}
SIDES = 10
SPANS = 15
PERIOD = 12


def _water():
    mat = finish('竹泉 ・ 水光', '93DED8', .23)
    h, w = 128, 128
    v, u = (np.mgrid[:h, :w] + .5) / np.array([h, w])[:, None, None]
    # 右側窄帶留給亮紋和水珠，其餘沿水流周向無縫銜接。
    angle = tau*(u-.025)/.84 + .14
    wave = angle + .074*np.sin(tau*v*1.28+angle*3) + .041*np.cos(tau*v*2.6)
    light = .36 + .14*np.sin(wave) + .18*np.cos(4*wave-1.8) + .125*np.cos(7*wave+.7)
    light += .23*np.maximum(0, np.cos(12*wave-2*v))**8
    light += .46*np.clip((v-.86)/.13, 0, 1)**2 - .09*np.exp(-v*15)
    rgb = [23, 114, 132] + light[:, :, None]*[189, 140, 113]
    rgb[u > .89] = [237, 255, 253]
    pixels = np.ones((h, w, 4), dtype=np.float32)
    pixels[:, :, :3] = (rgb/255).clip(0, 1)
    image = bpy.data.images.new(mat.name, width=w, height=h, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.filepath_raw = '//bamboo-stream.png'
    image.pack()
    tree = mat.node_tree
    art = tree.nodes.new('ShaderNodeTexImage')
    art.image = image
    art.location = (-420, 240)
    tree.nodes.active = art
    shader = tree.nodes['Principled BSDF'].inputs
    tree.links.new(art.outputs['Color'], shader['Base Color'])
    tree.links.new(art.outputs['Color'], shader['Emission Color'])
    shader['Emission Strength'].default_value = .18
    return mat


def _points(start, end, phase):
    # 竹口切線順著管軸。靠近出口處多排幾圈，落水前收細，入水時稍微散開。
    delta = end - start
    bend = Vector((.032, .025, 0))
    fall = Vector((0, 0, delta.z+.044))
    for i in range(SPANS+1):
        t = i/SPANS
        center = start + t*delta + (t*t-t)*fall + t*(1-t)**2*bend
        tangent = (delta + (2*t-1)*fall + (1-t)*(1-3*t)*bend).normalized()
        across = Vector((-tangent.y, tangent.x, 0)).normalized()
        normal = tangent.cross(across)
        speed = 1.54*t - phase
        radius = .044/(1+8*t*t)**.275 + .016*t**21
        for j in range(SIDES):
            a = tau*j/SIDES + .14
            r = radius*(1+.052*sin(3*a+tau*speed)+.034*cos(a-tau*speed))
            a += .093*sin(2*a+tau*speed)
            offsets = (0,)
            if j in STREAKS:
                shine = .5+.5*cos(tau*(speed+STREAKS[j]))
                width = .003 + (.196 if j in (0, 5) else .118)*shine**3
                offsets = (-width, width)
            for angle in offsets:
                yield center + r*(across*cos(a+angle) + normal*sin(a+angle))

    # 四顆水珠在既有水紋內依序濺起，與主水流共用材質及動畫。
    for j in range(4):
        p = (phase+j/4) % 1
        a = j*tau/4+.53
        offset = .028 + .123*p
        height = .009 + (.48 + .09*sin(3*a))*p*(.75-p)
        center = end + Vector((offset*cos(a), offset*sin(a), height))
        r = .003 + .005*sin(tau*p/1.5)
        for k in range(4):
            yield center + Vector((r*cos(k*tau/4), r*sin(k*tau/4), 0))
        yield center + Vector((0, 0, r*1.45))
        yield center - Vector((0, 0, r*1.23))


def _mesh(name, vertices):
    faces, coords = [], []
    row = SIDES + len(STREAKS)
    for i in range(SPANS):
        v = .012 + .976*i/SPANS
        y = v + .976/SPANS
        j = 0
        for k in range(SIDES):
            u = .025 + .84*k/SIDES
            x = u + .84/SIDES
            if k in STREAKS:
                a = i*row+j
                faces.append((a, a+1, a+1+row, a+row))
                coords.extend(((.92, v), (.98, v), (.98, y), (.92, y)))
                j += 1
            a, b = i*row+j, i*row+(j+1) % row
            faces.append((a, b, b+row, a+row))
            coords.extend(((u, v), (x, v), (x, y), (u, y)))
            j += 1
    faces.extend((tuple(reversed(range(row))), tuple(range(SPANS*row, (SPANS+1)*row))))
    coords.extend([(.32, .52)] * (2*row))
    for i in range(4):
        base = (SPANS+1)*row+6*i
        for j in range(4):
            a, b = base+j, base+(j+1) % 4
            faces.extend(((a, b, base+4), (b, a, base+5)))
            coords.extend([(.95, .5)]*3 + [(.24, .4)]*3)

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(_water())
    uv = mesh.uv_layers.new()
    uv.uv.foreach_set('vector', np.asarray(coords, dtype=np.float32).ravel())
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) <= 4
    mesh.update()
    return mesh


def refine(scene, tip, offset, level):
    obj = scene.objects['1f_bamboo_spout_stream']
    start = Vector((tip[0], -tip[1], tip[2])) - obj.location
    end = start + Vector((offset[0], -offset[1], level-tip[2]-.021))
    old = obj.data
    obj.data = _mesh(obj.name, list(_points(start, end, 0)))
    if not old.users:
        bpy.data.meshes.remove(old)
    obj.data.name = obj.name

    # 第一姿勢即基底，其餘三個形狀鍵循環插值，GLB 沿用同一段動作。
    obj.shape_key_add(name='Basis')
    for i in range(1, 4):
        pose = obj.shape_key_add(name=f'Flow_{i}', from_mix=False)
        for vertex, point in zip(pose.data, _points(start, end, i/4), strict=True):
            vertex.co = point
        for j in range(5):
            pose.value = float(j == i)
            pose.keyframe_insert(data_path='value', frame=1+j*PERIOD//4)
    action = obj.data.shape_keys.animation_data.action
    action.name = obj.name+'_flow'
    for curve in action.layers[0].strips[0].channelbags[0].fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
        curve.modifiers.new('CYCLES')
    scene.frame_set(scene.frame_current)
