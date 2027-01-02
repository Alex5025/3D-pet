const {app,BrowserWindow}=require('electron')
const fs=require('node:fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const file=path.resolve(process.argv.at(-2)),T=path.resolve(process.argv.at(-1)),pass='inventory'
fs.mkdirSync(T,{recursive:true})
const data={date:new Date().toISOString(),sha:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),errors:[]}
app.setPath('userData',T+'/ideas-test');app.dock?.hide()
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:1280,height:950,show:false,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false,partition:'int28-'+Date.now()}})
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 w.webContents.on('console-message',e=>{if(e.level==='error')data.errors.push(e.message.slice(0,120))})
 const ev=code=>w.webContents.executeJavaScript(code)
 const run=code=>ev(`(async()=>{const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)],part=i=>qa('.part')[i],choose=(i,v)=>part(i).querySelector('input[value="'+v+'"]').click(),text=(i,str)=>{let a=part(i).querySelector('textarea');a.value=str;a.dispatchEvent(new Event('input',{bubbles:true}))},closeIt=()=>new Promise(r=>{$('dialog').addEventListener('close',()=>r(),{once:true});$('close').click()}),states=()=>qa('.part').map(p=>[p.dataset.id,p.querySelector('input:checked').value,p.querySelector('textarea').value]),search=s=>{$('q').value=s;$('q').oninput()},dec=v=>q('[data-choice="'+v+'"]').click();${code}})()`)
 const visit=async()=>{await w.loadURL('about:blank');await w.loadFile(file)}
 const pic=async id=>{await pause(120);fs.writeFileSync(T+'/'+pass+id+'.png',(await w.webContents.capturePage()).toPNG())}
 await visit()
 data.forms=await run(`const ids=new Set();let total=0;for(const card of qa('.card')){
 card.click();for(const p of qa('.part')){
 if(p.querySelectorAll('input[type=radio]').length!==3||p.querySelectorAll('textarea').length!==1||!p.querySelector('input[value=wait]').checked||p.querySelector('textarea').value)throw Error(p.dataset.id)
 if(p.querySelector('label.ideaLabel').control!==p.querySelector('textarea'))throw Error('incorrect label')
 ids.add(p.dataset.id);total++
 }
 $('close').click()
 }
 return [total,ids.size,qa('.card').length,$('result').textContent]`)
 assert.deepEqual(data.forms,[652,652,86,'全屋　86 組 · 652 件'])
 await pause(80)
 const sample='拿起拾音臂，對準唱片。\n「試聽」, "播放" <b>文字</b> & 🎵'
 data.entries=await run(`$('startIdeas').click();choose(0,'yes');text(0,${JSON.stringify(sample)});choose(1,'no');text(2,'=記得把唱片放回封套');choose(2,'yes');choose(2,'wait');return [states(),$('groupDone').textContent,$('prevGroup').disabled]`)
 assert.equal(data.entries[1],'已決定 2 / 3 件');assert.deepEqual(data.entries[0].map(a=>a[1]),['yes','no','wait'])
 assert.equal(data.entries[0][0][2],sample);assert.ok(data.entries[2])
 await pic('Example')
 data.back=await run(`$('nextGroup').click();if(qa('.part').length!==1)throw Error('next');$('prevGroup').click();const s=states();await closeIt();return [s,qa('#decisions span').map(b=>+b.textContent)]`)
 assert.deepEqual(data.back,[data.entries[0],[652,650,1,1,2]])
 await visit()
 data.persist=await run(`q('.card').click();const s=states();await closeIt();return s`)
 assert.deepEqual(data.persist,data.entries[0])
 data.filter=await run(`const counts=[];for(const v of ['yes','no','written','wait','']){dec(v);counts.push(count(filtered))}search('試聽');counts.push(count(filtered));$('reset').click();$('listview').click();const l=q('.compact .card');l.click();if(states()[0][1]!=='yes')throw Error('compact');await closeIt();$('listview').click();return counts`)
 assert.deepEqual(data.filter,[1,1,2,650,652,1])
 const csv=await run("return csv()");fs.writeFileSync(T+'/'+pass+'.csv',csv)
 data.big=await run(`q('[data-n="9"]').click();choose(145,'yes');text(145,'最後一本');const id=part(145).dataset.id;await closeIt();search(id);q('.card').click();const s=states();choose(0,'wait');text(0,'');await closeIt();$('reset').click();return [id,s]`)
 assert.deepEqual(data.big[1],[[data.big[0],'yes','最後一本']])
 data.dimensions=[]
 for(const width of [1280,920,600,390,320]){
  w.webContents.enableDeviceEmulation({screenPosition:'desktop',screenSize:{width,height:840},viewSize:{width,height:840},deviceScaleFactor:1,viewPosition:{x:0,y:0},scale:1})
  await pause(120)
  const dimensions=await run(`const d=[innerWidth,document.body.scrollWidth];search('街機');q('.card').click();const p=$('panel');d.push(p.clientWidth,p.scrollWidth,qa('.part').every(x=>x.querySelector('textarea').clientWidth>200));return d`)
  data.dimensions.push(dimensions)
  if(width===390)await pic('Mobile')
  assert.ok(dimensions[0]===width&&dimensions[1]===width&&dimensions[2]===dimensions[3]&&dimensions[4],JSON.stringify(dimensions))
  await run("await closeIt();$('reset').click()")
 }
 data.blocked=await run(`Storage.prototype.setItem=()=>{throw Error('write disabled')};dec('no');q('.card').click();text(0,'獨立測試');choose(0,'yes');const a=[$('saveState').hasAttribute('data-warn'),states()[0][2]];await closeIt();return [...a,!$('saveWarning').hidden,count(filtered)]`)
 assert.deepEqual(data.blocked,[true,'獨立測試',true,0])
 assert.deepEqual(data.errors,[])
 fs.writeFileSync(T+'/'+pass+'.json',JSON.stringify(data,null,2))
 console.log(pass,data.forms,data.filter,data.dimensions,data.blocked);app.exit(0)
}).catch(e=>{console.error(e,JSON.stringify(data).slice(-590));app.exit(1)})
