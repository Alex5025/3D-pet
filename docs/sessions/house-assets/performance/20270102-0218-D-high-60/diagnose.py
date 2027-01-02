"""離線核對本次空屋測試。只讀取 evidence，輸出至旁邊的 analysis 目錄。"""
import csv
import hashlib
import json
import math
import statistics as stats
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / 'evidence'
MIB = 1024 ** 2


def records(ext):
    path = SOURCE / 'raw' / ('high60.' + ext)
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]


def verify_sources():
    catalog = SOURCE / 'SHA256SUMS.txt'
    if hashlib.sha256(catalog.read_bytes()).hexdigest() != 'c0db15e17dab9ed19cd69abfb4f337aba371b4c4805f0a41bd11076060aea244':
        raise ValueError('原始檢核清單已改變')
    for line in catalog.read_text(encoding='utf-8').splitlines():
        digest, name = line.split('  ', 1)
        if digest != hashlib.sha256((SOURCE / name).read_bytes()).hexdigest():
            raise ValueError(name)


def read_samples():
    start = json.loads((SOURCE / 'raw/high60.json').read_text())['steadyAt']
    mem = {t: d for t, phase, d in records('mem') if phase == 'steady'}
    samples = []
    for obs in records('proc'):
        ms = obs['t'] - start
        if obs['stage'] != 'steady' or not 0 < ms <= 3600000:
            continue
        physical = {}
        for proc in obs['m']:
            foot, rss, error = mem[obs['t']][str(proc['p'])]
            if error or proc['t'] in physical:
                raise ValueError('無效或重複的程序取樣')
            physical[proc['t']] = foot / MIB
        samples.append((ms, physical['Tab'], sum(physical.values()), physical['GPU']))

    blocks = records('blocks')
    heap = []
    for i, block in enumerate(blocks):
        if block['i'] != i+1 or abs(block['at'] - 10000*(i+1)) > 100:
            raise ValueError('十秒區段時間錯位')
        for frame, used, capacity in block['mem']:
            if not block['first'] <= frame < block['first']+block['frames'] or frame != 20*len(heap):
                raise ValueError('JS 堆取樣序號不連續')
            heap.append((frame, used / MIB, capacity / MIB))
    if (len(samples), len(blocks), len(heap)) != (3593, 360, 5400):
        raise ValueError('樣本數不符')
    return samples, blocks


def summarize(samples, blocks, begin, end):
    # 作業系統依實測秒數切分，JS 依同一時段實際渲染的區段切分。
    part = [x for x in samples if begin*1000 < x[0] <= end*1000]
    batch = blocks[begin//10:end//10]
    used = [x[1]/MIB for b in batch for x in b['mem']]
    cap = [x[2]/MIB for b in batch for x in b['mem']]
    def median(col):
        return stats.median(z[col] for z in part)
    return dict(start=begin, end=end, n=len(part), nh=len(used), renderer=median(1),
                total=median(2), gpu=median(3), capacity=stats.median(cap), used=stats.median(used),
                minimum=min(used), p01=sorted(used)[math.ceil(len(used)/100)-1],
                floor=stats.mean(min(x[1] for x in b['mem'])/MIB for b in batch))


def analyze():
    samples, blocks = read_samples()
    def group(seconds):
        return [summarize(samples, blocks, s, s+seconds) for s in range(0, 3600, seconds)]
    tens, minutes, five = group(10), group(60), group(300)
    def corr(start, end):
        pairs = list(zip(tens[start:end-1], tens[start+1:end]))
        def delta(field):
            return [b[field]-a[field] for a, b in pairs]
        return stats.correlation(delta('renderer'), delta('capacity'))
    def slope(field):
        return stats.linear_regression(range(30), [m[field] for m in minutes[30:]]).slope
    def diff(i,j):
        return {key: tens[j][key]-tens[i][key] for key in ['capacity','renderer']}
    heap2 = [x[1]/MIB for b in blocks[180:] for x in b['mem']]
    checks = {key: sorted(set(b[key] for b in blocks)) for key in
              ['occupants', 'playing', 'lo', 'hi', 'fallback', 'entries', 'programs', 'quality', 'msaa', 'shadow']}
    for section, key in [('info','geometries'),('info','textures'),('release','released'),
                         ('release','retained'),('cache','size'),('cache','refreshes')]:
        checks[section+'.'+key] = sorted(set(b[section][key] for b in blocks))
    metrics = dict(first=five[0], middle=five[6], last=five[-1],
                   correlation_of_10s_deltas=dict(first30=corr(0,180), skipFirst5=corr(30,180),
                                                 last30=corr(180,360)),
                   slope_per_minute_last30={key:slope(key) for key in
                      ['total','renderer','gpu','capacity','used','minimum','floor']},
                   first30=summarize(samples,blocks,0,1800), last30=summarize(samples,blocks,1800,3600),
                   changes={'70-80_to_80-90':diff(7,8), '550-560_to_560-570':diff(55,56),
                            '1370-1380_to_1390-1400':diff(137,139)},
                   last30_drops_at_least_15_MiB=sum(a-b>=15 for a,b in zip(heap2,heap2[1:])),
                   counters=checks)
    original = json.loads((SOURCE / 'summary.json').read_text())
    for measured, saved in zip(five, original['groups'], strict=True):
        if abs(measured['renderer']-saved['Tabp50'])>1e-5 or abs(measured['total']-saved['footp50'])>1e-5:
            raise ValueError('與原始統計不符')
    return metrics, tens, minutes, five


def write_csv(file, rows):
    with file.open('w',encoding='utf-8-sig',newline='') as f:
        w = csv.writer(f)
        w.writerow(['序','起秒','迄秒','程序樣本','JS樣本','渲染頁面中位 MiB','程序合計中位 MiB',
                    'GPU程序中位 MiB','JS堆容量中位 MiB','JS已用中位 MiB','JS已用最小 MiB',
                    'JS已用P1 MiB','各十秒JS低點平均 MiB'])
        for i, row in enumerate(rows,1):
            w.writerow([i]+[round(x,6) for x in row.values()])


def chart(rows):
    """十秒同窗對照，所有線共用一個 MiB 刻度。"""
    page = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 550" role="img">',
            '<title>高畫質空屋一小時，渲染程序與 JS 堆的變化</title>',
            '<desc>前半小時渲染程序占用跟著 JS 堆容量變動，後半小時渲染程序仍緩升，但堆容量大致持平。</desc>',
            '<rect width="1040" height="550" rx="16" fill="#f8faf8"/>',
            '<g font-family="system-ui, PingFang TC, sans-serif" fill="#183735">']
    def label(x, y, text, size=15, anchor='start', weight=400):
        page.append(f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" font-weight="{weight}">{text}</text>')
    label(34, 42, '渲染程序與 JavaScript 堆的變化', 24, weight=700)
    label(1002, 41, '高畫質 100%  ·  空屋  ·  每 10 秒一點', 15, 'end')
    lines = [('renderer', '渲染程序實體占用', '#a64224'), ('capacity', 'JS 堆容量', '#1c6689'),
             ('used', 'JS 堆已用量', '#158064')]
    for i, (_, name, color) in enumerate(lines):
        x = 83 + 255*i
        page.append(f'<path d="M{x} 78h30" stroke="{color}" stroke-width="4"/>')
        label(x+38, 83, name, 16)
    y = lambda value: 446 - 2*(value-40)
    page.append('<rect x="534" y="110" width="456" height="336" fill="#eaf0f4"/>')
    for tick in range(40,201,20):
        page.append(f'<path d="M78 {y(tick)}H990" stroke="#d1dcd9"/>')
        label(65, y(tick)+5, tick, 14, 'end')
    label(28, 105, 'MiB')
    for tick in range(0,61,10):
        label(78+tick*15.2, 470, str(tick), 15, 'middle')
    label(1007, 495, '分鐘', 14, 'end')
    for key, name, color in lines:
        pts=' '.join(f'{78+15.2*(row["start"]+5)/60:.1f},{y(row[key]):.2f}' for row in rows)
        page.append(f'<polyline points="{pts}" stroke="{color}" stroke-width="2.3" fill="none" stroke-linejoin="round"/>')
    for sec in (560,1385,1800):
        x=78+sec*15.2/60
        page.append(f'<path d="M{x} 110V446" stroke="#647c78" stroke-dasharray="4 5"/>')
    label(212,149,'09:20',14,'end',600)
    label(421,149,'23:05',14,'end',600)
    label(557,204,'後半小時，每分鐘中位數的變化趨勢',16,weight=600)
    label(557,231,'渲染程序 +0.266 MiB／分　·　JS 堆容量 +0.006 MiB／分',15)
    label(35,522,'共用縱軸，從 40 MiB 起算。JS 堆指標與程序占用的統計口徑不同，不能直接相加或相減。',15)
    page.append('</g></svg>')
    return '\n'.join(page)+'\n'


if __name__ == '__main__':
    verify_sources()
    metrics, tens, minutes, five = analyze()
    out = ROOT / 'analysis'
    out.mkdir(exist_ok=True)
    for name, rows in [('十秒對照',tens),('每分鐘對照',minutes),('每五分鐘對照',five)]:
        write_csv(out / (name+'.csv'), rows)
    (out / 'diagnosis.json').write_text(json.dumps(metrics, indent=2, ensure_ascii=False)+'\n')
    print('原始檔及十二組五分鐘中位數核對通過。分析結果已寫入 analysis。')
    (out / '渲染記憶體趨勢.svg').write_text(chart(tens), encoding='utf-8')
