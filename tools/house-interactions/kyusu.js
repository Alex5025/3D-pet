import * as T from 'three';

// 沿用暖桌試作的朱泥壺輪廓。截面單位為毫米，局部 -X 指向右手，+Z 指向出水方向。
const V = (...args) => new T.Vector3(...args);
const P = Math.PI, s = Math.sin, c = Math.cos;

export function makeKyusu(parent){
  const group=new T.Group(),pot=new T.Group(),cap=new T.Group(),sieve=new T.Group()
  group.name='暖桌・橫手急須';pot.name='朱泥橫手急須';cap.name='活動壺蓋';sieve.name='手持茶濾'
  parent.add(group);group.add(pot,sieve);pot.add(cap)
  const mat=(color,r=.59,m=.01)=>new T.MeshStandardMaterial({color,roughness:r,metalness:m})
  const shu=mat(0xad492c),rim=mat(0xbf5731,.48),umber=mat(0x742a19),hollow=mat(0x431a11),bronze=mat(0xc0914a,.36,.64),dark=mat(0x79462c,.48)
  const add=(parent,name,g,m,x=0,y=0,z=0)=>{
    const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=!m.transparent;o.name=name;o.position.set(x,y,z);parent.add(o);return o
  }
  const turn=(parent,name,rows,m,N=48)=>add(parent,name,new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(.001*r,.001*y)),N),m)
  const ring=(parent,name,r,y,t,m)=>{const o=add(parent,name,new T.TorusGeometry(r*.001,t*.001,6,48),m,0,y*.001);o.rotation.x=P/2;return o}
  turn(pot,'扁腹壺身',[[0,3],[37,3],[41,2.8],[42,0],[46,0],[47,3.2],[51,4.3],[61,8],[70,13],[76,20],[79,28],[79.6,35],[78.5,42],[75,49],[68,56],[60,61],[54,64],[53,67],[52,68],[49,68],[48,67],[48,61],[57,57],[66,51],[72,43],[74,35],[73,26],[67,18],[58,13],[45,9],[0,8]],shu)
  ring(pot,'肩部弦紋',68,55.9,.55,umber)
  ring(pot,'口沿',52.3,67.3,.88,rim)
  turn(cap,'合口蓋',[[0,65],[45,65],[46,62],[47.2,62],[47.4,68.3],[51,68.4],[52,69.4],[51.8,70.6],[49,72.2],[40,75],[29,77],[16,78.2],[0,78.6]],shu)
  ring(cap,'蓋緣弦紋',49.6,71.85,.49,umber)
  turn(cap,'圓摘',[[0,78],[11,78],[11,79.4],[8,81],[7,84],[8,86],[11.8,88.5],[12.4,91],[11,93.4],[8,94.7],[0,95.3]],rim,32)
  const hole=add(cap,'氣孔內緣',new T.CylinderGeometry(.0021,.0015,.0007,16),hollow,0,.0766,.032)
  hole.rotation.x=.19
  const et=add(cap,'氣孔圈',new T.TorusGeometry(.00225,.00034,6,18),rim,0,.0768,.032);et.rotation.x=-P/2+.19
  // 每一圈沿管道截面生成，繞過唇口後折回內壁，外壁與內壁不共面。
  function tube(name,rows,isHandle){
    const g=new T.BufferGeometry(),verts=[],ind=[],N=24
    for(const [j,[d,y,r,angle]] of rows.entries()){
      for(let k=0;k<N;k++){
        const a=2*P*k/N
        verts.push(r*c(a)/1000,(y+r*s(a)*c(angle))/1000,(d-r*s(a)*s(angle))/1000)
        if(!j)continue
        const i=(j-1)*N+k,h=(j-1)*N+(k+1)%N
        ind.push(i,h,i+N,h,h+N,i+N)
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(ind);g.computeVertexNormals()
    const obj=add(pot,name,g,shu)
    if(isHandle)obj.rotation.y=-P/2
    return obj
  }
  const rimY=79,rimZ=122
  tube('上揚壺嘴',[[60,31,0,0],[63,32,22,.31],[73,34,21,.38],[84,39,16.5,.53],[95,47,12.5,.72],[104,56,9.9,.86],[111,65,8.4,.94],[117,73,8.1,.94],[121,78,9.4,.96],[rimZ,rimY,9.35,.96],[rimZ,rimY,7.6,.96],[117,73,6.1,.94],[111,65,6.4,.94],[104,56,7.9,.86],[95,47,10,.72],[85,39,13.8,.53],[82,38,0,.51]],false)
  tube('右橫柄',[[55,40,0,0],[57,41,24,.21],[67,44,23,.23],[76,46,19,.16],[84,47,15.8,.115],[93,48,13.85,.09],[114,50,13.5,.09],[138,52,14.4,.09],[153,53.3,16.2,.09],[162,54,18.6,.09],[165,54.4,18.8,.09],[167,54.6,17.6,.09],[167,54.6,14.2,.09],[165,54.4,13.4,.09],[153,53.3,11.9,.09],[114,50,10.1,.09],[91,48,10,.09],[80,46,0,.09]],true)
  for(const [i,x] of [152,155].entries()){
    const stripe=add(pot,'柄尾輪紋'+i,new T.TorusGeometry(.0162+.0006*i,.0006,6,24),umber,-.001*x,.0533+.0003*i,0)
    stripe.rotation.y=-P/2;stripe.rotation.z=.09
  }
  // 取實際口緣中心當作茶流起點。握點位在橫柄的細頸。
  const lip=V(0,rimY*.001,rimZ*.001),shaft=V(-.107,.049,0)
  const wire=(name,points,r,m=bronze)=>{
    const path=new T.CatmullRomCurve3(points)
    return add(sieve,name,new T.TubeGeometry(path,Math.max(points.length*2,5),r,6,false),m)
  }
  ring(sieve,'茶濾外圈',34,0,1.8,bronze)
  ring(sieve,'茶濾束圈',32,-4,.9,bronze)
  const fine=mat(0xaf8249,.45,.45)
  fine.transparent=true;fine.opacity=.30;fine.side=T.DoubleSide;fine.depthWrite=false
  turn(sieve,'茶濾網面',[[0,-29],[11,-27],[19,-24],[26,-19],[30,-13],[32,-5],[33,0]],fine,32)
  const net=[],pt=(a,b)=>V(.033*c(a)*s(b),-.029*c(b),.033*s(a)*s(b))
  const line=(x,y)=>net.push(...x.toArray(),...y.toArray())
  for(let j=1;j<=12;j++)for(let i=0;i<40;i++){
    const a=i*P/20,b=j*P/24
    line(pt(a,b),pt(a+P/20,b));line(pt(a,b),pt(a,b-P/24))
  }
  const grid=new T.BufferGeometry();grid.setAttribute('position',new T.Float32BufferAttribute(net,3))
  const mesh=new T.LineSegments(grid,new T.LineBasicMaterial({color:0x9d7438,transparent:true,opacity:.61}));mesh.name='金屬編網';sieve.add(mesh)
  for(const d of [-1,1])wire('濾柄銅絲'+d,[V(.032,0,.009*d),V(.05,.004,.007*d),V(.082,.007,.003*d)],.00145)
  const stick=add(sieve,'茶濾木握把',new T.CylinderGeometry(.0078,.006,.085,16),dark,.116,.008,0);stick.rotation.z=-P/2
  for(const x of [.078,.152]){
    const band=add(sieve,'黃銅箍'+x,new T.CylinderGeometry(x>.1?.008:.0064,x>.1?.008:.0064,.005,16),bronze,x,.008,0);band.rotation.z=P/2
  }
  const holder=turn(group,'茶濾托碟',[[0,0],[25,0],[33,7],[39,24],[41,31],[42,32],[40,33],[38,30],[31,10],[24,4],[0,4]],mat(0x839489),32)
  const liquid=new T.MeshStandardMaterial({color:0xc8d954,roughness:.18,transparent:true,opacity:.89})
  const jet=new T.CylinderGeometry(.0027,.00205,1,10)
  const stream=[0,1].map(i=>add(group,'煎茶水柱'+i,jet,liquid))
  return {group,pot,sieve,holder,stream,lip,shaft}
}

// 接觸檢查在器具的局部空間進行，截面半徑包含凸紋與少量淨空。
// 以相鄰外輪廓線段的最近點限制袖口和手指，不改動骨頭或握點。
const profile = [[46,0],[52,4],[62,8],[71,13],[77,20],[80,28],[80.6,35],[79.5,42],
  [76,49],[69.5,56],[61,62],[54,65],[53.5,70],[50,73],[40,76],[29,78],[16,79],[0,79.6]];
function clearClay(v) {
  const radial = Math.hypot(v.x, v.z);
  if (radial > 81 || v.y > 80 || v.y < 0) return;
  let j = 1;
  while (j < profile.length && v.y > profile[j][1]) j++;
  if (j === profile.length) return;
  const [r0,y0] = profile[j-1], [r1,y1] = profile[j];
  if (radial >= r0 + (r1-r0)*(v.y-y0)/(y1-y0)) return;
  let best = Infinity, radius, height;
  for (let i = 1; i < profile.length; i++) {
    const [r,y] = profile[i-1], dr = profile[i][0]-r, dy = profile[i][1]-y;
    const u = T.MathUtils.clamp(((radial-r)*dr+(v.y-y)*dy)/(dr*dr+dy*dy),0,1);
    const d2 = (r+u*dr-radial)**2 + (y+u*dy-v.y)**2;
    if (d2 < best) {
      best = d2;
      radius = r+u*dr;
      height = y+u*dy;
    }
  }
  const scale = radius / Math.max(radial, .001);
  v.set(v.x*scale,height,v.z*scale);
}

// 橫柄與茶濾木柄沿局部 X 軸延伸。取最近軸心，再沿截面的徑向推出。
function clearGrip(v, x, y, radius) {
  const dx = v.x-x, dy = v.y-y, d2 = dx*dx + dy*dy + v.z*v.z;
  if (d2 >= radius*radius) return;
  const scale = radius / Math.sqrt(Math.max(d2, .0001));
  v.set(x+dx*scale, y+dy*scale, v.z*scale);
}

export function teaContact(pt) {
  const potInv = pt.q.clone().invert(), filterInv = pt.q2.clone().invert();
  const point = new T.Vector3(), local = new T.Vector3();
  return (x,y,z,delta) => {
    point.set(x,y,z);
    const pot = point.distanceToSquared(pt.pos) < .19**2;
    const sieve = point.distanceToSquared(pt.filter) < .17**2;
    const plate = y >= pt.plate.y && y < pt.plate.y+.034 && point.distanceToSquared(pt.plate) < .055**2;
    if (!pot && !sieve && !plate) return false;
    if (pot) {
      local.copy(point).sub(pt.pos).applyQuaternion(potInv).multiplyScalar(1000);
      // 壺肩與柄根相連，完成柄部校正後再核對壺腹。
      clearClay(local);
      const axial = T.MathUtils.clamp(-local.x, 58, 166);
      const r = axial < 93 ? 14.5 + .36*(93-axial) : 14.5 + .10*Math.max(0,axial-110);
      clearGrip(local, -axial, 40+.088*axial, r);
      clearClay(local);
      point.copy(local).multiplyScalar(.001).applyQuaternion(pt.q).add(pt.pos);
    }
    if (sieve) {
      local.copy(point).sub(pt.filter).applyQuaternion(filterInv).multiplyScalar(1000);
      clearGrip(local, T.MathUtils.clamp(local.x,76,157), 8, 8.5);
      point.copy(local).multiplyScalar(.001).applyQuaternion(pt.q2).add(pt.filter);
    }
    if (plate) {
      local.copy(point).sub(pt.plate);
      const r = Math.hypot(local.x, local.z);
      if (r < .043 && local.y < .034) {
        if (.034-local.y < .043-r) point.y = pt.plate.y+.034;
        else point.set(pt.plate.x+local.x*.043/r, point.y, pt.plate.z+local.z*.043/r);
      }
    }
    delta.set(x,y,z).sub(point).negate();
    return delta.lengthSq() > 1e-14;
  };
}
