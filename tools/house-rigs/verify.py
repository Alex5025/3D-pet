"""從磁碟重開每個 Blender 檔，在關鍵時間以 VRMA 的階層正算核對所有骨頭。"""
import importlib.util
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector, Quaternion

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('house_rigs', Path(__file__).with_name('blender.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
root = module.ROOT
seen = set()
worst = 0
total = 0
orientation = 0
for file in sorted(root.rglob('*.blend')):
    bpy.ops.wm.open_mainfile(filepath=str(file), load_ui=False)
    scene = bpy.context.scene
    assert not bpy.data.libraries and not bpy.data.texts
    for obj in scene.objects:
        if obj.type != 'ARMATURE':
            continue
        key = obj['vrma']
        assert key not in seen and obj.animation_data.action.asset_data
        seen.add(key)
        nodes, tracks = module.read_clip(key)
        assert len(nodes) == len(obj.pose.bones)
        parent = {child:n['name'] for n in nodes for child in n.get('children', [])}
        times = max((t for t, _ in tracks.values()), key=len)
        for i in sorted({round((len(times)-1)*j/12) for j in range(13)}):
            t = times[i]
            scene.frame_set(int(t), subframe=t-int(t))
            coords = {}
            for index, node in enumerate(nodes):
                name = node['name']
                start, rot = coords.get(parent.get(index), (Vector(), Quaternion()))
                pos = Vector(node['translation'])
                if (name, 'translation') in tracks:
                    pos = Vector(tracks[name, 'translation'][1][i])
                q = Quaternion()
                if (name, 'rotation') in tracks:
                    values = tracks[name, 'rotation'][1]
                    x,y,z,w = values[i if len(values)>2 else 0]
                    q = Quaternion((w,x,y,z))
                joint = start + rot @ pos
                coords[name] = joint, rot @ q
                bone = obj.pose.bones[name]
                err = (module.C @ joint - bone.head).length
                assert math.isfinite(err) and err < .0001, (file.name, name, i, err)
                worst = max(worst, err)
                tip = module.C @ ((rot @ q) @ (module.C.inverted() @ (bone.bone.tail_local - bone.bone.head_local)))
                diff = (bone.tail - bone.head - tip).length
                assert diff < .0001, (file.name, name, diff)
                orientation = max(orientation, diff)
                total += 1
assert seen == {p.relative_to(root).as_posix() for p in root.rglob('*.vrma')}
print('CHECK', len(seen), total, worst, orientation, flush=True)
