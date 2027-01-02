"""從 Git 內的小屋主檔、局部差異與本機角色重建離線試看頁。"""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import struct
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
HOUSE = ROOT / 'models/pet-house'
PAGES = {
    '日式箱庭－雙人VRM動作預覽.html': HERE,
    'INT-16-A/暖桌急須.html': HERE / 'trials/tea',
    'INT-18-A/書房試坐.html': HERE / 'trials/study',
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checked(data, expected, name):
    if digest(data) != expected:
        raise ValueError(f'{name} 版本不符，實際 SHA-256 為 {digest(data)}')
    return data


def house_model():
    # 主檔讀取後只在記憶體內更新。若匯出器或資產排序改變，禁止按舊索引套用。
    base = checked((HOUSE / 'pet-house.glb').read_bytes(),
                   'd06418c6d0c61843f488d3010a9356e0a298ce1fe00086fbe099fb6c44d69c37', '小屋主檔')
    size = struct.unpack_from('<I', base, 12)[0]
    model = json.loads(base[20:20+size])
    binary = bytearray(base[28+size:])
    patch = json.loads((HERE / 'adjustments.json').read_bytes())
    for field in ('nodes', 'accessors'):
        for index, value in patch[field].items():
            model[field][int(index)] = value
    remaining = memoryview((HERE / 'positions.bin').read_bytes())
    for index in patch['bufferViews']:
        view = model['bufferViews'][index]
        start, length = view.get('byteOffset', 0), view['byteLength']
        binary[start:start+length] = remaining[:length]
        remaining = remaining[length:]
    if remaining:
        raise ValueError('模型局部資料長度錯誤')
    data = json.dumps(model, ensure_ascii=False, separators=(',', ':')).encode()
    data += b' ' * (-len(data) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(data)+len(binary), len(data), b'JSON')
    return checked(header + data + base[20+size:28+size] + binary,
                   '3a891496f22ea18acbb66eaa17c1bea2f026808446c57bd8b5c6db50ab9897e7', '互動版小屋')


def inventory(output):
    src = HERE / 'inventory'
    target = output / 'INT-21-A'
    images = target / '圖'
    images.mkdir(parents=True)
    for file in ('待補互動.html', '全屋動作核對.csv'):
        shutil.copyfile(src / file, target / file)
    data = json.JSONDecoder().raw_decode((src / '待補互動.html').read_text('utf-8').split('const data=', 1)[1])[0]
    names = {item['image'] for g in data['groups'] for item in [g, *g['parts']] if item.get('image')}
    for name in names:
        if Path(name).parent != Path('圖') or not name.endswith('.png'):
            raise ValueError(name)
        shutil.copyfile(HOUSE / 'asset-library/previews' / Path(name).name, target / name)
    log = ROOT / 'docs/sessions/house-assets/interaction-coordination.md'
    if not log.is_file():
        (output / 'INT-03-A').mkdir()
        (output / 'INT-03-A/協作紀錄.html').write_text('<meta charset="utf-8">此版本未附協作簿。', encoding='utf-8')
        return
    snap = json.dumps(log.read_text('utf-8'), ensure_ascii=False).replace('<', r'\u003c')
    page = (src / 'coordination.html').read_text('utf-8').replace('__LOG__', snap)
    (output / 'INT-03-A').mkdir()
    (output / 'INT-03-A/協作紀錄.html').write_text(page, encoding='utf-8')
    print(f"物件清單共 {len(data['groups'])} 組，{len(names)} 張圖")


def bundle(folder, sample):
    script = (folder / 'run.js').read_text('utf-8')
    if sample:
        script = script.replace("'AvatarSample_'+(i?'B':'A')", "'AvatarSample_A'").replace("'AvatarSample_E'", "'AvatarSample_A'")
    # esbuild 在部分平台的 bin 是原生程式，透過專案的 Node API 統一呼叫。
    cmd = ['node', HERE / 'bundle.cjs']
    return subprocess.run(cmd, input=script.encode(), stdout=subprocess.PIPE, cwd=folder, check=True).stdout


def embedded(key, data):
    return b'<script type="application/octet-stream" id="' + key + b'">' + base64.b64encode(data) + b'</script>'


def build(args):
    target = args.output.resolve()
    if target.exists() and any(target.iterdir()):
        raise ValueError('請指定新的輸出目錄，避免蓋掉既有預覽')
    a = (ROOT / 'models/AvatarSample_A.vrm').read_bytes()
    b = args.actor_b.read_bytes() if args.actor_b else a
    c = args.actor_c.read_bytes() if args.actor_c else a
    sample = not args.actor_b
    if sample:
        print('使用同一個範例角色 A 示範所有席位。')
    # 固定 gzip 的時間與作業系統欄位，使同一套工具重建時可逐位元比對。
    zipped = gzip.compress(c, compresslevel=5, mtime=0)
    bed = embedded(b'bedModel', zipped[:9] + b'\xff' + zipped[10:])
    clips = b'<script type="application/json" id="clips">' + (HERE / 'clips.json').read_bytes() + b'</script>'
    payload = clips + embedded(b'house', house_model()) + embedded(b'model0', a) + embedded(b'model1', b)
    licenses = (HERE / 'licenses.txt').read_bytes()
    expected = json.loads((HERE / 'reference.json').read_bytes())
    inventory(target)
    for name, folder in PAGES.items():
        path = target / name
        path.parent.mkdir(exist_ok=True)
        code = bundle(folder, sample).replace(b'</script', br'<\/script')
        with path.open('xb') as out:
            out.write((folder / 'template.html').read_bytes())
            if folder.name != 'tea':
                out.write(bed)
            out.write(payload)
            out.write(b'<script>' + licenses + code + b'</script></body></html>')
        data = path.read_bytes()
        print(name, digest(data))
        if args.check:
            checked(data, expected[name], name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--actor-b', type=Path, help='本機範例角色 B')
    parser.add_argument('--actor-c', type=Path, help='第三席使用的本機範例角色 E')
    parser.add_argument('--check', action='store_true', help='與最後驗收的三份 HTML 位元比對')
    options = parser.parse_args()
    if bool(options.actor_b) != bool(options.actor_c) or (options.check and not options.actor_b):
        parser.error('驗收重建請同時提供 --actor-b 及 --actor-c')
    build(options)
