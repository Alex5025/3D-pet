const {app,BrowserWindow}=require('electron')
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const source=path.resolve(process.argv.at(-2)),T=path.resolve(process.argv.at(-1)),prefix='review'
fs.mkdirSync(T,{recursive:true})
const report={date:new Date().toISOString(),sha256:crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),errors:[]}
app.setPath('userData',path.join(T,'test-storage-'+prefix));app.dock?.hide();app.commandLine.appendSwitch('num-raster-threads','2')
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1450,height:920,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false,partition:'review-'+Date.now()}})
 win.webContents.on('console-message',ev=>{if(ev.level==='error')report.errors.push(ev.message.slice(0,124))})
 const ev=code=>win.webContents.executeJavaScript(code),pause=ms=>new Promise(r=>setTimeout(r,ms))
 const run=code=>ev(`(()=>{const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],boxes=()=>all('#items input[type=checkbox]'),checked=()=>boxes().filter(b=>b.checked).map(b=>b.dataset.review),status=()=>q('#reviewCount').textContent,filter=s=>{q('#search').value=s;q('#search').dispatchEvent(new Event('input'))},state=()=>[location.hash,q('#slider').value,q('#name').textContent,q('#toggle').textContent,q('#items').scrollTop];${code}})()`)
 const visit=async(hash)=>{await win.loadURL("about:blank");await win.loadFile(source,{hash});await ev('lab.ready');await ev('lab.play(false);1')}
 const capture=async name=>{await pause(125);const rect=await run("const {x,y,width,height}=q('aside').getBoundingClientRect();return {x:Math.floor(x-2),y:Math.floor(y-2),width:Math.ceil(width+4),height:Math.ceil(height+4)}");fs.writeFileSync(path.join(T,prefix+'-'+name+'.png'),(await win.webContents.capturePage(rect)).toPNG())}
 await visit('sofa')
 report.start=await run("return [boxes().length,status(),checked(),q('#reviewWarning').hidden,all('#items button input').length]")
 assert.deepEqual(report.start,[21,'審核通過 0 / 21',[],true,0])
 report.mark=await run(`lab.seek(1.4); const a=state();boxes()[0].click();boxes()[2].closest('label').click();const b=state();return [a,b,status(),checked(),boxes()[0].getAttribute('aria-label')]`)
 assert.deepEqual(report.mark[0],report.mark[1]);assert.equal(report.mark[2],'審核通過 2 / 21')
 assert.equal(report.mark[3].length,2);assert.ok(report.mark[4].includes('審核通過'))
 await capture('list')
 report.running=await run("lab.play(true);const t=state();boxes()[1].click();boxes()[1].click();const n=state();lab.play(false);return [t,n]")
 assert.deepEqual(...report.running);assert.equal(report.running[0][3],'暫停')
 report.search=await run("const row=q('#items .reviewRow:nth-child(3) strong').textContent;filter(row);let stats=[boxes().length,q('#items .rowItem span').textContent,checked(),status()];boxes()[0].click();filter('___none');stats.push(boxes().length,status());filter('');stats.push(checked());return stats")
 assert.deepEqual(report.search,[1,'03',[report.mark[3][1]],'審核通過 2 / 21',0,'審核通過 1 / 21',[report.mark[3][0]]])
 report.navigation=await run("q('#items .reviewRow:nth-child(2) button').click();lab.play(false);const first=location.hash;q('#next').click();lab.play(false);const second=location.hash;q('#prev').click();lab.play(false);return [first,second,location.hash,checked(),lab.shows[1].id,lab.shows[2].id]")
 const [f,s,r,c,id,id2]=report.navigation
 assert.deepEqual([f,s,r,c],['#'+id,'#'+id2,'#'+id,[report.mark[3][0]]])
 report.props=await run("const a=boxes().map(b=>b.dataset.review);q('#prop').click();lab.play(false);const b=boxes().map(b=>b.dataset.review);const pre=status();boxes()[103].click();const seen=checked();filter(lab.clipRows[103].id);const match=checked();filter('');return [b.length,pre,status(),seen,match,new Set([...a,...b]).size]")
 assert.deepEqual(report.props.slice(0,3),[104,'審核通過 0 / 104','審核通過 1 / 104']);assert.equal(report.props[3].length,1);assert.deepEqual(report.props[3],report.props[4]);assert.equal(report.props[5],125)
 report.widths=[]
 for(const width of [1450,1024,851,850,390,320]){
  win.webContents.enableDeviceEmulation({screenPosition:'desktop',screenSize:{width,height:880},viewSize:{width,height:880},deviceScaleFactor:1,viewPosition:{x:0,y:0},scale:1});for(let i=0;i<15;i++){await pause(45);if(await ev("innerWidth")==width)break}await pause(80)
  const info=await run("const items=q('#items'),allFit=boxes().every(b=>{const r=b.getBoundingClientRect(),p=b.parentNode.nextElementSibling.getBoundingClientRect();return r.width>15&&r.right<p.left&&p.right<=items.getBoundingClientRect().right+1});return [innerWidth,items.clientWidth,items.scrollWidth,allFit]")
  report.widths.push(info);assert.equal(info[0],width);assert.equal(info[1],info[2]);assert.ok(info[3])
 }
 win.webContents.disableDeviceEmulation()
 await visit('item-serve-2.68')
 report.reload=await run("const a=[status(),checked(),q('#slider').value];q('#prop').click();lab.play(false);a.push(status(),checked());boxes()[103].click();q('#role').click();lab.play(false);boxes()[0].click();a.push(status());return a")
 assert.deepEqual(report.reload,['審核通過 1 / 21',[report.mark[3][0]],'2.68','審核通過 1 / 104',report.props[3],'審核通過 0 / 21'])
 await visit('sofa')
 report.unchecked=await run("const a=checked();q('#prop').click();lab.play(false);return [a,checked()]")
 assert.deepEqual(report.unchecked,[[],[]])
 report.fallback=await run("Storage.prototype.setItem=()=>{throw Error('blocked')};boxes()[0].click();filter('zzzz');filter('');return [boxes()[0].checked,!q('#reviewWarning').hidden,status()]")
 assert.deepEqual(report.fallback,[true,true,'審核通過 1 / 104'])
 assert.deepEqual(report.errors,[])
 fs.writeFileSync(path.join(T,prefix+'.json'),JSON.stringify(report,null,2));console.log('OK',prefix,report.widths,report.reload)
 app.exit(0)
}).catch(e=>{console.error(e,JSON.stringify(report).slice(-850));app.exit(1)})
