"""高畫質空屋一小時資料離線重算。不會啟動 Electron。"""
from pathlib import Path
import csv,datetime as dt,json,statistics as st,math,collections,sys
base=Path(__file__).resolve().parent
raw=base/'raw'
MiB=2**20
load=lambda f:json.loads(f.read_text())
def lines(s):
 f=raw/('high60.'+s)
 return [json.loads(l)for l in f.read_text().splitlines() if l] if f.exists() else []
def utc(t):return dt.datetime.fromtimestamp(t/1000,dt.timezone.utc).isoformat(timespec='milliseconds')
def quant(x,p):return sorted(x)[max(0,math.ceil(len(x)*p)-1)] if x else None
def clean(x):
 if isinstance(x,float):return round(x,6)
 if isinstance(x,list):return [clean(i) for i in x]
 if isinstance(x,dict):return {k:clean(v) for k,v in x.items()}
 return x
def save(name,rows,cols):
 with (base/(name+'.csv')).open('w',encoding='utf-8-sig',newline='')as out:
  writer=csv.writer(out);writer.writerow(['序']+list(cols.values()))
  for i,r in enumerate(rows,1):writer.writerow([i]+[clean(r.get(k))for k in cols])
def values(rows,k):return [r[k]for r in rows if r.get(k)!=None]
def avg(x):return st.mean(x) if x else None
def peak(x):return max(x) if x else None
def stats(x):
 if not x:return {}
 return dict(n=len(x),mean=avg(x),low=min(x),p10=quant(x,.1),p50=st.median(x),p95=quant(x,.95),p99=quant(x,.99),peak=peak(x))
def core():
 env=load(base/'session'/'inputs.json')
 a=load(raw/'high60.json')
 proc=lines('proc');foots={t:m for t,phase,m in lines('mem')};sysd={r['ms']:r for r in lines('mem.system')}
 data=[];prev=None
 for sample in proc:
  t=sample['t'];p={str(m['p']):m for m in sample['m']};mem=foots.get(t,{});s=sysd.get(t,{})
  row=dict(t=t,utc=utc(sample['utc']),sec=(t-a['steadyAt'])/1e3,phase=sample['stage'],thermal=sample['thermal'],battery=sample['battery'],delay=s.get('delay_ms'))
  flags=[]
  if mem and set(mem)==set(p) and all(not v[2] and v[0]>0 for v in mem.values()):
   for k,v in mem.items():
    key=p[k]['t']
    row[key]=row.get(key,0)+v[0]/MiB
   row['foot']=sum(v[0]for v in mem.values())/MiB;row['rss']=sum(v[1]for v in mem.values())/MiB
   row['pct']=row['foot']*100*MiB/env['memory']
  else:flags.append('記憶體缺樣')
  if prev and prev['stage']==sample['stage']:
   width=(t-prev['t'])/1000;row['width']=width
   q={str(x['p']):x for x in prev['m']}
   if width<=0 or width>1.75:flags.append('間隔異常')
   elif set(p)==set(q) and all(p[k]['time']>=q[k]['time']for k in p):
    row['cpu']=100*sum(v['time']-q[k]['time']for k,v in p.items())/width
    row['norm']=row['cpu']/env['logical']
   else:flags.append('程序或CPU計數變更')
   prevsys=sysd.get(prev['t'],{})
   elapsed=s.get('utc',0)-prevsys.get('utc',0)
   ids=[k for k,item in p.items() if item['t']=='GPU']
   if 0<elapsed<1.75 and ids and all(k in s.get('bench',{})and k in prevsys.get('bench',{})and prevsys['bench'][k][0]+s['bench'][k][1]==s['bench'][k][0] and s['bench'][k][0]>0 for k in ids)and not s.get('counter',{}).get('resets'):
    row['metal']=sum(x[1]for x in s['bench'].values())/1e6/elapsed
    row['gshare']=row['metal']/10;row['external']=s['other']/1e6/elapsed;row['gt']=elapsed
   else:flags.append('GPU 計數異常')
  else:flags.append('階段起點')
  if 'vm' in s:row.update(device=s['gpu'][0],recovery=s['gpu'][3],pressure=s.get('pressure'),swap=s['swapMiB'],swapIn=s['vm']['Swapins'],swapOut=s['vm']['Swapouts'],comp=s['vm']['Pages occupied by compressor']*env['pagesize']/MiB)
  if 'error'in s:flags.append('系統取樣失敗')
  row['note']='、'.join(flags);prev=sample;data.append(row)
 steady=[r for r in data if r['phase']=='steady' and 0<r['sec']<=3600]
 blocks=lines('blocks');tail=lines('tail')
 queries={i:v for b in blocks+tail for i,t,v in b['gpu'] if v is not None and v>=0}
 for b in blocks:
  q=[queries[i] for i in range(b['first'],b['first']+b['frames']) if i in queries]
  dts=[d/1000 for d in b['dt']]
  b.update(fps=b['frames']*1e3/b['ms'],elapsed=b['at']/1e3,nq=len(q),gpuMean=avg(q),gpuP95=quant(q,.95),gpuMax=peak(q),intervalP95=quant(dts,.95),jsMin=min(m[1]for m in b['mem'])/MiB,js=b['heap']/MiB,geometries=b['info']['geometries'],textures=b['info']['textures'],released=b['release']['released'],hashTime=utc(b['utc']))
 def describe(i,j):
  d=[r for r in steady if i*60<r['sec']<=j*60];seq=blocks[6*i:6*j]
  start=seq[0]['first'];end=seq[-1]['first']+seq[-1]['frames']
  gpu=[queries[idx]for idx in range(start,end) if idx in queries]
  ret=dict(start=i+1,end=j,n=len(d),total=end-start,fps=(end-start)*1e3/sum(b['ms']for b in seq),slow=sum(b['slow']for b in seq),maxGap=max(b['gap']for b in seq),shader=stats(gpu),lowHeap=avg(values(seq,'jsMin')),thermal=dict(collections.Counter(values(d,'thermal'))))
  for k in ['foot','rss','pct','GPU','Tab','Browser','Utility','cpu','norm','metal','gshare','external','device','pressure','swap','comp']:
   ret[k]=stats(values(d,k))
  return ret
 return a,data,steady,blocks,tail,queries,describe
def main():
 a,data,d,bl,tail,qu,desc=core()
 minutes=len(bl)//6
 if minutes<1:print(len(bl),'blocks');return
 def flatten(r):
  m={k:r[k]for k in ('start','end','fps','total','slow','maxGap','lowHeap','n')}
  for k in ('foot','GPU','Tab','cpu','norm','metal','gshare','shader','device','pct','external'):
   for sub in ('mean','p10','p50','p95','peak'):m[k+sub]=r[k].get(sub)
  m['thermal']=json.dumps(r['thermal']);return m
 permin=[flatten(desc(i,i+1))for i in range(minutes)]
 groups=[flatten(desc(i,i+5))for i in range(0,minutes-4,5)]
 total=desc(0,minutes)
 print('minutes',minutes,'frames',total['total'],'samples',len(d),'GPU queries',len(qu),'thermal',total['thermal'])
 for r in groups:
  print(r['start'],r['end'],*[round(r[k],2) for k in ('footp50','footp10','footpeak','Tabp50','GPUp50','cpumean','metalmean','shadermean','fps')])
 if minutes!=60 or 'ended' not in a:return
 assert len(bl)==360 and len(tail)==1 and not a['errors']
 save('逐秒紀錄',data,dict(utc='UTC',sec='距起點秒',phase='階段',width='間隔秒',foot='實體 MiB',pct='MEM %',rss='RSS MiB',Tab='渲染頁面 MiB',GPU='GPU 程序 MiB',Browser='主程序 MiB',Utility='輔助程序 MiB',cpu='CPU 單核基準 %',norm='CPU 全機基準 %',metal='Metal 毫秒每秒',gshare='GPU 時間占比 %',external='其他程序 GPU 毫秒每秒',device='全機 GPU %',pressure='記憶體壓力代碼',comp='壓縮器 MiB',swap='交換空間 MiB',swapIn='累計交換讀入頁',swapOut='累計交換寫出頁',thermal='熱狀態',battery='電池供電',delay='取樣耗時毫秒',note='備註'))
 save('每十秒渲染',bl,dict(hashTime='UTC',elapsed='經過秒',frames='幀數',fps='FPS',sim='模擬秒',intervalP95='幀間距P95毫秒',gap='最長幀間距毫秒',slow='超過50毫秒幀數',nq='GPU 有效筆數',gpuMean='WebGL平均毫秒',gpuP95='WebGL P95毫秒',gpuMax='WebGL最高毫秒',lo='繪製次數最小',hi='繪製次數最大',minTri='三角面最少',maxTri='三角面最多',js='JS堆 MiB',jsMin='區間JS堆低點 MiB',textures='紋理計數',geometries='幾何計數',programs='著色程序',released='已釋放影像',playing='動畫數',occupants='寵物數',partial='累計局部',full='累計全幅',fallback='累計回退',disjoint='計時不連續',miss='查詢缺樣'))
 cols=dict(start='起始分鐘',end='結束分鐘',n='樣本數',footmean='平均實體 MiB',footp10='P10 MiB',footp50='中位 MiB',footp95='P95 MiB',footpeak='峰值 MiB',pctmean='平均 MEM %',GPUp50='GPU 程序中位 MiB',Tabp50='渲染頁面中位 MiB',lowHeap='JS 低點平均 MiB',cpumean='平均單核 CPU %',cpup95='單核 CPU P95 %',normmean='平均全機基準 CPU %',metalmean='平均 GPU 毫秒每秒',gsharemean='GPU 時間占比 %',shadermean='平均每幀 GPU 毫秒',shaderp95='每幀 GPU P95',externalmean='外部 GPU 毫秒每秒',devicemean='全機 GPU %',fps='FPS',total='幀數',slow='超過50毫秒幀數',maxGap='最大幀間距毫秒',thermal='熱狀態筆數')
 save('每分鐘',permin,cols);save('每五分鐘',groups,cols)
 def slope(seq,k):
  y=values(seq,k);x=list(range(len(y)))
  return st.linear_regression(x,y).slope
 status=dict(total=total,groups=groups,first=desc(0,5),last=desc(55,60),last30=desc(30,60),slopeMiBMin={str(n):{k:slope(permin[-n:],k)for k in ['footp50','footp10','Tabp50','GPUp50']}for n in [60,30,15]},duration=bl[-1]['elapsed'],wall=(a['endUTC']-a['steadyUTC'])/1e3,flags=dict(collections.Counter(x['note']for x in d if x['note'])),cpuN=len(values(d,'cpu')),metalN=len(values(d,'metal')),thermal=dict(collections.Counter(values(d,'thermal'))),power=dict(collections.Counter(values(d,'battery'))),pressure=dict(collections.Counter(values(d,'pressure'))),swapout=values(d,'swapOut')[-1]-values(d,'swapOut')[0],maxGapSec=peak(values(d,'width')),queryCount=len(qu),queryMiss=sum(b['miss']for b in bl),pending=len(tail[0]['pending']),types={k:sorted(set(values(bl,k))) for k in ['lo','hi','quality','msaa','shadow','occupants','playing','geometries','textures','released','programs','fallback']},intervals=stats([v/1000 for b in bl for v in b['dt']]))
 (base/'summary.json').write_text(json.dumps(clean(status),ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
