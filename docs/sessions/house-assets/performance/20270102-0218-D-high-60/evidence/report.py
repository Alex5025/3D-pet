"""從已核對的長測紀錄輸出本機報告。"""
from pathlib import Path as F
import json,csv,math,html,datetime
import verify
p=F(__file__).resolve().parent
def put(f,data):(p/f).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def iso(ms):return datetime.datetime.fromtimestamp(ms/1000,datetime.timezone.utc).isoformat(timespec='milliseconds')
def fmt(n):return f'{n:.2f}'
def read(f):return json.loads((p/f).read_text())
checked=verify.validate()
put('verification.json',checked)
d=read('summary.json');a=read('raw/high60.json');env=read('session/inputs.json')
t=d['total'];g=d['groups'];u=g[0];v=g[-1]
with (p/'每分鐘.csv').open(encoding='utf-8-sig')as f: m=list(csv.DictReader(f))
manifest=dict(title='高畫質 D 版空屋｜一小時穩定性測試',condition='高畫質 100%・1547 × 870・4× MSAA・2048 陰影・25 段動畫・延伸螢幕隱藏視窗・零入住',report='一小時測試報告.html',availability='原始取樣、逐秒及每分鐘表、幀間距與 GPU 計時、靜態區域重用及貼圖釋放驗證、離線檢查。',platform=env['macos'],electron=a['version'],timeZone='UTC',modelHashes={env['hashes']['session/house.glb']:'D 版空屋試作 GLB'},start=a['started'],end=a['ended'],steadyStart=iso(a['steadyUTC']),steadyEnd=iso(a['endUTC']),results=t,validated=checked)
put('manifest.json',manifest)
def chart(key,title,unit,desc,color):
 nums=[float(x[key])for x in m];lo=min(nums);hi=max(nums)
 step=10**math.floor(math.log10(max(.0001,hi-lo)/3))
 step*=next(x for x in [1,2,2.5,5,10] if 4*step*x>=hi-lo)
 floor=math.floor((lo-.04*(hi-lo))/step)*step
 top=math.ceil((hi+.04*(hi-lo))/step)*step
 if top==floor:top+=step
 def x(i):return 53+545*i/59
 def y(n):return 142-(n-floor)*120/(top-floor)
 pts=' '.join(f'{x(i):.1f},{y(n):.2f}'for i,n in enumerate(nums))
 guides=''.join(f'<path d="M53 {y(n):.1f} H598" stroke="#e5e6df"/><text x="45" y="{y(n)+4:.1f}" text-anchor="end">{n:g}</text>' for n in [floor+j*step for j in range(round((top-floor)/step)+1)])
 ticks=''.join(f'<text x="{x(i-1):.1f}" y="164" text-anchor="middle">{i}</text>'for i in [1,10,20,30,40,50,60])
 markers=''.join(f'<circle cx="{x(i):.2f}" cy="{y(n):.2f}" r="5" fill="{color}" fill-opacity="0"><title>第 {i+1} 分鐘　{n:.2f} {unit}</title></circle>' for i,n in enumerate(nums))
 return f'<article><h3>{title}</h3><small>{desc}</small><svg role="img" aria-label="{title} {desc}" viewBox="0 0 620 178">{guides}{ticks}<polygon fill="{color}" opacity=".08" points="53,142 {pts} 598,142"/><polyline fill="none" stroke="{color}" stroke-width="2.6" points="{pts}"/>{markers}</svg></article>'
charts=''.join(chart(*v) for v in [
 ('中位 MiB','實體記憶體 · MiB','MiB','每分鐘中位數。後半小時仍緩慢上升。','#b54a22'),
 ('平均單核 CPU %','CPU · %','%','每分鐘平均，100% 代表一個核心。','#246058'),
 ('平均 GPU 毫秒每秒','程序 GPU 時間 · ms/s','ms/s','Metal 累計時間除以取樣間隔，包含此預覽的 GPU 工作。','#365b92'),
 ('平均每幀 GPU 毫秒','每幀 GPU 時間 · ms','ms','每分鐘 WebGL 查詢平均，用於觀察渲染耗時。','#64528a')])
rows=''.join('<tr><td>'+str(i)+'</td><td>'+str(r['start'])+'–'+str(r['end'])+'</td>'+''.join('<td>'+fmt(r[k])+'</td>'for k in ['footp50','footp10','footpeak','Tabp50','GPUp50','normmean','metalmean','shadermean','fps'])+'</tr>'for i,r in enumerate(g,1))
cards=''.join(f'<div><small>{label}</small><b>{num}</b><small>{detail}</small></div>'for label,num,detail in [
('平均實體記憶體',f"{t['foot']['mean']:.1f} MiB",f"占 32 GiB 的 {t['pct']['mean']:.2f}% · 峰值 {t['foot']['peak']:.1f} MiB"),
('平均 CPU',f"{t['norm']['mean']:.2f}%",f"全機 10 核基準 · 單核 {t['cpu']['mean']:.2f}%"),
('GPU 時間占比',f"{t['gshare']['mean']:.2f}%",f"程序每秒 {t['metal']['mean']:.1f} ms · P95 {t['metal']['p95']:.1f} ms"),
('渲染速度',f"{t['fps']:.2f} FPS",f"共 {t['total']:,} 幀 · GPU 平均 {t['shader']['mean']:.2f} ms/幀")])
nav=''.join(f'<a href="{f}">{label}</a>'for f,label in [('每五分鐘.csv','每五分鐘'),('每分鐘.csv','每分鐘'),('逐秒紀錄.csv','逐秒數據'),('每十秒渲染.csv','渲染紀錄'),('raw/high60.blocks','原始幀資料'),('summary.json','統計摘要'),('verification.json','獨立驗證'),('test-plan.txt','測試計畫'),('說明.txt','封存說明')])
page="""<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>高畫質 D 版空屋｜一小時測試</title>
<style>
*{box-sizing:border-box}body{background:#f5f5f0;color:#203735;font:16px/1.7 system-ui,'PingFang TC',sans-serif;margin:0;font-variant-numeric:tabular-nums}main{margin:auto;max-width:1200px;padding:3vw}h1{font-size:clamp(28px,4vw,44px);line-height:1.25;letter-spacing:-.03em;margin:12px 0}h2{font-size:22px;margin:32px 0 6px}p{margin:.45em 0}small,svg text{color:#526967;fill:#526967;font-weight:500}strong{color:#9c3813}header{border-top:4px solid #244d47;padding-top:18px}section,article,.scroll{border-radius:14px;background:white;border:1px solid #e0e3db;padding:20px}section{margin:20px 0}section.metrics{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(215px,1fr))}b{font-size:28px;display:block}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(410px,100%),1fr));gap:12px;margin:12px 0}h3{font-size:17px;margin:0}svg{width:100%;display:block;font-size:12px;margin-top:6px}circle:hover{fill-opacity:1}table{width:100%;white-space:nowrap;border-collapse:collapse;font-size:14px}th,td{text-align:right;padding:7px 9px;border-bottom:1px solid #edf0eb}th{color:#536864}tr:last-child{background:#f1f6ed}.scroll{overflow:auto;padding:10px;margin-top:12px}nav{display:flex;gap:16px;flex-wrap:wrap;margin-top:18px}a{color:#21605a;text-underline-offset:4px}li{margin-bottom:7px}article,.metrics,tr{break-inside:avoid}@media print{main{padding:0}.grid{grid-template-columns:1fr 1fr}th,td{font-size:10px;padding:4px}nav{display:none}}
</style></head>"""
page+=f"""<body><main><header><small>3D-pet　/　D 版隔離試作　/　2027-01-02　02:18:54 至 03:18:54 UTC</small><h1>高畫質空屋運行一小時</h1><p>Apple M4，32 GiB，延伸螢幕隱藏視窗。100% 大小，1547 × 870，4× MSAA，2048 陰影，25 段動畫，沒有寵物。</p></header>
<section class="metrics">{cards}</section>
<section><strong>畫面與幀率通過檢查，記憶體仍未持平。</strong><p>首尾各五分鐘的實體記憶體中位數由 {u['footp50']:.1f} 升到 {v['footp50']:.1f} MiB，增加 {v['footp50']-u['footp50']:.1f} MiB。渲染頁面增加 {v['Tabp50']-u['Tabp50']:.1f} MiB，GPU 程序增加 {v['GPUp50']-u['GPUp50']:.1f} MiB。各分項取中位數，合計可能略有差異。</p>
<p>最後 30 分鐘，每分鐘中位數的線性趨勢為 +{d['slopeMiBMin']['30']['footp50']:.3f} MiB／分，低點 P10 也在上升。GPU 程序同期中位數大致持平。建議優先查渲染頁面配置與保留的記憶體。這一小時不足以判定記憶體洩漏或推算全天累積量。</p></section>
<h2>每分鐘趨勢</h2><small>橫軸為第 1 至 60 分鐘。各圖使用獨立刻度，將指標停在資料點上可查看數值。</small>
<div class="grid">{charts}</div>
<h2>每五分鐘的表現</h2><small>記憶體單位為 MiB。CPU 以全機 10 核為 100%。Metal 為此實例的毫秒／秒，WebGL 為毫秒／幀。</small>
<div class="scroll"><table><thead><tr><th>序</th><th>分鐘</th><th>中位數</th><th>P10</th><th>峰值</th><th>渲染中位</th><th>GPU 中位</th><th>CPU %</th><th>Metal</th><th>WebGL</th><th>FPS</th></tr></thead><tbody>{rows}</tbody></table></div>
<h2>驗證與限制</h2>
<ol><li>預熱 30 秒另計，連續量測 {d['wall']:.3f} 秒。取得 {t['n']:,} 筆程序記憶體、{d['cpuN']:,} 個 CPU 與 GPU 時間區間、{d['queryCount']:,} 筆 WebGL 計時。系統取樣間隔最長 {d['maxGapSec']:.3f} 秒。四個程序身分穩定，全程未顯示或聚焦視窗。</li>
<li>上傳後釋放 62 張解碼影像，保留約 20.6 MiB 壓縮來源。預檢 190 幀與全幅原版逐像素一致，另外重解貼圖與模擬 WebGL 中斷復原後，畫面雜湊都相符。長測中每幀繪製 1,243 次，未退回全幅，幀間距 P95 為 {d['intervals']['p95']:.1f} ms，最長 {t['maxGap']:.1f} ms。</li>
<li>全機 GPU 平均 {t['device']['mean']:.1f}%，包含其他程式。程序 GPU 時間占比是 Metal 累計時間與經過時間的比值，不能從全機百分比直接扣除。WebGL 計時另列。CPU 以活動監視器的單核心基準平均 {t['cpu']['mean']:.2f}%，峰值 {t['cpu']['peak']:.2f}%。</li>
<li>全機記憶體壓力取樣均正常，沒有新增交換寫出。系統熱狀態有 4 段 fair，累計約 9 分 34 秒，其餘為 nominal。未出現 serious 或 critical。其他程序也在運作，無法單獨歸因。</li>
<li>本次只測優化版，沒有配對的原版一小時對照。所有數字限於本機、本次場景與隱藏視窗。未測主螢幕觀感、寵物入住、頻繁拖動或整機睡眠喚醒。未套用至正式檔。</li></ol>
<nav>{nav}</nav></main></body></html>"""
(p/manifest['report']).write_text(page)
(p/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
