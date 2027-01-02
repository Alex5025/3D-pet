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
  assert.ok(await run("return all('.reviewFiles button').length===2&&all('.reviewFiles button').every(b=>b.scrollWidth<=b.clientWidth&&b.getBoundingClientRect().right<=q('aside').getBoundingClientRect().right)"))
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
 // 髮尾可因枕頭而向上移動，瀏海不應被當成衣料往被內拉。
 await visit('sleep')
 report.bedHair=await run(`return [0,5.4,12].map(t=>{
  lab.seek(t)
  return [...lab.people,lab.beds.guest].map(a=>{
   const hair=[],v=lab.wp(a.head)
   a.root.traverse(n=>{
    if(!n.isSkinnedMesh)return
    const {index,groups,attributes:{position}}=n.geometry
    const rows=groups.length?groups:[{start:0,count:index?.count??position.count,materialIndex:0}]
    for(const g of rows){
     if(!/hair/i.test([n.material].flat()[g.materialIndex]?.name))continue
     const ids=new Set()
     for(let i=g.start;i<g.start+g.count;i++)ids.add(index?index.getX(i):i)
     for(const i of ids)hair.push([n,i,n.getVertexPosition(i,v).applyMatrix4(n.matrixWorld).y])
    }
   })
   a.adjustBed()
   let drop=0
   for(const [n,i,y] of hair)drop=Math.max(drop,n.getVertexPosition(i,v).applyMatrix4(n.matrixWorld).y-y)
   a.adjustBed(a.bed)
   return {vertices:hair.length,dropMm:drop*1000}
  })
 })`)
 assert.ok(report.bedHair.flat().every(m=>m.vertices>0&&m.dropMm<.5),'三床髮絲檢查失敗')
 // 使用舊版逐件儲存鍵，隔離模擬十筆既有審核和一筆物件動作。
 const original=await run(`
  const actors=lab.shows.slice(0,10).map(d=>d.id),props=[lab.clipRows[0].id]
  for(const [group,ids] of Object.entries({actors,props}))for(const id of ids)
   localStorage.setItem('3d-pet:house:motion-review:v1:'+group+':'+id,'1')
  localStorage.setItem('unrelated','unchanged')
  return {actors,props}
 `)
 await visit('sofa')
 assert.equal(await run('return status()'),'審核通過 10 / 21')
 await capture('progress')
 const file=path.join(T,'review-backup.json')
 const download=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('進度下載逾時')),10000)
  win.webContents.session.once('will-download',(_event,item)=>{
   item.setSavePath(file)
   item.once('done',(_ev,state)=>{clearTimeout(timer);resolve([state,item.getFilename()])})
  })
 })
 await run("filter('無結果');q('#reviewExport').click()")
 const [done,filename]=await download
 assert.equal(done,'completed');assert.match(filename,/^日式箱庭－審核進度-.*\.json$/)
 const text=fs.readFileSync(file,'utf8'),data=JSON.parse(text)
 assert.deepEqual(data,{format:'3d-pet:house:motion-review',version:1,exportedAt:data.exportedAt,...original})
 assert.ok(Number.isFinite(Date.parse(data.exportedAt)))
 const load=contents=>run(`return (async()=>{
  const input=q('#reviewFile'),dt=new DataTransfer()
  dt.items.add(new File([${JSON.stringify(contents)}],'review.json',{type:'application/json'}))
  input.files=dt.files
  await input.onchange({target:input})
  const open=q('#reviewConfirm').open
  return [open,q(open?'#reviewPreview':'#reviewMessage').textContent,status(),input.value]
 })()`)
 const base=await run(`filter('');boxes()[0].click();boxes()[10].click();q('#prop').click();lab.play(false)
  boxes()[0].click();boxes()[1].click();q('#role').click();lab.play(false);lab.seek(1.23)
  return [checked(),state()]`)
 const preview=await load(text)
 assert.deepEqual([preview[0],preview[2],preview[3]],[true,'審核通過 10 / 21',''])
 assert.match(preview[1],/角色互動 1 筆、物件動作 1 筆/)
 assert.deepEqual(await run("q('#reviewCancel').click();return [checked(),state()]"),base)
 for(const bad of ['{','{}',JSON.stringify({...data,version:2}),JSON.stringify({...data,props:[null]})]){
  assert.equal((await load(bad))[0],false)
  assert.deepEqual(await run("return [checked(),state()]"),base)
 }
 const mixed=await load(JSON.stringify({...data,actors:[...data.actors,original.actors[0],'unknown']}))
 assert.match(mixed[1],/略過 1 筆/)
 await run("q('#reviewCancel').click()")
 assert.deepEqual(await load(text),preview)
 const result=await run("q('#reviewMerge').click();return [status(),q('#reviewMessage').textContent,state()]")
 assert.equal(result[0],'審核通過 11 / 21');assert.match(result[1],/已補勾 2 筆/);assert.deepEqual(result[2],base[1])
 assert.equal((await load(text))[0],false)
 await visit('sofa')
 const restored=await run(`const ids=()=>boxes().slice(0,checked().length).map(b=>b.dataset.review)
  const a=[status(),JSON.stringify(ids())===JSON.stringify(checked())]
  q('#prop').click();lab.play(false)
  return [...a,status(),JSON.stringify(ids())===JSON.stringify(checked()),localStorage.getItem('unrelated')]`)
 assert.deepEqual(restored,['審核通過 11 / 21',true,'審核通過 2 / 104',true,'unchanged'])
 report.progress={filename,preview,result,restored}
 assert.deepEqual(report.errors,[])
 fs.writeFileSync(path.join(T,prefix+'.json'),JSON.stringify(report,null,2));console.log('OK',prefix,report.widths,report.reload)
 app.exit(0)
}).catch(e=>{console.error(e,JSON.stringify(report).slice(-850));app.exit(1)})
