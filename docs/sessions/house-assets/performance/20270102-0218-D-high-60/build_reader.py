"""從已入庫的量測紀錄建立可直接用 file:// 開啟的 HTML，不依賴外部服務。"""
import base64
import csv
import gzip
import hashlib
import io
import json
import re
import tarfile
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
READ = ROOT / '閱讀'
E = ROOT / 'evidence'
A = ROOT / 'analysis'
REPORT = '完整測試報告與趨勢圖'
SECTIONS = ['每五分鐘', '每分鐘', '逐秒數據', '渲染紀錄', '原始幀資料', '統計摘要', '獨立驗證', '測試計畫', '封存說明']
TITLES = {REPORT: '完整報告', 'index': '項目與結果', '記憶體診斷': '記憶體診斷'}
DAY = '2027-01-02'
PERIOD = '02:18:53.924 至 03:18:53.940 UTC'
LOGO = ('<svg width="32" height="27" viewBox="0 0 36 30" aria-hidden="true" fill="none" '
        'stroke="currentColor" stroke-width="2" stroke-linejoin="round">'
        '<path d="M2 14 12 4h12l10 10zm4 0v12h24V14m-16 12v-8h8v8M1 26h34M9 10h18"/></svg>')


def read(path):
    return path.read_text(encoding='utf-8-sig')


def sheet(path):
    return list(csv.reader(io.StringIO(read(path))))


def load(path):
    return json.loads(read(path))


def dump(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def page_path(name):
    return (ROOT if name in ('index', REPORT) else READ) / (name + '.html')


def link(current, target, label=None):
    here, there = page_path(current), page_path(target)
    prefix = '' if here.parent == there.parent else ('../' if here.parent == READ else '閱讀/')
    status = ' aria-current="page"' if current == target else ''
    return f'<a href="{prefix}{there.name}"{status}>{escape(label or TITLES.get(target, target))}</a>'


def page(name, title, intro, content, note='', js=False, standard_header=True):
    path = page_path(name)
    prefix = '' if path.parent == READ else '閱讀/'
    home = '../index.html' if path.parent == READ else 'index.html'
    brand = f'<a class="brand" href="{home}">{LOGO}日式箱庭 · 效能紀錄</a>'
    main_nav = ''.join(link(name, x) for x in TITLES)
    topics = ''.join(link(name, x) for x in SECTIONS)
    header = (f'<header><small>D 版隔離試作　／　{DAY}　{PERIOD}</small>'
              f'<h1>{escape(title)}</h1><p>{intro}</p></header>') if standard_header else ''
    order = ['index', REPORT, '記憶體診斷', *SECTIONS]
    i = order.index(name)
    prev, following = order[i-1], order[(i+1) % len(order)]
    script = f'<script src="{prefix}reader.js" defer></script>' if js else ''
    if not standard_header:
        header, content = content.split('</header>', 1)
        header += '</header>'
    output = f'''<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}｜日式箱庭 · {DAY}</title>
<link rel="stylesheet" href="{prefix}reader.css">{script}</head>
<body><main id="top">
<nav class="top" aria-label="報告導覽">{brand}{main_nav}</nav>
{header}
<nav class="topics" aria-label="測試紀錄">{topics}</nav>
{content}
{note}
<footer>{link(name, prev, '← '+TITLES.get(prev,prev))}<a href="#top">回到頁首 ↑</a>{link(name, following, TITLES.get(following,following)+' →')}</footer>
</main></body></html>
'''
    path.write_text(output, encoding='utf-8')


def grid(name, columns, data, groups, **options):
    seen = {col for _, cols in groups for col in cols}
    if seen != set(range(len(columns))):
        raise ValueError(f'{name} 欄位遺漏或多出 {seen ^ set(range(len(columns)))}')
    spec = escape(dump(dict(name=name, titles=columns, groups=groups, **options)), quote=True)
    raw = dump(data).replace('<', r'\u003c')
    kind = 'application/json'
    if len(raw) > 60000:
        kind = 'application/octet-stream'
        payload = gzip.compress(raw.encode('utf-8'), compresslevel=9, mtime=0)
        encoded = base64.b64encode(payload).decode('ascii')
        raw = '\n' + '\n'.join(encoded[i:i+240] for i in range(0, len(encoded), 240)) + '\n'
    return (f'<div data-grid="{spec}"><noscript>請允許此頁執行本機 JavaScript 以閱讀表格。</noscript>'
            f'<span class="dim">正在讀取本頁資料…</span><script type="{kind}">{raw}</script></div>')


def table(titles, rows, prose=False):
    head = ''.join(f'<th scope="col">{escape(t)}</th>' for t in titles)
    cells = ''.join('<tr>'+''.join(f'<td>{v}</td>' for v in row)+'</tr>\n' for row in rows)
    style = ' class="read"' if prose else ''
    return f'<div class="scroll" tabindex="0"><table{style}><thead><tr>{head}</tr></thead><tbody>{cells}</tbody></table></div>'


def callout(text):
    return '<p class="callout">'+text+'</p>'


def numbered(items):
    return '<ol class="explain">'+''.join('<li>'+s+'</li>' for s in items)+'</ol>'


def documents():
    # Git 內只需已壓縮的原始取樣。先依清冊檢查，無須在原始封存另寫副本。
    hashes = {name: digest for digest, name in
              (line.split('  ', 1) for line in read(E/'SHA256SUMS.txt').splitlines())}
    parts = {}
    with tarfile.open(ROOT/'原始量測.tar.xz', 'r:xz') as pack:
        for name in ('一小時測試報告.html', 'raw/high60.blocks', 'raw/high60.tail'):
            parts[name] = pack.extractfile(name).read()
    parts['逐秒紀錄.csv'] = gzip.decompress((ROOT/'逐秒紀錄.csv.gz').read_bytes())
    for name, data in parts.items():
        if hashlib.sha256(data).hexdigest() != hashes[name]:
            raise ValueError(name)
    return {key: body.decode('utf-8-sig') for key, body in parts.items()}


def overview(original):
    main = original.split('<main>', 1)[1].split('<nav>', 1)[0]
    main = main.replace('02:18:54 至 03:18:54 UTC', PERIOD).replace('3D-pet　/　','')
    if PERIOD not in main:
        raise ValueError('原報告的時間格式已變更')
    main = main.replace('建議優先查渲染頁面配置與保留的記憶體。', link(REPORT, '記憶體診斷', '查看渲染頁面與 JS 堆的分段分析。'))
    page(REPORT, '高畫質空屋運行一小時', '', main,
         '<h2>繼續查閱</h2><div class="links">'+
         ''.join(link(REPORT, x) for x in SECTIONS)+'</div>', standard_header=False)
    records = sheet(ROOT/'測試項目與結果.csv')[1:]
    destinations = ['獨立驗證','獨立驗證','每五分鐘','每五分鐘','每五分鐘','渲染紀錄','逐秒數據','記憶體診斷']
    rows = []
    for r, dest in zip(records, destinations, strict=True):
        tag = 'tag warn' if r[5] == '待確認' else 'tag'
        rows.append([r[0], link('index', dest, r[4]), '<span>'+r[1][11:-1]+'</span><br>'+r[2][11:-1],
                     f'<span class="{tag}">{escape(r[5])}</span>',escape(r[6])])
    page('index','高畫質空屋 · 測試項目與結果',
         'Apple M4，32 GiB。高畫質 100%，1547 × 870，4× MSAA，2048 陰影，25 段動畫，無寵物。',
         callout('一小時量測完成。預檢 190 幀與原版一致。後半小時的渲染記憶體仍緩慢增加，尚無法判定是否洩漏。')
         +'<div class="links">'+link('index',REPORT,'查看完整測試報告與趨勢圖 →')+'</div>'
         +'<h2>八項測試</h2>'+table(['序','項目','開始與結束 UTC','判讀','結果'],rows,True)
         +'<h2>開發注意事項</h2><p><b>熱負載目標（非強制）</b>　長時間運行盡量維持正常或略高，避免嚴重或危急。'
          '若發生，建議記錄起訖時間與場景，比對 CPU、GPU 及其他程式負載。此項供調校參考，不作為驗收或發布門檻。</p>'
          '<p>本次未更動畫質或正式檔。隱藏視窗的結果只用於相同條件下的比較。</p>')


def measures(parts):
    for label, minutes in [('每五分鐘',5),('每分鐘',1)]:
        titles, *rows = sheet(E/(label+'.csv'))
        groups = [
            ('總覽',[0,1,2,3,4,9,15,17,22,26]),
            ('記憶體',[0,1,2,*range(4,13)]),
            ('CPU 與 GPU',[0,1,2,*range(13,22)]),
            ('幀率與熱狀態',[0,1,2,*range(22,27)])]
        page(label,label+'統計',f'每列涵蓋 {minutes} 分鐘，共 {len(rows)} 個區間。第 1 分鐘從正式量測起點算起。',
             grid(label, titles, rows, groups, limit=30),
             '<p class="grid-note">單核 CPU 以一個核心為 100%。全機 CPU 以十核心為基準。GPU 時間占比採本實例 Metal 計時，全機 GPU 包含其他程式。P95 為第 95 百分位數。</p>', True)
    titles,*rows = csv.reader(io.StringIO(parts['逐秒紀錄.csv']))
    page('逐秒數據','逐秒數據','共 3,625 筆。正式量測 3,593 筆，載入 1 筆、預熱 30 筆與收尾 1 筆另計。時間均為 UTC。',
         grid('逐秒數據',titles,rows,[
             ('總覽',[0,1,3,5,6,8,12,15,23]),
             ('記憶體',[0,1,2,5,6,7,8,9,10,11]),
             ('CPU 與 GPU',[0,1,4,*range(12,18)]),
             ('系統與取樣',[0,1,2,3,4,*range(18,27)])],filters=[[3,'階段'],[23,'熱狀態']]),
         '<p class="grid-note">搜尋可輸入 UTC 時間片段，例如 02:45。負秒數代表正式量測前。階段首筆沒有前一筆可計算差值，部分系統項目每五秒才取樣，未取得數值以「—」表示。</p>', True)
    titles,*rows = sheet(E/'每十秒渲染.csv')
    page('渲染紀錄','每十秒渲染紀錄','共 360 段。每段以結束時間標記，累計欄位保留原始計數，包含量測前的預熱。',
         grid('渲染紀錄',titles,rows,[
             ('幀率',[*range(9)]),('GPU 計時',[0,1,9,10,11,12,28,29]),
             ('繪製與資源',[0,1,*range(13,23)]),('動畫與局部重畫',[0,1,*range(23,28)])]),
         '<p class="grid-note">WebGL 計時每兩幀取樣一次。'+link('渲染紀錄','原始幀資料','依幀號查看區段中的實際數值 →')+'</p>', True)
    blocks = [json.loads(line) for line in parts['raw/high60.blocks'].splitlines()]
    if json.loads(parts['raw/high60.tail'])['gpu']:
        raise ValueError('需額外對齊收尾樣本')
    total = sum(b['frames'] for b in blocks)
    if len(blocks)!=360 or total!=108000 or len({x[0] for b in blocks for x in b['gpu']})!=54000:
        raise ValueError('原始取樣不完整')
    page('原始幀資料','原始幀資料','108,000 幀 · 360 個十秒區段 · 54,000 筆 GPU 計時。輸入 0 到 107999 的原始幀號可直接跳轉。',
         grid('原始幀資料',['幀號','經過 ms','幀間距 ms','GPU ms','JS 已用 Bytes','JS 堆容量 Bytes'],blocks,
              [('時間',[0,1,2,3]),('記憶體',[0,1,4,5]),('所有欄位',list(range(6)))],frames=True,total=total),
         '<p class="grid-note">經過時間由區段首幀與後續幀間距累加，首幀間距原記為 0。GPU 每兩幀、JS 堆每二十幀取樣一次，「—」代表此幀沒有該項取樣。展開區段可讀原始資料。</p>', True)


def details(label, value):
    return f'<details id="more"><summary>{label}</summary><pre>{escape(json.dumps(value, ensure_ascii=False, indent=2))}</pre></details>'


def summary():
    summary_data = load(E/'summary.json')
    labels = {
        'foot':'實體記憶體 MiB', 'pct':'記憶體 %', 'rss':'常駐記憶體 MiB', 'Tab':'渲染頁面 MiB',
        'GPU':'GPU 程序 MiB', 'Browser':'主程序 MiB', 'Utility':'輔助程序 MiB', 'cpu':'CPU 單核 %',
        'norm':'CPU 全機基準 %', 'metal':'Metal ms/s', 'gshare':'GPU 時間占比 %', 'shader':'WebGL ms/幀',
        'external':'其他程序 GPU ms/s', 'device':'全機 GPU %', 'comp':'系統壓縮器 MiB', 'swap':'交換空間 MiB'
    }
    stats = ['mean','p10','p50','p95','p99','peak']
    sections = []
    for key,title in [('total','全程'),('first','前五分鐘'),('last','最後五分鐘'),('last30','後半小時')]:
        dataset = summary_data[key]
        rows = []
        for i,(name, label) in enumerate(labels.items(),1):
            metric = dataset[name]
            if metric:
                rows.append([i,label,metric['n'],*[format(metric[k],',.3f') for k in stats]])
        tbl = table(['序','指標','樣本','平均','P10','中位數','P95','P99','峰值'],rows)
        sections.append(f'<details {"open" if key=="total" else ""}><summary>{title}　·　第 {dataset["start"]}–{dataset["end"]} 分鐘</summary>{tbl}</details>')
    page('統計摘要','統計摘要','以正式量測的 3,593 筆程序樣本為基礎。CPU 和 Metal 依前後差值計算，共 3,592 個時間區間。',
         callout('平均記憶體 879.75 MiB，平均全機基準 CPU 3.38%，本實例 GPU 時間占比 10.52%。全機 GPU 同時包含其他程式。')+
         ''.join(sections)+details('查看全部統計欄位',summary_data))
    v=load(E/'verification.json')
    h=sheet(E/'preflight/原版逐幀雜湊.csv')
    labels={
        'framesMatch':'與全幅原版一致的預檢幀數','wallSec':'實際量測秒數','samples':'正式程序樣本數',
        'frames':'渲染幀數','validQueries':'有效 WebGL 查詢數','stablePIDs':'取樣期間程序身分穩定',
        'hidden':'測試視窗全程隱藏','meanFootMiB':'實體記憶體平均 MiB',
        'sumCPUcheck':'累計 CPU 時間重算，單核 %','metalMsCheck':'Metal 時間重算，ms/s'
    }
    rows = [[i,label,'是' if v[k] is True else '否' if v[k] is False else f'{v[k]:,.6f}'.rstrip('0').rstrip('.')]
            for i,(k,label) in enumerate(labels.items(),1)]
    page('獨立驗證','獨立驗證','預檢時間為 02:17:55.632 至 02:18:00.903 UTC。另從一小時原始紀錄獨立重算樣本、幀數和資源用量。',
         callout('190 幀像素雜湊全部相符。貼圖重新解碼及 WebGL 中斷復原後畫面一致。此項未驗證長時間記憶體是否洩漏。')+
         table(['序','驗證項目','結果'],rows)+
         '<p class="dim">重算使用整段累計值。統計摘要取各區間平均，兩者可能有微小差異。</p><h2>畫面預檢</h2>'+
         grid('原版逐幀雜湊',h[0],h[1:],[('逐幀比較',list(range(6))),('SHA-256',[0,5,6,7])])+
         details('查看原始驗證數值',v),js=True)


def diagnostic():
    body = (callout('渲染程序的記憶體持續緩慢上升。紀錄尚不足以確認或排除小幅洩漏。')
            +'<figure><img src="../analysis/渲染記憶體趨勢.svg" alt="渲染程序、JS 堆容量及 JS 已用量在一小時內的趨勢"></figure>'
             '<h2>前半小時</h2><p>渲染程序占用與 JS 堆容量的十秒變化量高度同步，相關係數為 0.969。'
             '第 23 分鐘附近，堆容量跳升 25.25 MiB，程序增加 25.83 MiB，與引擎擴充可用容量的情況相符。</p>'
             '<h2>後半小時</h2><p>第 31–35 分鐘與第 56–60 分鐘相比，渲染程序中位數增加 6.41 MiB，JS 堆容量增加 0.25 MiB，'
             'JS 已用量減少 0.11 MiB。程序後半段的趨勢為每分鐘增加 0.266 MiB，不能直接外推到全天。</p>'
             '<p>幾何、貼圖和著色程式數量穩定。現有紀錄缺少物件保留路徑與原生配置堆疊，無法區分瀏覽器快取、配置器保留空間、量測成本或少量物件未釋放。</p>'
             '<h2>分段對照</h2><p class="dim">以量測起點為第 0 秒。JS 堆已包含在程序記憶體內，兩項不可相加。低點為每十秒區間最低已用量的平均。</p>')
    for key in ('每五分鐘','每分鐘','十秒'):
        titles,*rows=sheet(A/(key+'對照.csv'))
        data=grid(key+'對照',titles,rows,[
            ('程序與 JS 堆',[0,1,2,5,6,7,8,9]),('取樣與低點',[0,1,2,3,4,10,11,12])],limit=30)
        body+=f'<details id="{key}" {"open" if key=="每五分鐘" else ""}><summary>{key}對照 · {len(rows)} 筆</summary>{data}</details>'
    page('記憶體診斷','渲染記憶體診斷','3,593 筆程序量測與 5,400 筆 JavaScript 堆取樣。首尾五分鐘的渲染程序中位數由 132.35 升至 190.41 MiB。',
         body+details('查看完整分析數值',load(A/'diagnosis.json')),js=True)


def instructions():
    plan = read(E/'test-plan.txt').splitlines()
    headings = ['執行環境','場景與畫質','預檢及計時','取樣項目','判讀方式','完整性與中止條件']
    body = ''.join(f'<article><h3>{i}　{title}</h3><p>{escape(line.split(". ",1)[1])}</p></article>'
                   for i,(title,line) in enumerate(zip(headings,plan[1:],strict=True),1))
    page('測試計畫','測試計畫',escape(plan[0])+'。預熱 30 秒另計，正式量測 3,600 秒。',
         '<div class="grid">'+body+'</div><h2>開發注意事項</h2>'+
         callout('日常調校以避免嚴重或危急熱狀態為目標，不強制列為驗收門檻。本次測試原有的危急中止條件仍保留。'))
    files=[
        ('測試項目與結果.csv','測試項目與結果'),('evidence/每五分鐘.csv','每五分鐘統計'),
        ('evidence/每分鐘.csv','每分鐘統計'),('逐秒紀錄.csv.gz','逐秒數據（gzip）'),
        ('evidence/每十秒渲染.csv','每十秒渲染'),('原始量測.tar.xz','原始量測及試作程式（tar.xz）'),
        ('evidence/summary.json','統計摘要'),('evidence/verification.json','獨立驗證'),
        ('evidence/test-plan.txt','測試計畫'),('evidence/說明.txt','原始說明'),
        ('evidence/preflight/原版逐幀雜湊.csv','預檢雜湊'),('evidence/manifest.json','量測版本'),
        ('analysis/十秒對照.csv','十秒對照'),('analysis/每分鐘對照.csv','每分鐘對照'),
        ('analysis/每五分鐘對照.csv','每五分鐘對照'),('analysis/diagnosis.json','診斷數值'),
        ('analysis/渲染記憶體趨勢.svg','渲染記憶體趨勢圖'),('evidence/SHA256SUMS.txt','原始資料校驗清冊'),
        ('SHA256SUMS.txt','文件校驗清冊')]
    links=''.join(f'<a class="download" download href="../{path}">{title} ↓</a>' for path,title in files)
    notes=numbered([
        '搬移時請複製整個 20270102-0218-D-high-60 資料夾，保留子目錄。雙擊 index.html 即可離線閱讀，不需要啟動小屋。',
        '頁面導覽使用相對路徑。大型表格只在開啟該頁時解壓，請使用允許本機 JavaScript 且支援 gzip 串流解壓的新版瀏覽器。',
        '正式統計僅使用 steady 階段。原始紀錄共 39 個檔案，22 個檔案保存在兩個壓縮檔內。查閱 HTML 無須還原。',
        '需重算時，在本目錄使用 Python 3.10 以上執行下方指令。重算無須外部模型，完整重跑則需要原測試環境。',
        '清冊分為兩層。頂層清冊核對閱讀版與壓縮檔，原始清冊核對還原後的量測資料。'])
    page('封存說明','封存說明','閱讀版、原始紀錄與離線復核方式。',
         notes+'<pre>shasum -a 256 -c SHA256SUMS.txt\npython3 -B restore.py\n(cd evidence &amp;&amp; shasum -a 256 -c SHA256SUMS.txt)\npython3 -B evidence/verify.py\npython3 -B diagnose.py</pre>'
         '<h2 id="downloads">下載資料</h2><p>以下連結另存原始檔。上方導覽可開啟對應的 HTML 閱讀頁。</p>'
         '<div class="links">'+links+'</div><h2>原始封存備註</h2>'+
         numbered([escape(s.split('. ',1)[1]) for s in read(E/'說明.txt').splitlines()[1:]])+
         details('檢視量測條件與版本',load(E/'manifest.json')))


if __name__ == '__main__':
    READ.mkdir(exist_ok=True)
    parts=documents()
    overview(parts['一小時測試報告.html'])
    measures(parts)
    summary()
    diagnostic()
    instructions()
    print('已建立相對路徑 HTML 閱讀版。')
