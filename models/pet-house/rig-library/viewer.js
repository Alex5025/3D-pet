'use strict';
const $ = q => document.querySelector(q);
const { rooms, seats, basic, pairs } = window.houseCatalog;
const link = (p, name) => '<a href="'+p+'">'+name+'</a>';
const trigger = id => '<button data-clip="'+id+'">看骨架</button>';
const groups = [
  ['共用', [['chairs','椅坐姿勢'],['basic','基礎動作'],['pairs','全部情境動作']]],
  ...[['1f','一樓'],['2f','二樓'],['out','戶外']].map(([prefix,title]) =>
    [title, rooms.filter(r=>r.zone===prefix).map(r=>[r.id,r.title])]),
];
for (const [title, opts] of groups) {
  $('#areas').insertAdjacentHTML('beforeend','<h3>'+title+'</h3>'+opts.map(([id,t])=>link('#'+id,t)).join(''));
  $('#room').insertAdjacentHTML('beforeend','<optgroup label="'+title+'">'+opts.map(([id,t])=>'<option value="'+id+'">'+t+'</option>').join('')+'</optgroup>');
}
$('#room').onchange = event => { location.hash = event.target.value; };
$('#grid').innerHTML = seats.map(p=>'<div class="card"><img src="previews/'+p.id+'-front.webp" alt="'+p.title+'"><div><h3><span>'+p.id.slice(-2)+'</span>'+p.title+'</h3><p>'+p.note+'</p><div class="actions">'+trigger(p.id)+link(p.file,'VRMA')+'</div></div></div>').join('');
function motion(p) {
  const pair = Boolean(p.clips);
  const title = pair ? p.rooms.map(r=>rooms.find(v=>v.id===r).title).join(' · ')+'　' : '';
  const files = pair ? link(p.clips[0].file.replace('-A.vrma','.blend'),'Blender')+
    p.clips.map((clip,i)=>link(clip.file,'角色 '+'ABC'[i])).join('') : link(p.file,'VRMA');
  return '<div class="motion"><div class="row"><div><h3>'+p.title+'</h3><p>'+title+Number(p.seconds.toFixed(2))+' 秒</p></div><div class="actions">'+trigger(pair?p.id:'loop-'+p.id)+files+'</div></div>'+
    (pair ? '<details><summary>場景物件</summary><code>'+p.objects.join(' · ')+'</code></details>' : '')+'</div>';
}
function show() {
  const requested = location.hash.slice(1);
  if (requested === 'guide' && $('#room').selectedIndex > 0) return;
  const id = groups.some(([,items]) => items.some(([key])=>key===requested)) ? requested : 'chairs';
  const room = rooms.find(r=>r.id===id);
  $('#room').value = id;
  document.querySelectorAll('nav a').forEach(a=>a.toggleAttribute('aria-current',a.hash==='#'+id));
  $('#heading').innerHTML = room ? '<div class="row"><h2>'+room.title+'</h2>'+link('rooms/'+room.id+'/index.json','房間清冊')+'</div>' : '';
  if (room && !room.groups.length) $('#heading').insertAdjacentHTML('beforeend','<p>本區目前只列共用姿勢供參考，尚未製作專屬互動或校正家具接觸。</p>');
  const list = pairs.filter(p=>id==='pairs'||room?.groups.includes(p.id));
  const loops = basic.filter(p=>id==='basic'||room?.basic.includes(p.id));
  $('#pairs').innerHTML = list.length ? '<h2>情境互動</h2>'+list.map(motion).join('') : '';
  $('#basic').innerHTML = loops.length ? '<div class="row"><h2>共用基礎動作</h2>'+link('shared/basic.blend','開啟基礎動作 ↗')+'</div>'+loops.map(motion).join('') : '';
  $('#chairs').hidden = id!=='chairs' && !room?.seats.length;
}
window.addEventListener('hashchange',()=>{
  show();
  if(location.hash!=='#guide')window.scrollTo(0,0);
});
show();
for(const b of document.querySelectorAll('[data-view]')) b.onclick = () => {
  for(const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button===b));
  document.querySelectorAll('.card img').forEach((img,i)=>{
    img.src = 'previews/'+seats[i].id+'-'+b.dataset.view+'.webp';
  });
};
let loading;
function getMotions(){
  return loading ??= new Promise((resolve,reject)=>{
    const tag = document.createElement('script');
    tag.src = 'previews/motion.js';
    tag.onload = () => resolve(window.houseMotion);
    tag.onerror = reject;
    document.head.append(tag);
  });
}
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const player = $('#player'), slider = $('#time');
let data, yaw, pitch, raf, last, drag;
function reset() {
  yaw = data.yaw;
  data.zoom = data.baseZoom;
  data.panX = data.panY = 0;
  pitch = data.chair ? .16 : .29;
  draw();
}
function draw() {
  const {tracks, joints, center, zoom, duration} = data;
  ctx.clearRect(0,0,1100,700);
  const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(pitch),v=Math.sin(pitch);
  const project = ([x,y,z])=>{
    x-=center[0]; y-=center[1]; z-=center[2];
    return [550+data.panX+zoom*(x*c-z*s),350+data.panY-zoom*(y*u-(x*s+z*c)*v),y*v+(x*s+z*c)*u];
  };
  function stroke(a,b,col,w){
    ctx.lineWidth=w; ctx.strokeStyle=col; ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
  }
  if(data.chair){
    for(const x of [-255,255])for(const z of [-170,220]){
      stroke(project([x,0,z]),project([x,z<0?900:432,z]),'#b6a994',4);
      stroke(project([x,432,z]),project([-x,432,z]),'#b6a994',4);
      stroke(project([x,432,-170]),project([x,432,220]),'#b6a994',4);
    }
    stroke(project([-255,900,-170]),project([255,900,-170]),'#b6a994',4);
  }
  const segments=[];
  for(const [k,track] of tracks.entries()){
    const time=Number(slider.value)*(track.length/joints.length/3-1);
    const l=Math.floor(time),r=Math.ceil(time),f=time-l;
    const points=joints.map((_,i)=>project([0,1,2].map(j=>
      (1-f)*track[3*(l*joints.length+i)+j]+f*track[3*(r*joints.length+i)+j])));
    joints.forEach(([name,parent],i)=>{
      if(parent<0)return;
      const detail=/Finger|Thumb|Little|Index|Ring|Middle|Eye/.test(name);
      segments.push([points[parent],points[i],detail?4:11,k]);
    });
  }
  segments.sort((a,b)=>a[0][2]+a[1][2]-b[0][2]-b[1][2]);
  for(const [a,b,w,k] of segments){
    const color=['#156159','#b25735','#70529e'][k];
    stroke(a,b,color,w);
    ctx.fillStyle='#fffdf6';ctx.beginPath();ctx.arc(b[0],b[1],w*.37,0,2*Math.PI);ctx.fill();
    ctx.strokeStyle=color;ctx.lineWidth=w*.25;ctx.stroke();
  }
  $('output').textContent=(Number(slider.value)*duration).toFixed(1)+' / '+duration.toFixed(1)+' 秒';
}
function pause() {
  cancelAnimationFrame(raf);raf=null;$('#play').textContent='播放';
}
function tick(now){
  slider.value=(Number(slider.value)+(now-last)/1000/data.duration)%1;
  last=now;draw();raf=requestAnimationFrame(tick);
}
$('#play').onclick=()=>{
  if(raf!=null)return pause();
  last=performance.now();raf=requestAnimationFrame(tick);$('#play').textContent='暫停';
};
slider.oninput=()=>{pause();draw();};
$('#close').onclick=()=>player.close();
player.onclose=pause;
$('#reset').onclick=reset;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch,data.panX,data.panY,e.shiftKey];};
canvas.onlostpointercapture=()=>{drag=null;};
canvas.onpointermove=e=>{
  if(!drag)return;
  if (drag[6]) {
    data.panX = drag[4] + (e.clientX-drag[0])*1100/canvas.clientWidth;
    data.panY = drag[5] + (e.clientY-drag[1])*700/canvas.clientHeight;
    draw();return;
  }
  yaw=drag[2]-.009*(e.clientX-drag[0]);pitch=Math.max(-1.5,Math.min(1.5,drag[3]+.008*(e.clientY-drag[1])));draw();
};
canvas.onwheel = e => {
  e.preventDefault();
  data.zoom = Math.max(.55*data.baseZoom,Math.min(data.baseZoom*10,data.zoom*Math.exp(-e.deltaY*.002)));
  draw();
};
document.addEventListener('click',async e=>{
  const id=e.target.dataset.clip;
  if(!id)return;
  const item=id.startsWith('loop-') ? basic.find(p=>p.id===id.slice(5)) : [...pairs,...seats].find(p=>p.id===id);
  const motion=await getMotions();
  const chair=Boolean(item.seat);
  const tracks=(item.clips??[item]).map(v=>new Int16Array(Uint8Array.from(atob(motion[v.file]),c=>c.charCodeAt(0)).buffer));
  const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
  for(const t of tracks)t.forEach((v,i)=>{const a=i%3;min[a]=Math.min(min[a],v);max[a]=Math.max(max[a],v);});
  const center=min.map((x,i)=>(x+max[i])/2);
  const zoom=610/Math.hypot(...min.map((x,i)=>max[i]-x));
  let angle = chair ? 0 : .5;
  if (tracks.length===2) {
    const dx=tracks[1][0]-tracks[0][0], dz=tracks[1][2]-tracks[0][2];
    if (Math.hypot(dx,dz)>100) angle = Math.atan2(-dz,dx)+.15;
  }
  data={chair,tracks,center,zoom,baseZoom:zoom,yaw:angle,joints:chair?motion.pose:motion.body,duration:item.seconds??1};
  $('#now').textContent=item.title;
  $('#legend').textContent=(['青色 A','赭色 B','紫色 C'].slice(0,tracks.length).join('　')+'　·　')+'拖曳旋轉，Shift 拖曳平移，滾輪縮放';
  $('.transport').hidden=chair;
  slider.value=0;pause();reset();player.showModal();
});
