"""筆電、電視與街機共用的 8 × 8 動圖貼圖。六個形狀鍵控制換格，不依賴影片解碼或外部腳本。"""

from itertools import groupby
import json
import struct


BITS = 6


def drive(body, curve, expr, *props):
    driver = curve.driver
    for name in props:
        v = driver.variables.new()
        v.name = 'm' if name == 'screen_mode' else name
        v.type = 'SINGLE_PROP'
        v.targets[0].id = body
        v.targets[0].data_path = f'["{name}"]'
    driver.expression = expr


def store_action(data, name, step=False):
    anim = data.animation_data
    action = anim.action
    action.name = name
    if step:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for point in curve.keyframe_points:
                            point.interpolation = 'CONSTANT'
    anim.action = None
    track = anim.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
    track.mute = True


class ScreenAtlas:
    def __init__(self, prefix, modes, *, desktop=False):
        # modes 各項依序為動作名、圖片數、每張圖片停留的時間軸格數。
        self.prefix = prefix
        self.modes = modes
        self.desktop = desktop
        self.first = 2 if desktop else 0
        self.off = 1 if desktop else (1<<BITS)-1
        self.count = sum(n for _,n,_ in modes)
        if self.first+self.count > (1<<BITS) or self.first <= self.off < self.first+self.count:
            raise ValueError('圖集超出容量或與關機編號重疊')

    def display(self, mesh, parent, label, atlas, bounds, front, gap, still=None):
        """每張圖使用一個四邊形。編號每差一個位元就往玻璃後退一層，只有選中的圖在最前面。"""
        left,bottom,right,top = bounds
        codes = list(range(self.first, self.first+self.count))
        if self.desktop:
            codes.insert(0,0)
        for code in codes:
            start = len(mesh.verts)
            if code < self.first:
                u0,v0,u1,v1 = 0,0,1,1
                mat = still
            else:
                # 每格四周保留 1/64 的空間，避免取樣到相鄰畫面。
                row, col = divmod(code-self.first,8)
                u0,u1 = (col+1/64)/8, (col+1-1/64)/8
                v0,v1 = 1-(row+1-1/64)/8, 1-(row+1/64)/8
                mat = atlas
            z = front - gap*code.bit_count()
            mesh.verts.extend([(left,bottom,z),(right,bottom,z),(right,top,z),(left,top,z)])
            mesh.face((start,start+1,start+2,start+3), mat,
                      uv=[(u0,v0),(u1,v0),(u1,v1),(u0,v1)])
        plate = mesh.object(parent.users_collection[0], self.prefix+'_display', label,
                            (0,0,0), parent=parent)
        plate.shape_key_add(name='Basis')
        for bit in range(BITS):
            key = plate.shape_key_add(name=f'Frame {1<<bit}', from_mix=False)
            for i, code in enumerate(codes):
                delta = gap*.001 if code & (1<<bit) else -gap*.001
                for j in range(4):
                    key.data[4*i+j].co.z += delta
        return plate

    def sequences(self):
        first = self.first
        for mode,(name,n,step) in enumerate(self.modes,int(self.desktop)):
            yield mode, name, first, n, step
            first += n

    def controls(self, body, plate, description):
        body['power'] = True
        body.id_properties_ui('power').update(description='螢幕電源')
        body['screen_mode'] = 0
        body.id_properties_ui('screen_mode').update(
            min=0, max=len(self.modes)-1+int(self.desktop), description=description)
        # 僅使用 Blender 內建簡單運算式。開機播完回到第零張，其他模式循環。
        props = ['power','screen_mode']
        off = 'not power'
        if 'lid_angle' in body:
            props.append('lid_angle')
            off += ' or lid_angle<=4'
        parts = [f'{self.off} if {off} else ']
        # 電視與街機的同速畫面合併，避免超過驅動式長度限制。筆電保留素材庫既有的逐項公式。
        def group(row):
            if self.desktop:
                return row[0]
            return row[1]=='boot', row[3], row[4]

        for _, rows in groupby(self.sequences(), group):
            batch = list(rows)
            mode,name,first,n,step = batch[0]
            if name == 'boot':
                parts.append(f'{first}+floor((frame-1)/{step}) if m=={mode} and 1<=frame<={step*n} else ')
            elif len(batch)>1:
                parts.append(f'{first}+(m-{mode})*{n}+fmod(floor((frame-1)/{step}),{n}) '
                             f'if {mode}<=m<={batch[-1][0]} else ')
            else:
                parts.append(f'{first}+fmod(floor((frame-1)/{step}),{n}) if m=={mode} else ')
        expr = ''.join(parts)+'0'
        for bit,key in enumerate(plate.data.shape_keys.key_blocks[1:]):
            curve = key.driver_add('value')
            formula = f'fmod(floor(({expr})/{1<<bit}),2)'
            drive(body,curve,formula,*props)
            if curve.driver.expression != formula or not curve.driver.is_simple_expression:
                raise ValueError(f'{self.prefix} 的換格運算式無法執行')

    def export_actions(self, plate):
        keys = plate.data.shape_keys
        for key in keys.key_blocks[1:]:
            key.driver_remove('value')

        def sequence(name, frames):
            for frame, code in frames:
                for bit,key in enumerate(keys.key_blocks[1:]):
                    key.value = (code>>bit)&1
                    key.keyframe_insert('value', frame=frame)
            store_action(keys, self.prefix+'_'+name, step=True)

        sequence('off', [(1,self.off),(25,self.off)])
        for _,name,first,n,step in self.sequences():
            frames = [(1+i*step,first+i) for i in range(n)]
            if name == 'boot':
                frames.extend([(1+n*step,0),(61,0)])
            else:
                frames.append((1+n*step,first))
            sequence(name,frames)
        for key in keys.key_blocks[1:]:
            key.value = 0


def preserve_steps(path, *screens):
    """Blender 匯出時會重新取樣成線性插值。僅修正螢幕換格，原樣保留二進位資料。"""
    raw = path.read_bytes()
    magic, version, size, length, chunk = struct.unpack_from('<4sIII4s', raw)
    if (magic,version,size,chunk) != (b'glTF',2,len(raw),b'JSON'):
        raise ValueError('無法辨識箱庭 GLB')
    scene = json.loads(raw[20:20+length])
    expected = {s.prefix+'_'+name:s.prefix+'_display' for s in screens
                for name in ['off']+[item[0] for item in s.modes]}
    for action in scene['animations']:
        display = expected.get(action['name'])
        if not display:
            continue
        for channel in action['channels']:
            target = channel['target']
            if target['path']=='weights' and scene['nodes'][target['node']]['name']==display:
                action['samplers'][channel['sampler']]['interpolation'] = 'STEP'
                expected.pop(action['name'],None)
    if expected:
        raise ValueError(f'未匯出螢幕動畫 {sorted(expected)}')
    data = json.dumps(scene, ensure_ascii=False, separators=(',',':')).encode('utf-8')
    data += b' '*(-len(data)%4)
    header = struct.pack('<4sIII4s', magic,version,size-length+len(data),len(data),chunk)
    path.write_bytes(header+data+raw[20+length:])
