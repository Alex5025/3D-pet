"""依原始計數獨立複核，無需再次運行。"""
from pathlib import Path
import csv,collections,statistics as st,math,json,hashlib
base=Path(__file__).resolve().parent
load=lambda f:json.loads((base/f).read_text())
def items(s):return [json.loads(x) for x in (base/'raw'/('high60.'+s)).read_text().splitlines()]
def same(a,b,tol=.0001):assert abs(a-b)<tol,(a,b)
def validate(final=True):
 a=load('raw/high60.json');pre=load('preflight/check1.json');env=load('session/inputs.json')
 assert a['hash']==pre['hash'] and not a['errors'] and not pre['errors'] and pre['everVisible']==False
 for test in (a,pre):
  assert test['display']['secondaryPlaced'] and test['display']['size']==dict(width=1920,height=1080)
  z=test['data']['config']
  assert z['quality']=='high' and z['samples']==4 and z['shadow']==[2048,2048] and z['size']==[1547,870] and z['fps']==30
  assert test['data']['room']['residents']==0 and len(test['data']['room']['ambient'])==25
  assert z['release']['n']==z['release']['total']==z['release']['released']==62
  assert set(test['requested'])=={'/','/bench.js','/mode','/house.glb'}
 check=pre['data']
 assert check['restored']['before']==check['restored']['restored']==check['redecoded']['before']==check['redecoded']['after']
 with (base/'preflight'/'原版逐幀雜湊.csv').open(encoding='utf-8-sig')as inp: hashes=list(csv.reader(inp))[1:]
 assert len(hashes)==len(check['pixelResult'])==190 and all(y[-2]==x[2] for x,y in zip(check['pixelResult'],hashes))
 assert a['validation']['webgl']=='enabled' and a['validation']['good']>=12
 blocks=items('blocks');warm=items('warm');assert len(warm)==3
 n=0;series=[]
 for i,b in enumerate(blocks,1):
  assert b['i']==i and b['first']==n and b['frames']==len(b['dt']) and b['playing']==25 and b['occupants']==0
  assert b['quality']=='high' and b['msaa']==4 and b['shadow']==2048 and b['size']==[1547,870]
  assert b['release']['released']==62 and b['lo']>0 and b['rect'][2]>0 and b['rect'][3]>0 and not b['errors']
  n+=len(b['dt']);series+=b['gpu']
 assert blocks[-1]['partial']+blocks[-1]['full']-warm[-1]['partial']-warm[-1]['full']==n
 assert 0<=blocks[-1]['at']-10000*len(blocks)<1700
 if not final:return
 assert a.get('ended') and a['everVisible']==False and len(blocks)==360 and a['endAt']-a['steadyAt']>=3599999
 assert not a['data']['counts']['lost'] and not a['data']['counts']['err'] and a['data']['counts']['residents']==0
 assert 3599<blocks[-1]['sim']<3601
 result=load('summary.json');whole=result['total'];assert n==whole['total']
 tail,=items('tail');series+=tail['gpu'];assert tail['frames']==n
 valid=[z for i,t,z in series if z!=None and z>=0]
 assert len(series)==len(set(i for i,t,z in series))
 assert len(series)+len(tail['pending'])+sum(b['miss']for b in blocks)==(n+1)//2
 assert len(valid)==whole['shader']['n']
 same(st.mean(valid),whole['shader']['mean'])
 procs=items('proc');sec=[v for v in procs if v['stage']=='steady' and 0<v['t']-a['steadyAt']<=3600000]
 footprints={t:ms for t,stage,ms in items('mem')if stage=='steady'}
 pidsets={tuple(sorted(p['p'] for p in v['m']))for v in sec};assert len(pidsets)==1
 summed={v['t']:sum(footprints[v['t']][str(x['p'])][0]for x in v['m'])/1048576 for v in sec if v['t'] in footprints and all(str(x['p'])in footprints[v['t']] and not footprints[v['t']][str(x['p'])][2]for x in v['m'])}
 assert len(summed)==whole['foot']['n']
 same(st.mean(summed.values()),whole['foot']['mean']);same(st.median(summed.values()),whole['foot']['p50'])
 same(st.mean(summed.values())*104857600/env['memory'],whole['pct']['mean'])
 for j,g in enumerate(result['groups']):
  selected=[v for t,v in summed.items() if j*300000<t-a['steadyAt']<=(j+1)*300000]
  same(st.median(selected),g['footp50']);same(st.mean(selected),g['footmean'])
 def cpu(row):return sum(m['time']for m in row['m'])
 core=(cpu(sec[-1])-cpu(sec[0]))*100000/(sec[-1]['t']-sec[0]['t'])
 sysdata={s['ms']:s for s in items('mem.system') if 'bench'in s}
 g=[sysdata[s['t']] for s in sec if s['t'] in sysdata]
 def elapsedGPU(rec):return sum(v[0] for v in rec['bench'].values())
 gpu=(elapsedGPU(g[-1])-elapsedGPU(g[0]))/1e6/(g[-1]['utc']-g[0]['utc'])
 same(core,whole['cpu']['mean'],.5);same(gpu,whole['metal']['mean'],2)
 for filename,count in [('逐秒紀錄',len(procs)),('每分鐘',60),('每五分鐘',12),('每十秒渲染',360)]:
  with (base/(filename+'.csv')).open(encoding='utf-8-sig')as f:r=list(csv.reader(f))
  assert len(r)==count+1 and len(set(map(len,r)))==1 and all(i==int(row[0])for i,row in enumerate(r[1:],1))
 return dict(samples=len(summed),frames=n,validQueries=len(valid),wallSec=(a['endUTC']-a['steadyUTC'])/1000,meanFootMiB=st.mean(summed.values()),sumCPUcheck=core,metalMsCheck=gpu,stablePIDs=True,hidden=True,framesMatch=190)
if __name__=='__main__':print(json.dumps(validate(),ensure_ascii=False,indent=2))
