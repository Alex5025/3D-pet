import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {VRMLoaderPlugin,VRMUtils,MToonMaterial} from '@pixiv/three-vrm';
const $=id=>document.getElementById(id),V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion(),Y=V(0,1,0),P=Math.PI,cl=x=>Math.min(1,Math.max(0,x)),mix=(a,b,x)=>a+(b-a)*x,sm=x=>(x=cl(x),x*x*(3-2*x)),wp=n=>n.getWorldPosition(V()),dir=a=>V(Math.sin(a),0,Math.cos(a)),rot=(v,a)=>v.applyAxisAngle(Y,a),keyV=(a,b,f)=>a.clone().lerp(b,f)
let t=0,playing=false,big=false,swap=false,cut=true,seekId=0,now,clips=[],elapsed=0,old=0,lock=false,speed=1,focus=null,mode='actors',follow=null,lastLook=null,shot,configuration=0,diag=[],report=[]
const ramp=(a,b,x=t)=>sm((x-a)/(b-a)),pulse=(a,b,c,d)=>ramp(a,b)-ramp(c,d),s=Math.sin,c=Math.cos
const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.03,75),canvas=$('mainView')
const R=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power',preserveDrawingBuffer:true})
R.setPixelRatio(Math.min(1.5,devicePixelRatio));R.outputColorSpace=T.SRGBColorSpace
scene.background=new T.Color(0xeae6dc)
const sun=new T.DirectionalLight(0xfff0d9,1.84);sun.position.set(-3,6,4)
R.shadowMap.enabled=false;R.shadowMap.type=T.PCFShadowMap
sun.castShadow=false;sun.shadow.mapSize.set(512,512);Object.assign(sun.shadow.camera,{near:.3,far:22,left:-4.2,right:4.2,top:4.2,bottom:-4.2});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0004;sun.shadow.normalBias=.012
scene.add(sun.target);scene.add(sun,new T.HemisphereLight(0xfff2e1,0xd5bfa9,1.43))
const orbit=new OrbitControls(camera,canvas)
orbit.minDistance=.32;orbit.maxDistance=45;orbit.maxPolarAngle=P*.54;orbit.zoomToCursor=false
let house,room,mixer;const props=new Map(),people=[],get=id=>props.get(id),cache=new Map(),dirs=new Map(),actions=new Map(),running=new Set(),mutated=new Set()
const b64=id=>{const tag=$(id),raw=atob(tag.textContent),b=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);tag.remove();return b.buffer}
const remember=o=>{o.updateWorldMatrix(true,false);cache.set(o,{position:o.position.clone(),scale:o.scale.clone(),quaternion:o.quaternion.clone(),p:wp(o),visible:o.visible})}
function origin(id){return cache.get(get(id)).p.clone()}
function put(id,p,quat=null,scale=1,show=true){if(capturing)return get(id);
 const o=get(id);mutated.add(o)
 if(p)o.position.copy(o.parent.worldToLocal(p.clone()))
 if(quat)o.quaternion.copy(o.parent.getWorldQuaternion(Q()).invert().multiply(quat))
 o.scale.copy(cache.get(o).scale).multiplyScalar(scale);o.visible=show;o.updateMatrixWorld(true);return o
}
function morph(id,w){if(capturing)return;const o=get(id);mutated.add(o);o.traverse(v=>{if(v.morphTargetInfluences)v.morphTargetInfluences[0]=w})}
function hide(id){if(get(id))put(id,null,null,1,false)}
function clearMoved(){
 contactReset()
 studyRestore()
 resetBedding()
 sakeReset()
 for(const o of mutated){const m=cache.get(o);o.position.copy(m.position);o.scale.copy(m.scale);o.quaternion.copy(m.quaternion);o.visible=m.visible
 if(bathCloths.has(o))o.geometry=bathCloths.get(o).orig
 if(/quilt|beanbag/.test(o.name))o.traverse(n=>n.morphTargetInfluences?.fill(0))
 o.updateMatrixWorld(true)}
 mutated.clear()
}
function anim(name,u,loop=false){if(capturing)return;
 const a=actions.get(name);if(!a)return
 if(!running.has(a)){a.clampWhenFinished=true;a.setLoop(T.LoopOnce,1);a.play();a.paused=true;running.add(a)}
 const l=a.getClip().duration;a.time=loop?((u%l)+l)%l:cl(u)*l
}
function stopAll(){fishReset();for(const a of running)a.stop();running.clear();mixer.update(0);clearMoved()}
function point(b,e,to){
 const a=wp(b),p=wp(e).sub(a).normalize(),v=to.clone().sub(a).normalize()
 const q=Q().setFromUnitVectors(p,v).multiply(b.getWorldQuaternion(Q()))
 b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q));b.updateWorldMatrix(false,false)
}
function ik(a,b,d,goal,hint){
 const o=wp(a),l=wp(b).distanceTo(o),r=wp(b).distanceTo(wp(d)),axis=goal.clone().sub(o)
 const h=T.MathUtils.clamp(axis.length(),Math.abs(l-r)+.001,l+r-.00015)
 axis.normalize()
 const k=(l*l+h*h-r*r)/(2*h)
 hint.addScaledVector(axis,-hint.dot(axis)).normalize()
 point(a,b,o.clone().addScaledVector(axis,k).addScaledVector(hint,Math.sqrt(Math.max(0,l*l-k*k))))
 point(b,d,o.clone().addScaledVector(axis,h))
}
function boneWorld(b,q){b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q));b.updateWorldMatrix(false,false)}
function rigOverlay(r,i){
 const group=new T.Group();scene.add(group);group.name='VRM '+i
 const lines=[],nodes=[],bone=k=>r.vrm.humanoid.getRawBoneNode(k)
 for(const names of [['hips','spine','chest','upperChest','neck','head'],...['left','right'].flatMap(side=>[['hips',side+'UpperLeg',side+'LowerLeg',side+'Foot',side+'Toes'],['chest',side+'Shoulder',side+'UpperArm',side+'LowerArm',side+'Hand',side+'MiddleProximal',side+'MiddleIntermediate',side+'MiddleDistal']])]){
  const arr=names.map(bone).filter(Boolean)
  for(let j=1;j<arr.length;j++)lines.push([arr[j-1],arr[j]])
  for(const b of arr)if(!nodes.includes(b))nodes.push(b)
 }
 const mat=color=>new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true})
 const sticks=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,7),mat(i===2?0xb76ffc:i?0xffb31d:0x00e7ff),lines.length)
 const dots=new T.InstancedMesh(new T.SphereGeometry(.018,10,8),mat(0x04232d),nodes.length)
 const center=new T.InstancedMesh(new T.SphereGeometry(.013,10,8),mat(i===2?0xf7ddff:i?0xffd15d:0xb8ffff),nodes.length)
 ;[sticks,dots,center].forEach((o,k)=>{o.frustumCulled=false;o.renderOrder=9997+k;group.add(o)})
 const mat4=new T.Matrix4()
 return {group,show(v){group.visible=v;if(!v)return
 const map=new Map()
 nodes.forEach((n,k)=>{const p=wp(n);map.set(n,p);mat4.makeTranslation(p.x,p.y,p.z);dots.setMatrixAt(k,mat4);center.setMatrixAt(k,mat4)})
 lines.forEach(([a,b],k)=>{const p=map.get(a),q=map.get(b),v=q.clone().sub(p),len=v.length()
 sticks.setMatrixAt(k,mat4.compose(keyV(p,q,.5),Q().setFromUnitVectors(Y,v.normalize()),V(.008,len,.008)))})
 for(const o of [sticks,dots,center])o.instanceMatrix.needsUpdate=true
 },release(){for(const o of [sticks,dots,center]){o.geometry.dispose();o.material.dispose();o.dispose()}group.removeFromParent()}}
}
function sleeveRollup(a){
 const patches=[]
 const wrist=wp(a.bone('rightHand')),forearm=wp(a.bone('rightLowerArm'))
 const axis=wrist.clone().sub(forearm).normalize(),v=V()
 a.body.traverse(n=>{
  if(!n.isSkinnedMesh)return
  const {index,attributes,groups}=n.geometry,pos=attributes.position,ix=attributes.skinIndex,w=attributes.skinWeight
  const materials=Array.isArray(n.material)?n.material:[n.material]
  const rows=groups.length?groups:[{start:0,count:index?.count||pos.count,materialIndex:0}]
  const vertices=new Set()
  for(const row of rows){
   if(!/Tops.*CLOTH$/.test(materials[row.materialIndex]?.name))continue
   for(let k=row.start;k<row.start+row.count;k++)vertices.add(index?index.getX(k):k)
  }
  if(!vertices.size)return
  const sides=[]
  for(const pref of ['left','right']){
   const hand=wp(a.bone(pref+'Hand')),dir=axis.clone().multiplyScalar(pref==='right'?1:-1)
   const arm=n.skeleton.bones.indexOf(a.vrm.humanoid.getRawBoneNode(pref+'LowerArm'))
   if(arm<0)continue
   const bucket=[];let max=0
   for(const j of vertices){
    n.localToWorld(v.fromBufferAttribute(pos,j));v.sub(hand)
    const d=v.dot(dir)
    if(d<-.165||d>.114||v.addScaledVector(dir,-d).length()>.105)continue
    max=Math.max(max,d);bucket.push([j,d])
   }
   if(max<.038)continue
   for(const [j,d]of bucket){
    const p=V().fromBufferAttribute(pos,j)
    const moved=n.worldToLocal(n.localToWorld(p.clone()).addScaledVector(dir,-(max+.043)*(d+.165)/(max+.165)))
    sides.push([j,p,moved,new T.Vector4().fromBufferAttribute(ix,j),new T.Vector4().fromBufferAttribute(w,j),arm])
   }
  }
  if(sides.length)patches.push({sides,pos,ix,w})
 })
 a.longSleeves=patches.length>0
 let rolled=false
 return active=>{
  if(active===rolled)return
  rolled=active
  for(const {sides,pos,ix,w} of patches){
   for(const [j,from,to,i,weights,arm]of sides){
    const p=active?to:from
    pos.setXYZ(j,p.x,p.y,p.z)
    if(active){ix.setXYZW(j,arm,0,0,0);w.setXYZW(j,1,0,0,0)}
    else{ix.setXYZW(j,i.x,i.y,i.z,i.w);w.setXYZW(j,weights.x,weights.y,weights.z,weights.w)}
   }
   pos.needsUpdate=ix.needsUpdate=w.needsUpdate=true
  }
 }
}
async function avatar(bytes,i,label){
 const manager=new T.LoadingManager();manager.setURLModifier(url=>{if(!/^(blob:|data:)/.test(url))throw Error('請使用已內嵌素材的 VRM');return url});const loader=new GLTFLoader(manager);loader.register(parser=>new VRMLoaderPlugin(parser))
 const gl=await loader.parseAsync(bytes,''),vrm=gl.userData.vrm
 if(!vrm)throw Error('請選取含人形骨架的 VRM 檔案')
 VRMUtils.rotateVRM0(vrm)
 const body=vrm.scene,root=new T.Group();root.add(body);root.updateMatrixWorld(true)
 const bone=k=>vrm.humanoid.getNormalizedBoneNode(k)
 const hip=bone('hips'),head=bone('head'),spine=bone('spine'),chest=bone('chest')||spine
 if(!hip||!head||!spine||['left','right'].some(h=>['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].some(n=>!bone(h+n))))throw Error('角色缺少必要骨骼')
 const span=wp(head).y-wp(bone('leftFoot')).y,scale=(i===2?1.245:i?1.285:1.19)/span
 body.scale.multiplyScalar(scale);root.updateMatrixWorld(true)
 body.position.y=.066-wp(bone('leftFoot')).y;root.updateMatrixWorld(true)
 const limbs=['left','right'].map(x=>{let l={};for(const key of ['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot','MiddleProximal','Toes'])l[key]=bone(x+key)
 l.side=Math.sign(wp(l.UpperLeg).x)||1;l.footQ=l.Foot.getWorldQuaternion(Q());l.handQ=l.Hand.getWorldQuaternion(Q());l.x=wp(l.Foot).x;l.pref=x;return l})
 for(const m of vrm.materials||[])if(m instanceof MToonMaterial)m.update(0)
 body.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.castShadow=true}})
 const a={body,root,vrm,limbs,bone,hip,head,spine,chest,h:wp(hip).y,headY:wp(head).y,base:wp(hip),label,i,sign:vrm.meta.metaVersion==='0'?-1:1}
 a.teaHipDelta=wp(hip).y-wp(limbs[0].UpperLeg).y;if(i<2){fitChef(a);parasolFit(a);studyMeasure(a);measureWalk(a);a.rollUp=sleeveRollup(a)}a.rig=rigOverlay(a,i);scene.add(root);return a
}
// 電視櫃上兩支相鄰的手把共用一處站位。依原始姿態抓取，離櫃後才轉向。
const padInfo=[null,null]
const padTimes=[0,5.66]
function bindGamepad(){
 $('padLens').onchange=()=>{$('reset').click()}
 for(const b of document.querySelectorAll('[data-pad]'))b.onclick=()=>{
  $('padLens').value=b.dataset.lens
  $('reset').click();seek(+b.dataset.pad);play(true)
 }
}
function padCamera(){
 return ({room:now.cam,counter:[4.64,4.363,3.416,.44,.692,1.693],follow:[4.8,4.54,3.4,-.17,.969,1.76],sofa:[6.23,4.332,2.615,-1.77,1.34,2.06]})[$('padLens').value]
}
function padFoot(k,l,v,step,w,world){
 const {dip,turning,clock}=k.pad
 const off=turning*Math.max(0,l.side*s(clock*P*5))
 const dx=l.side*(Math.abs(l.x)+.024+.057*dip)
 const dz=.012+.146*w-.063*dip+.49*k.sit
 v.copy(world(dx,l.stepSole+.07*step+.027*off,dz))
}
// 以綁定姿勢的袖口寬度和裙擺骨骼預留空間。量一次，切換角色後各自重算。
function padFit(a){
 const raw=a.vrm.humanoid.getRawBoneNode('rightHand')
 let skirt=false,wide=false
 a.body.traverse(o=>{
  if(!o.isSkinnedMesh)return
  const bs=o.skeleton.bones
  if(bs.some(b=>/skirtfront/i.test(b.name)))skirt=true
  const j=bs.indexOf(raw)
  if(j<0||wide)return
  const {position,skinWeight,skinIndex}=o.geometry.attributes
  const inv=o.skeleton.boneInverses[j].clone().multiply(o.bindMatrix)
  const v=V()
  for(let k=0;k<position.count;k++){
   if(skinIndex.getX(k)!==j||skinWeight.getX(k)<.35)continue
   v.fromBufferAttribute(position,k).applyMatrix4(inv)
   if(Math.hypot(v.y,v.z)*a.body.scale.x>.064){wide=true;break}
  }
 })
 // 已捲起的袖子沿用一般握姿，寬袖從上方伸手。
 if(a.longSleeves)return {stand:.008,lean:.484,wide:false}
 if(wide)return {stand:.032,lean:.618,wide:true}
 return {stand:skirt?.071:.008,lean:skirt?.634:.484,wide:false}
}
function gamepadActor(a,i){
 const fit=a.controllerFit??=padFit(a)
 const u=t-padTimes[i],id='2f_ps5_pad_'+(1+i),home=origin(id)
 const tilt=i?-1.80:-1.325
 const end=V(6.5,3.652,2+i*1.25).addScaledVector(dir(tilt),.83)
 const begin=i?[5.79,4.07]:[5.712,2.227]
 const waiting=i?ramp(4.92,5.66):1
 const approach=i?-2.236:-.51,back=i?1.926:2.65
 const x=5.012,z=home.z

 const f=path([[0,begin[0],begin[1],approach],[.26,begin[0],begin[1],approach],
  [1.69,x+.045,z+(i?.066:-.076),approach],[1.94,x,z,-P/2],[4.64,x,z,-P/2],
  [5.44,x,z,back-2*P],[6.96,end.x,end.z,back-2*P],[7.68,end.x,end.z,tilt],[9.05,end.x,end.z,tilt]],u)
 // 站定後雙膝彎曲、臀部後移。握牢後先抬離檯面，最後才轉身。
 const dip=ramp(2.02,3.012,u)-ramp(3.76,4.57,u)
 const reach=ramp(2.19,3.034,u),close=ramp(3.02,3.31,u)
 const lift=ramp(3.49,4.54,u)
 const sit=ramp(7.74,9.08,u)-ramp(21.08+i*.61,22.78+i*.61)
 const playing=ramp(14.60,15.12)-ramp(20.72,21.16)
 const turn=ramp(4.62,4.87,u)-ramp(5.28,5.45,u)+ramp(6.96,7.17,u)-ramp(7.48,7.68,u)
 const bend=(.334+.93*(a.h-.826))*dip
 const lean=fit.lean*dip-.17*sit+.365*s(sit*P)
 const k={...f,x:f.x+fit.stand*dip+.060*(1-dip)*(ramp(1.41,1.91,u)-ramp(4.60,5.45,u))-.639*sit*s(tilt),z:f.z-.639*sit*c(tilt),y:3.652,yaw:f.yaw,seat:4.072,sofa:true,sit,lean,bend,fold:.445*dip,
   nod:.112-.086*dip+.048*lift-.165*sit,turn:playing*.069*s(1.87*t+i)+.12*(1-waiting),spread:2.63*dip,
   pad:{id,i,home,clock:u,dip,reach,close,lift,turning:turn,playing}}
 morph('2f_beanbag_'+(i+1),sit)
 act(a,k)
 if(capturing)return
 const label=u<0?'等候':u<2.02?'走向電視櫃':u<3.02?'伸手':u<3.49?'握穩':u<4.62?'提起':u<5.44?'轉身':u<6.96?'走回沙發':u<7.74?'面向電視':u<9.08?'坐下':t<14.6?'等同伴':t<21.08+i*.61?'遊玩':'起身'
 padInfo[i]={id,actor:a.i,clock:u,label,reach,close,lift,sit,pos:k.controller.p.toArray(),goals:a.limbs.map(l=>l.padGoal.toArray())}
 if(i===1){
  $('padStatus').textContent=padInfo.map((p,j)=>(p.actor?'B':'A')+' · '+(j?'霧藍':'白色')+'　'+p.label).join('　　 /　　 ')
  if($('padLens').value==='follow'){
   const near=j=>V(...padInfo[j].pos).addScaledVector(Y,.145)
   follow=near(0).lerp(near(1),ramp(5.47,7.34)).lerp(V(6.13,4.39,2.635),ramp(12.91,14.66))
  }
 }
}
function padCarry(a,k){
 const {id,i,home,dip,lift,reach,close,playing,clock}=k.pad
 const obj=get(id),rest=cache.get(obj).quaternion
 const shoulder=keyV(wp(a.limbs[0].UpperArm),wp(a.limbs[1].UpperArm),.5)
 const carry=shoulder.clone().addScaledVector(a.f,.271+.075*k.sit)
 carry.y-=mix(.201,.149,k.sit)
 carry.y+=.011*s(4*t+i)*playing
 const p=keyV(home,carry,lift)
 p.y+=.083*s(P*lift)
 const turn=axisQ(.138+.122*k.sit+.04*playing*s(4*t+i),k.yaw+P,.035*playing*c(3*t+i))
 const rotation=rest.clone().slerp(turn,lift)
 put(id,p,rotation)
 return {p,rotation,phase:i,reach,close,dip,playWeight:playing}
}

function holdGamepad(r,l,{p,rotation,phase,reach,close,dip,playWeight}){
 const h=-l.side, offset=(x,y,z)=>V(h*x,y,z).applyQuaternion(rotation)
 const at=(x,y,z)=>offset(x,y+Math.max(0,.018-y)*dip,z).add(p),bone=n=>r.bone(l.pref+n)
 const wrist=l.Hand,idx=bone('IndexProximal'),little=bone('LittleProximal'),mid=l.MiddleProximal||idx||little
 const len=mid?wp(mid).distanceTo(wp(wrist)):.055
 const goal=at(.109,.020+(r.controllerFit.wide?.031:.019)*dip,.002)
 const m=goal.clone().add(offset(.019*(1-close),.071*(1-close),.023*(1-close)))
 const arm=wp(l.UpperArm)
 const rest=arm.clone().addScaledVector(r.side,l.side*.079).addScaledVector(r.f,.053-.095*l.side*r.padGait).addScaledVector(Y,-l.armRange+.018)
 const forward=offset(-.04,-.25-(r.controllerFit.wide?2.40:.35)*dip,-1).normalize()
 const dest=keyV(rest,m,reach).addScaledVector(Y,.105*s(P*reach))
 const aim=dest.clone().sub(arm).normalize().lerp(forward,reach).normalize()
 cookwareReach(l,dest,aim)
 const target=dest.clone().addScaledVector(aim,-len)
 ik(l.UpperArm,l.LowerArm,wrist,target,rot(V(l.side*(.75+.36*dip),-1,-.55),r.yaw))
 l.padGoal=goal
 forward.copy(aim)
 const original=wrist.quaternion.clone()
 if(mid){
  point(wrist,mid,wp(wrist).add(forward))
  if(idx&&little){
   const axis=v=>v.addScaledVector(forward,-v.dot(forward)).normalize()
   const from=axis(wp(idx).sub(wp(little))),to=axis(offset(.05,1,-.25))
   const angle=Math.atan2(forward.dot(from.clone().cross(to)),from.dot(to))
   boneWorld(wrist,Q().setFromAxisAngle(forward,angle).multiply(wrist.getWorldQuaternion(Q())))
  }
 }
 wrist.quaternion.copy(original.slerp(wrist.quaternion,reach))
 const fingerWeight=cl(.37*reach+.63*close)
 function wrap(b,next,dest){
  if(!b||!next||!fingerWeight)return
  const q=b.quaternion.clone()
  point(b,next,dest);b.quaternion.copy(q.slerp(b.quaternion,fingerWeight))
 }
 const finger=(name,midGoal,endGoal)=>{
  const a=bone(name+'Proximal'),b=bone(name+'Intermediate'),d=bone(name+'Distal')
  wrap(a,b,midGoal);wrap(b,d,endGoal)
 }
 finger('Index',at(.105,.037,-.026),at(.092,.041,-.046))
 finger('Middle',at(.092,-.008,.002),at(.062,-.006,.003))
 finger('Ring',at(.082,-.007,.022),at(.060,-.006,.021))
 finger('Little',at(.079,-.003,.038),at(.060,.002,.038))
 const thumb=bone('ThumbMetacarpal'),prox=bone('ThumbProximal'),last=bone('ThumbDistal')
 wrap(thumb,prox,at(.083,.068,.027))
 wrap(prox,last,at(.055+.005*playWeight*s(t*5+phase+h),.074,.002))
 r.hands[l.side]=wp(wrist)
}
function graspDrink(r,l,grip,rest){
 const {p,rotation,weight:mixIn,cap}=grip, bone=n=>r.bone(l.pref+n)
 const weight=sm(mixIn/.73),withdraw=1-sm((mixIn-.49)/.51)
 const offset=(...v)=>V(...v).applyQuaternion(rotation)
 const at=(...v)=>offset(...v).add(p)
 const wrist=l.Hand,mid=l.MiddleProximal,idx=bone('IndexProximal'),little=bone('LittleProximal')
 const len=mid?wp(mid).distanceTo(wp(wrist)):.055
 const m=cap?at(.008,.036,.016):at(-.047-.0015*r.i,.065,.008)
 const forward=(cap?offset(-1,-.32,.06):offset(.28,.075,1)).normalize()
 const target=m.clone().addScaledVector(forward,-len)
 if(withdraw>0)target.addScaledVector(cap?(t>13?offset(.014,.148,-.138):offset(.032,.126,-.025)):offset(-.101,.014,-.041),withdraw)
 const neutral=rest.clone().addScaledVector(wp(l.UpperArm).sub(rest).normalize(),.061)
 ik(l.UpperArm,l.LowerArm,wrist,neutral.lerp(target,weight),rot(V(l.side*.76,-1,-.47),r.yaw))
 const saved=[]
 if(weight<1)for(const pref of ['Hand','Index','Middle','Ring','Little','Thumb']){
   for(const part of (pref==='Hand'?['']:['Metacarpal','Proximal','Intermediate','Distal'])){
    if(part==='Metacarpal'&&pref!=='Thumb')continue
    const b=bone(pref+part);if(b)saved.push([b,b.quaternion.clone()])
   }
 }
 if(mid){
   point(wrist,mid,wp(wrist).add(forward))
   if(idx&&little){
    const axis=v=>v.addScaledVector(forward,-v.dot(forward)).normalize()
    const from=axis(wp(idx).sub(wp(little))),to=axis(cap?offset(0,0,-1):offset(0,1,0))
    boneWorld(wrist,Q().setFromAxisAngle(forward,Math.atan2(forward.dot(from.clone().cross(to)),from.dot(to))).multiply(wrist.getWorldQuaternion(Q())))
   }
 }
 const aim=(a,b,v)=>{if(a&&b)point(a,b,v)}
 for(const [j,name] of ['Index','Middle','Ring','Little'].entries()){
   const a=bone(name+'Proximal'),b=bone(name+'Intermediate'),d=bone(name+'Distal')
   if(!a||!b)continue
   if(cap){
    aim(a,b,at(-.021,.022,.007+j*.012))
    aim(b,d,at(-.043,-.003,.008+j*.011))
   }else{
    const pos=wp(a).sub(p).applyQuaternion(rotation.clone().invert())
    let angle=Math.atan2(pos.z,-pos.x)
    const next=(len,delta)=>{
      angle+=2*Math.asin(cl(len/.086))
      return at(-.043*c(angle),pos.y+delta,.043*s(angle))
    }
    aim(a,b,next(wp(a).distanceTo(wp(b)),.001))
    if(d){
      aim(b,d,next(wp(b).distanceTo(wp(d)),0))
      const v=wp(d).sub(wp(b)).normalize(),direction=next(.014,-.002).sub(wp(d)).normalize()
      boneWorld(d,Q().setFromUnitVectors(v,direction).multiply(d.getWorldQuaternion(Q())))
    }
   }
 }
 const thumb=bone('ThumbMetacarpal'),prox=bone('ThumbProximal'),last=bone('ThumbDistal')
 aim(thumb,prox,cap?at(.017,.011,-.027):at(-.011,.083,-.045))
 aim(prox,last,cap?at(-.007,.002,-.034):at(.017,.077,-.040))
 if(weight<1)for(const [b,initial]of saved)b.quaternion.copy(initial.slerp(b.quaternion,weight))
 r.hands[l.side]=wp(wrist)
}
function bathRestHand(r,l){
 const {sit,edge,lap,hook}=r.bathing
 const base=wp(l.UpperArm).addScaledVector(r.side,l.side*.116).addScaledVector(r.f,.103).addScaledVector(Y,-.36)
 const hand=r.place(l.side*.126,.589+.018*r.i,.225)
 return base.lerp(hand,sit).lerp(hook.clone().addScaledVector(r.side,l.side*.161).addScaledVector(Y,.043).addScaledVector(r.f,-.039),edge*.92*(1-sit))
}
function holdBucket(r,l,{bottom,rotation,hold,up},rest){
 const sign=l.side,bone=n=>r.bone(l.pref+n),angle=-.52
 const delta=(x,y,z)=>V(sign*x,y,z).applyQuaternion(rotation)
 const outer=(theta,y,radius)=>bottom.clone().add(delta(radius*c(theta),y,radius*s(theta)))
 const mid=l.MiddleProximal,idx=bone('IndexProximal'),little=bone('LittleProximal')
 const wrist=l.Hand,length=mid?wp(mid).distanceTo(wp(wrist)):.056
 const reach=sm(hold/.88),gap=1-sm((hold-.76)/.24)
 const forward=delta(-s(angle),.01,c(angle)).normalize()
 const grip=outer(angle,.125,.187+.0025*r.i+.055*gap)
 cookwareReach(l,grip,forward)
 const target=grip.clone().addScaledVector(forward,-length).add(delta(.034*gap,0,0))
 const neutral=bathRestHand(r,l)
 ik(l.UpperArm,l.LowerArm,wrist,neutral.lerp(target,reach),rot(V(sign*(.83+.48*up),-.83,.09+.3*up),r.yaw))
 const original=[]
 if(reach<1)for(const name of ['Hand','Index','Middle','Ring','Little','Thumb']){
   for(const segment of name==='Hand'?['']:name==='Thumb'?['Metacarpal','Proximal','Distal']:['Proximal','Intermediate','Distal']){
    const joint=bone(name+segment)
    if(joint)original.push([joint,joint.quaternion.clone()])
   }
 }
 if(mid){
  point(wrist,mid,wp(wrist).add(forward))
  if(idx&&little){
   const project=v=>v.addScaledVector(forward,-v.dot(forward)).normalize()
   const from=project(wp(idx).sub(wp(little))),to=project(delta(0,1,0))
   const twist=Math.atan2(forward.dot(from.clone().cross(to)),from.dot(to))
   boneWorld(wrist,Q().setFromAxisAngle(forward,twist).multiply(wrist.getWorldQuaternion(Q())))
  }
 }
 for(const [j,n]of ['Index','Middle','Ring','Little'].entries()){
  const a=bone(n+'Proximal'),b=bone(n+'Intermediate'),d=bone(n+'Distal')
  if(!a||!b)continue
  const p=wp(a).sub(bottom).applyQuaternion(rotation.clone().invert())
  const start=Math.atan2(p.z,sign*p.x),rad=[.1725,.162,.157,.1545][j]+gap*.055
  const h=p.y-.002
  const theta=start+wp(a).distanceTo(wp(b))/rad
  point(a,b,outer(theta,h,rad+.002))
  if(d){
   const end=theta+wp(b).distanceTo(wp(d))/rad
   point(b,d,outer(end,h,rad))
   const v=wp(d).sub(wp(b)).normalize(),next=outer(end+.092,h,rad).sub(wp(d)).normalize()
   boneWorld(d,Q().setFromUnitVectors(v,next).multiply(d.getWorldQuaternion(Q())))
  }
 }
 const thumb=bone('ThumbMetacarpal'),prox=bone('ThumbProximal'),last=bone('ThumbDistal')
 if(thumb&&prox)point(thumb,prox,outer(angle-.35,.174,.182+.05*gap))
 if(prox&&last)point(prox,last,outer(angle-.27,.19,.167+.05*gap))
 for(const [b,initial]of original)b.quaternion.copy(initial.slerp(b.quaternion,reach))
 r.hands[sign]=wp(wrist)
}
// 原網格保留 UV、厚度和織帶，只有擦洗片段使用可彎折的頂點副本。
const bathCloths=new Map()
function drapeTowel(tag,center,rotQ,gather,transfer,rub,phase,bulky,edge=0,lap=0){
 const o=get(tag)
 const {orig,active}=flexMesh(o),src=orig.attributes.position,dst=active.attributes.position
 const slide=transfer*(1-rub),wave=.013*s(t*4.15+phase)*slide
 for(let j=0;j<src.count;j++){
  const along=src.getZ(j),drop=.602-src.getY(j),depth=-src.getX(j),v=cl(drop/.59)
  const end=s(v*P*3.7+along*8+phase),width=along/.145
  const x=along*(1-.178*gather-.301*rub)+wave*v
  const y=-drop*(1-.717*gather-.055*rub)+gather*v*(.008*end-.007*width*width)+rub*(.025*(1-v)-.025*width*width)
  const z=depth*(1-.34*transfer+.63*rub)+v*gather*(.012*end+wave)+.014*width*width*slide
  const v0=drop>0?Math.abs(depth):Math.hypot(depth,drop)
  const ry=bulky?.093:.049,rz=bulky?.089:.056
  const pressY=drop>0?-drop*.208:-drop*(ry+v0-.021)/v0
  const pressZ=depth*(rz+v0-.021)/v0
  const rim=.048*width*width+v*.02
  const folded=mix(y,-drop*.195+.005*end,edge+lap)
  dst.setXYZ(j,mix(x,along*(.736+.27*lap),edge+lap),mix(folded,pressY+v*.007*end,rub),
    mix(z*(1-.59*lap),pressZ+.009*end*v,rub)+edge*(rim-wave*v))
 }
 dst.needsUpdate=true;active.computeVertexNormals();active.computeBoundingSphere()
 o.geometry=active;put(tag,center,rotQ)
}
function clothPose(r,k){
 const {tag,rail,grip,gather,transfer,scrub:rub,sit,phase}=k
 const chest=wp(r.chest),mid=chest.clone().addScaledVector(r.f,.293+.015*s(t*3+phase)*transfer)
 mid.y+=.066+sit*.071
 const center=rail.clone().add(V(0,.212*gather,0)).lerp(mid,transfer)
 center.x+=.126*s(transfer*P);center.y+=.076*s(transfer*P)
 const q=axisQ(.045*transfer*s(t*3.7+phase),r.yaw,.033*s(4*t+phase)*transfer)
 if(k.bathing){
  const {edge,lap,hook,q:bucketQ}=r.bathing
  center.lerp(hook,edge).addScaledVector(Y,.101*s(P*edge))
  q.slerp(bucketQ,edge)
  center.lerp(r.place(0,.552+.019*r.i,.238),lap)
  q.slerp(axisQ(-P/2,r.yaw,0),lap)
 }
 const edge=sign=>center.clone().add(V(sign*(.123-.024*gather),-.039,-.029+.03*(k.edge||0)).applyQuaternion(q))
 const arms=r.limbs,lead=arms[0],wipe=arms[1]
 const reach=(...args)=>clothReach(r,grip,...args)
 const along=(dx,dy,dz)=>r.f.clone().multiplyScalar(dz).addScaledVector(r.side,dx).addScaledVector(Y,dy).normalize()
 const ready=sm(rub*1.86),lay=sm((rub-.09)/.91),arc=.122*s(lay*P)
 const leadPalm=edge(1).lerp(chest.clone().addScaledVector(r.side,-.112).addScaledVector(r.f,.348).addScaledVector(Y,.105),ready)
 const leadRay=along(-.46,0,1).lerp(along(-.89,.09,.33),ready).normalize()
 reach(lead,leadPalm,leadRay,Y,.80-.66*rub,along(.72,-.98,-.1))
 const rightPalm=edge(-1),ray=along(.46,0,1),top=Y.clone()
 if(rub>0){
   const elbow=wp(lead.LowerArm),end=wp(lead.Hand)
   const stroke=.652+.125*s(5.22*t+phase)
   const across=elbow.clone().sub(end).normalize(),out=across.clone().cross(Y).normalize()
   const normal=out.clone().cross(across).normalize()
   const frameQ=Q().setFromRotationMatrix(new T.Matrix4().makeBasis(across,normal,out))
   const press=elbow.clone().lerp(end,stroke)
   center.lerp(press,lay).addScaledVector(Y,arc);q.slerp(frameQ,lay)
   rightPalm.lerp(press.clone().addScaledVector(normal,r.longSleeves?.128:.081).addScaledVector(out,.003).addScaledVector(across,-.038),lay).addScaledVector(Y,arc)
   ray.lerp(across.clone().multiplyScalar(.8).addScaledVector(out,.54).addScaledVector(normal,.015).normalize(),lay).normalize()
   top.lerp(out.clone().multiplyScalar(-.8).addScaledVector(across,.54).addScaledVector(normal,.15).normalize(),rub).normalize()
 }
 reach(wipe,rightPalm,ray,top,.80-.731*rub,along(-.82,.295-1.235*(1-rub),.24))
 if(gather>0)drapeTowel(tag,center,q,gather,transfer,lay,phase,r.longSleeves,k.edge,k.lap)
}
function flexMesh(o){
 if(!bathCloths.has(o)){
   const orig=o.geometry,active=orig.clone()
   active.attributes.position.setUsage(T.DynamicDrawUsage)
   bathCloths.set(o,{orig,active})
 }
 return bathCloths.get(o)
}
function clothReach(r,grip,l,goal,forward,up,curl,hint){
  const sign=l.side,arm=wp(l.UpperArm),wrist=l.Hand,mid=l.MiddleProximal
  const bone=n=>r.bone(l.pref+n),idx=bone('IndexProximal'),little=bone('LittleProximal')
  const length=mid?wp(mid).distanceTo(wp(wrist)):.052
  const rest=arm.clone().addScaledVector(r.side,.076*sign).addScaledVector(r.f,.085)
  rest.y-=.416
  if(now.id==='bath')rest.copy(bathRestHand(r,l))
  if(now.id==='bath'&&grip>0) cookwareReach(l,goal,forward)
  const dest=goal.clone().addScaledVector(forward,-length)
  ik(l.UpperArm,l.LowerArm,wrist,rest.lerp(dest,grip),hint)
  const saved=wrist.quaternion.clone()
  if(mid){
   point(wrist,mid,wp(wrist).add(forward))
   if(idx&&little){
    const project=v=>v.addScaledVector(forward,-v.dot(forward)).normalize()
    const from=project(wp(idx).sub(wp(little))),to=project(up.clone())
    const twist=Math.atan2(forward.dot(from.clone().cross(to)),from.dot(to))
    boneWorld(wrist,Q().setFromAxisAngle(forward,twist).multiply(wrist.getWorldQuaternion(Q())))
   }
   wrist.quaternion.copy(saved.slerp(wrist.quaternion,grip))
  }
  for(const name of ['Index','Middle','Ring','Little'])for(const [j,part]of ['Proximal','Intermediate','Distal'].entries()){
   const finger=bone(name+part)
   if(finger)finger.rotation.z=-r.sign*sign*(.08+grip*curl*(j===1?1:.74))
  }
  r.hands[sign]=wp(wrist)
 }
// 青瓷毛巾沿原頂點的經緯位置彎折。保留兩面、織帶與厚度，直接定位任一時間都能復原。
function faceClothPose(r,k){
 const {tag,rail,u,grip,lift,move,drop,dab,sweep}=k
 const reach=(...a)=>clothReach(r,grip,...a)
 const f=r.f,yaw=r.yaw,side=r.side
 const chest=wp(r.chest),q=axisQ(0,yaw,0),headQ=r.head.getWorldQuaternion(Q()).multiply(axisQ(0,r.sign<0?P:0,0))
 const headScale=T.MathUtils.clamp((r.headY-0.065)/1.21,.85,1.16)
 const sway=.013*sweep*s(t*3.33),dabY=.014*sweep*s(6.66*t+.23)
 const high=rail.clone().addScaledVector(Y,.235*lift)
 high.x+=.169*move
 const carry=chest.clone().addScaledVector(f,.293+.015*s(t*3+(r.bathing?.i||0)*1.78)).addScaledVector(Y,.137)
 const center=high.lerp(carry,drop)
 const face=r.headPos.clone().add(V(sway,.051+dabY,.1258*headScale).applyQuaternion(headQ))
 center.lerp(face,dab).addScaledVector(f,.042*s(P*dab))
 q.slerp(headQ,dab)
 const width=.14-.021*lift-.012*drop-.008*dab
 const slack=.162*lift+.011*drop+.005*dab
 const ripple=(1-dab)*(.015*s(7.2*u)*move+.012*s(3.1*u)*drop)
 const lag=-.011*sweep*s(3.33*t-.3)+.008*drop*(1-dab)*s(8.4*u)
 const gap=(1-.59*move-.11*drop-.09*dab)
 const edgeDepression=.019*lift-.012*dab
 const wrap=x=>.044*x*x*dab
 const angle=axisQ(0,0,.083*sweep*s(3.33*t+.27)+.042*drop*(1-dab))
 q.multiply(angle)
 for(const l of r.limbs){
   const d=l.side
   const slide=sm((move-.08)/.92)*.55+drop*.45
   const pos=V(d*(width+.006-.017*slide-.018*dab),-.009-.019*slide-.011*dab,-.034*gap+(.0485+.00345*r.longSleeves)*slide-wrap(.51)+.0014*dab)
   pos.x+=d*.021*s(P*slide)
   pos.y+=.057*s(P*sm(slide*1.21))
   pos.applyQuaternion(q).add(center)
   const ray=V(-d*(.39+.17*slide+.18*dab),.045+.505*slide+.023*dab,1-.994*slide+.046*dab).normalize().applyQuaternion(q)
   const up=V(0,1,-.23*slide+.282*dab).applyQuaternion(q)
   const hint=side.clone().multiplyScalar(d*(.62-.18*dab)).addScaledVector(Y,-1).addScaledVector(f,-.12+.74*dab)
   const blend=sm(dab*1.7)
   const rest=carry.clone().addScaledVector(side,d*.099).addScaledVector(Y,-.039).addScaledVector(f,-.029)
   reach(l,rest.lerp(pos,blend),f.clone().addScaledVector(side,-d*.46).normalize().lerp(ray,blend).normalize(),Y.clone().lerp(up,blend),mix(.8,.073,blend),hint)
 }
 if(!lift)return
 const o=get(tag),{orig,active}=flexMesh(o),src=orig.attributes.position,dst=active.attributes.position
 for(let j=0;j<src.count;j++){
   const along=src.getZ(j),down=.602-src.getY(j),depth=-src.getX(j),v=cl(down/.607)
   const a=along/.14,a2=a*a,near=Math.sign(depth),free=sm(v*3.3)
   const pleat=s(10.8*a+v*4.6+.25*near)*free
   const y=-down*(1-lift)+lift*(down<0?-down*(1-.51*move):-(v*slack+.006*s(v*9.3)))
   const hem=move*sm((v-.44)/.56)
   const x=lag*hem+a*width+lift*free*((.008*s(5*v)+.009*pleat)*(1-.42*dab)-.009*a*drop*(1-dab))
   const arc=.018*free*s(P*v*1.8+.7*a)+.010*pleat
   const wrinkled=arc*(1-.66*dab)*sm((v-.17)/.5)
   const faceEdge=-wrap(a)*(1-.42*free)+.016*dab*sm((v-.3)/.43)
   const z=depth*gap+hem*(.01*s(9*t+1.42*a)+.012*dab)+move*(wrinkled+ripple*v+faceEdge-.018*free*s(move*P))
   dst.setXYZ(j,x,y-edgeDepression*(1-a2)+lift*free*(.012*a+.007*s(a*7+v*3)),z)
 }
 dst.needsUpdate=true;active.computeVertexNormals();active.computeBoundingSphere()
 o.geometry=active;put(tag,center,q)
}
function serveGrip(r,l,{p,q,grip,flask,lift=0,sip=0}){
 const sign=-l.side
 const vert=Y.clone().applyQuaternion(q)
 const nearPour=ramp(4.64,6.38)*flask
 const dist=(flask?.0645-.0035*nearPour*(1-cl(vert.y)):.051)+(r.longSleeves?.001:0)
 const along=V(1,0,0).applyQuaternion(q),side=V(0,0,sign).applyQuaternion(q)
 const at=(x,y,z)=>p.clone().addScaledVector(along,x).addScaledVector(vert,y).addScaledVector(side,z)
 const height=flask?.079:.028
 const mid=at(flask?-.004:.003,height,dist)
 const weight=sm(grip),air=s(P*weight)
 const near=r.side.clone().multiplyScalar(l.side)
 const restDir=r.f.clone().addScaledVector(Y,-.28).addScaledVector(near,-.22).normalize()
 const pour=flask?1-cl(vert.y):0
 const onLips=sm((sip-.08)/.9)
 const natural=flask?r.f.clone().addScaledVector(near,-.384+.17*pour-.42*nearPour).addScaledVector(Y,-.053-.218*pour+.334*nearPour):r.f.clone().multiplyScalar(1-.96*onLips).addScaledVector(near,-.32-.26*onLips).addScaledVector(Y,-.67+.69*lift+.849*onLips)
 const dir=restDir.lerp(natural.normalize(),weight).normalize()
 const palmUp=Y.clone().addScaledVector(r.f,-1.42*onLips).normalize()
 const rest=origin('1f_floating_tray').addScaledVector(r.f,-.319).addScaledVector(near,.182)
 rest.y=.682+(r.longSleeves?.005:0)
 const target=rest.lerp(mid,weight).addScaledVector(near,.032*air).addScaledVector(Y,.104*air)
 const tilt=flask?1-cl(vert.y):lift
 const hint=near.clone().multiplyScalar(1.08).addScaledVector(Y,mix(-.59,mix(flask?-.02:.16,flask?-.28:-.868,tilt),weight)).addScaledVector(r.f,-.47)
 clothReach(r,1,l,target,dir,palmUp,.20,hint)
 if(grip<=.27)return
 const wrap=sm((grip-.27)/.73),bone=name=>r.bone(l.pref+name)
 function aim(a,b,goal){
  if(!a||!b)return
  const orig=a.quaternion.clone()
  point(a,b,goal)
  a.quaternion.copy(orig.slerp(a.quaternion,wrap))
 }
 for(const [j,key]of ['Index','Middle','Ring','Little'].entries()){
   const b=bone(key+'Proximal'),m=bone(key+'Intermediate'),d=bone(key+'Distal')
   if(!b||!m)continue
   const v=wp(b).sub(p),y=v.dot(vert)
   let angle=Math.atan2(v.dot(along),v.dot(side))
   const radius=flask?[.058,.0595,.0595,.0595][j]-.0013*pour*nearPour:[.042,.043,.042,.039][j]
   let axial=y
   const slope=flask?(.944-.023*nearPour)*pour:.35*onLips
   const next=(len)=>{
    axial+=len*slope
    const taper=flask?pour*cl((axial-.071)/.078)*.0125:0
    const shape=radius-taper
    angle+=2*Math.asin(cl(len*Math.sqrt(1-slope*slope)/(2*shape)))
    return at(shape*s(angle),axial,shape*c(angle))
   }
   aim(b,m,next(wp(m).distanceTo(wp(b))))
   if(!d)continue
   aim(m,d,next(wp(d).distanceTo(wp(m))))
   const axis=wp(d).sub(wp(m)).normalize(),ray=next(.013).sub(wp(d)).normalize()
   const init=d.quaternion.clone()
   boneWorld(d,Q().setFromUnitVectors(axis,ray).multiply(d.getWorldQuaternion(Q())))
   d.quaternion.copy(init.slerp(d.quaternion,wrap))
 }
 const th=bone('ThumbMetacarpal'),prox=bone('ThumbProximal'),tip=bone('ThumbDistal')
 aim(th,prox,at(-dist+.004,height+.015,-.024+.06*pour-.023*nearPour*pour))
 aim(prox,tip,at(-dist*(.76+.235*pour),height+.011,-dist*.86+.063*pour-.031*nearPour*pour))
}
// 僅在斟酒預覽控制原杯內的清酒與反光層。
const sakeSurfaces=new Map()
let sakeJet=null
function sakeReset(){
 if(sakeJet)sakeJet.visible=false
 for(const [obj,d]of sakeSurfaces){obj.visible=d.show;obj.geometry=d.orig}
}
function sakeLevel(cup,fill,slope,out){
 cup.traverse(obj=>{
  if(!obj.isMesh||!['清酒','酒面折光','white'].includes(obj.material.name))return
  if(!sakeSurfaces.has(obj))sakeSurfaces.set(obj,{orig:obj.geometry,flex:obj.geometry.clone(),show:obj.visible})
  const {orig,flex}=sakeSurfaces.get(obj)
  obj.visible=fill>.008
  if(!obj.visible)return
  const h=.022+.032*fill,radius=(.031+.019*Math.sqrt(fill))/.051
  const src=orig.attributes.position,dst=flex.attributes.position
  const lean=Math.min(Math.tan(slope),Math.max(0,(.065-h)/(.051*radius)),Math.max(0,(h-.021)/(.051*radius)))
  for(let j=0;j<src.count;j++){
   const x=src.getX(j)*radius,z=src.getZ(j)*radius
   dst.setXYZ(j,x,h+src.getY(j)-.054-lean*(x*out.x+z*out.z),z)
  }
  dst.needsUpdate=true;flex.computeVertexNormals();flex.computeBoundingSphere();obj.geometry=flex
 })
}
function sakePour(nozzle,into,rate){
 const N=10,M=9
 if(!sakeJet){
  const g=new T.BufferGeometry(),idx=[]
  for(let i=0;i<N;i++)for(let j=0;j<M;j++){
   let a=i*M+j,b=i*M+(j+1)%M;idx.push(a,b,a+M,b,b+M,a+M)
  }
  g.setAttribute('position',new T.BufferAttribute(new Float32Array((N+1)*M*3),3))
  g.setIndex(idx)
  const mat=new T.MeshPhongMaterial({color:0xd1f7f9,specular:0xffffff,shininess:70,emissive:0x386875,transparent:true,opacity:.75,depthWrite:false,side:T.DoubleSide})
  sakeJet=new T.Mesh(g,mat);sakeJet.name='sake-stream';sakeJet.frustumCulled=false;scene.add(sakeJet)
 }
 const geom=sakeJet.geometry,p=geom.attributes.position
 sakeJet.visible=true;sakeJet.material.opacity=.69*Math.sqrt(rate)
 for(let i=0;i<=N;i++){
  const u=i/N,v=nozzle.clone().lerp(into,u)
  v.y=mix(nozzle.y,into.y,.42*u+.58*u*u)
  const r=(.0054-.002*u)*Math.sqrt(rate)*(1+.038*s(t*31-u*10))
  for(let j=0;j<M;j++)p.setXYZ(i*M+j,v.x+r*c(2*P*j/M),v.y,v.z+r*s(2*P*j/M))
 }
 p.needsUpdate=true;geom.computeVertexNormals()
}
// 坐姿時把低於座面的衣襬折回台面。只修正試看用的頂點，離開片段前還原。
function seatCloth(a,bed=false){
 const edits=[],meshes=[],seen=new Map(),v=V(),delta=V()
 const mat=new T.Matrix4(),pre=new T.Matrix4(),inv=new T.Matrix3()
 a.root.traverse(n=>{
  if(!n.isSkinnedMesh)return
  const {groups,index,attributes}=n.geometry,{position,skinIndex,skinWeight}=attributes
  if(!skinWeight||!skinIndex)return
  const mats=Array.isArray(n.material)?n.material:[n.material]
  const rows=groups.length?groups:[{start:0,count:index?.count??position.count,materialIndex:0}]
  const verts=new Set()
  for(const g of rows){
   if(!(bed?/(Hair|Tops|Bottoms|Onepiece|Shoes).*_(?:CLOTH|HAIR)(?:_\d+)?(?: \(Instance\))?$/:/(Tops|Bottoms).*CLOTH$/).test(mats[g.materialIndex]?.name))continue
   for(let k=g.start;k<g.start+g.count;k++)verts.add(index?index.getX(k):k)
  }
  if(!verts.size)return
  if(seen.has(position)){for(const j of verts)seen.get(position).add(j);return}
  seen.set(position,verts)
  meshes.push({n,verts,position,skinWeight,skinIndex,matrix:n.skeleton.bones.map(()=>new T.Matrix4())})
 })
 return floor=>{
  for(const [pos,i,x,y,z]of edits)pos.setXYZ(i,x,y,z)
  if(edits.length)for(const {position} of meshes)position.needsUpdate=true
  edits.length=0
  if(floor===undefined)return
  for(const {n,verts,position,skinWeight,skinIndex,matrix} of meshes){
   pre.multiplyMatrices(n.matrixWorld,n.bindMatrixInverse)
   for(const [k,b] of n.skeleton.bones.entries())matrix[k].multiplyMatrices(pre,b.matrixWorld).multiply(n.skeleton.boneInverses[k]).multiply(n.bindMatrix)
   const m=mat.elements
   for(const i of verts){
    m.fill(0)
    for(let j=0;j<4;j++){
     const w=skinWeight.getComponent(i,j)
     if(!w)continue
     const b=matrix[skinIndex.getComponent(i,j)].elements
     for(let k=0;k<16;k++)m[k]+=w*b[k]
    }
    v.fromBufferAttribute(position,i)
      const y=m[1]*v.x+m[5]*v.y+m[9]*v.z+m[13]
    let h=bed?0:y-floor,dy
    if(bed){
     const X=m[0]*v.x+m[4]*v.y+m[8]*v.z+m[12],Z=m[2]*v.x+m[6]*v.y+m[10]*v.z+m[14]
     const bottom=floor.floor(X,Z),top=Math.max(bottom+.014,floor.ceiling(X,Z,y))
     h=y-bottom
     if(h>.023&&y<top-.014)continue
     const neck=Z>2.14&&Z<2.335&&Math.abs(X-floor.x)<.104
     if(neck&&h>.009)continue
     dy=neck?.0015+.0075*Math.exp((h-.009)/.0075)-h:h<=.023?.003+.020*Math.exp((h-.023)*50)-h:top-.003-.011*Math.exp((top-.014-y)/.011)-y
    }else{
     if(h>=.014)continue
     dy=.004+.01*Math.exp((h-.014)*100)-h
    }
    inv.setFromMatrix4(mat).invert()
    delta.set(0,dy,0).applyMatrix3(inv)
    if(delta.lengthSq()>.16)continue
    edits.push([position,i,v.x,v.y,v.z])
    v.add(delta);position.setXYZ(i,v.x,v.y,v.z)
   }
   position.needsUpdate=true
  }
 }
}
// 跪坐與側坐依照實際腿長，分別安排膝、踝和鞋尖。左右坐姿跟著角色交換。
function deckLeg(r,l,mode,world,yaw){
 const sign=l.side,kneel=mode==='kneel',d=mode==='left'?1:-1
 const a=wp(l.UpperLeg),b=wp(l.LowerLeg),h=a.distanceTo(b),s=b.distanceTo(wp(l.Foot))
 const floor=world(0,0,0).y,ky=floor+(kneel?.032:.081),fy=floor+(kneel?(r.longSleeves?.043:.024):(r.longSleeves?.087:.071))
 function aim(origin,dx,y,z,len){
  const ray=world(dx,0,z).sub(origin);ray.y=0
  ray.setLength(Math.sqrt(Math.max(.0001,len*len-(origin.y-y)**2)))
  ray.y=y-origin.y;return origin.clone().add(ray)
 }
 const knee=aim(a,sign*.09+(kneel?0:-d*.026),ky,.319,h)
 point(l.UpperLeg,l.LowerLeg,knee)
 const ankle=aim(knee,kneel?sign*.108:sign*.087+d*.226,fy,kneel?-.08:.015,s)
 point(l.LowerLeg,l.Foot,ankle)
 const q=kneel?axisQ(2.98,yaw-sign*.15,0):axisQ(.08,yaw+d*2.58,-d*1.39)
 boneWorld(l.Foot,q.multiply(l.footQ))
}
// 原片有自己的朝向，還帶有果盤與切片兩層縮放。從果肉朝嘴一側的最高點取咬合位置。
const melonContact=new WeakMap()
function melonContour(obj,localQ){
 if(melonContact.has(obj))return melonContact.get(obj)
 const flesh=obj.children.find(o=>o.isMesh&&o.material?.name?.includes('西瓜紅肉'))||obj.children[1]
 const attr=flesh.geometry.attributes.position,scale=obj.getWorldScale(V()),v=V(),points=[]
 const M=obj.matrixWorld.clone().invert().multiply(flesh.matrixWorld)
 let top=-Infinity
 for(let j=0;j<attr.count;j++){
  v.fromBufferAttribute(attr,j).applyMatrix4(M).multiply(scale).applyQuaternion(localQ)
  top=Math.max(top,v.y);points.push(v.clone())
 }
 const ridge=points.filter(p=>p.y>=top-.0005).sort((a,b)=>a.z-b.z)
 const result={near:ridge[0],far:ridge.at(-1)}
 melonContact.set(obj,result);return result
}
function melonPose(a,i,yaw,from,grip,lift,bite){
 const tag='1f_watermelon_slice_'+(i+1),obj=get(tag)
 const localQ=axisQ(0,i?.239:-.079,0),ridge=melonContour(obj,localQ)
 const headQ=a.head.getWorldQuaternion(Q())
 const lips=a.headPos.clone().add(V(0,.0045,.085*a.headY*a.sign).applyQuaternion(headQ))
 const frame=axisQ(-.078*lift-.105*bite,yaw,0)
 const second=ramp(4.32,4.77,t-i*.23)
 const bitten=picnicEdge(i,obj)
 const near=ridge.near.clone().lerp(bitten.near,second)
 const far=ridge.far.clone().lerp(bitten.far,second)
 const tip=near.applyQuaternion(frame)
 const touch=lips.clone().addScaledVector(a.f,.0016).addScaledVector(Y,-.0018)
 const carry=lips.clone().addScaledVector(a.f,.183).addScaledVector(Y,-.235+.003*s(3.1*t+i))
 const p=keyV(from,carry,lift).lerp(touch.sub(tip),bite)
 // 抬手、放回、換坐姿時也要約束最高的那一側。
 const top=Math.max(tip.y,far.applyQuaternion(frame).y)
 p.y=Math.min(p.y,lips.y+.008-top)
 put(tag,p,frame.clone().multiply(localQ))
 const u=t-i*.23
 const chew=(x)=>.086*(ramp(x+.28,x+.52,u)-ramp(x+1.02,x+1.38,u))*(1+.53*s(15*(u-x)))
 const jaw=.236*bite*(1-.67*ramp(.86,1,bite))+chew(3.59)+chew(6.04)
 return {frame,p,grip,lift,bite,jaw}
}
function melonGrip(r,l,{frame,p,grip,lift,bite}){
 const sign=l.side
 const gripPoint=p.clone().add(V(sign*.077,.027,-.023).applyQuaternion(frame))
 const goal=r.place(.151*sign,.222,.188).lerp(gripPoint,grip)
 const forward=r.f.clone().addScaledVector(r.side,-sign*.38).addScaledVector(Y,-.54*(grip-lift)+.43*bite).normalize()
 const hint=r.side.clone().multiplyScalar(sign*.66).addScaledVector(Y,-1).addScaledVector(r.f,-.22)
 clothReach(r,1,l,goal,forward,Y,.24+.45*grip,hint)
}
function melonCamera(){
 const deck=now.id==='meal',x=deck?18.4:9.5,z=deck?8.43:5.9
 const lens=$('melonLens').value
 if(lens==='both')return [x,1.007,z,.57,.65,2.44]
 const side=lens==='left'?-1:1
 const a=people[(side===1?1:0)^(swap?1:0)],kneel=$('seat'+a.i).value==='kneel'
 return [x+side*.434,(kneel?1.175:1.083)+(a.i?.046:0),z,-side*.32,.161,1.038]
}
// INT-03。以筒口與插座校準兩端，原始小屋的座標皆為公尺。
// 每列只移動一腳。以世界座標保存落腳點，時間軸倒拖時也能重建。
const grassY=.292,boardY=.606
// 部分 VRM 的衣物也綁在腳骨，優先量鞋材質。無鞋材質時沿用角色腳底估值。
function parasolFit(a){
 const p=V(),shoe=new Map()
 a.body.traverseVisible(n=>{
  if(!n.isSkinnedMesh)return
  const {groups,index,attributes:{position}}=n.geometry
  for(const g of groups.length?groups:[{start:0,count:index?.count??position.count,materialIndex:0}]){
   const m=[].concat(n.material)[g.materialIndex]
   if(!m?.visible||!/(shoe|boot|靴|鞋)/i.test(m.name)||/outline/i.test(m.name))continue
   for(let j=g.start;j<g.start+g.count;j++){
    n.getVertexPosition(index?index.getX(j):j,p);n.localToWorld(p)
    const side=Math.sign(p.x)
    shoe.set(side,Math.min(shoe.get(side)??Infinity,p.y))
   }
  }
 })
 for(const l of a.limbs){
  l.stepLength=wp(l.UpperLeg).distanceTo(wp(l.LowerLeg))+wp(l.LowerLeg).distanceTo(wp(l.Foot))
  l.armRange=wp(l.UpperArm).distanceTo(wp(l.LowerArm))+wp(l.LowerArm).distanceTo(wp(l.Hand))
  l.stepHip=wp(l.UpperLeg).sub(wp(a.hip))
  l.stepSole=shoe.has(l.side)?wp(l.Foot).y-shoe.get(l.side)+.0018:.069+a.sole
 }
}
// INT-03　行走中以路段方向帶動身體。轉向與行走分時進行，雙腳依序換重心。
function parasolStep(a,start,end,idle){
 if(!idle&&!a.liftPath){
  // 跨階前先把雙腿可達高度平滑化，站立腳仍鎖在原落點。
  const limits=Array.from({length:1081},(_,j)=>carryPose(a,start,end,false,j/40).carry.hipY)
  const curve=limits.map((h,j)=>{
   for(let k=Math.max(0,j-12);k<=Math.min(1080,j+12);k++)
    h=Math.min(h,limits[k]+.00185*(j-k)**2)
   return h
  })
  a.liftPath=curve.map((h,j)=>{
   let sum=0
   for(let k=-4;k<=4;k++)sum+=curve[Math.max(0,Math.min(1080,j+k))]*(5-Math.abs(k))
   return Math.min(sum/25,h)
  })
 }
 return carryPose(a,start,end,idle,t)
}
function carryPose(a,start,end,idle,t){
 const pulse=(a,b,c,d)=>ramp(a,b,t)-ramp(c,d,t)
 const d=.389+.036*cl((a.limbs[0].armRange-.446)/.04)
 const home=V(start.x-d,grassY,start.z),low=V(18.776,grassY,9.381)
 const high=V(low.x,boardY,8.923),goal=V(end.x,boardY,end.z+d)
 const approach=P+Math.atan2(home.x-low.x,home.z-low.z)
 const install=P+Math.atan2(high.x-goal.x,high.z-goal.z)
 const standBy=V(19.03,boardY,7.43)
 const turns=[
  [1.99,3.24,P/2,approach],[4.62,5.045,approach,P],
  [6.83,7.27,P,install],[8.72,9.16,install,P],
  [17,18.62,P,install-P],[20.10,20.61,install-P,0],
  [22.49,22.96,0,approach-P],[24.31,24.76,approach-P,P/2]
 ]
 const facing=at=>{
  let angle=P/2
  for(const [u,v,from,to]of turns){
   if(at<=u)break
   angle=mix(from,to,ramp(u,v,at))
  }
  return angle
 }
 const yaw=idle?5.56:facing(t)
 const phase=idle?0:pulse(6.015,6.86,20.68,21.51)
 const center=idle?standBy:home.clone()
 if(!idle){
  center.lerp(low,pulse(3.24,4.62,22.96,24.31))
  center.lerp(high,pulse(5.19,6.78,20.78,22.39))
  center.lerp(goal,pulse(7.27,8.72,18.62,20.10))
  center.y=mix(grassY,boardY,phase)
 }
 // 每一步都鎖住承重腳，跨台分開抬腳與水平位移。
 const legs=[]
 function foot(at,side,base,f=0,to=null,angle=facing(at)){
  const p=base.clone()
  if(to)p.lerp(to,f)
  legs.push({at,side,p,yaw:angle})
 }
 foot(2.44,1,home,0,null,2.56)
 foot(2.88,-1,home,0,null,3.40)
 foot(3.24,1,home)
 foot(3.69,-1,home,.36,low)
 foot(4.14,1,home,.73,low)
 foot(4.62,-1,low,0,null,P+.22)
 foot(5.05,1,low)
 foot(5.98,-1,high)
 foot(6.92,1,high)
 foot(7.31,-1,high,0,null,install)
 foot(7.78,1,high,.38,goal)
 foot(8.24,-1,high,.75,goal)
 foot(8.72,1,goal,0,null,P+.12)
 foot(9.16,-1,goal)
 foot(17,0,goal)
 foot(17.4,-1,goal,0,null,2.38)
 foot(17.82,1,goal,0,null,1.63)
 foot(18.22,-1,goal,0,null,.94)
 foot(18.62,1,goal)
 foot(19.1,-1,goal,.34,high)
 foot(19.59,1,goal,.72,high)
 foot(20.10,-1,high,0,null,.08)
 foot(20.66,1,high)
 foot(21.60,-1,low)
 foot(22.54,1,low)
 foot(22.96,-1,low)
 foot(23.39,1,low,.36,home)
 foot(23.86,-1,low,.70,home)
 foot(24.31,1,home,0,null,P/2-.16)
 foot(24.76,-1,home)
 const feet=a.limbs.map(l=>{
  const loc=(p,yaw)=>p.clone().addScaledVector(dir(yaw+P/2),l.side*.097)
  let at=1.99,angle=idle?5.56:P/2,p=loc(idle?standBy:home,angle)
  if(!idle)for(const step of legs){
   if(t<=at)break
   if(step.side===l.side){
    const dest=loc(step.p,step.yaw)
    if(t>=step.at){p=dest;angle=step.yaw}
    else{
     const f=cl((t-at)/(step.at-at)),dv=dest.y-p.y,up=dv>.1,down=dv<-.1
     const h=up?ramp(.02,.465,f):down?ramp(.56,.975,f):sm(f)
     const u=up?ramp(.38,.96,f):down?ramp(.04,.62,f):ramp(.08,.92,f)
     const lift=(up||down?.079:.029+.034*cl(p.distanceTo(dest)/.42))*s(P*f)**2
     const y=p.y+dv*h+lift
     p.lerp(dest,u);p.y=y
     angle=mix(angle,step.yaw,ramp(.08,.92,f))
    }
   }
   at=step.at
  }
  return {p,l,yaw:angle}
 })
 const grip=idle?0:pulse(.06,.87,10.75,11.46)+pulse(15.14,15.88,25.98,26.77)
 const stand=idle?0:pulse(.93,1.93,9.30,10.65)+pulse(15.99,16.95,24.84,25.89)
 const lower=idle?0:pulse(.01,.78,1.04,1.94)+pulse(9.32,10.52,10.83,11.59)+pulse(15.08,15.79,16.03,16.97)+pulse(24.84,25.87,25.98,26.87)
 const deep=pulse(9.36,10.58,10.86,11.58)+pulse(15.04,15.86,16.05,16.92)
 const reach=dir(yaw),lean=idle?0:.047*grip+.395*lower
 const reference=a.h+a.limbs[0].stepSole-.069-.014
 let hipY=center.y+reference-lower*(.112+Math.max(0,a.h-.825)*.86)-.045*deep
 for(const {p,l} of feet){
  const socket=rot(l.stepHip.clone(),yaw).add(center)
  const dist2=(p.x-socket.x)**2+(p.z-socket.z)**2
  hipY=Math.min(hipY,p.y+l.stepSole-l.stepHip.y+Math.sqrt(Math.max(0,(l.stepLength-.007)**2-dist2)))
 }
 const glance=idle?0:.20*(facing(t+.29)-yaw)
 if(!idle&&a.liftPath&&t>=0&&t<=27){
  const index=t*40,j=Math.min(1079,Math.floor(index))
  hipY=Math.min(hipY,mix(a.liftPath[j],a.liftPath[j+1],index-j))
 }
 const k={x:center.x,z:center.z,y:center.y,yaw,lean,turn:glance,nod:idle?.18-.29*pulse(11.4,12.86,13.47,15.05):.082+.22*lower+.14*(pulse(4.28,5.22,6.5,7.26)+pulse(19.68,20.3,22.33,23.08))}
 const mounted=pulse(7,8,18,19)
 const carry=pulse(1.99,2.96,8.56,9.15)+pulse(17.01,17.85,23.96,24.75)
 const crossing=pulse(4.52,5.27,6.55,7.32)+pulse(20,20.76,22.29,22.94)
 const compact=cl((.445-a.limbs[0].armRange)/.045)
 const extra=(a.longSleeves?.100:0)*(1-crossing)
 const out=mix(d,.324+.025*cl((a.h-.80)/.08)+.065*crossing-compact*(.014+.022*crossing),carry)
 const pole=center.clone().addScaledVector(reach,out).addScaledVector(dir(yaw+P/2),-.025*carry*(1-crossing))
 const raise=mix(.876+mounted*(boardY-grassY),hipY-reference+.493+extra+.176*crossing+.074*pulse(20.56,20.98,21.37,21.8),carry)
 pole.y=mix(mix(.358,.488,mounted),raise,stand)
 k.carry={hipY,feet,pole,grip,idle,stand,carry,crossing,lower,extra,down:pulse(20.56,20.98,21.37,21.8)}
 return k
}
function parasolArm(r,l,k){
 const reach=k.grip,side=r.side.clone().multiplyScalar(l.side)
 // 共用同一根傘桿的上下握點，依肩高及臂長把握點滑到雙手都能觸及的範圍。
 const radius=.061+.015*s(P*reach)
 const target=k.pole.clone().addScaledVector(side,radius).addScaledVector(r.f,.011)
 const offset=.081
 if(k.holdY===undefined){
  const natural=k.pole.y+mix(mix(.868,.452,k.stand),.491-.100*k.crossing-.074*k.down-k.extra,k.carry)
  let minY=natural,maxY=k.pole.y+.979
  for(const arm of r.limbs){
   const shoulder=wp(arm.UpperArm),d=arm.side
   const palm=arm.MiddleProximal?wp(arm.MiddleProximal).distanceTo(wp(arm.Hand)):.052
   const wrist=k.pole.clone().addScaledVector(r.side,d*(radius+.0995*palm)).addScaledVector(r.f,.011-.995*palm)
   const square=(.972*arm.armRange)**2-(wrist.x-shoulder.x)**2-(wrist.z-shoulder.z)**2
   const span=Math.sqrt(Math.max(0,square))
   minY=Math.max(minY,shoulder.y-span-offset*d)
   maxY=Math.min(maxY,shoulder.y+span-offset*d)
  }
  k.holdY=Math.min(minY,maxY)
 }
 target.y=k.holdY+offset*l.side
 const axis=r.f.clone().addScaledVector(side,-.10).normalize()
 clothReach(r,reach,l,target,axis,Y,.26,side.clone().multiplyScalar(.68).addScaledVector(r.f,-.42).addScaledVector(Y,-1.24))
 const bend=sm((reach-.63)/.37)
 if(!bend)return
 const bone=id=>r.bone(l.pref+id)
 const around=(ang,level,rad)=>k.pole.clone().addScaledVector(side,rad*c(ang)).addScaledVector(r.f,rad*s(ang)).setY(level)
 const pointTo=(a,b,p)=>{
  const q=a.quaternion.clone()
  point(a,b,p)
  a.quaternion.copy(q.slerp(a.quaternion,bend));a.updateWorldMatrix(false,false)
 }
 for(const name of ['Index','Middle','Ring','Little']){
  const a=bone(name+'Proximal'),b=bone(name+'Intermediate'),d=bone(name+'Distal')
  if(!a||!b)continue
  const rad=.0455
  let p=wp(a),u=p.clone().sub(k.pole)
  let angle=Math.atan2(u.dot(r.f),u.dot(side))+wp(b).distanceTo(p)/rad
  pointTo(a,b,around(angle,p.y,rad))
  if(!d)continue
  angle+=wp(d).distanceTo(wp(b))/rad
  pointTo(b,d,around(angle,p.y,rad))
  const old=d.quaternion.clone(),to=around(angle+.4,p.y,rad).sub(wp(d)).normalize()
  boneWorld(d,Q().setFromUnitVectors(wp(d).sub(wp(b)).normalize(),to).multiply(d.getWorldQuaternion(Q())))
  d.quaternion.copy(old.slerp(d.quaternion,bend))
 }
 const base=bone('ThumbMetacarpal'),prox=bone('ThumbProximal'),tip=bone('ThumbDistal')
 if(base&&prox)pointTo(base,prox,around(-1.2,target.y+.031,.0515))
 if(prox&&tip)pointTo(prox,tip,around(-1.76,target.y+.033,.0515))
}
function parasolScene(A,B){
 const start=origin('1f_side_parasol_holder'),end=origin('1f_side_parasol')
 const k=parasolStep(A,start,end,false)
 anim('1f_side_parasol_close',1-pulse(11.55,13.02,13.77,15.04))
 put('1f_side_parasol',k.carry.pole)
 act(A,k);act(B,parasolStep(B,start,end,true))
 if(!capturing&&$('carryLens').value==='hands')follow=keyV(wp(A.chest),k.carry.pole.clone().setY(k.carry.holdY),.58)
}

// INT-18　書房坐姿。VRM 面向書桌時，自身左方為世界 -X。
const studyProps=['2f_low_desk','2f_laptop','2f_laptop_lid','2f_laptop_display','2f_study_mug','2f_study_coffee']
const studyUI=()=>{
 const tray=$('studyPanel')
 const refresh=()=>{if(now?.id==='study')render()}
 const set=(desk,a,b)=>{
  $('studyDesk').value=desk;$('study0').value=a;$('study1').value=b
  refresh()
 }
 $('studyFront').onclick=()=>set('front','front','front')
 $('studyLeft').onclick=()=>set('left','left','left')
 $('studyDuo').onclick=()=>set('left','front','left')
 for(const i of ['study0','study1','studyDesk','studyReveal'])$(i).onchange=refresh
 $('studyLens').onchange=()=>$('reset').click()
}
function studyCamera(){
 const lens=$('studyLens').value
 if(lens==='top')return [11.17,4,2.03,0,2.65,.002]
 if(lens==='side')return [11.07,4.036,1.98,-1.96,.34,-.60]
 if(lens==='low')return [11.17,3.814,1.943,0,.019,-1.76]
 if(lens==='desk')return [11.14,4.145,2.038,-1.65,1.185,-1.335]
 return [11.17,4.049,2.016,.356,1.61,-2.2]
}
let studyBase,studyReset=[]
const studyGeometries=new Map(),studyGhost=new WeakMap()
function studyRestore(){for(const job of studyReset)job();studyReset=[]}
function studyFurniture(){
 const desk=get('2f_low_desk'),mode=$('studyDesk').value
 studyBase??=desk.geometry
 if(!studyGeometries.has(mode)){
  const g=studyBase.clone(),pos=g.attributes.position,v=V(),wide=mode==='left'
  for(let i=0;i<pos.count;i++){
   desk.localToWorld(v.fromBufferAttribute(pos,i))
   // 將原有四腳向外移。保留桌面外輪廓、圓角、貼圖與頂高。
   const dx=v.x-11.17,dz=v.z-1.61
   if(Math.abs(dx)<.56&&Math.abs(dz)<.34){
    v.x+=Math.sign(dx)*(wide?.095:.067)
    if(wide)v.z+=Math.sign(dz)*.021
   }else{
    v.y=4.056-(4.056-v.y)*(wide?.048:.062)/.106
   }
   desk.worldToLocal(v);pos.setXYZ(i,v.x,v.y,v.z)
  }
  pos.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
  studyGeometries.set(mode,g)
 }
 desk.geometry=studyGeometries.get(mode)
 studyReset.push(()=>desk.geometry=studyBase)
}
function studyReveal(){
 if(!$('studyReveal').checked||big)return
 const seen=new Set()
 for(const id of studyProps)get(id)?.traverse(n=>{
  if(!n.isMesh||seen.has(n))return
  seen.add(n)
  const old=n.material,shadow=n.castShadow
  let thin=studyGhost.get(n)
  if(!thin){
   const fade=m=>{const x=new T.MeshBasicMaterial({color:id==='2f_low_desk'?0xb87638:0x644b37});x.transparent=true;x.opacity=id==='2f_low_desk'?.095:.038;x.depthWrite=false;return x}
   thin=Array.isArray(old)?old.map(fade):fade(old);studyGhost.set(n,thin)
  }
  n.material=thin;n.castShadow=false
  studyReset.push(()=>{n.material=old;n.castShadow=shadow})
 })
}
// 角色更換時在原站姿量測鞋子外形，偏移隨腳踝旋轉，不拉長腿骨。
function studyMeasure(a){
 a.studySpread={front:.049,left:.049}
 for(const l of a.limbs){
  l.studyVerts=[];l.refs=[];l.studyAnkle=wp(l.Foot)
 }
 a.body.traverseVisible(n=>{
  if(!n.isSkinnedMesh||[].concat(n.material).every(m=>!m.visible||m.isOutline))return
  const legIndex=n.skeleton.bones.map(b=>{
   for(let node=b;node;node=node.parent){
    for(const l of a.limbs){
     if(node===a.vrm.humanoid.getRawBoneNode(l.pref+'LowerLeg'))return l
    }
   }
   return null
  })
  const g=n.geometry,p=V(),indices=new Set(g.index?.array??Array.from({length:g.attributes.position.count},(_,i)=>i))
  for(const i of indices){
   n.getVertexPosition(i,p).applyMatrix4(n.matrixWorld)
   let best=0,l
   for(let h=0;h<4;h++){
    const weight=g.attributes.skinWeight.getComponent(i,h),owner=legIndex[g.attributes.skinIndex.getComponent(i,h)]
    if(owner&&weight>best){l=owner;best=weight}
   }
   if(!l)continue
   const d=p.clone().sub(l.studyAnkle)
   if(d.y<.038&&d.y>-.20&&Math.abs(d.x)<.083&&d.z>-.115&&d.z<.205){l.studyVerts.push(d);l.refs.push({n,i,shoe:[].concat(n.material).some(m=>/shoe|boot|靴|鞋/i.test(m.name))})}
  }
 })
 for(const l of a.limbs)if(l.refs.some(o=>o.shoe))l.refs=l.refs.filter(o=>o.shoe)
}
function studyFoot(l,left){
 const key=left?'left':'front'
 l.studyFit??={}
 if(l.studyFit[key])return l.studyFit[key]
 const q=axisQ(0,(left?.30:0),left?-.23:0).multiply(axisQ(left?-1.17:-1.435,0,0))
 let low=0
 const v=V()
 for(const d of l.studyVerts){
  v.copy(d).applyQuaternion(q)
  low=Math.min(low,v.y)
 }
 return l.studyFit[key]={q,h:T.MathUtils.clamp(-low+.002,.033,.122)}
}
function studyLeg(a,l,k,world){
 const left=k.study==='left',fit=studyFoot(l,left),sign=l.side
 const hip=wp(l.UpperLeg),u=hip.distanceTo(wp(l.LowerLeg)),v=wp(l.LowerLeg).distanceTo(wp(l.Foot))
 const reach=(u+v)/.75
 const knee=world((left?.037*reach:0)+sign*.054, .295,0)
 knee.z=hip.z-Math.sqrt(Math.max(.0001,u*u-(knee.x-hip.x)**2-(knee.y-hip.y)**2))
 point(l.UpperLeg,l.LowerLeg,knee)
 const ankle=world((left?.122*reach:0)+sign*a.studySpread[k.study],fit.h,0)
 ankle.z=knee.z-Math.sqrt(Math.max(.0001,v*v-(ankle.x-knee.x)**2-(ankle.y-knee.y)**2))
 point(l.LowerLeg,l.Foot,ankle)
 boneWorld(l.Foot,axisQ(0,k.yaw,0).multiply(fit.q).multiply(l.footQ))
}
// 用實際蒙皮後的鞋底校準踝高和兩鞋的間距，按角色與姿勢快取。
function studySettle(a,k,world){
 const left=k.study==='left',key=k.study
 a.studyFits??={}
 if(a.studyFits[key])return
 const nrm=V(1,0,0).applyQuaternion(studyFoot(a.limbs[0],left).q).applyAxisAngle(Y,k.yaw).normalize()
 const vec=V()
 for(let p=0;p<4;p++){
  let margin=0
  for(const l of a.limbs){
   const fit=studyFoot(l,left)
   let min=Infinity,inner=Infinity
   for(const {n,i} of l.refs){
    n.getVertexPosition(i,vec).applyMatrix4(n.matrixWorld)
    min=Math.min(min,vec.y);inner=Math.min(inner,l.side*vec.dot(nrm))
   }
   if(!Number.isFinite(min))return
   fit.h=T.MathUtils.clamp(fit.h+(k.y+.0015-min),.032,.145)
   margin+=inner
  }
  a.studySpread[key]=T.MathUtils.clamp(a.studySpread[key]+(.0045-margin)/(2*Math.abs(nrm.x)),.034,.077)
  for(const l of a.limbs)studyLeg(a,l,k,world)
  a.vrm.humanoid.update();a.root.updateMatrixWorld(true)
 }
 a.studyFits[key]=true
}

function pose(r,k){
 const {root,hip,spine,chest,head,limbs,vrm}=r
 vrm.humanoid.resetNormalizedPose()
 let {x,y=.6,z,yaw=0,sit=0,seat=0,low=0,lean=0,nod=.05,turn=0,bend=0,walk=0,stride=0,lie=0}=k
 const f=dir(yaw),side=dir(yaw+P/2),world=(dx,dy,dz)=>V(x,y+dy,z).addScaledVector(side,dx).addScaledVector(f,dz)
 const fyaw=Q().setFromAxisAngle(Y,yaw),gait=s(stride)*walk,axis=r.sign
 const height=k.stone?k.stone.h:k.carry?k.carry.hipY-y:k.bed?k.bed.height:k.tatami?k.padHip:k.deck==="kneel"?(r.longSleeves?.233:.216):mix(r.h-.003-bend+(k.cooking?r.sole:0)+.012*Math.abs(gait),seat+.095-y,sit)
 const tilt=-lie*P*.5
 root.rotation.set(tilt+(k.fold||0),yaw,0,'YXZ')
 root.position.copy(world(0,height,0)).sub(r.base.clone().applyQuaternion(root.quaternion))
 const breath=(k.cooking?0:k.bed?.005:.015)*s(t*2.1+r.i*2)
 spine.rotation.x=axis*(lean*.72+breath)
 if(chest!==spine)chest.rotation.x=axis*lean*.28
 head.rotation.set(axis*nod,turn,0,'YXZ')
 root.updateMatrixWorld(true)
 for(const l of limbs){
 if(k.carry){
  const {p,yaw}=k.carry.feet.find(v=>v.l===l)
  ik(l.UpperLeg,l.LowerLeg,l.Foot,p.clone().addScaledVector(Y,l.stepSole),rot(V(l.side*(.105+.23*k.carry.lower+.26*k.carry.crossing),0,1),yaw))
  boneWorld(l.Foot,Q().setFromAxisAngle(Y,yaw).multiply(l.footQ));continue
 }
 if(k.stone){
  const step=k.stone.f.find(e=>e.side===l.side)
  ik(l.UpperLeg,l.LowerLeg,l.Foot,step.p,rot(V(l.side*.065,.03,1),step.yaw))
  boneWorld(l.Foot,axisQ(step.pitch,step.yaw,0).multiply(l.footQ))
  continue
 }
 if(k.study){studyLeg(r,l,k,world);continue}
 if(k.spa){spaLeg(r,l,k.spa);continue}
 if(k.bed){bedLeg(r,l,k.bed);continue}
 if(k.teaKnee){teaKneel(r,l,k);continue}
 if(k.tatami){teaLeg(r,l,k.tatami,world,yaw);continue}
 if(k.deck){deckLeg(r,l,k.deck,world,yaw);continue}
 const sign=l.side,w=gait*sign,step=Math.max(0,c(stride)*sign)*walk
 const zFoot=k.cooking?-.055+.122*w:.02+.167*w+.1*bend+sit*(k.sofa?.49:low?.407:.37),vFoot=world(sign*(mix(Math.abs(l.x)+.019,.047,k.narrow||0)+.017*low*sit),.07+step*.084+Math.max(0,seat-y-.435)*sit+.052*low*sit,zFoot)
 if(k.bathing){
   vFoot.y=y+l.stepSole+step*.061
   vFoot.x=mix(vFoot.x,world(sign*.077,0,0).x,sit)
   vFoot.z+=sit*.075
   if(k.sideStep>0){
    vFoot.z=mix(vFoot.z,k.front-.006,k.sideStep)
    vFoot.x+=k.sideStep*.027*w
   }
   if(k.narrow>.01){
    vFoot.x=mix(vFoot.x,world(sign*.041,0,0).x,sm((k.narrow-.02)/.95)*Math.abs(c(yaw)))
   }
  }
 if(k.cooking)chefFoot(r,l,vFoot)
 if(k.sofa)padFoot(k,l,vFoot,step,w,world)
 if(lie>.001)vFoot.lerp(world(sign*.096,.085,r.h-.105),lie)
 const hint=rot(V(sign*(.08+.54*(k.spread||0)+sit*(k.bathing?-.005:low?1.09:.18))*(1-lie),.03+lie,(1-lie)*(low?.57:1)),yaw)
 ik(l.UpperLeg,l.LowerLeg,l.Foot,vFoot,hint)
 boneWorld(l.Foot,fyaw.clone().multiply(Q().setFromEuler(new T.Euler(-1.23*lie-.34*low*sit,.09*sign,0))).multiply(l.footQ))
 }
 r.stone=k.stone;r.headPos=wp(head);r.mouth=r.headPos.clone().addScaledVector(f,.12);r.mouth.y+=.044
 r.place=world;r.yaw=yaw;r.f=f;r.side=side;r.hands={}
 if(k.sofa){r.padGait=gait;k.controller=padCarry(r,k)}
 const snack=k.snack?.(r)
 if(snack||r.wasEating)vrm.expressionManager?.setValue("aa",snack?.jaw||0)
 r.wasEating=!!snack
 const infuse=k.infuse?.(r)
 const orange=k.orange?.(r)
 const held=k.drink?.(r),pail=k.bucket?.(r),service=k.service?.(r)
 if(k.faceTowel)faceClothPose(r,k.faceTowel);else if(k.rinse)clothPose(r,k.rinse);else{
 for(const l of limbs){
 if(k.carry){parasolArm(r,l,k.carry);continue}
 if(k.stone){stoneArm(r,l,k.stone);continue}
 if(k.bed){bedArm(r,l,k.bed);continue}
 if(infuse){teaHands(r,l,infuse);continue}
 if(orange){mikanHands(r,l,orange);continue}
 if(k.cooking){kitchenHands(r,l,k.cooking);continue}
 if(k.feed){fishHand(r,l,k.feed);continue}
 if(k.cards){picnicHand(r,l,k.cards);continue}
 if(snack){melonGrip(r,l,snack);continue}
 if(k.service){if(service&&l.pref===(k.pourer?"right":"left"))serveGrip(r,l,service);else clothReach(r,0,l,wp(l.UpperArm),r.f,Y,0,r.side.clone().multiplyScalar(l.side).addScaledVector(r.f,-.38).addScaledVector(Y,-.3));continue}
 if(k.controller){holdGamepad(r,l,k.controller);continue}
 const sign=l.side,arm=wp(l.UpperArm),rest=arm.clone().addScaledVector(side,.087*sign).addScaledVector(f,.079-.104*gait*sign)
 rest.y-=.46
 rest.lerp(world(.17*sign,height+.106,.245),sit)
 if(k.study){
  const shift=k.study==='left'?.022:0
  rest.copy(world(shift+.101*sign,height+.114,.21))
 }
 if(lie>.001)rest.lerp(world(.155*sign,.095,.11),lie)
 if(pail?.hold){holdBucket(r,l,pail,rest);continue}
 if(held?.[l.pref]){graspDrink(r,l,held[l.pref],rest);continue}
 let hand=k.hands?.(sign,r,l)
 if(hand&&hand.isVector3)hand=[hand,1]
 const w=hand?cl(hand[1]??1):0,goal=hand?keyV(rest,hand[0],w):rest
 const ray=goal.clone().sub(arm).normalize()
 const wrist=goal.clone().addScaledVector(ray,-.061)
 ik(l.UpperArm,l.LowerArm,l.Hand,wrist,rot(V(sign*.66,-1,-.55),yaw))
 const armDir=wp(l.Hand).sub(wp(l.LowerArm)).normalize()
 const middle= l.MiddleProximal
 if(middle)point(l.Hand,middle,wp(l.Hand).add(armDir.lerp(ray,.63).normalize()))
 for(const finger of ['Index','Middle','Ring','Little'])for(const j of ['Proximal','Intermediate','Distal']){
  const b=r.bone(l.pref+finger+j);if(b)b.rotation.z=-axis*sign*(.08+w*.38)
 }
 r.hands[sign]=wp(l.Hand)
 }
 }
 vrm.humanoid.update()
 vrm.expressionManager?.setValue('blink',Math.max(lie,Math.pow(Math.max(0,s(t*1.48+r.i*2)),150)))
 vrm.expressionManager?.update()
 root.updateMatrixWorld(true)
 if(k.study)studySettle(r,k,world)
 if(k.stone)stoneFit(r,k.stone)
 if(k.deck){r.adjustCloth??=seatCloth(r);r.adjustCloth(y)}
 r.rig.show($('bones'+r.i).checked)
}

const shows=[
['sofa','取手把、入座與雙人遊玩','二樓・電玩室',23.66,[5.45,4.305,2.85,1.45,2.48,4.11],['2f_beanbag_1','2f_beanbag_2','2f_ps5_pad_1','2f_ps5_pad_2','2f_tv_unit','2f_tv_cabinet'],'白色與霧藍色手把都從電視櫃拿起。兩人輪流上前、握住兩端、提起後轉身，走回各自沙發入座遊玩。選「櫃前近看」可檢查握把與手指。'],
['drink','開冰箱、取飲料與飲用','一樓・湯前廊道',14,[4.58,1.41,1.65,-2.62,1.24,2.46],['1f_buffer_fridge','1f_buffer_fridge_door','1f_milk_3','1f_juice_3','1f_coffee_milk_3','1f_buffer_bench'],'可切換三種飲料。喝完把透明空瓶和瓶蓋分開回收。'],
['wash','提衣籃、投衣與啟動','一樓・更衣區',16,[2.87,1.3,4.66,1.93,1.83,2.76],['1f_basket','1f_basket_clothes_fold_1','1f_basket_clothes_fold_2','1f_washer','1f_washer_door','1f_washer_inlay'],'兩件衣服分別投入。門關好後按下機身面板，啟動原有滾筒動畫。'],
['dry','取衣、運送與晾曬','更衣區 → 庭院',24,[2.87,1.32,4.73,.39,1.92,3.55],['1f_washer','1f_washer_door','1f_basket','1f_basket_clothes_fold_1','1f_basket_clothes_fold_2','1f_laundry','1f_laundry_towel_1','1f_laundry_towel_2','1f_changing_shoji','1f_tea_shoji_door'],'取出濕衣並放籃，走到庭院展開兩件短衫，用原有衣夾晾起。'],
['bench','在長凳並排坐下','一樓・湯前廊道',9,[4.56,1.31,2.98,2.55,1.37,2.49],['1f_buffer_bench'],'兩個獨立座位，錯開坐下、轉頭與起身。'],
['bath','洗澡・取巾、搬桶、坐洗與沖水','一樓・更衣區與沖洗間',41.2,[2.63,1.423,1.575,-1.6,1.84,-3.29],['1f_towel_rack','1f_towel_rack_towel_1','1f_towel_rack_towel_2','1f_bath_slide_door','1f_stool_1','1f_stool_2','1f_bucket_1','1f_bucket_2','1f_faucet_l','1f_faucet_r'],'各取一巾，搭在桶沿後搬到木凳前的托架。坐穩再擦洗，毛巾放在膝上，雙手舉桶沖水。放下空桶後擦乾，回更衣區掛回原位。'],
['spring','雙人泡腳與入池','露天溫泉',12,[2.15,.80,9.44,1.58,2.81,5.04],['1f_onsen_pool','1f_floating_tray'],'坐在池邊泡腳，沿台階入池，水線跟隨池面。保留原本服裝。'],
['sake','捧杯與斟酒','露天溫泉',16,[2.49,.758,9.305,2.07,1.073,.724],['1f_floating_tray','1f_floating_tray_inner_tray','1f_floating_tray_sake_flask','1f_floating_tray_cup_1','1f_floating_tray_cup_2'],'先斟藍杯，再斟紅杯。酒壺放回後，兩人各自拿起酒杯、小口啜飲再放下。可交換斟酒角色。'],
['path','走過玄關踏步石','玄關參道',9,[15.7,1.1,7.81,2.5,2.51,5.32],['1f_path_stones',...[2,3,4,5,6].map(i=>'1f_path_stones_'+i)],'兩人錯開起步，沿石面可踩穩的位置走近路。箭頭顯示身體朝向，可用「俯看動線」核對前進方向。'],
['fish','過拱橋、看錦鯉與餵魚','枯山水前庭',9.65,[12.33,1.08,8.61,1.62,2.48,6.41],['1f_bridge','1f_fish_deck','1f_koi_pond','1f_koi_1','1f_koi_3'],'兩人站穩後按「餵魚」。主操作角色分兩次撒料，錦鯉會靠近覓食再游開。按「交換」可換另一人餵。'],
['parasol','取傘、安裝與收回','側庭竹林區',27,[18.77,1.92,8.74,-4.85,2.13,5.10],['1f_side_deck','1f_side_parasol','1f_side_parasol_holder','1f_side_parasol_base'],'雙手提傘離筒，原地轉身，面向木台走近後先抬腳再上台。轉向黃銅座插傘，收傘後轉身走回。分段顯示去程與回程。'],
['cards','木台對坐與輪流出牌','側庭竹林區',10,[18.4,1.02,8.43,-.76,1.51,3.81],['1f_side_deck','1f_side_parasol'],'兩人各持五張牌，依序交替出牌。可倒拖查看持牌與落牌。'],
['meal','雙人野餐與分享西瓜','側庭竹林區',10,[18.4,1.02,8.43,-.76,1.51,3.81],['1f_side_deck','1f_side_parasol','1f_watermelon','1f_watermelon_slice_1','1f_watermelon_slice_2'],'在格紋野餐墊上分享西瓜，兩次咬痕與剩餘瓜皮皆可倒轉查看。'],
['cook','煮飯與端鍋','一樓・開放式廚房',8.7,[11.95,1.37,1.99,3.55,2.87,1.16],['1f_kitchen_counter_stove','1f_kitchen_pot','1f_kitchen_pot_lid','1f_island','1f_bar_stool_1','1f_bar_stool_2','1f_bar_stool_3','1f_kitchen_pot_chikuzenni','1f_kitchen_counter_sink','1f_kitchen_counter_faucet'],'揭蓋查看燉菜，雙手握住短鍋耳，端到中島放穩。選「上菜分菜與吃飯」接著分餐。'],
['serve','上菜分菜與吃飯','一樓・開放式廚房',26,[12.05,1.53,2.84,2.36,2.02,-2.44],['1f_kitchen_counter_stove','1f_kitchen_pot','1f_kitchen_pot_lid','1f_island','1f_bar_stool_1','1f_bar_stool_2','1f_bar_stool_3','1f_kitchen_pot_chikuzenni','1f_kitchen_counter_sink','1f_kitchen_counter_faucet'],'勾選用餐座位，第一個勾選席位留給分菜者。先為同桌舀菜，最後盛自己的一碗，繞到高腳凳坐好再一起吃。'],
['cleanup','收拾清洗','一樓・開放式廚房',37,[11.83,1.36,1.93,3.39,2.66,1.69],['1f_kitchen_counter_stove','1f_kitchen_pot','1f_kitchen_pot_lid','1f_island','1f_bar_stool_1','1f_bar_stool_2','1f_bar_stool_3','1f_kitchen_pot_chikuzenni','1f_kitchen_counter_sink','1f_kitchen_counter_faucet'],'用餐結束，先刷洗空鍋並沖淨。依本餐選位逐一收回餐碗，刷洗、沖水後放到瀝水區。'],
['mikan','暖桌剝橘子','一樓・榻榻米茶室',11.65,[7.37,1.122,3.225,.1,1.47,4.87],['1f_kotatsu','1f_kotatsu_mandarin_1','1f_kotatsu_mandarin_2','1f_kotatsu_fruit_bowl','1f_zabuton_l','1f_zabuton_r'],'從手中已有一顆橘子開始。左手在胸前托住，右手剝皮，分兩次將單瓣送到嘴邊。可各自切換坐姿。'],
['tea','暖桌倒茶與喝茶','一樓・榻榻米茶室',15.8,[7.375,1.11,3.225,.73,2.12,4.64],['1f_kotatsu','1f_kotatsu_tray','1f_kotatsu_teapot','1f_kotatsu_cup_1','1f_kotatsu_cup_2','1f_zabuton_l','1f_zabuton_r'],'可從四邊任一席主泡。自斟只取自己的杯子，替大家倒時會依序斟滿，放壺、推盤後一起取杯。加座沿用兩名角色及茶具副本。'],
['melon','拿起與吃西瓜','一樓・木製緣側',9,[9.50,1.04,5.9,1.10,1.1,3.5],['1f_watermelon','1f_watermelon_slice_1','1f_watermelon_slice_2','1f_engawa'],'雙手捧瓜，咬第一口後調整握姿，第二口吃完將瓜皮放回。'],
['study','掀蓋、打字與看螢幕','二樓・圓窗書房',16,[11.10,4.26,2.037,-1.855,1.178,-1.24],['2f_laptop','2f_laptop_lid','2f_laptop_display','2f_low_desk','2f_study_pad'],'左座掀蓋打字，右座一起看。可各自切換坐姿，從桌下確認膝蓋與腳背方向。'],
['sleep','三床・躺下、蓋被與起身','二樓・星飾臥室',12,[15.05,4.04,3.04,.97,3.93,2.37],['2f_futon_1','2f_futon_2','2f_futon_3','2f_futon_1_quilt','2f_futon_2_quilt','2f_futon_3_quilt','2f_futon_1_pillow','2f_futon_2_pillow','2f_futon_3_pillow'],'黃、藍、綠三床可同時使用。每床各自壓枕、蓋被與起身，空床恢復平整。選單可換床或留空，點床面可單獨操作。']
].map(([id,title,area,len,cam,ids,note])=>({id,title,area,len,cam,ids,note}))
// 所有入口沿用原本的片段，同一份資料驅動清單和時間點。
const gaps=[
 ['冰箱','透明玻璃瓶、飲料液面與回收箱','牛奶、咖啡牛奶與果汁各有液面。喝完後把空瓶插回木箱，瓶蓋放在旁邊的金屬小碟。',[['drink',10.18,'飲用'],['drink',13.9,'回收空瓶']]],
 ['洗衣','濕衣、攤開與夾掛','從洗衣機取出兩件濕衣，放進籃子帶往庭院。攤開短衫，固定到晾衣架的夾子上。',[['dry',3.52,'取濕衣'],['dry',19.23,'攤開'],['dry',23.55,'夾掛完成']]],
 ['沖洗','兩只水桶、兩條毛巾與兩張木凳','新增兩座低木托架供坐姿取桶。從取巾、搬桶到掛回共用一條時間軸。水桶逐漸倒空，擦洗時泡沫跟著毛巾。',[['bath',1.68,'取巾'],['bath',9.91,'搬桶'],['bath',16.14,'坐穩'],['bath',18.64,'擦洗泡沫'],['bath',23.95,'坐著沖水'],['bath',28.85,'擦乾'],['bath',40.04,'掛回晾乾']]],
 ['廚房','短耳燉鍋、深湯勺、三席餐具與海綿','揭蓋端鍋，從鍋裡舀到各自碗中。分菜者入座後一起吃。餐後刷鍋、收碗並逐一沖淨。',[['cook',5.35,'端鍋'],['serve',1.18,'舀菜'],['serve',1.69,'提勺'],['serve',2.68,'盛入碗'],['serve',20.85,'夾菜'],['cleanup',6.6,'刷鍋底'],['cleanup',7.53,'刷內壁'],['cleanup',8.78,'沖鍋'],['cleanup',16.65,'刷碗'],['cleanup',18.1,'沖碗']]],
 ['飲食','橘皮與橘瓣、西瓜咬痕與瓜皮、茶具液面','橘皮分片剝開。第一口留下缺角，第二口只剩瓜皮，最後放回瓜皮。斟茶時茶湯升高，飲用時隨杯傾斜。另可看溫泉的酒杯液面。',[['mikan',4.87,'剝皮'],['mikan',6.2,'取瓣'],['melon',4.38,'第一口'],['melon',8.8,'剩下瓜皮'],['tea',3.43,'斟茶'],['sake',3.55,'斟酒']]],
 ['木台','撲克牌、野餐籃與野餐墊','兩人持牌、交替出牌。野餐時在格紋墊旁放置編織餐籃，分享西瓜。',[['cards',2.99,'出牌'],['cards',9.64,'牌局'],['meal',1.15,'野餐']]],
 ['泡湯','入水階差、足浴支撐與水線遮罩','先坐在池邊泡腳，再沿階差入池。水線依池面遮住浸水部分，保留角色服裝。',[['spring',0.5,'足浴'],['spring',3.15,'入池'],['spring',6,'水線']]]
]
let detailOffset=null,detailTime=null
function previewFocus(id,x){
 const point=n=>{const o=scene.getObjectByName(n);return o?wp(o).toArray():[0,0,0]}
 const views={
  drink:x>12?[4.56,1.095,2.28,-.24,.33,.46]:[...point(['1f_milk_3','1f_coffee_milk_3','1f_juice_3'][configuration%3]),-.539,.09,-.39],
  dry:x<9?[2.695,1.22,4.966,.712,.915,.058]:x>21?[8.19,1.41,7.06,.24,.22,1.34]:[8.128,1.382,6.861,.22,.116,1.023],
  cards:x<5?[18.42,.818,8.452,.26,.975,.59]:[18.42,.858,8.452,-.66,1.344,.98],
  meal:[18.4,.98,8.57,-.55,1.1,2.76],
  mikan:[...point('蜜柑外皮-0'),.34,.17,.435],
  melon:x<6?[...point('1f_watermelon_slice_1'),.354,.18,.504]:[9.5,.636,5.9,.13,.52,.42],
  tea:[$('teaOrigin').value==='0'?6.75:7.409,1.34,3.22,.51,.32,.58],
  sake:[...point('1f_floating_tray_cup_1'),.458,.31,.565],
  cook:[12.272,1.674,.857,-1.16,.93,.42],
  serve:id!=='serve'?null:x>10?[12.04,1.762,3.12,1.12,1.47,-2.67]:[kitchenKit.group.userData.focusX,1.737,2.68,-1.42,1.12,-.18],
  cleanup:x<10?[11.064,1.563,.713,.67,.785,-.058]:[11.033,1.49,.693,.58,.71,.37],
  bath:x<2.2||x>38?[2.49,1.677,1.575,-1.45,.93,-1.09]:x<14?[1,1.275,2.22,-1.54,1.52,-2.29]:x>22&&x<26?[.94,1.397,1.49,-1.89,.744,-1.64]:[.95,1.301,1.41,-1.24,1.15,-1.94],
  spring:x<4?[1.05,.85,10.27,.83,.679,1.633]:[2.11,.845,10.27,.44,1.014,2.503]
 }
 const v=views[id]
 if(!v)return
 detailTime=x
 if(follow)detailOffset=V(...v.slice(0,3)).sub(follow)
 orbit.target.set(...v.slice(0,3))
 camera.position.copy(orbit.target).add(V(...v.slice(3)).multiplyScalar(Math.max(1,1.44/camera.aspect)))
 camera.lookAt(orbit.target);lastLook=null;orbit.update();render()
}
function featureList(){
 const dialog=$('missing'),body=$('missing-body')
 $('needs').onclick=()=>{play(false);dialog.showModal();dialog.scrollTop=0}
 $('close').onclick=()=>dialog.close()
 gaps.forEach(([area,title,description,steps],i)=>{
  const art=document.createElement('article'),row=document.createElement('div')
  row.className='row'
  for(const [tag,value] of [['b',String(i+1).padStart(2,'0')+'　'+area],['strong',title],['p',description]]){
   const el=document.createElement(tag);el.textContent=value;art.append(el)
  }
  for(const [id,time,name] of steps){
   const btn=document.createElement('button')
   btn.type='button';btn.textContent=name;btn.dataset.visit=id;btn.dataset.at=time
   btn.onclick=()=>{
    if(dialog.open)dialog.close();planView=false;$('search').value=''
    if(id==='tea'){$('teaMode').value='group';$('teaLens').value='tray';$('teaOrigin').value='0';if($('teaCount').value==='1')$('teaCount').value='2'}
    if(id==='melon')$('melonLens').value='both'
    const v=id==='drink'&&now?.id==='drink'?$('variant').selectedIndex:0
    select(shows.find(d=>d.id===id),false)
    if(v>0){$('variant').selectedIndex=v;$('variant').onchange()}
    const mark=id==='serve'&&time>10?mealPlan().eat+1.51:time;seek(mark);previewFocus(id,mark)
    try{history.replaceState(null,'','#item-'+id+'-'+time)}catch{}
    if($('stage').getBoundingClientRect().bottom>innerHeight)$('stage').scrollIntoView({block:'center'})
   }
   row.append(btn)
  }
  art.append(row);body.append(art)
 })
}

const step=(x,a,b)=>ramp(a,b,x),go=(a,b,t0,t1)=>mix(a,b,ramp(t0,t1)),turn=(a,b,t0,t1)=>a+Math.atan2(s(b-a),c(b-a))*ramp(t0,t1)
function path(frames,x=t){
 let j=1;while(j<frames.length-1&&x>frames[j][0])j++
 const a=frames[j-1],b=frames[j],q=cl((x-a[0])/(b[0]-a[0])),f=(q*.64+sm(q)*.36),d=Math.hypot(b[1]-a[1],b[2]-a[2])
 let dist=0;for(let i=1;i<j;i++)dist+=Math.hypot(frames[i][1]-frames[i-1][1],frames[i][2]-frames[i-1][2])
 return {x:mix(a[1],b[1],f),z:mix(a[2],b[2],f),yaw:mix(a[3],b[3],sm(q)),y:mix(a[4]??.6,b[4]??.6,f),walk:Math.min(1,d*2.8)*sm(q*7)*sm((1-q)*7),stride:(dist+f*d)*P/.33}
}
const pair=(x,z,yaw,seat,y=.6)=>({x,z,yaw,sit:1,seat,y,low:seat-y<.28?1:0})
const act=(r,k)=>{if(capturing){capturing[r.i].push(routeAt(k));return}pose(r,k)}
const axisQ=(x,y,z)=>Q().setFromEuler(new T.Euler(x,y,z,'YXZ'))
const move=(a,b,c,d)=>keyV(a,b,ramp(c,d))
let capObjects=[]
function splitCap(id){
 const b=get(id),geo=b.geometry,pos=geo.attributes.position,ix=geo.index,bot=[],lid=[]
 for(let i=0;i<ix.count;i+=3){let f=[ix.getX(i),ix.getX(i+1),ix.getX(i+2)];(f.every(j=>pos.getY(j)>.214)?lid:bot).push(...f)}
 const g=geo.clone();g.setIndex(lid);b.geometry=geo.clone();b.geometry.setIndex(bot)
 const m=new T.Mesh(g,b.material);m.name=id+'__cap';b.add(m)
 const mat=b.material.clone();mat.transparent=true;b.material=mat
 const scale={value:1},pitch={value:0};b.userData.pourPitch=pitch
 mat.onBeforeCompile=shader=>{
  shader.uniforms.fillAmount=scale;shader.uniforms.pourPitch=pitch
  shader.vertexShader='varying vec2 bottleYZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbottleYZ=position.yz;')
  shader.fragmentShader='varying vec2 bottleYZ; uniform float fillAmount; uniform float pourPitch;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   float h=bottleYZ.x;
   float axis=cos(pourPitch),side=-sin(pourPitch);
   float y=(h-.108)*axis+bottleYZ.y*side;
   float span=.102*abs(axis)+.056*abs(side);
   float liquid=1.-smoothstep((2.*fillAmount-1.)*span-.001,(2.*fillAmount-1.)*span+.001,y);
   if(fillAmount<.001)liquid=0.;
   if(h<.0819 || h>.161){
    if(h<.009 || h>.205){diffuseColor.a*=.72;}
    else{
      outgoingLight=mix(vec3(.53,.73,.75),outgoingLight,liquid);
      diffuseColor.a*=.22+.78*liquid;
    }
   }
   #include <opaque_fragment>`)
 }
 const rim=new T.Mesh(new T.RingGeometry(.030,.040,16),new T.MeshStandardMaterial({color:0xb4d9dc,roughness:.26,side:T.DoubleSide}))
 rim.rotation.x=-P/2;rim.position.y=.2168;b.add(rim)
 b.userData.fill=scale;capObjects.push({b,m,size:lid.length});return m
}
function resetCaps(){for(const {b,m}of capObjects){m.position.set(0,0,0);m.quaternion.identity();b.userData.fill.value=1;b.userData.pourPitch.value=0}}
// 兩名角色共用一條時間軸，進出依序通過凳間窄道。位移、拿放和水量只取決於時間。
const bathLast=41.2
function bathTrack(i,a,seat,rail,floor){
 const d=t-2.35*i,exit=t-1.92*(1-i),w=i?-1:1
 const back=exit>=31.5,mid=(origin('1f_stool_1').x+origin('1f_stool_2').x)/2
 const pickup=floor.z-.556-.069*a.i
 const front=seat.z-.41,axis=i?-P:P
 const rackX=rail.x+.425,door=2.515
 const route=[
  [2.23,rackX,rail.z,-P/2],[2.67,2.68,rail.z+.045,0],[3.42,2.68,door-.02,0],[3.81,2.595,door,-P/2],
  [i?4.85:5.05,floor.x+.09,door+.017,-1.19],[5.55,floor.x,pickup,0],
  [8.72,floor.x,pickup,0],[9.57,floor.x+.026*w,pickup,w*2.48],
  [10.13,mid,2.325,axis],[11.22,mid,front,axis],[11.77,seat.x,front,axis],[12.16,seat.x,front,axis]]
 const out=[
  [31.5,seat.x,front,axis],[32.12,mid,front,axis],[32.96,mid,front+.03,0],
  [34.19,mid,door-.09,.19],[34.53,mid+.07,door,P/2],[36.02,2.58,door,P/2],
  [36.45,2.68,door-.08,P],[i?37.62:37.16,rackX,rail.z,P],[38.04,rackX,rail.z,P*1.5]]
 const p=path(back?out:route,back?exit:d)
 p.sideStep=back?ramp(31.4,31.51,exit)*(1-ramp(32.11,32.35,exit)):ramp(10.73,11.15,d)*(1-ramp(11.79,12.1,d))
 p.walk*=1-.48*p.sideStep
 const sit=ramp(12.52,13.58,d)*(1-ramp(30.32,31.5,exit))
 p.z=mix(p.z,seat.z-.117,sit)
 const narrow=ramp(9.5,10.06,d)*(1-ramp(11.2,11.75,d))+ramp(31.51,32.1,exit)*(1-ramp(34.16,34.57,exit))
 return {...p,sit,narrow,d,exit,front}
}
function bathPhase(){
 const name=t<2.3?'取下毛巾':t<5.48?'依序進入沖洗間':t<8.73?'搭巾、雙手提桶':t<11.8?'把水桶搬到木凳旁':t<15.96?'放穩水桶，入座':t<16.44?'坐穩休息':t<17.63?'取下桶沿毛巾':t<19.94?'用毛巾擦洗':t<21.22?'將毛巾放在膝上':t<23.3?'坐著提起水桶':t<24.97?'傾桶沖淨':t<26.67?'放下空桶':t<30?'拿起毛巾擦乾':t<33.45?'起身，依序離座':t<38.98?'攜巾回更衣區':'掛回原位晾乾'
 $('bathStatus').textContent=name
}
function bathSequence(duo){
 const focus=[],gate=ramp(1.88,3.59)*(1-ramp(37.74,39.46))
 anim('1f_bath_slide_door_slide_left',gate)
 for(const [i,a] of duo.entries()){
  const tag='1f_towel_rack_towel_'+(2-i),rail=origin(tag).add(V(0,.602,0))
  const id='1f_bucket_'+(i+1),floor=origin(id),seat=origin('1f_stool_'+(i+1))
  const dock=seat.clone().add(V(0,.462,-.767))
  const p=bathTrack(i,a,seat,rail,floor),{sit,d,exit}=p
  if(capturing){act(a,p);continue}
  const phase=i*1.78,u=t-.16*i
  const down=ramp(5.52,6.59,d)*(1-ramp(7.57,8.65,d))
  const lift=ramp(7.57,8.65,d),set=ramp(11.78,12.46,d)
  const high=pulse(21.96+.11*i,23.34+.11*i,24.85+.11*i,26.21+.11*i)
  const tip=pulse(22.68+.11*i,23.87+.11*i,24.35+.11*i,25.39+.11*i)
  const tilt=2.21*tip,flow=pulse(23.38+.11*i,23.64+.11*i,24.06+.11*i,24.66+.11*i)
  const amount=1-ramp(23.12,24.46,t-.11*i)
  const grasp=ramp(6.95,7.5,d)*(1-ramp(12.51,13.07,d))
  const pour=pulse(21.27+.11*i,21.90+.11*i,26.22+.11*i,26.70+.11*i)
  const hold=grasp+pour
  const hang=Math.min(t-.12*i,bathLast-t-.12*i)
  const grip=ramp(.06,.67,hang)*(1-ramp(6.62,6.94,d))+pulse(16.41+.10*i,16.92+.10*i,20.86+.10*i,21.21+.10*i)+ramp(26.72,27.23,u)*(1-ramp(bathLast-.8,bathLast-.14,t+.12*i))
  const gather=ramp(.68,1.47,hang),transfer=ramp(1.48,2.16,hang)
  const scrub=pulse(17.61+.10*i,18.19+.10*i,19.72+.10*i,20.28+.10*i)
  const edge=ramp(5.66,6.61,d)*(1-ramp(16.94,17.53,u))
  const lap=pulse(20.32+.10*i,20.85+.10*i,27.25+.16*i,27.80+.16*i)
  const dab=pulse(27.8+.16*i,28.29+.16*i,29.31+.16*i,29.93+.16*i)
  const leaning=pulse(16.38,16.82,17.19,17.71)+pulse(21.25,21.85,22.17,22.87)+pulse(25.47,26.01,26.48,26.92)
  const setting=ramp(11.7,12.45,d)*(1-ramp(12.6,13.5,d))
  const low=(.485+.047*a.i)*down+(.206+.055*a.i)*setting
  const lean=.101+.127*sit+.29*s(P*sit)+1.27*down+.42*setting+(.444+.12*sm((.437-a.limbs[0].armRange)/.05))*leaning+.092*scrub-.103*high+.14*tip-.136*dab
  const bucket=r=>{
   const yaw=p.yaw
   const rotation=axisQ(-tilt,yaw,0)
   const waist=r.place(0,.759+.07*r.i+.009*s(2*p.stride)*p.walk,.365)
   const bottom=floor.clone().lerp(waist,lift).lerp(dock,set)
   bottom.z-=.009*down*s(P*lift)
   if(high){
    const model=get(id)
    const rim=V(0,.31*model.scale.y,-.2811*model.scale.z).applyQuaternion(rotation)
    const over=r.headPos.clone().addScaledVector(Y,.134-.013*(1-r.i)*s(P*tip)+(.109+.026*r.i)*sm((tip-.30)/.40))
    over.addScaledVector(r.f,.252-.134*sm((tip-.11)/.82)+(.041+.005*r.i)*s(P*tip))
    bottom.lerp(over.sub(rim),high).addScaledVector(r.f,-.051*s(P*high))
   }
   // 裝水的桶全程保持直立，先托起才朝坐姿的頭頂傾倒。
   const q=lift===0?Q():set===1&&!high?axisQ(0,P,0):rotation
   // 兩隻手共用一個剛性桶身。手臂較短時微調桶身的空中弧線，桶底停靠點固定。
   if(high>0||lift>0&&set<1){
    for(const l of r.limbs){
     const mid=l.MiddleProximal||l.Hand,L=l.armRange+wp(mid).distanceTo(wp(l.Hand))-.003
     const rad=.187+.0025*r.i
     const vector=V(l.side*rad*c(.52),.125,-rad*s(.52)).applyQuaternion(q).add(bottom).sub(wp(l.UpperArm))
     if(vector.length()>L){
      const correction=vector.length()-L
      vector.x=0
      bottom.addScaledVector(vector.normalize(),-correction*1.11*(high?sm(high*6):sm(lift*8)*(1-sm((set-.91)/.09))))
     }
    }
   }
   put(id,bottom,q)
   const hook=bottom.clone().add(V(0,.196,-.155).applyQuaternion(q))
   r.bathing={i,tag,id,seat,dock,bottom,hook,q,sit,tilt,amount,flow,hold,scrub,dab,lap,edge,grip,grasp,pour,high,d,exit}
   return {bottom,rotation:q,hold,up:high}
  }
  const rinse={tag,rail,grip,gather,transfer,scrub,sit,phase,bathing:true,edge,lap}
  act(a,{...p,seat:seat.y+.336,lean,nod:.069+.153*scrub+.132*setting+.074*leaning+.064*down+.036*dab,turn:.058*s(t*3)*dab,bend:low,spread:down,bucket,bathing:true,
    rinse:!dab&&!hold?rinse:null,faceTowel:dab?{tag,rail,u,grip:1,lift:1,move:1,drop:1,dab,sweep:sm(dab),bathing:true}:null})
  if(hold)bathRestCloth(a)
  focus.push(V(p.x,1.413-.127*sit-.169*down+.096*high,p.z+.162*down-.145*sit))
 }
 if(!capturing){
  follow=keyV(focus[0],focus[1],.5)
  follow.x-=.069*(1-ramp(2.1,4.1)+ramp(37.3,39.6))
  bathPhase()
 }
}
function bathRestCloth(a){
 const k={tag:a.bathing.tag,phase:a.bathing.i*1.78}
 const {hook,q,edge}=a.bathing
 if(edge) drapeTowel(k.tag,hook,q,1,1,0,k.phase,false,1,0)
 else drapeTowel(k.tag,a.place(0,.552+.019*a.i,.238),axisQ(-P/2,a.yaw,0),1,1,0,k.phase,false,0,1)
}
// 沿原本的杯壺排列找對坐方向。木盆、漆盤與三件酒器的初始位置不動。
function serveSake(duo){
 const tray='1f_floating_tray',flask=tray+'_sake_flask',center=origin(tray),start=origin(flask)
 const cid=[1,2].map(i=>tray+'_cup_'+i),cups=cid.map(origin),yaw=1.21
 const turn=axisQ(0,yaw,0),local=(x,y,z)=>V(x,y,z).applyQuaternion(turn)
 const first=pulse(1.76,2.93,4.29,5.24),second=pulse(5.4,6.5,7.75,8.67)
 const pointAt=ramp(4.52,6.08),pour=first+second,raised=pulse(1,1.94,8.56,9.49),reach=pulse(.06,.92,9.5,10.26)
 const direction=.20+.86*pointAt
 const angle=pour*(1.89+.021*s(4.5*t))
 const aim=axisQ(0,yaw-direction,0),q=aim.clone().multiply(axisQ(0,0,-angle))
 const vesselUp=Y.clone().applyQuaternion(q),rim=V(.024,0,0).applyQuaternion(q)
 const target=keyV(cups[0],cups[1],pointAt)
 const streamDir=V(1,0,0).applyQuaternion(aim)
 const lip=target.clone().addScaledVector(Y,.131+.004*s(t*3.2)).addScaledVector(streamDir,-.031)
 const base=lip.clone().sub(rim).addScaledVector(vesselUp,-.205)
 const wait=keyV(start,center.clone().add(local(-.103,.447,-.076)),raised)
 const pouringPose=base.clone().addScaledVector(vesselUp,.103)
 const gripPoint=wait.clone().addScaledVector(Y,.103).lerp(pouringPose,pour)
 const pos=gripPoint.clone().addScaledVector(vesselUp,-.103)
 const opening=pos.clone().addScaledVector(vesselUp,.205).add(rim)
 const flux=pulse(2.84,3.02,4.19,4.36)+pulse(6.41,6.57,7.65,7.83)
 const fills=[ramp(2.88,4.32),ramp(6.46,7.8)]
 if(!capturing){
  put(flask,pos,q.clone().multiply(aim.clone().invert()))
  if(flux>0)sakePour(opening,target.clone().addScaledVector(Y,.011+.018*fills[pointAt>.5?1:0]),flux)
 }
 duo.forEach((a,i)=>{
  const side=i?1:-1,j=1-i
  const at=center.clone().add(local(i?.539:-.495,0,i?.068:-.044))
  const e=t-i*.21,beat=(a,b,c,d)=>ramp(a,b,e)-ramp(c,d,e),hold=beat(10.18,10.95,14.94,15.74),up=beat(10.99,11.78,14.05,14.9)
  const sip=beat(11.82,12.6,13.56,14.2),tilt=beat(12.55,13.19,13.40,13.96)
  const fill=fills[j]*(1-ramp(12.65,13.48,e))
  const lean=.062+(i?.067:.176)*reach+.141*hold-.154*up
  const gaze=.186+.15*(i?raised:reach)-.19*pour-.243*sip-.066*tilt
  const view=yaw-side*P/2
  const sitY=a.longSleeves?.36:.388
  act(a,{...pair(at.x,at.z,view,sitY,.263),low:1,lean,pourer:!i,nod:gaze,turn:(i?.107:-.075)*(1-sip),
   service:r=>{
    const out=local(-side,0,0),h=local(0,0,1)
    const b=wp(r.chest).addScaledVector(out,.238).addScaledVector(h,.071)
    b.y=r.headPos.y-.158+.016*s(t*2.74+i)
    const cup=cups[j].clone().lerp(b,up)
    cup.y+=.062*s(P*up)
    const pitch=.072*sip+.685*tilt,rot=axisQ(0,yaw,side*-pitch).multiply(axisQ(0,-yaw,0))
    const mouth=r.headPos.clone().add(V(0,-.0085*(r.i?1.071:1),.110*(r.i?1.075:1)*r.sign).applyQuaternion(r.head.getWorldQuaternion(Q())))
    const edge=out.clone().multiplyScalar(-.03).addScaledVector(Y,.036).applyQuaternion(rot)
    cup.lerp(mouth.sub(edge),sip)
    put(cid[j],cup,rot)
    sakeLevel(get(cid[j]),fill,pitch,out)
    if(!i&&reach>0)return {p:pos,q,grip:reach,flask:true}
    return {p:cup,q:rot.multiply(turn).multiply(axisQ(0,i?P:0,0)),grip:hold,flask:false,lift:up,sip}
   }
  })
 })
}
// 先停在平台，等待使用者決定要不要餵魚。只在這一段延長時間軸。
const atPond=9.65,fishEnd=20.65,casts=[1.58,3.49],feedOrigins=new WeakMap()
let fishState=null,fishKit=null,fishManual=false,lastFishView=null
function fishEnter(d){
 const active=d.id==='fish'
 $('fishPanel').hidden=!active
 $('repeat').closest('label').hidden=active
 if(!active)return
 fishManual=false;lastFishView=null
 $('feedLens').value='auto';d.len=atPond
}
function fishControl(full){
 play(false)
 if($('feedLens').value==='water'&&now.len===fishEnd){$('feedLens').value='auto';frame()}
 now.len=full?fishEnd:atPond
 $('slider').max=now.len
 samplePaths();updateRouteBar()
 if(planView)frame()
 seek(atPond)
 if(full)play(true)
}
function bindFish(){
 $('feedArrive').onclick=()=>{if(now.id==='fish')fishControl(false)}
 $('feedNow').onclick=()=>{
  if(now.id!=='fish'||t<atPond||now.len===fishEnd&&t<fishEnd)return
  fishControl(true)
 }
 $('feedBite').onclick=()=>{
  if(now.id!=='fish'||now.len!==fishEnd||t<atPond)return
  $('feedLens').value='water';$('reset').click();seek(atPond+3.95);play(true)
 }
 $('feedLens').onchange=()=>{$('reset').click()}
 orbit.addEventListener('start',()=>{if(now?.id==='fish')fishManual=true})
}
function fishCamera(){
 const lens=$('feedLens').value,wide=now.cam
 const near=[13.105,1.135,9.205,-1.93,1.92,3.34],water=[12.98,.45,9.54,-.175,1.88,1.05]
 const f=ramp(6.72,9.59)
 lastFishView=f;fishManual=false
 return lens==='hands'?[13.535,1.585,8.975,-1.14,.44,1.20]:lens==='near'?near:lens==='water'?water:lens==='room'?wide:wide.map((n,i)=>mix(n,near[i],f))
}
function fishActor(a,i,time){
 const u=time-atPond,at=time-1.63*i
 const q=cl(at/7.5),x=9.68+q*(3.98-i*.76),b=cl((x-10.01)/2.38)
 const attend=sm(u/.6)-sm((u-8.3)/2)
 const offer=i?0:sm(u/.55)-sm((u-4.27)/.84)
 const wave=casts.reduce((v,tt)=>v+sm((u-tt+.51)/.63)-sm((u-tt-.12)/.75),0)
 return {x,z:8.11+.46*ramp(5.25,7.3,at),y:mix(.43,.606,ramp(.89,1,b))+.364*4*b*(1-b),
  yaw:P/2*(1-ramp(6.1,7.5,at))+(i?.115:-.216)*attend,stride:12*P*q,walk:sm(q*10)*sm((1-q)*7),
  lean:.22*ramp(7.2,8.8,time)+offer*(.037+.088*wave),nod:.44*ramp(7,9,time)+attend*.075,
  turn:mix(.31*s(time)*ramp(7,9,time),mix(i?0:-.23,i?.32:-.045,sm((u-3.3)/1.7)),attend),
  feed:offer>0?{offer,u,wave}:null}
}
function fishHand(a,l,{offer,u,wave}){
 const right=l.pref==='right',sign=l.side
 const pick=casts.reduce((v,tt)=>v+sm((u-tt+1.27)/.45)-sm((u-tt+.76)/.30),0)
 const pinch=casts.reduce((v,tt)=>v+sm((u-tt+.91)/.19)-sm((u-tt+.11)/.21),0)
 const f=a.f,side=a.side
 const palm=wp(a.chest).addScaledVector(Y,-.139).addScaledVector(f,.226).addScaledVector(side,.090)
 const ready=palm.clone().addScaledVector(side,-.226).addScaledVector(Y,.053)
 const reach=wp(l.UpperArm).addScaledVector(f,l.armRange*.91).addScaledVector(side,-.036).addScaledVector(Y,-.224+.052*wave)
 const goal=right?ready.lerp(palm.clone().addScaledVector(Y,.035).addScaledVector(side,-.028).addScaledVector(f,.021),pick).lerp(reach,wave):palm
 const aim=f.clone().addScaledVector(side,right?.36+1.52*pick-.38*wave:-.55).addScaledVector(Y,right?-.20-.55*pick+.51*wave:.15).normalize()
 const across=side.clone().multiplyScalar(right?.83:1).addScaledVector(f,right?-.71:.55).addScaledVector(Y,right?.25:.06).normalize()
 const hint=side.clone().multiplyScalar(sign*.64).addScaledVector(Y,-.89).addScaledVector(f,-.2)
 cookwareReach(l,goal,aim)
 clothReach(a,offer,l,goal,aim,across,right?.20+.52*pinch+.14*(1-wave):.54,hint)
 const thumb=a.bone(l.pref+'ThumbProximal'),tip=a.bone(l.pref+'ThumbDistal')
 if(!right&&thumb&&tip){
  const base=a.bone('leftThumbMetacarpal'),goal=palm.clone().addScaledVector(Y,.034).addScaledVector(side,.032)
  if(base){const q=base.quaternion.clone();point(base,thumb,goal);base.quaternion.copy(q.slerp(base.quaternion,.68*offer))}
  const q=thumb.quaternion.clone();point(thumb,tip,goal.addScaledVector(f,.018))
  thumb.quaternion.copy(q.slerp(thumb.quaternion,.79*offer))
 }
 if(thumb&&tip&&right){
  const index=a.bone('rightIndexIntermediate')
  if(index){const q=thumb.quaternion.clone();point(thumb,tip,wp(index));thumb.quaternion.copy(q.slerp(thumb.quaternion,pinch*offer))}
 }
}
function fishScene(duo){
 // 從取用角色的實際指尖記錄兩次拋撒起點。回拖或直接跳到半途也用同一組起點。
 if(!capturing&&t>=atPond+casts[0]&&!feedOrigins.has(duo[0])){
  const a=duo[0],save=t
  try{
   feedOrigins.set(a,casts.map(tt=>{
    t=atPond+tt;pose(a,fishActor(a,0,t))
    return picnicPinch(a,'right')
   }))
  }finally{t=save}
 }
 duo.forEach((a,i)=>act(a,fishActor(a,i,t)))
}
function fishReset(){
 if(!fishKit)return
 fishKit.root.visible=false
 for(const path of fishKit.paths){
  if(!path.applied)continue
  const o=path.fish
  o.position.copy(path.pos);o.quaternion.copy(path.rot);o.updateMatrixWorld(true)
  path.applied=false
 }
}
// 暫時偏離原泳線，在兩端沿用原軌位置和切線。魚身擺尾仍由原有動畫控制。
function feedingRoute(id,keys,bite){
 const fish=get(id),tracks=actions.get(id+'_route').getClip().tracks
 const loc=tracks.find(o=>o.name.endsWith('.position')).createInterpolant()
 const quat=tracks.find(o=>o.name.endsWith('.quaternion')).createInterpolant()
 const base=u=>V().fromArray(loc.evaluate(atPond+u))
 const knots=keys.map(([u,x,z,dx,dz])=>{
  if(x!=null)return [u,V(x,.34,z),V(dx,0,dz)]
  const tangent=V(1,0,0).applyQuaternion(Q().fromArray(quat.evaluate(atPond+u)))
  return [u,base(u),tangent.multiplyScalar(base(u+.012).distanceTo(base(u-.012))/.024)]
 })
 function evaluate(u){
  let j=1
  while(j<knots.length-1&&knots[j][0]<u)j++
  const [ta,a,va]=knots[j-1],[tb,b,vb]=knots[j],d=tb-ta,w=cl((u-ta)/d)
  const point=a.clone().lerp(b,sm(w)).addScaledVector(va,d*w*(1-w)*(1-w)).addScaledVector(vb,d*w*w*(w-1))
  const vel=b.clone().sub(a).multiplyScalar(6*w*(1-w)/d).addScaledVector(va,(1-3*w)*(1-w)).addScaledVector(vb,w*(3*w-2))
  const sip=sm((u-bite+.49)/.46)-sm((u-bite-.32)/.50)
  point.y+=sip*(.021+.002*c((u-bite)*16))
  const rotation=axisQ(0,Math.atan2(-vel.z,vel.x),sip*.222)
  const mouth=V(.135,-.006,0).applyQuaternion(rotation).add(point)
  return {point,rotation,mouth}
 }
 const target=evaluate(bite).mouth.clone().setY(wp(get('1f_koi_pond')).y+.008)
 return {id,fish,evaluate,target,bite,start:keys[0][0],end:keys.at(-1)[0],pos:V(),rot:Q(),applied:false}
}
function feedKit(){
 const root=new T.Group();root.name='觀魚平台・餵魚';scene.add(root)
 const paths=[
  feedingRoute('1f_koi_1',[
   [2.13],[2.70,12.211,9.108,-.037,-.375],[3.25,12.367,8.991,.375,.025],
   [4.08,12.693,9.199,.264,.151],[4.68,12.791,9.278,.095,.074],[5.16,12.84,9.317,.145,.132],
   [5.85,12.886,9.493,-.212,.168],[7.37,12.27,9.591,-.463,-.019],
   [9.89,11.19,9.283,-.39,-.033],[10.93]],4.68),
  feedingRoute('1f_koi_3',[
   [2.29],[3.35,12.435,9.643,.421,.117],[4.84,12.972,9.79,.321,.022],
   [5.97,13.191,9.803,.096,.003],[6.42,13.239,9.805,.135,-.004],
   [7.28,13.443,9.681,.036,-.314],[8.14,13.237,9.436,-.199,-.225],
   [8.59,13.216,9.301,.112,-.234],[9.09,13.342,9.252,.246,.044],[9.96]],5.97)
 ]
 const surface=wp(get('1f_koi_pond')).y
 const grain=new T.IcosahedronGeometry(1,0)
 const materials=[0xfac664,0xf7a13b,0xffdc8b].map(color=>new T.MeshStandardMaterial({color,roughness:.86,emissive:color,emissiveIntensity:.14}))
 const pellets=Array.from({length:14},(_,i)=>{
  const g=new T.Mesh(grain,materials[i%3]);g.name='魚飼料-'+(i+1);root.add(g);return g
 })
 const ring=new T.RingGeometry(.948,1,44)
 const ripples=Array.from({length:8},(_,i)=>{
  const m=new T.MeshBasicMaterial({color:0xe1fff5,transparent:true,depthWrite:false,side:T.DoubleSide})
  const v=new T.Mesh(ring,m);v.rotation.x=-P/2;v.name='餵魚漣漪-'+(i+1);v.renderOrder=4;root.add(v);return v
 })
 return {root,paths,surface,pellets,ripples}
}
function feedingTools(a,u,kit){
 const {root,paths,pellets,ripples,surface}=kit
 root.visible=true
 const pinch=picnicPinch(a,'right')
 const hand=a.bone('leftMiddleProximal')||a.bone('leftHand')
 const palm=wp(hand).addScaledVector(Y,.019)
 const origins=feedOrigins.get(a)
 let flying=0,onWater=0,eaten=0
 function ring(j,p,age,duration,size){
  const r=ripples[j],k=age/duration;r.visible=k>0&&k<1
  if(!r.visible)return
  r.position.copy(p).setY(surface+.006)
  r.scale.setScalar(.019+size*(1-(1-k)*(1-k)));r.material.opacity=.79*(1-k)*(1-k)
 }
 for(const [i,path] of paths.entries()){
  const {fish,evaluate,target,bite}=path
  const {point,rotation,mouth}=evaluate(u)
  if(u>path.start&&u<path.end){
   path.pos.copy(fish.position);path.rot.copy(fish.quaternion);path.applied=true
   fish.position.copy(point);fish.quaternion.copy(rotation);fish.updateMatrixWorld(true)
  }
  const start=casts[i],from=origins?.[i]||pinch
  const speed=.99+.16*i,gravity=9.81
  const flight=(speed+Math.sqrt(speed*speed+2*gravity*Math.max(.01,from.y-surface-.008)))/gravity
  for(let j=0;j<7;j++){
   const grain=pellets[i*7+j],theta=j*2.4+i,rx=c(theta),rz=s(theta)
   const age=u-start,fall=flight+(j-3)*.014
   const wet=age-fall
   const here=target.clone().add(V(rx*(.034+.011*j),0,rz*(.058+.009*j)))
   const done=bite-.071+.069*j
   grain.visible=u>.38&&u<done
   if(u>=done)eaten++
   if(grain.visible){
    const radius=(.014+.0016*(j%3))*sm((u-.38)/.31)*(1-sm((u-done+.085)/.085))
    if(age<0){
     const gather=sm((age+.838)/.137)
     grain.position.copy(palm).lerp(pinch,gather).add(V(rx*.018,.003*(j%3),rz*.018))
     grain.scale.setScalar(radius*(.61+.34*gather))
    }else if(wet<0){
     flying++
     const v=age/fall
     grain.position.copy(from).lerp(here,v)
     grain.position.y+=gravity*age*(fall-age)*.5
     grain.scale.setScalar(radius)
    }else{
     onWater++
     grain.position.copy(here).add(V(.013*s(wet*3+j),.002*c(wet*9+j),wet*.009))
     grain.position.lerp(mouth,sm((u-done+.26)/.26));grain.scale.setScalar(radius)
    }
   }
   if(j===0||j===5)ring(i*4+(j?1:0),here,wet,.77,.113+j*.01)
  }
  ring(i*4+2,target,u-bite+.14,1.18,.245)
  ring(i*4+3,target,u-bite-.185,1.09,.198)
 }
 return {flying,onWater,eaten}
}
function fishTick(a){
 const u=t-atPond,ready=u>=0,active=now.len===fishEnd,finished=t>=fishEnd
 const button=$('feedNow'),arrive=$('feedArrive')
 button.disabled=!ready||active&&!finished;button.textContent=finished?'再餵一次':'餵魚'
 $('feedBite').disabled=!active||!ready
 arrive.textContent=active?'回到餵魚前':'直接到平台'
 arrive.disabled=ready&&!active
 const status=!ready?'走過拱橋，到平台站穩後可餵魚':!active?'已到平台，可以餵魚':finished?'錦鯉已游開':u<1.55?'捏起飼料':u<2.32?'第一次撒料':u<3.46?'再取一撮':u<4.2?'第二次撒料':u<6.68?'錦鯉吃食':'錦鯉游回原路'
 const line=(a.i?'B':'A')+' 主操作　'+status
 if($('feedStatus').textContent!==line)$('feedStatus').textContent=line
 let counts={flying:0,onWater:0,eaten:0}
 if(active&&u>0)counts=feedingTools(a,u,fishKit??=feedKit())
 fishState={ready,active,finished,status,actor:a.i,...counts}
 if(!planView&&!big&&$('feedLens').value==='auto'&&!fishManual&&lastFishView!==ramp(6.72,9.59))frame()
}

function doShow(id,A,B){
 const duo=[A,B],pi=P
 if(id==='sofa'){
  duo.forEach((a,i)=>gamepadActor(a,i))
  anim('2f_tv_coop',Math.max(0,t-14.46),true)
 }else if(id==='bench'){
 duo.forEach((a,i)=>{const k=pulse(.3+i*.6,2.1+i*.6,6.3+i*.55,8.1+i*.55);act(a,{x:4.55+.405*(1-k),z:2.60+i*.76,yaw:P/2,seat:1.024,sit:k,lean:.27*s(k*P),turn:(i?1:-1)*.54*k,nod:.09*s(t*2)})})
 }else if(id==='study'){
 if(!capturing)studyFurniture()
 const k=pulse(1.1,3.2,13,15),w=pulse(.4,1,3.3,4.1)+pulse(12.3,13,15,15.7),typing=pulse(4.3,5.1,11.8,12.4)
 anim('2f_laptop_close',1-k);anim('2f_laptop_code',t,true);if(!capturing)mixer.update(0)
 const lid=get('2f_laptop_lid').localToWorld(V(0,.207,-.04).divide(get('2f_laptop_lid').getWorldScale(V())))
 duo.forEach((a,i)=>act(a,{...pair(10.805+i*.72,2.30,P,3.832,3.6),study:$('study'+a.i).value,lean:i?.18:.32+.32*w,nod:.38,turn:i?.63:-.05*s(t),hands:(u,r)=>i?null:[keyV(V(10.805-u*.053,4.10+.014*s(t*16+u),1.81+.027*s(t*5)),lid,w),u===1?typing+w:typing]}))
 }else if(id==='sleep'){bedGroup()
 }else if(id==='path'){
 duo.forEach((a,i)=>act(a,walkStones(a,i)))
 if(!capturing)stoneView(A,B)
 }else if(id==='fish'){
  fishScene(duo)
 }else if(id==='bath'){
 bathSequence(duo)
 }else if(id==='sake'){
 serveSake(duo)
 }else if(id==='spring'){
 duo.forEach(spaPose)
 }else if(id==='parasol'){
 parasolScene(A,B)
 }else if(id==='meal'||id==='melon'){
 const deck=id==='meal',cx=deck?18.4:9.50,z=deck?8.43:5.9,floor=deck?.608:.60
 put('1f_watermelon',V(cx,floor-.003,z))
 duo.forEach((a,i)=>{
  const yaw=i?-P/2:P/2,seat=$('seat'+a.i).value,kn=seat==='kneel',x=cx+(i?1:-1)*.586
  const u=t-i*.23,at=(a,b,c,d)=>ramp(a,b,u)-ramp(c,d,u)
  const grip=at(.08,1.08,7.91,8.7),lift=at(1.15,2.34,6.78,7.85)
  const bite=at(2.42,3.13,3.59,4.23)+at(4.84,5.53,6.04,6.69)
  const reach=grip-lift,from=V(cx+(i?1:-1)*.078,floor+.022,z)
  act(a,{...pair(x,z,yaw,floor+.02,floor),deck:seat,fold:(kn?.525:.372)*reach,
   lean:.074+.3*reach+.054*bite,nod:.25-.090*bite-.09*reach,
   snack:r=>melonPose(r,i,yaw,from,grip,lift,bite)})
 })
 }else if(id==='mikan'){duo.forEach(eatMikan)
 }else if(id==='tea'){pourTea(duo)
 }else if(id==='cards'){
 duo.forEach((a,i)=>{
 const cards=picnicTurn(i),k=pair(17.75+i*1.30,8.437,i?-P/2:P/2,.634,.606)
 act(a,{...k,deck:$('seat'+a.i).value,lean:.14+.44*cards.reach,nod:.30+.08*cards.reach,cards})
 })
 }else runWork(id,A,B)
}

// 載入角色時量一次腳底與腳尖，保留鞋子的厚度。只有廚房動作用這組修正。
function fitChef(a){
 a.root.updateMatrixWorld(true)
 let min=.066,tip=0
 const sole=wp(a.limbs[0].Foot),seen=new Set(),v=V()
 a.body.traverse(n=>{
  if(!n.isSkinnedMesh||!n.visible||seen.has(n.geometry))return
  seen.add(n.geometry)
  const attr=n.geometry.attributes.position,ix=n.geometry.index
  const indices=ix?new Set(ix.array):Array.from({length:attr.count},(_,i)=>i)
  for(const i of indices){
   n.getVertexPosition(i,v);v.applyMatrix4(n.matrixWorld)
   if(v.y>sole.y+.048)continue
   min=Math.min(min,v.y);tip=Math.max(tip,v.z-sole.z)
  }
 })
 a.sole=T.MathUtils.clamp(-min-.003,-.033,.091)
 a.toe=T.MathUtils.clamp(tip,.121,.204)
 a.elbow=wp(a.limbs[0].UpperArm).y-wp(a.limbs[0].UpperArm).distanceTo(wp(a.limbs[0].LowerArm))+a.sole
}
function chefFoot(a,l,foot){
 const side=l.side
 if(t<4.2){
  const u=ramp(1.48,2.42),v=ramp(3.22,3.91)
  const cycle=(x,first)=>{
   const offset=first?0:1
   let walked=0,step=0
   for(let j=offset;j<4;j+=2){
    const q=cl(x*4-j)
    walked+=sm(q)*.5
    step+=s(P*q)
   }
   return [walked,step]
  }
  const [left,lift1]=cycle(u,side>0),[right,lift2]=cycle(v,side<0)
  foot.x=12.402-side*(Math.abs(l.x)+.031)-.333*(left-right)
  foot.y=.67+.031*(lift1+lift2)
 }
 foot.y+=a.sole+.005*Math.abs(s((t-5.06)*3.9))*pulse(5.06,5.4,6.75,7.25)
 foot.z=T.MathUtils.clamp(foot.z,.969+a.toe,2.14-a.toe)
}
// 廚房在兩位使用者之間維持同一高度。只改下櫃，不縮放廚具或改動吊櫃。
const cookPot='1f_kitchen_pot',kbase='1f_kitchen_counter'
const prep=['1f_cutting_board','1f_cucumber',...[1,2,3,4].map(i=>'1f_cucumber_slice_'+i)]
let kitchenKit
function makeKitchenKit(){return cookwareBuild()}
function cookHeight(){
 const [low,high]=people.map(a=>a.elbow).sort((a,b)=>a-b)
 return T.MathUtils.clamp(low+.22*(high-low)-.118,.79,.89)
}
function kitchenHeight(h){
 const delta=h-1.061,ratio=(.987+delta)/.987
 const cabinet=put(kbase,origin(kbase))
 cabinet.scale.y*=ratio;cabinet.updateMatrixWorld(true)
 for(const part of ['sink','faucet','worktop','stove','wall_unit']){
  const tag=kbase+'_'+part,p=origin(tag)
  if(part!=='wall_unit')p.y+=delta
  if(part==='stove')p.z+=.10
  const depth=part==='sink'?ratio+.03:1
  if(part==='sink')p.y+=.228*(1-depth)
  const n=put(tag,p);n.scale.y*=depth/ratio;n.updateMatrixWorld(true)
 }
}
function kitchenHands(r,l,state){
 const {p,rotation,grip,lid,knob}=state,sign=l.side
 const front=r.f,outer=r.side.clone().multiplyScalar(sign)
 const onLid=l.pref==='left'?knob:0
 const aim=(x,y,z)=>V(x,y,z).applyQuaternion(rotation).add(p)
 const rail=aim(potEar.x*sign,potEar.y,0)
 const u=Y.clone().applyQuaternion(rotation),f=V(0,0,1).applyQuaternion(rotation)
 const amount=onLid||grip
 const rest=wp(l.UpperArm).addScaledVector(outer,.071).addScaledVector(front,.039).addScaledVector(Y,-.451)
 const target=onLid?lid.clone().addScaledVector(Y,.082).addScaledVector(outer,.007):rail.clone().addScaledVector(u,.01825).addScaledVector(f,.002)
 const w=sm(amount),a=s(P*w)
 const goal=rest.lerp(target,w*w*(2-w)).addScaledVector(Y,(onLid?.238:.20)*a).addScaledVector(outer,.027*a)
 const direction=front.clone().addScaledVector(outer,.08).addScaledVector(Y,-.065-(1-w)*1.96).normalize()
 const hint=outer.clone().multiplyScalar(.38).addScaledVector(Y,-1.17).addScaledVector(front,-.28)
 // 雙手從外側搭上橫向握桿，關節跟著鍋身的傾斜方向轉動。
 const catchEar=onLid?0:sm((amount-.25)/.71)
 const radial=outer.clone(),top=u.clone(),span=f.clone(),contact=rail.clone()
 const across=outer.clone().negate().addScaledVector(Y,.26)
 if(catchEar>0){
  const arm=wp(l.UpperArm),elbow=wp(l.LowerArm),wrist=wp(l.Hand)
  const reach=arm.distanceTo(elbow)+elbow.distanceTo(wrist)-.002
  const palm=l.MiddleProximal?wrist.distanceTo(wp(l.MiddleProximal)):.052
  const natural=outer.clone().negate().addScaledVector(f,.52).addScaledVector(u,-.16).normalize()
  // 伸手較遠時，先把手腕轉向前臂，再沿握桿微移，維持鍋子的原路徑。
  const gap=target.clone().addScaledVector(natural,-palm).distanceTo(arm)-reach
  const slide=sm((gap+.008)/.073)
  const dz=T.MathUtils.clamp(arm.clone().sub(target).dot(f),-.020,.020)*slide
  const near=target.clone().addScaledVector(f,dz)
  // 手臂較短的角色傾鍋時改從近側彎角托住，接觸位置沿管面走，不拉伸手臂。
  const support=sm((near.distanceTo(arm)-palm-reach+.030)/.047)
  const bend=sm((support-.28)/.72)
  const angle=1.19*bend
  radial.copy(outer).multiplyScalar(c(angle)).addScaledVector(f,-s(angle))
  span.copy(f).multiplyScalar(c(angle)).addScaledVector(outer,s(angle))
  const side=radial.clone()
  const roll=P*support
  radial.multiplyScalar(c(roll)).addScaledVector(u,-s(roll))
  top.multiplyScalar(c(roll)).addScaledVector(side,s(roll))
  contact.addScaledVector(f,mix(.002+dz,-.050,support)).addScaledVector(outer,-.014*bend).addScaledVector(u,-.004*bend)
  const hold=contact.clone().addScaledVector(top,.01825)
  goal.addScaledVector(hold.clone().sub(target),catchEar)
  const ray=hold.sub(arm)
  const len=ray.length();ray.normalize()
  const need=T.MathUtils.clamp((len*len+palm*palm-reach*reach)/(2*len*palm),-1,1)
  const along=natural.dot(ray)
  if(need>along)natural.addScaledVector(ray,-along).setLength(Math.sqrt(Math.max(0,1-need*need))).addScaledVector(ray,need)
  direction.lerp(natural,catchEar).normalize()
  const spread=f.clone().addScaledVector(outer,.52)
  spread.applyQuaternion(Q().setFromUnitVectors(outer.clone().negate().addScaledVector(f,.52).addScaledVector(u,-.16).normalize(),natural))
  across.lerp(spread,catchEar).normalize()
 }
 l.potEarGoal=goal.clone()
 clothReach(r,1,l,goal,direction,across,.15+.49*w,hint)
 if(l.pref==='right'&&kitchenKit.frame.scrub.take>0){
  brushHand(r,l,kitchenKit.frame.scrub)
  return
 }
 if(t>21.08) cookwareWashHands(r,l)
 const wrap=sm((amount-.68)/.32)
 if(!wrap)return
 const bone=name=>r.bone(l.pref+name)
 function curl(bone,next,pt){
  if(!bone||!next)return
  const orig=bone.quaternion.clone()
  point(bone,next,pt)
  bone.quaternion.copy(orig.slerp(bone.quaternion,wrap))
 }
 for(const name of ['Index','Middle','Ring','Little']){
  const b=bone(name+'Proximal'),m=bone(name+'Intermediate'),d=bone(name+'Distal')
  if(!b||!m)continue
  if(!onLid){
   const z=T.MathUtils.clamp(wp(b).sub(contact).dot(span),-.025,.025)
   const at=(x,y)=>contact.clone().addScaledVector(span,z).addScaledVector(radial,x).addScaledVector(top,y)
   curl(b,m,at(-.018,.001));curl(m,d,at(-.009,-.0175))
   continue
  }
  const local=wp(b).sub(onLid?lid:rail)
  const along=local.dot(outer)
  const arc=(z,y)=> (onLid?lid:rail).clone().addScaledVector(outer,along).addScaledVector(front,z).addScaledVector(Y,y)
  curl(b,m,onLid?arc(.028,.056):arc(.023,-.002))
  curl(m,d,onLid?arc(.014,.037):arc(.011,-.024))
 }
 const thumb=bone('ThumbMetacarpal'),mid=bone('ThumbProximal'),end=bone('ThumbDistal')
 if(!onLid){
  const gripThumb=(x,y,z)=>contact.clone().addScaledVector(radial,x).addScaledVector(top,y).addScaledVector(span,z)
  curl(thumb,mid,gripThumb(.020,.012,.024))
  curl(mid,end,gripThumb(.018,-.010,.019))
  return
 }
 const thumbAim=(x,y,z)=>(onLid?lid:rail).clone().addScaledVector(outer,x).addScaledVector(Y,y).addScaledVector(front,z)
 curl(thumb,mid,onLid?thumbAim(-.027,.064,-.024):thumbAim(-.032,.011,-.025))
 curl(mid,end,onLid?thumbAim(-.014,.048,-.022):thumbAim(-.02,-.014,-.018))
}
function kitchenScene(A,skipActor=false){
 const stove=cookHeight(),heat=.60+stove,H=heat-.074
 const k=path([[0,12.402,1.066,P],[1.48,12.402,1.066,P],[2.42,12.069,1.066,P],[3.22,12.069,1.066,P],[3.91,12.402,1.066,P],[5.06,12.402,1.066,P],
 [5.85,12.368,1.252,1.37*P],[6.62,12.118,1.56,1.875*P],[7.56,12.05,2.031,2*P],[11.82,12.05,2.031,2*P],
 [12.63,11.958,1.844,1.59*P],[13.91,11.226,1.56,1.35*P],[14.83,11.064,1.069,P],[19.68,11.064,1.069,P],[20.82,11.645,1.069,P],[21.35,11.645,1.069,P],
 [22.13,10.995,1.069,P],[27,10.995,1.069,P]])
 const knob=pulse(.14,.91,2.93,3.29),liftLid=pulse(.98,1.46,2.44,2.91)
 const lid=V(12.403-.412*ramp(1.49,2.43),heat+.183-.195*ramp(2.44,2.91)+.069*liftLid,.67)
 lid.z+=.028*liftLid
 const grip=pulse(3.53,4.35,8.1,8.63)+pulse(10.83,11.46,21.08,21.47)
 const startLift=ramp(4.49,5.31),nearIsland=pulse(6.04,6.97,12.62,13.51),setDown=pulse(7.59,8.1,11.49,11.88)
 const emptied=now.id==='cleanup'?1:0,wash=ramp(14.79,15.96)
 const rinse=pulse(17.03,17.24,17.42,17.64)+pulse(18.7,18.99,19.59,19.83),spin=pulse(19.35,19.59,19.77,20.06)*s(7*(t-19.35))
 const home=V(12.403,heat,.67)
 const dist=T.MathUtils.clamp(.303+.29*(A.headY-1.256),.261,.336)
 const carryY=.6+T.MathUtils.clamp(A.elbow-.112,.765,.958)
 const moving=V(k.x,carryY,k.z).addScaledVector(dir(k.yaw),dist)
 moving.y+=.005*k.walk*s(2*k.stride)+.046*pulse(4.47,4.99,5.61,6.32)+.052*pulse(13.49,14.25,14.74,15.21)
 moving.y=mix(moving.y,1.665,nearIsland)
 const p=keyV(home,moving,startLift)
 p.y+=.061*s(P*startLift)
 p.lerp(V(12.05,1.588,2.468),setDown)
 p.y=mix(p.y,H+.043,ramp(14.05,14.64))
 const washPos=V(11.064+.015*spin,H+.004+.25*(A.elbow-.94)+.011*Math.abs(spin),.682-.037*spin)
 p.lerp(washPos,wash)
 const park=ramp(19.68,20.82)
 p.lerp(V(11.645,H+.002,.634),park).addScaledVector(Y,.082*s(P*park))
 const rotation=axisQ(-.071*spin,k.yaw,.058*spin)
 if(!capturing){
  if($('kFollow').checked)follow=V(mix(k.x,p.x,.44),1.49+.07*nearIsland-.044*wash,mix(k.z,p.z,.47))
  kitchenHeight(stove)
  const {group,handles}=kitchenKit??=makeKitchenKit()
  group.visible=true
  put(cookPot,p,rotation)
  put(cookPot+'_lid',lid,axisQ(.10*liftLid,0,0))
  handles.position.copy(p);handles.quaternion.copy(rotation)
  hide(cookPot+'_miso')
  const food=get(cookPot+'_chikuzenni');mutated.add(food)
  food.visible=emptied<1
  food.scale.y=cache.get(food).scale.y*(1-emptied)
  food.position.y=.018*emptied
  food.updateMatrixWorld(true)
  kitchenKit.frame={p,rotation,H,rinse,emptied,scrub:potScrub(p,H)}
 }
 if(skipActor)return
 act(A,{...k,cooking:{p,rotation,lid,grip,knob},lean:.17*setDown+.32*pulse(16.02,16.84,18.64,19.32)+(.206+.51*(A.elbow-.94))*wash+.18*pulse(21.55,22.15,26.49,27),nod:.29-.18*k.walk+.14*wash,bend:.018*wash,turn:.075*s(t*2)*knob})

}
function runWork(id,A,B){
 if(id==='drink'){
 const o=['1f_milk_3','1f_coffee_milk_3','1f_juice_3'][configuration%3],door=pulse(1.1,2.54,5.02,6.52),sip=pulse(8.60,9.48,10.97,11.87),drop=ramp(12.1,13.44)
 anim('1f_buffer_fridge_open',door);if(!capturing)mixer.update(0)
 const handle=get('1f_buffer_fridge_door').localToWorld(V(.74,.01,.025))
 const stance=path([[0,4.78,1.91,P],[1,4.73,1.383,P],[2.47,4.607,1.679,4.19],[3.2,4.505,1.124,P],[4.12,4.505,1.124,P],[5,4.61,1.698,4.2],[6.55,4.72,1.397,P],[7.43,4.655,1.593,5.67],[11.6,4.655,1.593,5.67],[12.62,4.572,1.928,6.28],[14,4.572,1.928,6.28]])
 const grab=pulse(.48,1.07,2.56,2.96)+pulse(4.47,5,6.55,6.98)
 const crouch=pulse(12.1,13.44,13.59,14)
 const reach=configuration/2*pulse(2.6,3.21,3.5,4.3),headBack=pulse(8.85,9.53,10.91,11.55)
 const carryWeight=pulse(2.72,3.28,13.46,14),capWeight=pulse(6.99,7.36,13.46,13.99)
 const open=ramp(7.44,7.9),lift=ramp(7.78,8.08),move=ramp(8.02,8.66)
 const tilt=pulse(9.49,10.88,10.94,11.34)
 const drink=r=>{
   const {f,side:u,place:at}=r,scale=(r.headY-.066)/1.19
   const ready=pulse(6.6,7.38,11.72,12.18)
   const avoid=pulse(4.2,4.94,6.87,7.35)
   const carry=at(-.115+.07*ready-.018*avoid,.854+.043*r.i+.047*ready-.139*avoid,.252+.06*ready-.057*avoid)
   const shelf=origin(o),p=keyV(shelf,shelf.clone().add(V(0,0,.188)),ramp(3.29,3.71))
   p.lerp(carry,ramp(3.71,4.19))
   const upright=axisQ(0,r.yaw,0), pitch=-(1.675+.265*tilt)*sip
   const q=axisQ(pitch,r.yaw,0),headQ=r.head.getWorldQuaternion(Q())
   const lip=r.headPos.clone().add(V(0,-.0085*scale,.110*scale*r.sign).applyQuaternion(headQ))
   const neck=V(0,.217*get(o).scale.y,0).applyQuaternion(q)
   const approach=p.clone().add(neck).lerp(lip,sip)
   approach.addScaledVector(f,.128*s(P*sip))
   p.copy(approach.sub(neck)).lerp(V(4.5145,1.041,2.285),drop);p.y+=.117*s(P*drop)
   const bottle=put(o,p,q),cap=capObjects[configuration%3].m
   const capPos=p.clone().add(V(0,.2265*bottle.scale.y+.079*lift,0).applyQuaternion(q))
   capPos.lerp(at(.158,.841+.051*r.i,.24),move).lerp(V(4.721,1.051,2.285),drop)
   capPos.y+=.079*s(move*P)+.1*s(drop*P)
   cap.quaternion.copy(q).invert().multiply(axisQ(0,r.yaw+open*3.94,0))
   cap.position.copy(bottle.worldToLocal(capPos.clone())).sub(V(0,.2265,0).applyQuaternion(cap.quaternion))
   bottle.userData.fill.value=1-ramp(9.49,10.91);bottle.userData.pourPitch.value=pitch
   return {right:carryWeight?{p,rotation:q,weight:carryWeight}:null,left:capWeight?{p:capPos,rotation:upright,weight:capWeight,cap:true}:null}
 }
 act(A,{...stance,lean:.13+.17*grab+.61*crouch+.47*reach-.175*headBack,bend:(.300+.062*A.i)*crouch+.205*reach,nod:.15-.44*headBack-.10*tilt,drink,hands:j=>j===1&&t<6.99?[handle,grab]:null})
 act(B,{...pair(4.56,2.88,P/2,1.024),turn:.81,nod:-.12})
 }else if(id==='wash'||id==='dry'){
 const dry=id==='dry'
 const p=dry?path([[0,2.59,5.19,P],[1.74,2.612,5.348,4.03],[2.36,2.591,5.172,P],[6.37,2.591,5.172,P],[7.6,2.60,5.35,4.04],[8.65,2.755,5.203,2.52],[9.4,2.81,5.16,2.43],[10.2,3.36,4.77,1.72],[11.06,4.25,4.714,1.57],[12.43,5.596,4.802,1.57],[13.95,7.145,4.847,1.39],[15.32,8.23,5.635,.24],[16.45,8.31,6.207,.05],[24,8.31,6.207,.05]]):
 path([[0,3.368,4.923,P],[.78,3.356,4.767,P],[2.19,3.31,4.946,P],[3.62,2.923,5.148,2.63],[4.41,2.66,5.164,3.25],[5.9,2.586,5.37,4.07],[6.55,2.582,5.147,P],[11.46,2.582,5.147,P],[12.25,2.586,5.36,4.02],[13.58,2.64,5.157,P],[16,2.64,5.157,P]])
 if(dry){
  p.y=.6-.308*ramp(15.45,16.53)
  if(t>=16.45)Object.assign(p,path([[16.45,8.31,6.207,.05,.292],[17.50,8.344,6.35,1.31,.292],[18.48,8.344,6.35,1.31,.292],
   [19.42,7.947,6.742,0,.292],[19.98,7.947,6.742,0,.292],[20.74,8.344,6.35,1.31,.292],[21.18,8.344,6.35,1.31,.292],
   [22.18,8.367,6.741,.02,.292],[22.96,8.367,6.741,.02,.292],[24,8.25,6.37,-.07,.292]]))
 }
 const open=dry?pulse(.71,1.87,7,8.18):pulse(4.56,5.93,12.23,13.5),door=dry?pulse(.14,.66,1.89,2.26)+pulse(6.5,7,8.21,8.58):pulse(4.05,4.52,5.95,6.48)+pulse(11.58,12.21,13.51,13.98)
 const press=!dry?pulse(13.92,14.45,14.9,15.6):0
 anim('1f_washer_open',open)
 if(!capturing){
  const startAt=14.57,cycle='1f_washer_run'
  // 運轉片段的第零幀已顯示洗衣畫面，待機時須停止片段並還原原始權重。
  if(!dry&&open===0&&t>=startAt)anim(cycle,t-startAt,true)
  else{
   const action=actions.get(cycle)
   if(running.delete(action))action.stop()
  }
  mixer.update(0)
 }
 const knob=get('1f_washer_door').localToWorld(V(.576,.055,.022))
 const carry=dry?pulse(9.08,10,16.39,17.42):pulse(.85,1.8,2.72,3.8)
 const basketPos=V(3.076,.60,4.835)
 if(!dry)basketPos.lerp(origin('1f_basket'),1-ramp(1.12,3.28))
 if(dry)basketPos.lerp(V(8.705,.292,6.435),ramp(10.55,16.45))
 basketPos.lerp(V(p.x,p.y+.39,p.z).addScaledVector(dir(p.yaw),.332),carry)
 put('1f_basket',basketPos)
 const grip=dry?pulse(8.43,9.07,17.42,17.83):pulse(.18,.84,3.82,4.21)
 let hand=null,weight=0,reach=0,spread=.079
 for(let i=0;i<2;i++){
 const f='1f_basket_clothes_fold_'+(i+1),h='1f_laundry_towel_'+(i+1)
 const a=(dry?2.44:6.64)+2.41*i,k=ramp(a+.43,a+1.86),inside=dry?1-k:k
 const target=V(2.48,1.065,4.72),start=wp(get(f))
 const v=keyV(start,target,inside)
 v.z+=.235*s(k*P);v.y+=.23*s(k*P)
 const grab=pulse(a,a+.42,a+1.87,a+2.34)
 if(grab>0){hand=v;weight=grab;reach=1-.68*s(k*P)}
 let hung=false
 if(dry){
 const j=17.91+i*2.77,g=ramp(j+.39,j+1.86),show=pulse(j,j+.38,j+1.92,j+2.54)
 const top=origin(h);top.y=1.665
 if(g>0){v.lerp(top,g);v.z-=.095*s(g*P);v.y+=.116*s(g*P)}
 hung=g>.97
 if(!hung)hide(h)
 if(show){hand=v;weight=show;reach=1-g;spread=.079+.02*g}
 }
 put(f,v,axisQ(.23*s(P*k),0,0),1-.29*inside,inside<.985&&!hung)
 }
 if(!capturing&&(dry||t>10.72)){
 const n=get('1f_basket_clothes');mutated.add(n);n.children.forEach(ch=>{if(ch.isMesh&&!ch.name.includes('fold')){if(!cache.has(ch))remember(ch);mutated.add(ch);ch.visible=false}})
 if(n.isMesh)n.material.visible=false
 }
 const hang=dry?pulse(17.66,18.16,18.45,19.19)+pulse(20.45,20.94,21.23,21.8):0;const lean=grip*(1-carry)+.78*door+.78*weight*reach+.35*hang
 act(A,{...p,bend:.293*lean,lean:.115+lean*.76,nod:.135+.22*lean,turn:-.28*weight,hands:(u,r)=>{
 if(grip)return [basketPos.clone().addScaledVector(r.side,.207*u).add(V(0,.338,0)),grip]
 if(door)return u===1?[knob,door]:null
 if(press)return u===1?[V(2.302,1.546,4.76),press]:null
 if(hand)return [hand.clone().addScaledVector(r.side,spread*u),weight]
 }})
 if(dry){
 anim("1f_changing_shoji_slide_right",pulse(8.7,9.96,11.68,12.65));anim("1f_tea_shoji_door_slide_right",pulse(10.37,11.21,13.3,14.27));follow=keyV(V(2.87,1.30,4.66),V(p.x-.03,p.y+.729,p.z+.06),ramp(9,10))
 act(B,{x:9.1,z:6.055,y:.60,yaw:-.98,turn:-.32*s(t),nod:.16})
 }else act(B,{x:3.375,z:3.62,yaw:-.63,turn:.23*s(t)})
 }else if(isKitchen(id))kitchenShow(id,A,B)
}

// 相同坐姿資料可由兩個座位及不同 VRM 共用，角色骨架與衣物維持可替換。
const tatamiPostures={
 kneel:{name:'正坐（跪坐）',side:0,hip:.221,tilt:.075},
 left:{name:'左側坐',side:1,hip:.14,tilt:.065},
 right:{name:'右側坐',side:-1,hip:.14,tilt:.065}
}
function teaSeat(a,i){
 const mode=$('tatami'+a.i).value,d=tatamiPostures[mode]
 const pad=origin(i?'1f_zabuton_r':'1f_zabuton_l')
 const leg=a.limbs[0],thigh=wp(leg.UpperLeg).distanceTo(wp(leg.LowerLeg))
 const scale=T.MathUtils.clamp(thigh/.346,.89,1.13)
 const y=pad.y+.090,x=pad.x+(i?1:-1)*(d.side?.076+.88*(thigh-.33):.034+.5*(thigh-.34))
 return {...pair(x,pad.z,i?-P/2:P/2,y+.02,y),deck:mode,tatami:d,padHip:d.hip*scale,lean:d.tilt}
}
function teaLeg(a,l,style,at,yaw){
 const d=style.side,sign=l.side,hip=wp(l.UpperLeg)
 const h=hip.distanceTo(wp(l.LowerLeg)),s=wp(l.LowerLeg).distanceTo(wp(l.Foot))
 function fix(from,x,e,z,len){
  const pt=at(x,e,z),dy=pt.y-from.y
  const ray=pt.sub(from);ray.y=0
  ray.setLength(Math.sqrt(Math.max(.001,len*len-dy*dy)))
  ray.y=dy;return ray.add(from)
 }
 const knee=fix(hip,.071*sign-d*.137,d?.059:.012,.282,h)
 point(l.UpperLeg,l.LowerLeg,knee)
 const inner=sign!==d
 const dx=d?d*(inner?.211:.40):sign*.098
 const ankle=fix(knee,dx,d?(inner?.087:(a.longSleeves?-.005:-.028)):(a.longSleeves?.043:.026),d?(inner?-.18:.005):-.079,s)
 point(l.LowerLeg,l.Foot,ankle)
 const q=d?axisQ(.04,yaw+d*(inner?2.84:2.44),-d*1.35):axisQ(2.99,yaw-sign*.19,0)
 boneWorld(l.Foot,q.multiply(l.footQ))
}
// 橘瓣共用幾何。果皮保留外層和白色內膜，由蒂頭向下翻開。
let citrus
function makeCitrus(){
 const root=new T.Group();root.name='暖桌橘子剝食';scene.add(root)
 const peel=new T.MeshStandardMaterial({color:0xf57611,roughness:.79,side:T.FrontSide})
 const pith=new T.MeshStandardMaterial({color:0xffdaa0,roughness:.9,side:T.BackSide})
 const pulp=new T.MeshStandardMaterial({color:0xffac31,roughness:.66})
 const pale=new T.MeshStandardMaterial({color:0xffc25b,roughness:.76})
 const geo=new T.SphereGeometry(1,14,10)
 const pos=geo.attributes.position
 for(let k=0;k<pos.count;k++){
  const x=pos.getX(k),y=pos.getY(k),z=pos.getZ(k)
  pos.setXYZ(k,.0096*x*(1+.65*z),.028*y,.0154*z+.0162*Math.sqrt(Math.max(0,1-y*y)))
 }
 geo.computeVertexNormals()
 const membrane=new T.MeshStandardMaterial({color:0xffe1ad,roughness:.8})
 const fibreGeo=new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({length:9},(_,i)=>V(.0006*s(i*4),-.026*c(P*i/8),.0317*s(P*i/8)))),10,.00077,4,false)
 const actors=[0,1].map(i=>{
  const center=new T.Group();root.add(center)
  center.name='蜜柑外皮-'+i
  const pithCore=new T.Mesh(new T.CylinderGeometry(.003,.004,.055,7),membrane);pithCore.name='蜜柑果心';center.add(pithCore)
  const wedges=Array.from({length:9},(_,j)=>{
   const pivot=new T.Group()
   const m=new T.Mesh(geo,j%3===0?pale:pulp)
   m.name='蜜柑果肉-'+i+'-'+j
   const vein=new T.Mesh(fibreGeo,membrane)
   vein.name='蜜柑白絡';m.add(vein)
   m.position.z=-.018;pivot.add(m)
   pivot.name='橘瓣_'+i+'_'+j;root.add(pivot);return pivot
  })
  const lobes=Array.from({length:4},(_,j)=>{
   const g=new T.BufferGeometry(),attr=new T.BufferAttribute(new Float32Array(13*9*3),3)
   g.setAttribute('position',attr)
   const faces=[]
   for(let b=0;b<12;b++)for(let a=0;a<8;a++){
    const q=b*9+a;faces.push(q,q+1,q+9, q+1,q+10,q+9)
   }
   g.setIndex(faces)
   for(const mat of [peel,pith]){
    const flap=new T.Mesh(g,mat)
    flap.name=(mat===peel?'外果皮-':'內白瓤-')+j;center.add(flap);flap.frustumCulled=false
   }
   let previous=-1
   return open=>{
    if(previous===open)return
    previous=open
    for(let b=0;b<13;b++)for(let a=0;a<9;a++){
     const u=b/12,w=a/8-.5,phi=(j-1)*P/2+w*P*.5*(1-.39*open*u)
     const rad=mix(.0375*s(P*u),.064*u*(1-.17*w*w)+.013*s(P*u),open)
     const y=mix(-.0325*c(P*u),-.0325+.013*s(1.32*P*u)-.012*u*u+.013*w*w*u,open)
     attr.setXYZ(b*9+a,s(phi)*rad,y,c(phi)*rad)
    }
    attr.needsUpdate=true;g.computeVertexNormals()
   }
  })
  return {center,wedges,lobes}
 })
 root.visible=false
 return {root,actors}
}
function mikanState(a,i,u){
 const {center,wedges,lobes}=citrus.actors[i]
 const tag='1f_kotatsu_mandarin_'+(i+1)
 const yaw=a.yaw,base=axisQ(0,yaw,0),lift=ramp(.08,.91,u)
 const eat=[5.48,8.19],up=eat.map(x=>ramp(x+.31,x+1.19,u)-ramp(x+1.59,x+2.43,u))
 const bite=up[0]+up[1],face=a.head.getWorldQuaternion(Q())
 const lip=a.headPos.clone().add(V(0,.0045,.085*a.headY*a.sign).applyQuaternion(face))
 const shoulder=wp(a.limbs[0].UpperArm),hip=wp(a.hip)
 const held=a.place(.018+.017*bite,0,.191+.039*lift-.016*bite)
 const chest=mix(hip.y,shoulder.y,.641)
 held.y=Math.min(chest,lip.y-.118)-.065*(1-lift)-.018*bite+.004*c(4*u)
 let turn=0,pluck=0,active=0
 const begin=1.04,step=1.045
 for(let j=0;j<4;j++){
  const start=begin+step*j
  const pull=ramp(start+.12,start+.77,u)
  lobes[j](pull)
  if(j<3)turn+=ramp(start+.77,start+step+.05,u)
  if(u>=start){active=j;pluck=pull}
 }
 const q=axisQ(-.085-.035*s(3*u),yaw-turn*P/2,.065*s(5*u))
 const from=(x,y,z)=>V(x,y,z).applyQuaternion(base).add(held)
 center.position.copy(held);center.quaternion.copy(q)
 const cut=u>=begin+.12
 center.visible=cut
 put(tag,held,q,1,!cut)
 const peelAt=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(held)
 const pinch=peelAt(s((active-1)*P/2)*.064*pluck,.034-.087*pluck+.010*s(P*pluck),c((active-1)*P/2)*.064*pluck)
 const gather=ramp(.54,1.152,u)
 let right=from(-.108,-.081,-.061).lerp(pinch,gather)
 const pause=from(-.106,.021,-.017)
 for(let j=0;j<4;j++){
  const start=begin+step*j
  const back=ramp(start+.75,start+.97,u)
  const bring=j===3?ramp(5.26,5.6,u):ramp(start+step,start+step+.135,u)
  right.lerp(pause,back-bring)
 }
 const mouth=lip.clone().addScaledVector(a.f,.003)
 let open=0
 for(let j=0;j<wedges.length;j++){
  const m=wedges[j],offset=axisQ(0,P+j*2*P/9,0)
  const rot=q.clone().multiply(offset)
  const place=V(0,0,.018).applyQuaternion(rot).add(held)
  m.position.copy(place);m.quaternion.copy(rot);m.scale.setScalar(1)
  m.visible=cut
  if(j>1)continue
  const x=eat[j],take=ramp(x+.17,x+.52,u),approach=up[j]
  const separate=ramp(x+.17,x+.68,u)
  const chew=ramp(x+1.23,x+1.57,u)
  const tip=place.clone().addScaledVector(a.side,-.083*separate).addScaledVector(Y,.038*separate)
  const dest=mouth.clone().addScaledVector(a.f,.010*(1-chew))
  tip.lerp(dest,approach).addScaledVector(Y,.013*s(P*approach))
  m.position.copy(tip)
  m.quaternion.slerp(axisQ(-.2,yaw+.58,1.34),take)
  m.scale.setScalar(1-chew);m.visible=cut&&chew<1
  const hold=ramp(x-.29,x+.15,u)-ramp(x+2.39,x+2.68,u)
  if(hold>0){
   const fingers=tip.clone().addScaledVector(a.side,.003*approach).addScaledVector(a.f,.003*approach)
   right.lerp(fingers,hold)
  }
  open+=.28*(ramp(x+1.015,x+1.2,u)-ramp(x+1.46,x+1.66,u))+.071*(ramp(x+1.61,x+1.74,u)-ramp(x+2.21,x+2.34,u))*(.5+.5*c(17*u))
 }
 a.vrm.expressionManager?.setValue('aa',open)
 a.wasEating=true
 return {held,lip,right,gather,bite,pluck}
}
function mikanHands(r,l,{held,right,gather,bite}){
 const left=l.side===1,outer=r.side.clone().multiplyScalar(l.side)
 const f=r.f,side=r.side
 const hand=left?held.clone().addScaledVector(side,.032).addScaledVector(Y,-.030).addScaledVector(f,-.006):right.clone().addScaledVector(side,-.041+.004*bite).addScaledVector(Y,-.003-.018*bite).addScaledVector(f,-.017+.042*bite)
 const dir=left?f.clone().multiplyScalar(.63).addScaledVector(side,-.79).addScaledVector(Y,.12).normalize():f.clone().multiplyScalar(.48-.97*bite).addScaledVector(side,.88).addScaledVector(Y,.09+.48*bite).normalize()
 const hint=outer.clone().multiplyScalar(.58+.28*bite).addScaledVector(f,-.328).addScaledVector(Y,-.97)
 const up=left?Y.clone().addScaledVector(f,-.75):Y.clone().addScaledVector(f,-.25)
 clothReach(r,1,l,hand,dir,up,left?.46:.52,hint)
 const bone=n=>r.bone(l.pref+n)
 function aim(b,next,pt,weight=1){
  if(!b||!next)return
  const q=b.quaternion.clone();point(b,next,pt);b.quaternion.copy(q.slerp(b.quaternion,weight))
 }
 const dest=(x,y,z)=>(left?held:right).clone().addScaledVector(side,x).addScaledVector(Y,y).addScaledVector(f,z)
 if(left){
  for(const [j,name] of ['Index','Middle','Ring','Little'].entries()){
   const a=bone(name+'Proximal'),b=bone(name+'Intermediate'),d=bone(name+'Distal')
   const z=(1.5-j)*.016
   aim(a,b,dest(.005,-.043,z));aim(b,d,dest(-.021,-.034,z))
  }
  aim(bone('ThumbMetacarpal'),bone('ThumbProximal'),dest(.045,-.012,-.012))
  aim(bone('ThumbProximal'),bone('ThumbDistal'),dest(.037,.006,-.013))
 }else{
  const p=bone('IndexProximal'),m=bone('IndexIntermediate'),d=bone('IndexDistal')
  aim(p,m,dest(-.021,.021,.006+.011*bite),gather)
  aim(m,d,dest(-.006,.011,.001),gather)
  aim(bone('ThumbMetacarpal'),bone('ThumbProximal'),dest(-.005,-.009,.006),gather)
  aim(bone('ThumbProximal'),bone('ThumbDistal'),dest(-.006,-.009,0),gather)
 }
}
function eatMikan(a,i){
 const k=teaSeat(a,i),u=t-.24*i
 const eat=ramp(5.83,6.52,u)-ramp(7,7.8,u)+ramp(8.51,9.25,u)-ramp(9.76,10.56,u)
 const handling=ramp(.32,.96,u)-ramp(5.06,5.72,u)
 const peelBeat=handling*s((u-1.12)*2*P/1.045)
 if(!capturing){
  citrus??=makeCitrus()
  citrus.root.visible=true
 }
 act(a,{...k,lean:k.lean+.036*handling+.012*peelBeat-.027*eat,nod:.397-.268*eat+.022*peelBeat,turn:.056*handling-.064*eat,orange:r=>mikanState(r,i,u)})
}


// 暖桌行茶，桌面、壺嘴、茶盤與角色各自使用本身的定位點。
const teaNames=['左側','後側','右側','前側']
const teaTable=V(7.375,1.1985,3.225)
const teaTray='1f_kotatsu_tray',teaPot='1f_kotatsu_teapot',teaRadius=.202
let teaKit,teaPeople=[],teaBytes=[],teaPreparing=false
function teaPlan(){
 const seat=+$('teaOrigin').value,number=+$('teaCount').value,hostOnly=number===1||$('teaMode').value==='self'
 const n=hostOnly?1:number,yaw=(1-seat)*P/2,dist=seat%2?.620:.730
 const F=dir(yaw),S=dir(yaw+P/2)
 const start=teaTable.clone().addScaledVector(F,.292-dist)
 const step=2.47+(n===2?.79:0),last=2.38+step*(n-1),down=last+2.45,pick=down+(n>1?3.36:1.72),len=pick+6.56
 const tilt=j=>pulse(2.38+j*step,2.95+j*step,3.74+j*step,4.24+j*step)
 let angle=0,turn=0,tiltPot=0,flow=0,rolling=0,easePot=0
 const fills=[]
 for(let j=0;j<n;j++){
  const x=2.38+j*step,u=t-x
  fills.push(ramp(.53,1.43,u))
  tiltPot+=tilt(j);flow+=pulse(x+.425,x+.57,x+1.295,x+1.45)
  if(j===n-1)continue
  const beats=n===2?2:1
  easePot+=ramp(1.48,1.87,u)-ramp(1.78+beats*.81,2.08+beats*.81,u)
  for(let l=0;l<beats;l++){
   const v=u-1.75-l*.81,k=ramp(.09,.645,v)
   angle+=(k-1)*P/2
   rolling+=ramp(-.04,.095,v)-ramp(.645,.81,v)
   turn+=(-.785+k*1.57)*(ramp(-.04,.095,v)-ramp(.645,.81,v))
  }
 }
 const slide=n>1?ramp(down+.87,down+2.54):0
 const tray=keyV(start,teaTable,slide)
 return {seat,number,n,yaw,dist,F,S,start,last,down,pick,len,angle,rolling,turn,easePot,fills,flow,tiltPot,tray,slide}
}
function teaAt(i,plan){
 const off=[0,2,1,3][i],seat=(plan.seat+off)%4,yaw=(1-seat)*P/2
 const f=dir(yaw),side=dir(yaw+P/2),dist=seat%2?.620:.730
 const edge=teaTable.clone().addScaledVector(f,-dist)
 const pad=edge.clone().addScaledVector(f,-.561);pad.y=.652
 const angle=plan.angle-off*P/2
 const plate=plan.tray.clone().addScaledVector(dir(plan.yaw+angle),-teaRadius)
 plate.y+=.022
 const ix=plan.n===2?(i===1?0:1):[plan.n-1,1,0,2][i]
 return {seat,f,side,yaw,edge,dist,pad,plate,ix}
}
function buildTeaKit(){
 const group=new T.Group();group.name='暖桌・輪流斟茶';scene.add(group)
 const stream=new T.Mesh(new T.CylinderGeometry(.0035,.0026,1,10),new T.MeshStandardMaterial({color:0xc8d954,roughness:.18,transparent:true,opacity:.89}))
 group.add(stream);stream.name='煎茶水柱'
 const inner=new T.MeshStandardMaterial({color:0xf3e7cf,roughness:.41,side:T.DoubleSide})
 const bowl=new T.LatheGeometry([[0,.012],[.017,.012],[.028,.019],[.035,.029],[.039,.046]].map(a=>new T.Vector2(...a)),32)
 const tea=new T.MeshStandardMaterial({color:0x92a638,roughness:.16,side:T.DoubleSide})
 const meniscus=new T.LineBasicMaterial({color:0xe6de8c,transparent:true,opacity:.8})
 function teaSurface(){
  const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(34*3),3),idx=[]
  for(let k=0;k<32;k++)idx.push(0,k+2,k+1)
  g.setAttribute('position',pos);g.setIndex(idx);g.computeBoundingSphere()
  return g
 }
 const cups=Array.from({length:4},(_,i)=>{
  const name='1f_kotatsu_cup_'+(1+i%2),pad=i%2?'1f_zabuton_r':'1f_zabuton_l'
  const porcelain=get(name),glass=i<2?porcelain:porcelain.clone(true),cloth=i<2?get(pad):get(pad).clone(true)
  const extra=new T.Group(),inside=new T.Mesh(bowl,inner),water=new T.Mesh(teaSurface(),tea)
  if(i>=2){
   glass.name=name+'_加座';cloth.name=pad+'_加座'
   glass.children[2].visible=false;group.add(glass,cloth)
  }
  water.name='煎茶液面-'+i;inside.name='瓷杯內壁-'+i
  const edgeGeo=new T.BufferGeometry();edgeGeo.setAttribute('position',water.geometry.attributes.position)
  edgeGeo.setDrawRange(1,33)
  const highlight=new T.Line(edgeGeo,meniscus);highlight.name='杯緣反光-'+i;highlight.frustumCulled=false
  highlight.position.y=.0004;water.add(highlight)
  extra.add(inside,water);water.frustumCulled=false;group.add(extra)
  return {glass,cloth,water,extra,name,pad}
 })
 return {group,cups,stream}
}
function setTeaCup(i,pos,q,level,angle){
 const {glass,water,extra,name}=teaKit.cups[i]
 if(i<2){put(name,pos,q);hide(name+'_3')}
 else{glass.position.copy(pos);glass.quaternion.copy(q);glass.visible=true}
 extra.position.copy(pos);extra.quaternion.copy(q);extra.visible=true
 water.visible=level>.001
 if(!water.visible)return
 // 反向補償杯身傾角。每條射線取水平液面與杯內壁的交點。
 const a=water.geometry.attributes.position,tan=Math.tan(angle),h=Math.min(.012+.032*level,.048-.038*tan)
 a.setXYZ(0,0,h,0)
 for(let k=0;k<=32;k++){
  const phi=2*P*k/32,b=s(phi)*tan
  let r=.039
  for(let n=0;n<4;n++){
   const y=cl((h-b*r-.012)/.034)*.034+.012
   r=y<.019?mix(.017,.028,(y-.012)/.007):y<.029?mix(.028,.035,(y-.019)/.010):mix(.035,.039,(y-.029)/.017)
  }
  a.setXYZ(k+1,c(phi)*r,h-b*r,s(phi)*r)
 }
 a.needsUpdate=true;water.geometry.computeVertexNormals()
}
function teapotPose(p){
 const {F,S,start,tiltPot:w,flow,down}=p
 const pick=pulse(.38,1.07,down+.06,down+.68),lift=pulse(1.08,1.77,down-.50,down),move=pulse(1.28,2.3,down-.71,down-.22)
 const rest=start.clone().addScaledVector(S,-.334).addScaledVector(F,-.198);rest.y+=.001
 const dest=start.clone().addScaledVector(F,-teaRadius)
 const tilt=.77*w,q=axisQ(0,p.yaw,0).multiply(axisQ(tilt,0,0)).multiply(axisQ(0,-P/4-.77*(1-move),0))
 const spout=V(.091,.09,.091).applyQuaternion(q)
 const goal=dest.clone().addScaledVector(F,-.128*c(tilt)-.09*s(tilt))
 const pos=keyV(rest,goal,move).addScaledVector(S,-.148*p.easePot)
 pos.y=rest.y+.172*lift-.034*w
 const lip=spout.add(pos),shaft=V(-.098,.08,.098).applyQuaternion(q).add(pos)
 put(teaPot,pos,q)
 const {stream}=teaKit
 stream.visible=flow>.005
 if(stream.visible){
  const level=p.fills[Math.max(0,p.fills.findLastIndex(x=>x>0))]||0
  const hit=dest.clone().addScaledVector(Y,.034+.032*level)
  const d=lip.clone().sub(hit)
  stream.position.copy(lip).lerp(hit,.5);stream.scale.set(flow,d.length(),flow)
  stream.quaternion.setFromUnitVectors(Y,d.normalize())
 }
 return {pos,q,lip,shaft,pick,lift,move}
}

function teaPosture(a,i,p,seat){
 const {down,pick,n}=p,{f,side,dist,edge,pad,yaw}=seat
 const use=i<n,serve=i===0,after=pick+.13*i
 const pot=serve?pulse(.1,1.01,down+.17,down+.9):0
 const grip=serve?pot*(1-pulse(1.33,2.16,down-.77,down-.146)):0
 const tray=n>1&&i<2?pulse(down+.18,down+.88,down+2.54,down+3.18):0
 const slide=tray*(serve?p.slide:ramp(down+1.4,down+2.45))
 const take=use?pulse(after-.67,after,after+4.79,after+5.55):0
 const up=use?pulse(after,after+.98,after+3.76,after+4.79):0
 const sip=use?pulse(after+1.41,after+2.14,after+2.97,after+3.59):0
 const hold=use?pulse(after-.88,after-.08,after+4.85,after+5.66):0
 const stretch=hold*(1-up),late=n>1?stretch:0
 const extend=cl(slide+late)
 const load=cl(stretch+pot+tray)
 const armScale=1-T.MathUtils.clamp((a.headY-1.256)*8,0,1)
 const lean=.065+.101*pot+.128*grip+.055*(tray+stretch)+extend*(dist>.7?.391+.077*armScale:.209+.083*armScale)-.032*sip
 const leg=a.limbs[0],h=wp(leg.UpperLeg).distanceTo(wp(leg.LowerLeg)),dy=a.teaHipDelta
 const advance=mix(-.864*h,-.041,load)+.102*grip+.057*tray+.055*stretch+extend*(dist>.7?.181:.12)
 const shift=-.101*grip
 const y=.749
 const height=.016+dy+Math.sqrt(Math.max(.002,h*h-advance*advance-shift*shift))
 const hip=edge.clone().addScaledVector(f,advance-.265).addScaledVector(side,shift)
 const watch=.188+.154*pot+.065*load-.20*sip-.085*up+.02*c(2.2*t+i)
 const k={...pair(hip.x,hip.z,yaw,y+.02,y),deck:'kneel',tatami:tatamiPostures.kneel,padHip:height,
 teaKnee:edge.clone().addScaledVector(f,-.265),lean,nod:watch-lean,turn:-.24*grip+.027*s(2*t+i)}
 return {k,hold,up,sip,tray,slide,grip,stretch,pot,load,extend,take,after}
}
function teaKneel(a,l,k){
 const f=dir(k.yaw),side=dir(k.yaw+P/2),d=l.side
 const knee=k.teaKnee.clone().addScaledVector(side,.072*d);knee.y=k.y+.016
 point(l.UpperLeg,l.LowerLeg,knee)
 const ankle=wp(l.LowerLeg).addScaledVector(f,-.4).addScaledVector(side,d*.028)
 ankle.y=k.y+(a.longSleeves?.045:.025)
 point(l.LowerLeg,l.Foot,ankle)
 boneWorld(l.Foot,axisQ(2.99,k.yaw-d*.19,0).multiply(l.footQ))
}
function teaHands(a,l,o){
 const {ctrl,p,i,pt,seat,cup}=o,sg=l.side,F=a.f,S=a.side
 const rest=a.place(sg*.143,.148,.192)
 const prep=seat.edge.clone().addScaledVector(F,-.138).addScaledVector(S,sg*.122);prep.y=1.288
 rest.lerp(prep,ramp(.06,.76,ctrl.load))
 const goal=rest.clone(),dirHand=F.clone().addScaledVector(Y,-.45),top=Y.clone(),out=S.clone().multiplyScalar(sg)
 let curl=.22
 const reach=(weight,g,d,close)=>{
  if(weight<=0)return
  goal.lerp(g,weight);dirHand.lerp(d,weight);curl=mix(curl,close,weight)
 }
 if(i===0&&sg<0){
  const g=pt.shaft.clone().addScaledVector(Y,.019).addScaledVector(S,-.014)
  const d=F.clone().multiplyScalar(.65).addScaledVector(S,.57-.8*(1-pt.move)).addScaledVector(Y,-.49).normalize()
  reach(pt.pick,g,d,.99)
 }else if(i===0&&sg>0){
  const hold=pt.pick*pt.move
  const q=.59-p.turn
  const hand=p.start.clone().addScaledVector(F,-.262*c(q)).addScaledVector(S,.262*s(q));hand.y+=.06
  const cap=pt.pos.clone().add(V(0,.132,0).applyQuaternion(pt.q)).addScaledVector(S,.043).addScaledVector(Y,.026)
  const rr=p.rolling
  reach(hold,keyV(cap,hand,rr),F.clone().multiplyScalar(.49).addScaledVector(S,-.65*(1-rr)).addScaledVector(Y,-.32).normalize(),.42)
 }
 const pass=ctrl.tray*(i?ramp(p.down+1.52,p.down+2.33):1)
 if(pass>0){
  const target=p.tray.clone().addScaledVector(F,-.253).addScaledVector(S,sg*.119)
  target.y+=.049
  reach(pass,target,F.clone().addScaledVector(S,-sg*.34).addScaledVector(Y,-.4).normalize(),.49)
 }
 if(ctrl.take>0){
  const g=cup.pos.clone().add(V(sg*.05,.027,-.005).applyQuaternion(cup.q))
  reach(ctrl.take,g,F.clone().multiplyScalar(.94-.38*ctrl.sip).addScaledVector(S,-.22*sg).addScaledVector(Y,.68*ctrl.sip-.1).normalize(),.51)
 }
 const reachDepth=goal.clone().sub(seat.edge).dot(F)
 const air=s(P*ctrl.take)
 goal.y+=.063*air
 if(reachDepth>-.125)goal.y=Math.max(goal.y,1.077+.159*ramp(-.125,-.012,reachDepth))
 const elbow=out.clone().multiplyScalar(.59+.24*ctrl.load).addScaledVector(F,-.39).addScaledVector(Y,-1.12+.95*cl(ctrl.extend+.36*ctrl.stretch))
 clothReach(a,1,l,goal,dirHand.normalize(),top,curl,elbow)
 if(i===0&&sg<0&&pt.pick>.01){
  const handleDir=V(-1,0,1).normalize().applyQuaternion(pt.q)
  const toward=V(1,0,1).normalize().applyQuaternion(pt.q)
  const aim=(b,next,pt2)=>{
   if(!b||!next)return
   const before=b.quaternion.clone();point(b,next,pt2);b.quaternion.copy(before.slerp(b.quaternion,pt.pick))
  }
  for(const [j,name] of ['Index','Middle','Ring','Little'].entries()){
   const rel=pt.shaft.clone().addScaledVector(handleDir,(j-1.5)*.014)
   const bone=n=>a.bone('right'+name+n)
   aim(bone('Proximal'),bone('Intermediate'),rel.clone().addScaledVector(toward,.024).addScaledVector(Y,.009))
   aim(bone('Intermediate'),bone('Distal'),rel.clone().addScaledVector(toward,.012).addScaledVector(Y,-.021))
  }
  aim(a.bone('rightThumbProximal'),a.bone('rightThumbDistal'),pt.shaft.clone().addScaledVector(toward,-.021))
 }
 if(ctrl.take>.15){
  const bone=n=>a.bone(l.pref+n)
  const aim=(b,next,xyz)=>{
   if(!b||!next)return
   const prev=b.quaternion.clone();point(b,next,V(...xyz).applyQuaternion(cup.q).add(cup.pos));b.quaternion.copy(prev.slerp(b.quaternion,ctrl.take))
  }
  for(const [j,name] of ['Index','Middle','Ring','Little'].entries()){
   const y=.038-j*.009
   aim(bone(name+'Proximal'),bone(name+'Intermediate'),[sg*.046,y,.019])
   aim(bone(name+'Intermediate'),bone(name+'Distal'),[sg*.031,y,.039])
  }
  aim(bone('ThumbProximal'),bone('ThumbDistal'),[sg*.026,.042,-.038])
 }
}
function teaMove(a,i,p,seat,ctrl,pt){
 const {up,sip,after}=ctrl
 const lip=a.headPos.clone().add(V(0,.0045,.085*a.headY*a.sign).applyQuaternion(a.head.getWorldQuaternion(Q())))
 const bow=.445*ramp(after+1.86,after+2.64)*sip
 const q=axisQ(-bow,seat.yaw,0)
 const mouth=lip.clone().addScaledVector(a.f,.0025).sub(V(0,.053,-.043).applyQuaternion(q))
 const hold=a.place(0,0,.224);hold.y=Math.min(lip.y-.129,wp(a.hip).y+.309)
 const pos=keyV(seat.plate,hold,up)
 pos.y+=.122*s(P*up)
 pos.lerp(mouth,sip)
 const fill=(i<p.n?p.fills[seat.ix]:0)*(1-.52*ramp(after+2.17,after+2.99))
 setTeaCup(i,pos,q,fill,bow)
 const cup={pos,q,lip,fill}
 const o={p,i,pt,seat,ctrl,cup}
 a.teaPose=o
 return o
}
function pourTea(duo){
 const p=teaPlan(),actors=[...duo,...teaPeople]
 let pt
 if(!capturing){
  teaKit??=buildTeaKit()
  teaKit.group.visible=true
  for(const it of teaKit.cups){
   it.extra.visible=false
   if(it.glass.parent===teaKit.group)it.glass.visible=it.cloth.visible=false
  }
  put(teaTray,p.tray,axisQ(0,p.angle,0))
  pt=teapotPose(p)
  const bowl=origin('1f_kotatsu_fruit_bowl')
  const corner=teaTable.clone().addScaledVector(p.F,.382).addScaledVector(p.S,.375)
  for(const tag of ['1f_kotatsu_fruit_bowl',...Array.from({length:6},(_,j)=>'1f_kotatsu_mandarin_'+(j+1))]){
   put(tag,origin(tag).sub(bowl).add(corner))
  }
 }
 for(const [i,a] of actors.entries()){
  if(capturing&&i>=2)continue
  const seat=teaAt(i,p),ctrl=teaPosture(a,i,p,seat)
  const {k}=ctrl
  if(!capturing){
   const it=teaKit.cups[i]
   a.root.visible=i<p.number
   if(i>=p.number){
    a.rig.show(false);a.teaPose=null
    if(i<2){hide(it.pad);hide(it.name)}
    continue
   }
   if(i<2)put(it.pad,seat.pad)
   else{it.cloth.position.copy(seat.pad);it.cloth.visible=true;a.rollUp(true)}
   k.infuse=r=>teaMove(r,i,p,seat,ctrl,pt)
  }
  act(a,k)
 }
 if(!capturing){
  const n=p.fills.findIndex(x=>x<1)
  $('teaPhase').textContent=t<1.11?'準備提壺':t<2.38?'壺嘴對杯':n>=0?'斟茶　'+(n+1)+' / '+p.n:t<p.down+.35?'放回茶壺':t<p.pick-.66?(p.n>1?'把茶盤推向桌心':'準備取杯'):t<p.pick+1.31?'取杯':t<p.pick+3.6?'喝茶':t<p.pick+5.33?'放回茶杯':'茶敘'
 }
}

function teaCamera(){
 const p=teaPlan(),s=$('teaLens').value
 if(s==='table')return [7.375,1.11,3.225,.94,2.55,4.35]
 const focus=p.start.clone().addScaledVector(p.F,-.364).addScaledVector(p.S,-.09)
 focus.y=1.387
 const ray=p.F.clone().multiplyScalar(.604).addScaledVector(p.S,-1.679);ray.y=.541
 if(s==='tray'){focus.copy(p.start).addScaledVector(p.F,-.142);focus.y=1.287;ray.copy(p.F).multiplyScalar(.58).addScaledVector(p.S,-.75);ray.y=.96}
 return [...focus.toArray(),...ray.toArray()]
}
function teaButtons(){
 const p=teaPlan()
 now.len=p.len;$('slider').max=now.len
 $('teaMove').innerHTML=''
 for(const [tag,u] of [['提壺',.45],...p.fills.map((v,j)=>['斟第'+(j+1)+'杯',2.4+j*(p.n===2?3.26:2.47)]),['放壺',p.down-.65],['取杯',p.pick-.7],['喝茶',p.pick+1.32],['放杯',p.pick+3.73]]){
  const b=document.createElement('button');b.textContent=tag;b.onclick=()=>{seek(u);play(true)};$('teaMove').append(b)
 }
}
function teaGuestsReset(){
 for(const a of teaPeople){a.rig.release();a.root.removeFromParent();VRMUtils.deepDispose(a.body)}
 teaPeople=[]
}
async function teaConfig(){
 if(teaPreparing||now.id!=='tea')return
 const prev=playing;play(false);teaPreparing=true
 const controls=['teaOrigin','teaMode','teaCount','replace0','replace1']
 for(const s of controls)$(s).disabled=true
 if($('teaCount').value==='1')$('teaMode').value='self'
 try{
  if($('teaCount').value!=='4'&&teaPeople.length)teaGuestsReset()
  if($('teaCount').value==='4'&&!teaPeople.length){
   $('teaPhase').textContent='正在準備另外兩席…'
   for(const i of [0,1]){
    const a=await avatar(await teaBytes[i].arrayBuffer(),i,'席位 '+(3+i));a.root.visible=false;a.rig.show(false);teaPeople.push(a)
   }
  }
 }catch(e){teaGuestsReset();$('teaCount').value='2';alert('加座載入失敗，維持雙人。'+e.message)}
 finally{
  teaPreparing=false;for(const s of controls)$(s).disabled=false
 }
 if(now.id!=='tea'){teaGuestsReset();$('teaCount').value='2';return}
 t=0;teaButtons();samplePaths();updateRouteBar();frame();render();play(prev)
}


// 睡姿以臀部為支點，膝與足踝沿床的長軸伸展。
function bedLeg(a,l,b){
 const d=l.side,p=wp(l.UpperLeg)
 point(l.UpperLeg,l.LowerLeg,V(b.x+d*.084,3.946+.028*(1-b.l),p.z+.36))
 point(l.LowerLeg,l.Foot,V(b.x+d*.104,3.885+(a.longSleeves?.024:0),wp(l.LowerLeg).z+.36))
 boneWorld(l.Foot,axisQ(-1.19,d*.145,d*.042).multiply(l.footQ))
}
function bedArm(a,l,b){
 const d=l.side,p=wp(l.UpperArm)
 point(l.UpperArm,l.LowerArm,p.add(V(d*.067,-.214*(1-b.l)-.024,.073+.155*b.l)))
 point(l.LowerArm,l.Hand,V(b.x+d*.142,3.943+.032*(1-b.l),wp(l.LowerArm).z+.211))
 if(l.MiddleProximal)point(l.Hand,l.MiddleProximal,wp(l.Hand).add(V(-d*.15,-.045,1)))
 for(const finger of ['Index','Middle','Ring','Little'])for(const j of ['Proximal','Intermediate','Distal']){
  const bone=a.bone(l.pref+finger+j);if(bone)bone.rotation.z=-a.sign*d*.145
 }
 a.hands[d]=wp(l.Hand)
}
const bedCopies=new WeakMap(),bedTouched=[]
function resetBedding(){
 for(const n of bedTouched)n.geometry=bedCopies.get(n).source
 bedTouched.length=0
}
function bedShape(group,shape){
 get(group).traverse(n=>{
  if(!n.isMesh)return
  if(!bedCopies.has(n))bedCopies.set(n,{source:n.geometry,live:n.geometry.clone()})
  const {source,live}=bedCopies.get(n)
  n.geometry=live;bedTouched.push(n)
  const pos=live.attributes.position,v=V()
  for(let i=0;i<pos.count;i++){
   v.fromBufferAttribute(source.attributes.position,i)
   shape(v)
   pos.setXYZ(i,v.x,v.y,v.z)
  }
  pos.needsUpdate=true;live.computeVertexNormals();live.computeBoundingSphere()
 })
}
// 三床各自持有一名角色。僅進臥室時載入第三個 VRM，離開時釋放骨架和材質。
const bedLabels=['黃床','藍床','綠床'],bedLetters='ABC'
const bedSlots=[0,1,2],bedPrevious=[0,1,2]
let bedGuest=null,bedSource=null,bedLoading=null,bedEpoch=0
let bedManual=null,bedLast=0
const bedActor=i=>i===2?bedGuest:people[i]
function releaseGuest(a){
 if(!a)return
 a.adjustBed?.();a.rig.release();a.root.removeFromParent();VRMUtils.deepDispose(a.body)
}
async function loadBedGuest(file){
 const version=++bedEpoch
 $('replace2').disabled=true
 $('who2').textContent='正在載入…'
 try{
  let src=file||bedSource
  if(!src){
   const packed=new Blob([b64('bedModel')])
   src=bedSource=new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).blob()
  }
  src=await src
  if(version!==bedEpoch)return
  const model=await avatar(await src.arrayBuffer(),2,src.name?.replace(/\.vrm$/i,'')||'AvatarSample_E')
  if(version!==bedEpoch){releaseGuest(model);return}
  model.root.visible=false;model.rig.show(false)
  releaseGuest(bedGuest);bedGuest=model;bedSource=src
 }catch(err){
  if(version!==bedEpoch)return
  if(!bedGuest){
   const j=bedSlots.indexOf(2);if(j>=0)bedSlots[j]=-1
  }
  $('bedInfo').textContent='角色 C 載入失敗，請選擇含人形骨架的 VRM。'
 }finally{
  if(version===bedEpoch){
   $('replace2').disabled=false;$('who2').textContent=bedGuest?.label||'請選 VRM'
   if(now?.id==='serve'&&!bedGuest){$('place2').checked=false;$('guestC').hidden=false;setMenu()}
   if(now?.id==='sleep'||now?.id==='serve')refreshBeds()
  }
 }
}
function selectBeds(isBed){
 bedManual=null;bedLast=0
 $('bedTiles').hidden=!isBed
 const third=isBed||now.id==='serve'&&mealPlan().n===3
 $('guestC').hidden=!third
 if(!third){
  ++bedEpoch;releaseGuest(bedGuest);bedGuest=bedLoading=null
  return
 }
 bedSlots.splice(0,3,swap?1:0,swap?0:1,2)
 bedPrevious.splice(0,3,...bedSlots)
 if(!bedGuest&&!bedLoading)bedLoading=loadBedGuest()
 else if(bedGuest)$('who2').textContent=bedGuest.label
 $('bedInfo').textContent='點床面可單獨躺下或起身。選到其他床的角色時，兩床會互換。'
}
function refreshBeds(){
 samplePaths();updateRouteBar();if(planView)frame();render()
}
function changeBed(k,i){
 const other=i<0?-1:bedSlots.indexOf(i),before=bedSlots[k]
 if(before===i)return
 if(before>=0)bedPrevious[k]=before
 if(other>=0){bedPrevious[other]=i;bedSlots[other]=before}
 bedSlots[k]=i
 $('variant').selectedIndex=4
 refreshBeds()
}
function bedPreset(n){
 const ids=swap?[1,0]:[0,1]
 bedSlots.fill(-1)
 for(let i=0;i<2;i++)bedSlots[(i+n)%3]=ids[i]
 if(n===3)bedSlots[2]=2
 bedSync()
 refreshBeds()
}
// 用同一個進度表示躺臥與反向起身。先退被，再讓背部離枕。
const bedDuration=3.68
function bedMoment(k){
 const u=t-[0,.64,.32][k]
 return Math.min(bedDuration,Math.max(0,Math.min(u-.42,(11.22-u)*bedDuration/3.86)))
}
function bedValue(k){return bedManual?bedManual[k].value:bedMoment(k)}
function bedDisplay(){
 for(let k=0;k<3;k++){
  const i=bedSlots[k],action=$('bedAct'+k),p=bedManual?.[k]
  const empty=i<0,up=(p?.target??bedValue(k))>=bedDuration/2
  const text=empty?'入座':!bedActor(i)?'載入中':up?'起身':'躺下'
  if(action.textContent!==text){action.textContent=text;action.setAttribute('aria-label',bedLabels[k]+' '+text)}
  action.disabled=empty?![0,1,2].some(j=>bedActor(j)&&!bedSlots.includes(j)):!bedActor(i)
  const field=$('bedWho'+k)
  if(+field.value!==i)field.value=String(i)
  field.querySelector('[value="2"]').disabled=!bedGuest
 }
 if(bedManual)$('toggle').textContent='同步播放'
}
function toggleBed(k){
 if(now.id!=='sleep')return
 const empty=bedSlots[k]<0
 if(empty){
  const next=[bedPrevious[k],0,1,2].find(i=>bedActor(i)&&!bedSlots.includes(i))
  if(next===undefined)return
  changeBed(k,next)
 }
 if(!bedActor(bedSlots[k]))return
 play(false)
 if(!bedManual){
  bedLast=0
  bedManual=bedSlots.map((_,j)=>{
   const value=bedMoment(j)
   // 其他床若已在動作中，讓背部平穩靠枕或坐穩，避免停在半空。
   const target=j===k||!value||value===bedDuration?value:t<6?bedDuration:0
   return {value,target}
  })
 }
 const m=bedManual[k]
 if(empty)m.target=m.value=0
 else m.target=m.target>=bedDuration/2?0:bedDuration
 $('bedInfo').textContent='單床操作中。按「同步播放」或拖曳時間軸可回到三床示範。'
 render()
}
function bedAdvance(ms){
 const delta=Math.min(.105,(ms-(bedLast||ms))/1000)*speed
 bedLast=ms
 let changed=false
 for(const b of bedManual){
  if(b.target===b.value)continue
  changed=true
  b.value+=Math.sign(b.target-b.value)*Math.min(Math.abs(b.target-b.value),delta)
  if(Math.abs(b.target-b.value)<1e-6)b.value=b.target
 }
 if(changed)render()
}
function bedSync(){
 if(!bedManual)return
 bedManual=null;bedLast=0
 $('toggle').textContent=playing?'暫停':'播放'
 $('bedInfo').textContent='點床面可單獨躺下或起身。選到其他床的角色時，兩床會互換。'
}
function bedGroup(){
 if(!capturing){
  for(const a of [...people,bedGuest])if(a){
   a.root.visible=bedSlots.includes(a.i)
   if(!a.root.visible){a.rig.show(false);a.bed=null}
  }
  bedDisplay()
 }
 bedSlots.forEach((i,k)=>{const a=bedActor(i);if(a)bedScene(a,k)})
}
function bindBeds(){
 for(const [k,name] of bedLabels.entries()){
  const el=document.createElement('div')
  el.className='bedSlot';el.style.setProperty('--cloth',['#d6993b','#558bb0','#7b9e62'][k])
  el.innerHTML='<b>'+name+'</b><select id="bedWho'+k+'" aria-label="'+name+'角色"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="-1">空床</option></select><button id="bedAct'+k+'"></button>'
  $('bedTiles').append(el)
  $('bedWho'+k).onchange=e=>changeBed(k,+e.target.value)
  $('bedAct'+k).onclick=()=>toggleBed(k)
 }
 $('replace2').onchange=async e=>{
  const file=e.target.files[0];if(!file||!['serve','sleep'].includes(now.id))return
  e.target.value='';bedLoading=loadBedGuest(file);await bedLoading
 }
 $('bones2').onchange=render
 $('route2').onchange=()=>{updateRouteBar();drawRoutes()}
 let hit=null
 const ray=new T.Raycaster()
 function pick(x,y){
  const box=canvas.getBoundingClientRect()
  ray.setFromCamera(new T.Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height),camera)
  let d=Infinity,id=-1
  for(const k of [0,1,2]){
   const tag='2f_futon_'+(k+1),a=bedActor(bedSlots[k])
   const roots=[get(tag),get(tag+'_quilt'),get(tag+'_pillow')]
   if(a?.root.visible)roots.push(a.root)
   for(const obj of roots){
    if(!obj?.visible)continue
    const h=ray.intersectObject(obj,true).find(x=>x.object.visible)
    if(h&&h.distance<d){d=h.distance;id=k}
   }
  }
  return id
 }
 canvas.addEventListener('pointerdown',e=>{
  hit=now?.id==='sleep'&&e.isPrimary&&e.button===0&&!big?[e.pointerId,e.clientX,e.clientY]:null
 })
 canvas.addEventListener('pointermove',e=>{if(hit&&Math.hypot(hit[1]-e.clientX,hit[2]-e.clientY)>5)hit=null})
 canvas.addEventListener('pointercancel',()=>hit=null)
 canvas.addEventListener('pointerup',e=>{
  const v=hit;hit=null
  if(!v||v[0]!==e.pointerId||Math.hypot(v[1]-e.clientX,v[2]-e.clientY)>5||now.id!=='sleep')return
  const id=pick(e.clientX,e.clientY)
  if(id>=0)toggleBed(id)
 })
}

function bedScene(a,i){
 const j=1+i,x=14.15+.9*i,u=bedValue(i),l=ramp(0,3.14,u)
 const z=2.306+(a.headY-a.h)*.982,wrap=ramp(2.26,bedDuration,u)
 const b={tag:'2f_futon_'+j,x,z,l,wrap,height:.13}
 if(!capturing)a.bed=b
 act(a,{...pair(x,z,0,3.805,3.805),lie:l,bed:b,lean:.055+.135*l,nod:.095+.025*l,turn:.028*s(t)})
 if(capturing)return

 const press=ramp(.725,.98,l),pad=pillowMaps(b),origin=wp(get(b.tag+'_pillow'))
 if(press>0)bedShape(b.tag+'_pillow',v=>{v.y*=1-press*pad.squeeze(v.x+origin.x,v.z+origin.z)})
 const edge=mix(z+.219,2.565,wrap)
 function raise(d,p){
  return (1-ramp(.193,.349,d))*(1-ramp(3.84,4.264,p))*(.218+.066*(1-ramp(2.79,3.18,p))+.041*Math.exp(-(((p-3.61)/.17)**2))+.028*(1-wrap)*(1-ramp(3,3.24,p)))
 }
 b.floor=(x,z)=>pad.floor(x,z,press)
 // 坐姿保留胸前淨空。衣襬進入大腿與被子之間時，改以被底高度限制衣料。
 b.ceiling=(x,z,y)=>z<edge-.096||(y>4.23&&z<b.z+.123&&l<.8)?99:3.805+raise(Math.abs(x-b.x),z)-.014+.08*(1-ramp(edge-.096,edge-.04,z))
 a.adjustBed??=seatCloth(a,true);a.adjustBed(b)
 bedShape(b.tag+'_quilt',v=>{
  const d=Math.abs(v.x),Z=3.459+v.z
  const p=Z+(edge-2.599-.049*wrap*ramp(.003,.243,d))*cl((4.324-Z)/1.725)
  const w=(1-ramp(.19,.358,d))*(1-ramp(3.84,4.264,p))
  const slope=(1-ramp(.0,.28,p-edge)),edgeW=wrap*slope
  const knees=Math.exp(-(((p-3.15)/.168)**2)),warmth=.003*s(2.1*t+a.i*2)*wrap*(1-ramp(2.8,3.01,p))
  const side=.006*s(35*(p-b.z)+a.i+.9*v.x)*ramp(.156,.238,d)
  const dip=-.011*edgeW*(1-ramp(.025,.127,d))+.012*knees*Math.exp(-(((d-.083)/.049)**2))
  v.z=p-3.459;v.y=v.y*(1-w*(.507+.128*edgeW)) + raise(d,p)+w*(warmth+side+dip)
 })
 if($('bedReveal').checked)hide(b.tag+'_quilt')
}
function bedCamera(){
 const mode=$('bedLens').value
 if(mode==='all')return now.cam
 const a=$('bedLens').selectedIndex-1
 return [14.15+.90*a,4.054,2.565,a?-.74:.74,.95,1.09]
}

// 在枕面上建立空枕與受壓兩份高度資料，讓髮尾和衣領能順著同一個接觸面攤開。
const bedMaps=new Map()
function pillowMaps(b){
 if(bedMaps.has(b.tag))return bedMaps.get(b.tag)
 const group=get(b.tag+'_pillow')
 group.updateWorldMatrix(true,true)
 const empty=new Float32Array(101*81),soft=new Float32Array(empty.length)
 const squeeze=(x,z)=>{
  const w=Math.abs(x-b.x),along=z-2.298
  const high=.091-.0085*Math.exp(-(((along+.095)/.063)**2))+.009*(1-ramp(.028,.078,along))-.035*ramp(-.126,.009,along)-.024*ramp(.041,.19,along)+.017*ramp(.057,.135,w)
  return (1-high/.158)*(1-ramp(.104+.047*ramp(.022,.121,along),.262,w))*(.65+.35*ramp(-.222,-.136,along))
 }
 group.traverse(n=>{
  if(!n.isMesh)return
  const {index,attributes:{position}}=(bedCopies.get(n)?.source??n.geometry),points=[]
  for(let i=0;i<position.count;i++){
   const v=V().fromBufferAttribute(position,i).applyMatrix4(n.matrixWorld)
   points.push({x:50+(v.x-b.x)*125,z:40+(v.z-2.298)*125,y:v.y-3.805,q:(v.y-3.805)*(1-squeeze(v.x,v.z))})
  }
  for(let j=0;j<(index?.count??position.count);j+=3){
   const a=points[index?index.getX(j):j],d=points[index?index.getX(j+1):j+1],e=points[index?index.getX(j+2):j+2]
   const dx=d.x-a.x,dz=d.z-a.z,ex=e.x-a.x,ez=e.z-a.z,det=dx*ez-dz*ex
   if(Math.abs(det)<1e-8)continue
   for(let X=Math.ceil(Math.min(a.x,d.x,e.x));X<=Math.max(a.x,d.x,e.x);X++){
    for(let Z=Math.ceil(Math.min(a.z,d.z,e.z));Z<=Math.max(a.z,d.z,e.z);Z++){
     const u=((X-a.x)*ez-(Z-a.z)*ex)/det,v=((Z-a.z)*dx-(X-a.x)*dz)/det
     if(u<0||v<0||u+v>1)continue
     const k=Z*101+X
     empty[k]=Math.max(empty[k],(1-u-v)*a.y+u*d.y+v*e.y)
     soft[k]=Math.max(soft[k],(1-u-v)*a.q+u*d.q+v*e.q)
    }
   }
  }
 })
 const pad=src=>{
  const out=src.slice()
  for(let i=204;i<out.length-204;i++)for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)out[i]=Math.max(out[i],src[i+j*101+k]-.0035*(Math.abs(k)+Math.abs(j)))
  return out
 }
 const A=pad(empty),B=pad(soft)
 const floor=(x,z,p)=>{
  const X=50+(x-b.x)*125,Z=40+(z-2.298)*125
  if(X<=0||X>=100||Z<=0||Z>=80)return 3.805
  const ix=X|0,iz=Z|0,k=iz*101+ix,u=X-ix,v=Z-iz
  const interp=h=>mix(mix(h[k],h[k+1],u),mix(h[k+101],h[k+102],u),v)
  return 3.805+mix(interp(A),interp(B),p)
 }
 const map={squeeze,floor};bedMaps.set(b.tag,map);return map
}

// 用同一段角色定位程式取樣。只讀位置，跳過手腳求解、物件移動與播放器更新。
let capturing=null,planView=false,trajectories=[],lastScale=0,lastLayout=''
// INT-04　僅玄關示範使用的步點與腳底接觸。
const pathStoneIDs=Array.from({length:6},(_,i)=>'1f_path_stones'+(i?'_'+(i+1):''))
function measureWalk(r){
 const pivot=wp(r.hip),v=V(),sets=new Map()
 const shoePattern=/shoes|boots|sneaker|靴|鞋/i
 let useShoes=false
 r.body.traverse(n=>{if(n.isSkinnedMesh&&n.visible&&[n.material].flat().some(m=>shoePattern.test(m.name)))useShoes=true})
 const legs=r.limbs.map(l=>{
  const h=wp(l.UpperLeg),k=wp(l.LowerLeg),f=wp(l.Foot)
  return {l,side:l.side,hip:h.clone().sub(pivot),len:h.distanceTo(k)+k.distanceTo(f),f,width:[],low:[],skin:[],heel:1,toe:-1,min:1}
 })
 r.body.traverse(n=>{
  if(!n.isSkinnedMesh||!n.visible)return
  const mats=[n.material].flat()
  if(useShoes&&!mats.some(m=>shoePattern.test(m.name)))return
  const {attributes:{position,skinIndex,skinWeight},index,groups}=n.geometry
  const feet=new Map()
  n.skeleton.bones.forEach((b,idx)=>{
   for(const d of legs)if(['Foot','Toes'].some(x=>r.vrm.humanoid.getRawBoneNode(d.l.pref+x)===b))feet.set(idx,d)
  })
  if(!sets.has(position))sets.set(position,new Set())
  const used=sets.get(position)
  for(let k=0;k<(index?.count??position.count);k++){
   if(useShoes&&groups.length&&!groups.some(g=>k>=g.start&&k<g.start+g.count&&shoePattern.test(mats[g.materialIndex]?.name)))continue
   const i=index?index.getX(k):k
   if(used.has(i))continue
   used.add(i)
   n.getVertexPosition(i,v);v.applyMatrix4(n.matrixWorld)
   if(v.y>.135)continue
   let w=0,d
   for(let j=0;j<4;j++){
    const u=feet.get(skinIndex.getComponent(i,j))
    if(!u)continue
    const value=skinWeight.getComponent(i,j)
    if(value>w){w=value;d=u}
   }
   if(!d||Math.abs(v.x-d.f.x)>.153||Math.abs(v.z-d.f.z)>.294||w<.22)continue
   const y=v.y-d.f.y,z=v.z-d.f.z
   d.skin.push({n,i,y});d.width.push([v.x-d.f.x,y,z])
   d.low.push([y,z]);d.min=Math.min(y,d.min)
  }
 })
 for(const d of legs){
  if(d.low.length===0){d.low=[[-.07,-.052],[-.07,.15]];d.min=-.07}
  const hull=new Map()
  for(const [y,z]of d.low)if(y<d.min+.058){
   const bin=Math.round(z*1000)
   if(y<(hull.get(bin)?.[0]??1))hull.set(bin,[y,z])
   d.heel=Math.min(d.heel,z);d.toe=Math.max(d.toe,z)
  }
  d.skin=d.skin.filter(e=>e.y<d.min+.055);d.low=[...hull.values()];d.mid=.5*(d.heel+d.toe)
  const strips=new Map()
  for(const [x,y,z] of d.width){
   if(y>d.min+.055)continue
   const key=Math.round(z*100),bin=strips.get(key)??[1,-1]
   bin[0]=Math.min(bin[0],x);bin[1]=Math.max(bin[1],x);strips.set(key,bin)
  }
  d.shoe=Array.from(strips,([z,x])=>x.map(v=>[v,z/100-d.mid])).flat()
  if(!d.shoe.length)d.shoe=[-.047,.047].flatMap(x=>[d.heel-d.mid,0,d.toe-d.mid].map(z=>[x,z]))
  delete d.width
 }
 r.walkLegs=legs
}
let stoneTerrain
function stoneLayout(){
 if(stoneTerrain)return stoneTerrain
 const ray=new T.Raycaster(V(),V(0,-1,0))
 const rows=['架高地板與緣側基座',...pathStoneIDs,'1f_genkan_path']
 const mid=[5.895,6.438,7.041,7.604,8.202,8.777,9.338,9.899]
 stoneTerrain=rows.map((id,k)=>{
  const o=get(id)
  o.updateWorldMatrix(true,true)
  const x=[15.71,15.78,15.63,15.82,15.64,15.81,15.62,15.68][k]
  ray.ray.origin.set(x,1.06,mid[k])
  const h=ray.intersectObject(o,true)[0]
  if(!h)throw Error('未找到落腳面 '+id)
  return {id,y:h.point.y,z:mid[k],span:k>0&&k<7?stoneSurface(o,h.point.y):null}
 })
 return stoneTerrain
}
const stepClock=(i,j)=>.54+i*1.65+.735*j
// 只取踏步石水平頂面。依橫切線查詢可落腳範圍，排除側坡與草地。
function stoneSurface(obj,y){
 const tris=[],spans=new Map()
 obj.traverse(n=>{
  if(!n.isMesh)return
  const {attributes:{position},index}=n.geometry
  for(let j=0;j<(index?.count??position.count);j+=3){
   const f=[0,1,2].map(k=>V().fromBufferAttribute(position,index?index.getX(j+k):j+k).applyMatrix4(n.matrixWorld))
   if(f.every(p=>Math.abs(p.y-y)<.0006))tris.push(f)
  }
 })
 return z=>{
  const mm=Math.round(z*1000)
  if(spans.has(mm))return spans.get(mm)
  z=mm/1000
  let lo=Infinity,hi=-Infinity
  for(const f of tris)for(let k=0;k<3;k++){
   const a=f[k],b=f[(k+1)%3]
   if((a.z>z)===(b.z>z))continue
   const x=mix(a.x,b.x,(z-a.z)/(b.z-a.z))
   lo=Math.min(lo,x);hi=Math.max(hi,x)
  }
  const span=[lo,hi]
  spans.set(mm,span)
  return span
 }
}
// 路徑與左右腳分開。以鞋底外形、前進角度和邊界留白求出可用通道。
function stoneWindow(row,d,angle,z,pad){
 let lo=-Infinity,hi=Infinity
 const si=s(angle),co=c(angle)
 for(const [dx,dz] of d.shoe){
  const X=co*dx+si*dz,Z=z+co*dz-si*dx
  for(const offset of [-pad,0,pad]){
   const [l,h]=row.span(Z+offset)
   lo=Math.max(lo,l+pad-X)
   hi=Math.min(hi,h-pad-X)
  }
 }
 return [lo,hi]
}
function stoneLane(rows,legs,i,x0,x1){
 const lane=rows.map((r,k)=>{
  const side=k%2?1:-1,d=legs.find(l=>l.side===side)
  const x=mix(x0,x1,(r.z-rows[0].z)/(rows[7].z-rows[0].z))
  return {x,z:r.z,slope:0,d,side}
 })
 // 交替縮短相鄰路段，保留步寬。每輪依新切線更新鞋尖方向。
 for(let pass=0;pass<10;pass++){
  for(let j=1;j<7;j++){
   const k=pass%2?7-j:j
   const p=lane[k],a=lane[k-1],b=lane[k+1],r=rows[k]
   const slope=(b.x-a.x)/(b.z-a.z),yaw=Math.atan(slope)
   const off=p.side*(i?.073:.079)/c(yaw),toe=yaw+p.side*.044
   let best=null
   for(const pad of [.019,.010,.004]){
    for(const dz of [0,.012,-.012,.024,-.024,.036,-.036,.048,-.048]){
     const z=r.z+dz
     const [left,right]=stoneWindow(r,p.d,toe,z,pad)
     if(left>right)continue
     const ideal=a.x+(z-a.z)*slope
     const x=T.MathUtils.clamp(ideal+off,left,right)-off
     const cost=Math.hypot(x-a.x,z-a.z)+Math.hypot(x-b.x,b.z-z)+1.1*dz*dz
     if(!best||cost<best.cost)best={x,z,toe,off,cost,pad}
    }
    if(best)break
   }
   if(!best){
    // 超尺寸鞋底仍可預覽，明列無法完全支撐的情形。
    const [l,h]=r.span(r.z)
    best={x:(l+h)/2-off,z:r.z,toe,off,unsupported:true}
   }
   Object.assign(p,best)
  }
 }
 for(let k=0;k<lane.length;k++){
  const p=lane[k],a=lane[k?k-1:k],b=lane[k===7?k:k+1]
  p.slope=(b.x-a.x)/(b.z-a.z)
 }
 return lane
}
// 沿路徑同時取得位置與切線，避免每次左右腳交替都改變航向。
function stoneCourse(lane,z){
 let j=1
 while(j<7&&z>lane[j].z)j++
 const a=lane[j-1],b=lane[j],span=b.z-a.z,u=cl((z-a.z)/span),v=1-u
 const x=mix(a.x,b.x,sm(u))+span*u*v*(v*a.slope-u*b.slope)
 const slope=6*u*v*(b.x-a.x)/span+v*(1-3*u)*a.slope+u*(3*u-2)*b.slope
 return {x:x+slope*(z-mix(a.z,b.z,u)),yaw:Math.atan(slope)}
}
function stonePlan(r,i){
 const rows=stoneLayout(),x0=i?15.393:15.965,x1=i?15.42:16.033
 const lane=stoneLane(rows,r.walkLegs,i,x0,x1)
 const feet=r.walkLegs.map(d=>{
  const stops=[]
  for(let k=0;k<=8;k++){
   const at=Math.min(k,7),row=rows[at],p=lane[at]
   if(k&&(k%2?1:-1)!==d.side)continue
   if(k===0||k>=7){
    const a=Math.atan(p.slope),yaw=a+d.side*.044
    stops.push({x:p.x+d.side*.088*c(a)-d.mid*s(yaw),z:p.z-d.side*.088*s(a)-d.mid*c(yaw),y:row.y,k,yaw})
   }else{
    stops.push({x:p.x+p.off-d.mid*s(p.toe),z:p.z-d.mid*c(p.toe),y:row.y,k,yaw:p.toe})
   }
  }
  return {d,stops}
 })
 const centers=[]
 for(let k=0;k<=8;k++){
  const [u,v]=feet.map(f=>f.stops.filter(p=>p.k<=k).at(-1))
  centers.push({z:(u.z+v.z)*.5,y:(u.y+v.y)*.5})
 }
 return {feet,centers,lane,mid:(r.walkLegs[0].mid+r.walkLegs[1].mid)/2,warning:lane.some(p=>p.unsupported)}
}
function stepTrack(d,stops,S){
 let a=stops[0],b
 for(let j=1;j<stops.length;j++){
  b=stops[j]
  if(S<=b.k)break
  a=b
 }
 const u=cl((S-b.k+1-.067)/.866),q=sm(u)
 const load=S-b.k
 const still=a===b||u===0||u===1
 const lift=(a===b?0:s(P*u)**2),up=a.k===0||b.k===8?.078:.091
 const toe=(a===b?0:.275*ramp(-1.32,-.81,load)*(1-ramp(-.81,-.41,load))*(a.k===0?.33:1))
 const pitch=toe-.094*ramp(-.43,-.172,load)*(1-ramp(-.172,-.012,load))
 const yaw=mix(a.yaw,b.yaw,q)
 let floor=0
 for(const [y,z] of d.low)floor=Math.max(floor,z*s(pitch)-y*c(pitch))
 const h=mix(a.y,b.y,sm(cl((u-.14)/.80)))
 const pivot=(pitch>0?d.toe:d.heel)*(1-c(pitch))-d.min*s(pitch)
 const p=V(mix(a.x,b.x,q)+d.side*.017*lift+pivot*s(yaw),h+floor+.0016+lift*up,mix(a.z,b.z,q)+pivot*c(yaw))
 return {p,base:h+lift*up,yaw,pitch,step:u>=1?b.k:a.k,still,side:d.side}
}
function stepPose(r,i,plan,S){
 const n=Math.min(7,S|0),q=S-n
 const val=k=>plan.centers[Math.max(0,Math.min(8,k))]
 const cubic=key=>{
  const u=val(n)[key],v=val(n+1)[key],du=n?.5*(v-val(n-1)[key]):0,dv=n<7?.5*(val(n+2)[key]-u):0
  return mix(u,v,sm(q))+q*(1-q)*((1-q)*du-q*dv)
 }
 const walk=ramp(0,.8,S)*(1-ramp(7.1,8,S))
 const z=cubic('z')+.016*walk
 const course=stoneCourse(plan.lane,z+plan.mid),yaw=course.yaw
 const x=course.x-.011*s(P*S)*walk*walk
 const gaze=stoneCourse(plan.lane,z+.38).yaw
 const f=plan.feet.map(({d,stops})=>stepTrack(d,stops,S))
 const ground=cubic('y')
 const center=V(x,0,z)
 let h=ground+r.h+r.sole-.012-.020*walk
 for(const [j,d]of r.walkLegs.entries()){
  const hip=rot(d.hip.clone(),yaw).add(center),p=f[j].p
  const limit=p.y-hip.y+Math.sqrt(Math.max(.05,(d.len-.003)**2-(p.x-hip.x)**2-(p.z-hip.z)**2))
  h=.5*(h+limit-Math.hypot(h-limit,.013))
 }
 const gait=walk*s((S-.44)*P)
 return {x,z,y:ground,yaw,lean:.023+.045*walk,nod:.055+.098*walk,turn:.34*(gaze-yaw)*walk,stone:{h:h-ground,f,gait,S,walk,order:i,routeX:course.x,warning:plan.warning}}
}
function stoneArm(r,l,g){
 const d=l.side,p=wp(l.UpperArm),side=r.side.clone().multiplyScalar(d),sw=-d*g.gait
 const delta=(drop,along,out)=>V(0,-drop,0).addScaledVector(r.f,along).addScaledVector(side,out)
 point(l.UpperArm,l.LowerArm,p.add(delta(.225,.081*sw-.027,.043)))
 point(l.LowerArm,l.Hand,wp(l.LowerArm).add(delta(.206,.056+.075*sw,.004)))
 if(l.MiddleProximal)point(l.Hand,l.MiddleProximal,wp(l.Hand).add(delta(.091,.016+.025*sw,-.006)))
 for(const finger of ['Index','Middle','Ring','Little'])for(const j of ['Proximal','Intermediate','Distal']){
  const ph=r.bone(l.pref+finger+j);if(ph)ph.rotation.z=-r.sign*d*.21
 }
 r.hands[d]=wp(l.Hand)
}

// 以蒙皮後的腳底校正鞋跟厚度差，僅調整踝部的垂直位置。
function stoneFit(r,g){
 const v=V()
 let changed=false
 for(const d of r.walkLegs){
  const l=d.l,step=g.f.find(e=>e.side===d.side)
  let low=Infinity
  for(const {n,i}of d.skin){n.getVertexPosition(i,v);low=Math.min(low,v.applyMatrix4(n.matrixWorld).y)}
  if(!Number.isFinite(low))continue
  const rise=step.base+.0018-low
  if(Math.abs(rise)<.00016)continue
  step.p.y+=T.MathUtils.clamp(rise,-.025,.035)
  ik(l.UpperLeg,l.LowerLeg,l.Foot,step.p,rot(V(l.side*.065,.03,1),step.yaw))
  boneWorld(l.Foot,axisQ(step.pitch,step.yaw,0).multiply(l.footQ))
  changed=true
 }
 if(changed){r.vrm.humanoid.update();r.root.updateMatrixWorld(true)}
}

// 預先從兩腿可達高度擬合連續的骨盆曲線。用取樣時間定位，倒播與跳轉一致。
function walkStones(r,i){
 r.stonePlans??=[]
 const plan=r.stonePlans[i]??=stonePlan(r,i),hz=40
 const S=Math.max(0,Math.min(8,(t-stepClock(i,0))/.735))
 if(!plan.arc){
  const y=Array.from({length:8*hz+1},(_,k)=>{const p=stepPose(r,i,plan,k/hz);return p.stone.h+p.y})
  const bound=y.map((v,k)=>{
   for(let j=Math.max(k-32,0);j<=Math.min(y.length-1,k+32);j++)v=Math.min(v,y[j]+.405*((k-j)/hz)**2)
   return v
  })
  plan.arc=bound.map((v,k)=>{
   let h=0,w=0
   for(let j=-8;j<=8;j++){const weight=9-Math.abs(j);h+=weight*bound[Math.max(0,Math.min(bound.length-1,k+j))];w+=weight}
   return Math.min(v,h/w-.0038)
  })
 }
 const p=stepPose(r,i,plan,S),u=S*hz,k=Math.min(plan.arc.length-2,u|0)
 p.stone.h=Math.min(p.stone.h,mix(plan.arc[k],plan.arc[k+1],u-k)-p.y)
 return p
}

function stoneCamera(){
 return $('stoneLens').value==='wide'?[15.735,.939,7.87,2.59,2.85,5.66]:[15.7,.835,6,1.63,.525,1.22]
}
function stoneView(A,B){
 const lens=$('stoneLens').value,who=lens==='rear'?B:A
 if(lens!=='wide')follow=who.place(0,.395,.051)
 const status=r=>{
  const u=r.stone.S,f=r.stone.f.filter(d=>d.still).sort((x,y)=>y.step-x.step)[0]
  const s=f?.step||0
  return (r.i?'B':'A')+' '+(u<=0?'待出發':u>=8?'站穩':s===0?'起步':s>=7?'草地':(s%2?'左腳':'右腳')+' '+s)
 }
 $('stoneState').textContent=status(A)+'　'+status(B)+(A.stone.warning||B.stone.warning?'　鞋底超出安全區，請檢查落腳':'')
}

const pathCanvas=$('paths'),paint=pathCanvas.getContext('2d'),palettes=[['#03556b','#60edff'],['#803c08','#ffbd42'],['#563082','#e4bdff']]
const enabled=i=>!!now&&(now.id==='sleep'?(bedSlots.includes(i)&&!!bedActor(i)):isKitchen(now.id)?diningActors().includes(i):i<2)&&!(now.id==='tea'&&$('teaCount').value==='1'&&i!==(swap?1:0))&&!now.raw&&$('route'+i).checked
const routeAt=k=>V(k.stone?.routeX??k.x,(k.y??.6)+.032,k.z)
function samplePaths(){
 trajectories=[]
 if(!now||now.raw)return
 const N=Math.ceil(now.len*20),start=t,previous=follow
 const [a,b]=swap?[people[1],people[0]]:people
 const paths=['sleep','serve'].includes(now.id)?[[],[],[]]:[[],[]]
 capturing=paths
 try{
 for(let j=0;j<=N;j++){t=j*now.len/N;doShow(now.id,a,b)}
 }finally{capturing=null;t=start;follow=previous}
 trajectories=paths.map((p,i)=>{
 if(!p.length&&(now.id==='sleep'||isKitchen(now.id)))return null
 if(p.length!==N+1)throw Error('動線取樣數量不符 '+now.id)
 let length=0
 p.forEach((pt,j)=>{if(j)length+=Math.hypot(pt.x-p[j-1].x,pt.z-p[j-1].z);pt.m=length})
 return {p,length,i}
 }).filter(Boolean)
}
function planCamera(){
 const box=new T.Box3()
 for(const {p} of trajectories)for(const pt of p)box.expandByPoint(pt)
 if(now.id==='sleep'){
  box.expandByPoint(V(14.15,3.837,2.8));box.expandByPoint(V(15.95,3.837,3.39))
 }
 const size=box.getSize(V()),mid=box.getCenter(V())
 const zPad=now.id==='dry'?3.55:2.15
 const width=Math.max(3.25,size.x+2.35),height=Math.max(3.08,size.z+zPad)
 const heightNeeded=Math.max(height,width/camera.aspect);camera.fov=Math.max(10,2*Math.atan(heightNeeded/81)*180/P);camera.updateProjectionMatrix()
 const distance=heightNeeded/(2*Math.tan(camera.fov*P/360))+.98
 mid.z+=now.id==='dry'?.23:-.055
 camera.position.copy(mid).add(V(0,distance,.038*distance))
 orbit.target.copy(mid);camera.lookAt(mid);orbit.update();lastLook=null
}
function drawRoutes(){
 if(!now)return
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
 if(!w||!h)return
 const any=enabled(0)||enabled(1)||enabled(2)
 pathCanvas.hidden=!any
 $('legend').hidden=!any
 if(!any)return
 if(pathCanvas.width!==Math.round(w*dpr)||pathCanvas.height!==Math.round(h*dpr)||lastScale!==dpr){
 pathCanvas.width=Math.round(w*dpr);pathCanvas.height=Math.round(h*dpr);lastScale=dpr
 }
 const ctx=paint;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
 const project=(v)=>{const p=v.clone().project(camera);return {x:(p.x+1)*w*.5,y:(1-p.y)*h*.5,vis:p.z>-1&&p.z<1}}
 const stroke=(segment,color,width,dash=[])=>{ctx.beginPath();let inside=false,x=0,y=0
 for(const q of segment){
 if(!q.vis){inside=false;continue}
 if(!inside){ctx.moveTo(q.x,q.y);inside=true}
 else if(Math.hypot(q.x-x,q.y-y)>.14)ctx.lineTo(q.x,q.y)
 else continue
 x=q.x;y=q.y
 }
 ctx.lineCap='round';ctx.lineJoin='round';ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();ctx.setLineDash([])
 }
 function badge(p,text,fill,ink,r=11){
 if(!p.vis)return
 ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*P);ctx.fillStyle=fill;ctx.fill()
 ctx.strokeStyle=ink;ctx.lineWidth=1.7;ctx.stroke()
 ctx.font='bold '+(r<10?'10':'12')+'px -apple-system,"PingFang TC",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;ctx.fillText(text,p.x,p.y+.65)
 }
 function arrow(pt,angle,bg,fg,n=5){
 if(!pt.vis)return
 ctx.save();ctx.translate(pt.x,pt.y);ctx.rotate(angle)
 ctx.beginPath();ctx.moveTo(n*1.2,0);ctx.lineTo(-n,n);ctx.lineTo(-.48*n,0);ctx.lineTo(-n,-n);ctx.closePath()
 ctx.strokeStyle=bg;ctx.lineJoin='round';ctx.lineWidth=2.5;ctx.stroke();ctx.fillStyle=fg;ctx.fill();ctx.restore()
 }
 const markers=[],tips=[]
 const parallel=enabled(0)&&enabled(1)&&now.id==='fish'
 const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
 for(const {p,length,i}of trajectories){
 if(!enabled(i))continue
 const [edge,line]=palettes[i]
 const cur=bedActor(i),here=cur.place(0,.032,0),pos=project(here),ahead=project(here.clone().addScaledVector(cur.f,.18))
 const angle=Math.atan2(ahead.y-pos.y,ahead.x-pos.x)
 if(now.id==='path'){
  const target=here.clone();target.x=cur.stone.routeX
  Object.assign(pos,project(target))
  if($('prints').checked){
   const plan=cur.stonePlans[cur.stone.order]
   for(const {d,stops}of plan.feet)for(const f of stops){
    if(f.k<1||f.k>6)continue
    const pt=project(V(f.x+d.mid*s(f.yaw),f.y+.008,f.z+d.mid*c(f.yaw)))
    if(!pt.vis)continue
    const toe=project(V(f.x+d.toe*s(f.yaw),f.y+.008,f.z+d.toe*c(f.yaw)))
    const rad=Math.max(5,near(pt,toe))
    ctx.save();ctx.translate(pt.x,pt.y);ctx.rotate(Math.atan2(toe.y-pt.y,toe.x-pt.x))
    ctx.globalAlpha=cur.stone.S>=f.k-.06?.98:.71
    ctx.beginPath();ctx.moveTo(-rad,0)
    ctx.bezierCurveTo(-rad,-.54*rad,-.12*rad,-.25*rad,.4*rad,-.44*rad)
    ctx.bezierCurveTo(1.16*rad,-.61*rad,1.23*rad,.36*rad,.49*rad,.44*rad)
    ctx.bezierCurveTo(-.05*rad,.50*rad,-rad,.47*rad,-rad,0)
    ctx.fillStyle=line;ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=1.35;ctx.stroke()
    ctx.restore()
   }
  }
 }
 const trip=now.id==='parasol'&&length>.026
 const back=trip&&t>=16.99,at=trip?Math.round(16.99/now.len*(p.length-1)):0
 const segment=trip?(back?p.slice(at):p.slice(0,at+1)):p
 const pts=segment.map(project),z=Math.max(0,Math.min(pts.length-1,cl(t/now.len)*(p.length-1)-(back?at:0))),j=Math.floor(z)
 if(parallel){
 const start=pts[0],end=pts.at(-1),a=Math.atan2(end.y-start.y,end.x-start.x)
 const off=(i?.5:-.5)*8
 for(const v of pts){v.x-=Math.sin(a)*off;v.y+=Math.cos(a)*off}
 }
 const moving=length>.026
 if(moving){
 const next=pts[Math.min(j+1,pts.length-1)]
 const q={x:mix(pts[j].x,next.x,z-j),y:mix(pts[j].y,next.y,z-j),vis:pos.vis}
 const past=[...pts.slice(0,j+1),q],future=[q,...pts.slice(j+1)]
 ctx.globalAlpha=.95
 stroke(future,edge,5.4,[7,7]);stroke(future,line,2.5,[7,7])
 stroke(past,edge,6.4);stroke(past,line,3.5)
 ctx.globalAlpha=1
 let total=0
 for(let k=1;k<pts.length;k++){
 const u=pts[k-1],v=pts[k]
 if(!u.vis||!v.vis)continue
 const len=near(u,v);total+=len
 if(total>=59&&len>.06&&near(v,pos)>20&&near(v,pts.at(-1))>18){arrow(v,Math.atan2(v.y-u.y,v.x-u.x),edge,line,5);total=0}
 }
 const start=pts[0],end=pts.at(-1)
 if(near(start,end)>29){
 if(near(start,pos)>23)tips.push([start,'起',edge,'white',9])
 if(near(end,pos)>23)tips.push([end,'終',edge,'white',9])
 }else if(near(start,pos)>23)tips.push([start,'返',edge,'white',9])
 }
 markers.push({pos,angle,i,edge,line})
 const status=$('metres'+i)
 let dist=mix(segment[j].m,segment[Math.min(j+1,segment.length-1)].m,z-j)-segment[0].m
 const totalDistance=segment.at(-1).m-segment[0].m
 const value=moving?(trip?(back?'回程 ':'去程 '):'')+dist.toFixed(2)+' / '+totalDistance.toFixed(2)+' m':'原地'
 if(status.textContent!==value)status.textContent=value
 }
 const drawn=[]
 for(const e of tips){
 if(drawn.some(v=>near(v,e[0])<20)||markers.some(v=>near(v.pos,e[0])<24))continue
 badge(...e);drawn.push(e[0])
 }
 for(const {pos,angle,i,edge,line} of markers){
 if(!pos.vis)continue
 const p={x:pos.x+Math.cos(angle)*16,y:pos.y+Math.sin(angle)*16,vis:true}
 arrow(p,angle,edge,line,5.8);badge(pos,bedLetters[i],edge,line,10.5)
 }
}
function updateRouteBar(){
 $('plan').hidden=!!now.raw
 $('plan').classList.toggle('on',planView)
 $('plan').textContent='俯看動線'
 $('plan').setAttribute('aria-pressed',String(planView))
 for(let j=0;j<3;j++)$('read'+j).hidden=!enabled(j)
}
function togglePlan(){
 if(!planView){
 if(!enabled(0)&&!enabled(1)&&!enabled(2)){for(const i of [0,1,2])if(i<2||now.id==='sleep'||now.id==='serve')$('route'+i).checked=true}
 cut=true;$('cut').checked=true
 }
 planView=!planView;big=false;$('wide').classList.remove('on')
 updateRouteBar();frame();render()
}
const clipRows=JSON.parse($('clips').textContent).map(o=>({...o,title:o.name,ids:o.roots,raw:true,note:'小屋內嵌的原始模型動作。此分頁單獨檢視物件，雙人示範請選「角色互動」。'}))
const limits={
 drink:[4.065,5.198,-.25,3.87],bench:[3.94,5.13,.01,4.9],wash:[1.955,3.83,0,5.87],dry:[1.97,9.55,0,7.38],bath:[.01,3.72,.04,3.74],study:[8.2,13.17,.18,5.3],sofa:[3.89,8,.1,5.23],sleep:[13.4,16.71,.06,5.29],cook:[10.36,13.69,.06,5.26],serve:[10.36,13.69,.06,5.26],cleanup:[10.36,13.69,.06,5.26],mikan:[5.28,9.27,.01,5.26],tea:[5.28,9.27,.01,5.26]
}
function cutPlanes(){
 if(!now)return
 const id=now.id,indoor=now.cam[2]<5.5,first=now.cam[1]<3.43
 const ps=[]
 if(cut&&!big){
 const rect=limits[id]
 if(indoor&&first)ps.push(new T.Plane(V(0,-1,0),3.12))
 if(rect){
 const [l,r,b,f]=rect
 ps.push(new T.Plane(V(1,0,0),-l),new T.Plane(V(-1,0,0),r),new T.Plane(V(0,0,1),-b),new T.Plane(V(0,0,-1),f))
 }
 }
 R.clippingPlanes=ps
 for(const n of room.children){
 let v=true
 if(cut&&!big){
 if(n.name.includes('切妻造'))v=false
 if(planView&&(/lantern|提燈/.test(n.name)||(['cards','meal'].includes(id)&&n.name==='1f_side_parasol')))v=false
 const ext=dirs.get(n),bound=limits[id];if(bound&&ext&&!now.ids.includes(n.name)&& (ext.max.x<bound[0]||ext.min.x>bound[1]||ext.max.z<bound[2]||ext.min.z>bound[3]))v=false
 if(first&&indoor&&(n.name.startsWith('2f_')||n.name.includes('軸組 ・ 上')||n.name.includes('二樓承重')))v=false
 if(id==='tea'&&/engawa_lantern|tea_lantern/.test(n.name))v=false
 if(id==='dry'&&['1f_privacy_wall','1f_maple','1f_engawa_lantern_2','1f_engawa_lantern_3'].includes(n.name))v=false
 if(id==='study'&&(n.name.includes('軸組 ・ 上')||n.name==='2f_marumado'||n.name==='2f_stair_open'||n.name==='1f_stairs'))v=false
 if((id==='sofa'||id==='study'||id==='sleep')&&n.name.includes('切妻造'))v=false
 if(id==='drink'&&(n.name.includes('buffer_lamp')||n.name.includes('軸組 ・ 下')))v=false
 if((id==='bath')&&n.name==='1f_bath_slide_door_noren')v=false
 if(isKitchen(id)&&/wind_chime|engawa_lantern/.test(n.name))v=false
 if(id==='bath'&&(/軸組.・.下/.test(n.name)||n.name==='1f_locker'))v=false
 if(id==='wash'&&n.name==='1f_changing_shoji')v=false
 }
 n.visible=v
 }
}
function frame(){
 detailOffset=detailTime=null
 if(!now)return
 camera.fov=planView?10:33;camera.near=planView?.98:.03;camera.updateProjectionMatrix()
 if(planView&&!now.raw){planCamera();cutPlanes();return}
 const q=big?[10,2.1,6,7.95,15.8,26.2]:now.id==='fish'?fishCamera():now.id==='study'?studyCamera():now.id==='sofa'?padCamera():now.id==='parasol'&&$('carryLens').value==='edge'?[18.77,1.075,9.176,-2.90,.34,.32]:now.id==='parasol'&&$('carryLens').value==='hands'?[18.65,1.455,8.54,-1.92,.395,1.14]:now.id==='path'?stoneCamera():now.id==="sleep"?bedCamera():['meal','melon'].includes(now.id)?melonCamera():now.id==='tea'?teaCamera():now.id==='mikan'&&$('teaView').value!=='both'?($('teaView').value==='l'?[6.115,1.135,3.21,.78,.52,1.42]:[8.615,1.135,3.21,-.78,.52,1.42]):now.id==='cook'&&$('kFollow').checked?[12.403,1.49,.882,-2.39,1.155,.88]:now.cam
 const d=V(...q.slice(3)),a=V(...q.slice(0,3))
 d.multiplyScalar(Math.max(1,1.45/camera.aspect))
 if(now.id==='sofa'&&!big&&a.x+d.x<4.133)d.x=4.133-a.x
 camera.position.copy(a).add(d);orbit.target.copy(a);camera.lookAt(a);orbit.update();lastLook=null
 cutPlanes()
}
function resize(){
 const w=$('stage').clientWidth,h=$('stage').clientHeight;R.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
}
function render(){
 if(!now)return
 fishReset();pantry.reset();picnicReset();spaReset();cookwareReset();
 clearMoved();resetCaps();follow=null
 if(teaKit)teaKit.group.visible=false
 if(bedGuest)bedGuest.adjustBed?.()
 for(const a of teaPeople){a.root.visible=false;a.rig.show(false);a.adjustCloth?.()}
 if(citrus)citrus.root.visible=false
 if(kitchenKit)kitchenKit.group.visible=false
 if(now.id!=='cook'||t>=4.49)for(const tag of prep)hide(tag)
 const basket=get('1f_basket_clothes')
 if(basket.material)basket.material.visible=true
 const [A,B]=swap?[people[1],people[0]]:people
 for(const a of people){a.adjustBed?.();a.adjustCloth?.();a.rollUp((now.id==="study"&&a===A)||now.id==="parasol"||now.id==="tea"||now.id==="mikan"||isKitchen(now.id)||now.id==="sofa"||now.id==="meal"||now.id==="melon"||now.id==="cards"||now.id==="sake"||now.id==="bath"||(a===A&&(now.id==="drink"||now.id==="dry")));a.root.visible=!now.raw;if(now.raw)a.rig.show(false)}
 for(const a of clips)if(a!==now.id&&/^(1f_(koi_\d+_(route|swim)|.*_flow))$/.test(a))anim(a,t,true)
 if(now.raw){
 anim(now.id,t/now.len)
 if(/(milk|juice)_\d_take/.test(now.id))anim('1f_buffer_fridge_open',1)
 if(now.id==='1f_side_parasol_detach')anim('1f_side_parasol_close',1)
 }else doShow(now.id,A,B)
 mixer.update(0)
 if(now.id==='fish')fishTick(A)
 if(!now.raw){pantry.tick(now.id);picnicTick(now.id,A,B);spaTick(now.id,A,B);}
 if(now.id==='study'){contactPass('study',[A,B]);studyReveal()}
 if(!big&&!planView&&follow){
 if(detailOffset)follow.add(detailOffset)
 if(lastLook)camera.position.add(follow.clone().sub(lastLook))
 else camera.position.add(follow.clone().sub(orbit.target))
 orbit.target.copy(follow);lastLook=follow.clone();orbit.update()
 }
 if(now.id==='bath'&&cut&&!big&&camera.position.z<.5)for(const side of ['l','r'])for(const part of ['mirror','lamp'])hide('1f_faucet_'+side+'_'+part)
 $('slider').value=t;$('stamp').textContent=t.toFixed(1)+' / '+now.len.toFixed(1)+' 秒'
 sun.target.position.copy(orbit.target);sun.position.copy(orbit.target).add(V(-3,6,4));sun.castShadow=R.shadowMap.enabled=$('sha').checked&&!big&&!now.raw
 R.render(scene,camera);drawRoutes()
}
function list(){
 const rows=mode==='actors'?shows:clipRows
 const q=$('search').value.trim().toLowerCase()
 const filtered=rows.filter(d=>(d.title+d.area+d.id+d.ids.join()).toLowerCase().includes(q))
 $('num').textContent=filtered.length+' 段'
 $('items').replaceChildren()
 filtered.forEach((d,i)=>{
 const b=document.createElement('button');b.className='rowItem'+(now===d?' sel':'')
 b.innerHTML='<span>'+String(i+1).padStart(2,'0')+'</span><div><strong></strong><small></small></div>'
 b.querySelector('strong').textContent=d.title;b.querySelector('small').textContent=d.area
 b.onclick=()=>select(d);$('items').append(b)
 })
 $('role').classList.toggle('on',mode==='actors');$('prop').classList.toggle('on',mode==='props')
 return filtered
}
function select(d,auto=true){
 if(!d)return
 if(d.id!=='tea'&&teaPeople.length&&!teaPreparing){teaGuestsReset();$('teaCount').value='2'}
 play(false);stopAll();now=d;configuration=0;t=0;big=false;planView=planView&&!d.raw;mode=d.raw?'props':'actors'
 fishEnter(d)
 $('slider').max=d.len;$('name').textContent=d.title;$('area').textContent=d.area
 $('padPanel').hidden=d.id!=='sofa';$('padLens').value='room'
 $('stonePanel').hidden=d.id!=='path';$('stoneLens').value='wide'
 selectBeds(d.id==='sleep');actorsText()
 $('bedPanel').hidden=d.id!=='sleep';$('bedReveal').checked=false;$('bedLens').value='all'
 $('studyPanel').hidden=d.id!=='study'
 $('teaPanel').hidden=d.id!=='tea';if(d.id==='tea')teaButtons()
 $('warmSeats').hidden=d.id!=='mikan';$('orangeSteps').hidden=d.id!=='mikan'
 $('parasolSteps').hidden=d.id!=='parasol';$('carryLens').value='wide'
 $('kSteps').hidden=!isKitchen(d.id);if(isKitchen(d.id))setMenu();$('sakeSteps').hidden=d.id!=='sake';$('bathSteps').hidden=d.id!=='bath';$('notes').textContent=d.note
 $('names').textContent=d.ids.join('　·　')
 $('deckSeats').hidden=!['meal','melon','cards'].includes(d.id);$('melonSteps').hidden=d.id==='cards'
 $('hero').hidden=!!d.raw
 $('profile').hidden=!!d.raw
 $('reset').textContent='回到近景';$('wide').classList.remove('on')
 if(d.raw){
 const box=new T.Box3()
 for(const id of d.roots){
 const n=get(id);if(!n)continue
 n.updateWorldMatrix(true,true)
 n.traverse(m=>{if(!m.isMesh)return;const b=new T.Box3().setFromBufferAttribute(m.geometry.getAttribute('position'));box.union(b.applyMatrix4(m.matrixWorld))})
 }
 const center=box.isEmpty()?V(10,2,6):box.getCenter(V()),dim=box.getSize(V()),len=Math.min(9,Math.max(1.7,dim.length()*1.48))
 const dir=/koi_|onsen_|garden/.test(d.id)?V(.21,1.35,1):/tv_/.test(d.id)?V(1,.19,.24):V(.32,.36,1)
 d.cam=[...center.toArray(),...dir.normalize().multiplyScalar(len).toArray()]
 }
 $('variant').hidden=!['drink','sleep'].includes(d.id)
 $('variant').replaceChildren()
 for(const v of d.id==='drink'?['牛奶','咖啡牛奶','果汁']:['雙人・黃藍','雙人・藍綠','雙人・綠黃','三床同時使用','自訂床位'])$('variant').add(new Option(v))
 $('variant').selectedIndex=d.id==='sleep'?3:0
 if(d.id==='sleep')$('variant').options[4].disabled=true
 list()
 const active=$('items').querySelector('.sel');if(active)$('items').scrollTop=Math.max(0,active.offsetTop-$('items').clientHeight*.35)
 samplePaths();updateRouteBar();frame();render();play(auto)
 try{history.replaceState(null,'','#'+d.id)}catch{}
}
function play(v){if(v)bedSync();playing=v;old=0;$('toggle').textContent=playing?'暫停':'播放'}
function seek(v){bedSync();t=Math.max(0,Math.min(now.len,v));if(detailTime!==null&&Math.abs(t-detailTime)>1.18)frame();render()}
function loop(ms){
 if(bedManual&&!document.hidden&&!lock)bedAdvance(ms)
 if(now&&!document.hidden&&!lock&&playing){
 if(!old)old=ms
 if(ms-old>=32){
 const next=t+Math.min((ms-old)*.001,.105)*speed;old=ms
 if(now.id==='fish'&&next>=now.len){
  play(false);seek(now.len)
 }else{
  if(next>=now.len&&!$('repeat').checked)play(false)
  seek(next>=now.len&&$('repeat').checked?0:next)
 }
 }}
 requestAnimationFrame(loop)
}
function actorsText(){
 people.forEach((r,i)=>{$('who'+i).textContent=r.label;$('whose'+i).title='替換 '+r.label})
 if(isKitchen(now?.id))labelSeats()
 $('hero').textContent=now?.id==='sleep'?'交換 A、B':(swap?'B':'A')+' 主操作 ｜ 交換'
}
async function bind(){
 studyUI()
 bindBeds();bindKitchen();bindGamepad();bindFish()
 for(const b of document.querySelectorAll('#orangeSteps button,#melonSteps button[data-step],#sakeSteps button,#bathSteps button'))b.onclick=()=>{
   const time=+b.dataset.step
   seek(time)
   play(true)
  }
 for(const [i,r] of people.entries()){
 $('tatami'+i).onchange=render;$('seat'+i).onchange=()=>{if(['meal','melon'].includes(now.id)&&!big&&!planView&&$('melonLens').value!=='both')frame();render()};$('bones'+i).onchange=render;$('route'+i).onchange=()=>{updateRouteBar();drawRoutes()}
 $('replace'+i).onchange=async e=>{
 const file=e.target.files[0];if(!file)return;const before=playing;play(false)
 try{
 const a=await avatar(await file.arrayBuffer(),i,file.name.replace(/\.vrm$/i,''))
 teaGuestsReset();teaBytes[i]=file;if($('teaCount').value==='4'){$('teaCount').value='2';if(now.id==='tea')teaButtons()}
 let old=people[i];old.rig.release();old.root.removeFromParent();VRMUtils.deepDispose(old.body);people[i]=a
 actorsText();samplePaths();if(planView||now.id==='sleep')frame();render()
 }catch(e){alert('載入失敗，請檢查 VRM 骨架。'+e.message)}
 e.target.value='';play(before)
 }
 }
 $('hero').onclick=()=>{swap=!swap;if(now.id==='sleep')for(const i of [0,1,2]){if(bedSlots[i]===0||bedSlots[i]===1)bedSlots[i]=1-bedSlots[i]}actorsText();samplePaths();updateRouteBar();if(['meal','melon'].includes(now.id)&&!big&&!planView&&$('melonLens').value!=='both')frame();render()}
 $('variant').onchange=()=>{if(now.id==='sleep')return bedPreset($('variant').selectedIndex);configuration=$('variant').selectedIndex;samplePaths();if(planView)frame();render()}
 $('toggle').onclick=()=>{if(t>=now.len)t=0;play(!playing)}
 $('replay').onclick=()=>{seek(0);play(true)}
 $('slider').oninput=()=>{play(false);seek(+$('slider').value)}
 $('prints').onchange=()=>{
  if($('prints').checked&&!enabled(0)&&!enabled(1))$('route0').checked=$('route1').checked=true
  updateRouteBar();drawRoutes()
 }
 $('stoneLens').onchange=()=>$('reset').click()
 for(const b of document.querySelectorAll('#stonePanel button'))b.onclick=()=>{play(false);seek(stepClock($('stoneLens').value==='rear'?1:0,+b.dataset.rock))}
 $('bedLens').onchange=()=>$('reset').click()
 $('bedReveal').onchange=render
 for(const b of document.querySelectorAll('#bedPanel button'))b.onclick=()=>{play(false);seek(+b.dataset.bed)}
 $('melonLens').onchange=()=>$('reset').click()
 $('carryLens').onchange=()=>{$('reset').click();if($('carryLens').value==='edge'){play(false);seek(t<15?5.98:21.6)}}
 for(const btn of document.querySelectorAll('#parasolSteps button'))btn.onclick=()=>{play(false);seek(+btn.dataset.at)}
 $('melonBite').onclick=()=>{play(false);seek(3.43)}
 $('teaLens').onchange=()=>$('reset').click()
 $('teaOrigin').onchange=teaConfig
 $('teaCount').onchange=teaConfig
 $('teaMode').onchange=()=>{if($('teaMode').value==='group'&&$('teaCount').value==='1')$('teaCount').value='2';return teaConfig()}
 $('teaView').onchange=()=>$('reset').click()
 $('kFollow').onchange=()=>$('reset').click()
 $('speed').onchange=()=>{speed=Number($('speed').value)}
 $('plan').onclick=togglePlan
 $('wide').onclick=()=>{planView=false;updateRouteBar();big=!big;$('wide').classList.toggle('on',big);frame();render()}
 $('reset').onclick=()=>{planView=false;updateRouteBar();big=false;$('wide').classList.remove('on');frame();render()}
 $('sha').onchange=render;$('cut').onchange=()=>{cut=$('cut').checked;cutPlanes();render()}
 $('search').oninput=list
 for(const [key,m]of [['role','actors'],['prop','props']])$(key).onclick=()=>{mode=m;$('search').value='';select(list()[0])}
 for(const [key,by]of [['prev',-1],['next',1]])$(key).onclick=()=>{const arr=list();if(arr.length)select(arr[(arr.indexOf(now)+by+arr.length)%arr.length])}
 featureList()
 $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('view').requestFullscreen?.()
 let scheduled=0;orbit.addEventListener('change',()=>{if(planView){camera.near=Math.min(1.75,.07*camera.position.distanceTo(orbit.target));camera.updateProjectionMatrix()}if(!playing&&now&&!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;if(!playing&&now){R.render(scene,camera);drawRoutes()}})})
 document.addEventListener('visibilitychange',()=>old=0)
 new ResizeObserver(()=>{resize();if(now){if(planView)planCamera();R.render(scene,camera);drawRoutes()}}).observe($('stage'))
}
async function init(){
 resize()
 $('status').textContent='正在載入小屋和原始物件…'
 house=await new GLTFLoader().parseAsync(b64('house'),'');room=house.scene;scene.add(room);room.updateMatrixWorld(true)
 room.traverse(n=>{if(n.isMesh)n.receiveShadow=true;if(n.name){props.set(n.name,n);remember(n)}})
 for(const o of room.children)dirs.set(o,new T.Box3().setFromObject(o))
 const problems=shows.flatMap(d=>d.ids.filter(id=>!props.has(id)))
 if(problems.length)throw Error(problems.join(','))
 mixer=new T.AnimationMixer(room)
 for(const c of house.animations){actions.set(c.name,mixer.clipAction(c));clips.push(c.name)}
 for(const id of ['1f_milk_3','1f_coffee_milk_3','1f_juice_3'])splitCap(id)
 for(const i of [0,1]){
 $('status').textContent='正在載入角色 '+(i?'B':'A')+' 的 VRM 骨架…'
 const buffer=b64('model'+i);teaBytes[i]=new Blob([buffer]);people.push(await avatar(buffer,i,'AvatarSample_'+(i?'B':'A')))
 }
 if(get('1f_basket_clothes').material)get('1f_basket_clothes').material=get('1f_basket_clothes').material.clone()
 actorsText();await bind()
 const bookmark=location.hash.slice(1)||'study'
 const hash=({'item-cook-8.58':'item-serve-1.18','item-cook-9.13':'item-serve-1.69','item-cook-9.64':'item-serve-2.68','item-cook-13.57':'item-serve-20.85','item-cook-17.3':'item-cleanup-6.6','item-cook-18.23':'item-cleanup-7.53','item-cook-19.48':'item-cleanup-8.78','item-cook-23.65':'item-cleanup-16.65','item-cook-25.1':'item-cleanup-18.1','bucket':'item-bath-9.91','towel':'bath','item-bucket-2.5':'item-bath-9.91','item-bucket-4.18':'item-bath-23.95','item-bath-13.17':'item-bath-18.64'})[bookmark]||bookmark
 planView=!hash||hash==='dry'
 select([...shows,...clipRows].find(d=>d.id===hash)||shows.find(d=>d.id==='dry'))
 if(hash==='study'){play(false);seek(6)}
 if(['sleep','serve'].includes(hash)&&bedLoading){$('status').textContent='正在準備角色 C…';await bedLoading}
 $('loading').hidden=true;if(hash==='needs')$('needs').click();else if(hash.startsWith('item-')){const jump=[...$('missing-body').querySelectorAll('button')].find(b=>'item-'+b.dataset.visit+'-'+b.dataset.at===hash);jump?.click()}requestAnimationFrame(loop)
 return true
}
// INT-11　可重用的木作回收架、瓶內液面、晾衣布面及茶點細節。
const pantry=(()=>{
 const coat=(color,extras={})=>new T.MeshStandardMaterial({color,roughness:.64,...extras})
 const mesh=(parent,name,geo,mat,x=0,y=0,z=0)=>{
  const m=new T.Mesh(geo,mat);m.name=name;m.position.set(x,y,z);parent.add(m);return m
 }
 const group=(name,parent=scene)=>{const n=new T.Group();n.name=name;parent.add(n);return n}
 function surface(draw,x=256,y=256){
  const can=document.createElement('canvas');can.width=x;can.height=y
  draw(can.getContext('2d'),x,y)
  const map=new T.CanvasTexture(can);map.colorSpace=T.SRGBColorSpace;return map
 }
 let deposit,shirts
 function buildReturn(){
  const g=group('INT11-瓶罐回收');g.position.set(4.563,1.024,2.285)
  const oak=coat(0xb27a4a),edge=coat(0x654230),leaf=coat(0x20635e),metal=coat(0xd1ae6e,{metalness:.35})
  const block=(mat,x,y,z,w,h,d)=>mesh(g,'回收架',new T.BoxGeometry(w,h,d),mat,x,y,z)
  block(oak,0,.008,0,.428,.016,.214)
  for(const i of [-1,1]){
   for(const j of [-1,1])block(edge,i*.203,.058,j*.095,.019,.116,.019)
   for(const y of [.04,.09]){
    block(y>.06?leaf:oak,0,y,i*.099,.404,.034,.009)
    block(oak,i*.203,y,0,.012,.034,.18)
   }
   for(const j of [-1,1])mesh(g,'黃銅釘',new T.SphereGeometry(.0045,8,5),metal,.177*i,.09,j*.104)
  }
  for(const x of [-.107,.01,.116])block(edge,x,.041,0,.008,.049,.187)
  const logo=surface((c,w,h)=>{
   c.fillStyle='#164a49';c.fillRect(0,0,w,h);c.lineWidth=5;c.strokeStyle='#e0bc81';c.strokeRect(4,4,w-8,h-8)
   c.fillStyle='#fff0cd';c.textAlign='center';c.font='bold 66px sans-serif';c.fillText('空 瓶 返 却',w/2,88)
  },512,128)
  for(const i of [-1,1])mesh(g,'空瓶返却',new T.PlaneGeometry(.226,.0565),coat(0xffffff,{map:logo}),-.02,.069,i*.105).rotation.y=i===1?0:P
  const tray=mesh(g,'瓶蓋碟',new T.LatheGeometry([[0,.001],[.038,.001],[.045,.014],[.041,.016],[.036,.005],[0,.005]].map(p=>new T.Vector2(...p)),16),metal,.158,.016,0)
  const empty=group('回收玻璃瓶',g),glass=coat(0xb3ece9,{transparent:true,opacity:.33,roughness:.16,depthWrite:false})
  empty.position.set(-.158,.016,0)
  mesh(empty,'玻璃瓶',new T.LatheGeometry([[.026,0],[.031,.004],[.031,.076],[.02,.109],[.019,.118],[.022,.12],[.022,.123],[.017,.123],[.017,.117]].map(p=>new T.Vector2(...p)),16),glass)
  mesh(empty,'空瓶紙帶',new T.CylinderGeometry(.0314,.0314,.034,16,1,true),coat(0xc09058),0,.063)
  const items=capObjects.map(({b},i)=>{
   // 液面取瓶身各環與水平面的交線。使用原始瓶身座標，跟隨三種飲料的拿取及旋轉。
   const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(82*3),3);g.setAttribute('position',pos)
   const m=mesh(b,'飲料液面-'+i,g,coat([0xfff2d1,0xaf6b35,0xf9a322][i],{roughness:.19,side:T.DoubleSide}))
   m.frustumCulled=false;m.renderOrder=0
   const rings=[[.006,.051],[.016,.053],[.117,.053],[.144,.051],[.198,.034],[.212,.032]].map(([y,r])=>Array.from({length:16},(_,j)=>V(r*c(j*P/8),y,r*s(j*P/8))))
   const edges=[]
   rings.forEach((row,k)=>row.forEach((p,j)=>{edges.push([p,row[(j+1)%16]]);if(k)edges.push([p,rings[k-1][j]])}))
   const indices=[];for(let j=0;j<80;j++)indices.push(0,j+1,j+2)
   g.setIndex(indices)
   return {m,edges,pos,b}
  })
  return {g,items}
 }
 function beverage(){
  deposit??=buildReturn()
  deposit.g.visible=true
  const {b,m,edges,pos}=deposit.items[configuration%3],p=b.userData.pourPitch.value,f=b.userData.fill.value
  const up=V(0,c(p),-s(p)),h=(2*f-1)*(.102*Math.abs(c(p))+.056*Math.abs(s(p)))+.108*c(p)
  const pts=[],mid=V()
  if(f>.001)for(const [a,z] of edges){
   const l=a.dot(up)-h,r=z.dot(up)-h
   if((l>0)===(r>0))continue
   const v=keyV(a,z,l/(l-r));pts.push(v);mid.add(v)
  }
  m.visible=pts.length>2
  if(!m.visible)return
  mid.divideScalar(pts.length)
  const angle=v=>Math.atan2((v.z-mid.z)*c(p)+(v.y-mid.y)*s(p),v.x-mid.x)
  pts.sort((a,b)=>angle(a)-angle(b));pos.setXYZ(0,...mid.toArray())
  pts.push(pts[0]);pts.forEach((v,i)=>pos.setXYZ(i+1,v.x,v.y,v.z))
  m.geometry.setDrawRange(0,(pts.length-1)*3);pos.needsUpdate=true;m.geometry.computeVertexNormals()
 }
 function makeLaundry(i){
  const root=group('INT11-濕衣-'+i),g=new T.BufferGeometry(),cols=16,rows=19
  const pos=new T.BufferAttribute(new Float32Array((cols+1)*(rows+1)*3),3),uv=[],ix=[]
  for(let v=0;v<=rows;v++)for(let u=0;u<=cols;u++){
   uv.push(u/cols,1-v/rows)
   if(u<cols&&v<rows){const a=v*(cols+1)+u;ix.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1)}
  }
  g.setIndex(ix);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('position',pos)
  const map=surface((ctx,w,h)=>{
   ctx.fillStyle=i?'#d19472':'#447685';ctx.fillRect(0,0,w,h)
   ctx.fillStyle=i?'#f3d8b2':'#bdd8d0'
   for(const j of [10,20,228,240])ctx.fillRect(0,j,w,j===228?7:3)
   for(let j=0;j<120;j++){ctx.fillStyle='rgba(248,234,210,.085)';ctx.fillRect(2*j,0,1,h)}
   ctx.fillStyle='#fff2ce';ctx.fillRect(60,73,36,4)
   ctx.fillStyle=i?'#b7604e':'#365165';ctx.fillRect(60,78,36,27)
   for(let j=0;j<5;j++){
    const a=j*2*P/5;ctx.beginPath();ctx.ellipse(78+6*s(a),91+6*c(a),3,5,-a,0,2*P);ctx.fillStyle='#f6d59e';ctx.fill()
   }
   ctx.beginPath();ctx.ellipse(128,2,43,22,0,0,2*P);ctx.fillStyle='#43322b';ctx.fill();ctx.strokeStyle='#ffefcd';ctx.lineWidth=7;ctx.stroke()
  })
  const fabric=mesh(root,'展開短衫-'+i,g,coat(0xffffff,{side:T.DoubleSide,map}))
  fabric.frustumCulled=false;fabric.castShadow=true
  const water=coat(0xa3e4f2,{transparent:true,opacity:.77,roughness:.1})
  const drops=Array.from({length:3},()=>mesh(root,'下落水滴',new T.SphereGeometry(.004,8,6),water))
  return {root,pos,fabric,drops,cols,rows}
 }
 function laundry(){
  shirts??=[makeLaundry(0),makeLaundry(1)]
  for(let i=0;i<2;i++){
   const a=17.91+i*2.77,w=ramp(a+.48,a+1.4),hang=ramp(a+1.48,a+1.86)
   const {root,pos,fabric,drops,cols,rows}=shirts[i],fold=get('1f_basket_clothes_fold_'+(i+1)),rail='1f_laundry_towel_'+(i+1)
   const start=2.44+2.41*i
   if(t<start+.43||(!fold.visible&&t<a+.48))continue
   root.visible=true
   const at=wp(fold)
   hide(fold.name)
   const d=origin(rail);d.y=1.665
   if(t>=a+1.48){
    put(rail,origin(rail))
    for(const n of get(rail).children)if(!n.name.includes('clip'))hide(n.name)
    for(const side of ['l','r']){
     const n=rail+'_clip_'+side;put(n,origin(n).add(V(0,.042*(1-hang),0)),axisQ(0,0,(side==='l'?1:-1)*.28*(1-hang)),1,hang>.02)
    }
   }
   root.position.copy(at).lerp(d,hang)
   const weight=1-ramp(start+.43,start+1.86)
   root.scale.setScalar(1-.29*weight)
   root.rotation.x=.23*s(P*weight)
   const flutter=.018*hang*s((t-a)*2.36+i)
   for(let v=0;v<=rows;v++)for(let u=0;u<=cols;u++){
    const f=v/rows,j=2*u/cols-1,a=Math.abs(j),sleeve=1-ramp(.265,.29,f)
    const half=.123+.069*sleeve*ramp(0,.15,f)+.024*(1-ramp(0,.15,f))
    const y=-f*.385-.017*a*a*sleeve-.017*(1-ramp(.08,.3,a))*(1-ramp(0,.12,f))+.003*c(j*P*3)*f
    const x=j*half+.003*s(f*7+i)
    const z=.009*c(j*11+f*1.3)+.004*c(j*20+f*2)+flutter*f*f
    // 同一層布由籃中對摺的形態伸展到桿上。
    const angle=2*P*f
    pos.setXYZ(v*(cols+1)+u,mix(j*.088,x,w),mix(.047*c(angle)+.006*c(j*7+f*2),y,w),mix(.108*s(angle)+.008*j*j,z,w))
   }
   pos.needsUpdate=true;fabric.geometry.computeVertexNormals()
   const wet=1-.44*ramp(a+1.8,a+5.3)
   fabric.material.color.setScalar(1-wet*.25);fabric.material.roughness=.89-wet*.38
   for(const [j,d] of drops.entries()){
    const fresh=t<a, z=fresh?t-start-.65-j*.22:t-a-1.33-j*.34,q=z%1
    d.visible=z>0&&z<(fresh?.77:2.65)&&q<(fresh?.29:.4)
    if(d.visible){d.position.set((j-1)*(fresh?.059:.098),(fresh?-.046:-.388)-4.905*q*q,flutter);d.scale.y=1.55+q*1.45}
   }
  }
 }
 function reset(){
  if(deposit){deposit.g.visible=false;for(const x of deposit.items)x.m.visible=false}
  if(shirts)for(const s of shirts)s.root.visible=false
 }
 function tick(id){
  if(id==='drink')beverage()
  if(id==='dry')laundry()
 }
 return {tick,reset}
})()

// INT-11 木台道具。所有幾何只建一次，回放時從絕對秒數重建每個物件的姿態。
let picnicCards, picnicMeal
const picnicSlices=[]
function picnicGroup(name,parent=scene){
 const group=new T.Group();group.name=name;parent.add(group);return group
}
function picnicPart(parent,geo,mat,x=0,y=0,z=0){
 const m=new T.Mesh(geo,mat.isMaterial?mat:new T.MeshStandardMaterial({color:mat,roughness:.81}))
 m.position.set(x,y,z);parent.add(m);return m
}
function picnicPrint(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return new T.MeshStandardMaterial({map,roughness:.91,alphaTest:.48})
}
function picnicWeave(){
 const g=picnicGroup('picnic-meal')
 const mat=picnicPrint(1024,512,(ctx,w,h)=>{
  ctx.fillStyle='#fff1c9';ctx.fillRect(0,0,w,h)
  ctx.fillStyle='rgba(185,42,45,.40)'
  for(let i=0;i<w;i+=42){ctx.fillRect(i,0,21,h);ctx.fillRect(0,i,w,21)}
  ctx.lineJoin='round'
  for(const [inset,color,width] of [[5,'#bd4540',10],[14,'#fff4d2',7],[19,'#7a3524',1.5],[26,'#c36f53',2]]){
   ctx.lineWidth=width;ctx.strokeStyle=color;ctx.strokeRect(inset,inset,w-2*inset,h-2*inset)
  }
 })
 const sheet=picnicPart(g,new T.PlaneGeometry(2.10,.98),mat,18.4,.608,8.555)
 sheet.name='picnic-mat';sheet.rotation.x=-P/2;mat.side=T.DoubleSide
 const basket=picnicGroup('picnic-basket',g)
 basket.position.set(18.68,.608,8.878);basket.rotation.y=-.29
 const wicker=picnicPrint(512,128,(ctx,w,h)=>{
  ctx.fillStyle='#8d4e29';ctx.fillRect(0,0,w,h)
  for(let j=0;j<8;j++)for(let i=-1;i<16;i++){
   const x=i*32+(j%2)*16,y=j*16
   ctx.fillStyle=['#e9b26a','#d69954','#e0a45b'][(i+3*j+3)%3]
   ctx.fillRect(x,y,31,13);ctx.fillStyle='#f3c480';ctx.fillRect(x,y,30,3)
  }
 })
 function bowl(rt,rb,y,height,m){
  const v=picnicPart(basket,new T.CylinderGeometry(rt,rb,height,20),m,0,y,0)
  v.scale.z=.68;return v
 }
 bowl(.158,.138,.074,.148,wicker)
 bowl(.162,.161,.145,.014,0x874a26)
 bowl(.157,.158,.154,.007,0xe5ad65)
 bowl(.14,.139,.009,.016,0x96572d)
 const cloth=picnicPart(basket,new T.SphereGeometry(1,14,7),0xffecce,0,.153,0)
 cloth.scale.set(.151,.029,.101)
 const handle=[]
 for(let k=0;k<=14;k++)handle.push(V(.154*c(k*P/14),.136+.176*s(k*P/14),0))
 for(const z of [-.004,.004]){
  picnicPart(basket,new T.TubeGeometry(new T.CatmullRomCurve3(handle),18,.006,6,false),z<0?0xa96131:0xd4984f,0,0,z)
 }
 for(const d of [-1,1]){
  const loaf=picnicPart(basket,new T.SphereGeometry(1,12,7),0xd88c3c,d*.076,.193,-.02)
  loaf.scale.set(.038,.087,.038);loaf.rotation.z=-.64*d
  for(const a of [-.2,.21,.59]){
   const slit=picnicPart(loaf,new T.SphereGeometry(1,7,4),0xffcd80,0,a,Math.sqrt(1-a*a)*.965)
   slit.scale.set(.53,.073,.083);slit.rotation.z=.14
  }
 }
 for(const [x,col] of [[-.062,0xdf4232],[.011,0xf7a72c],[.078,0xc34429]]){
  picnicPart(basket,new T.SphereGeometry(.038,10,7),col,x,.178,.047)
  const leaf=picnicPart(basket,new T.SphereGeometry(1,7,5),0x648747,x+.012,.214,.048)
  leaf.scale.set(.021,.006,.012);leaf.rotation.z=.35
 }
 return g
}

// 與原片相同的圓弧果皮截面。第一口削去瓜尖，第二口留下有齒痕的薄層。
function picnicContour(i,k,bite){
 const H=i?.207:.212,R=H-.034,W=i?.131:.150,x=W*(k-32)/32
 const y=H-Math.sqrt(R*R-x*x)-.0015
 const line=H-Math.abs(x)*Math.sqrt(R*R-W*W)/W
 const first=Math.min(line,H-.067+.037*(x/.052)**2+.002*c(260*x))
 const remain=y+.004+.005*(1+c(106*x+.45))+.0015*c(264*x)
 return [x,y,Math.max(y+.0006,bite===1?first:Math.min(first,remain))]
}
function picnicEdge(i,obj){
 let x=0,y=-1
 for(let k=32;k<=64;k++){
  const [xx,,yy]=picnicContour(i,k,1)
  if(yy>y){x=xx;y=yy}
 }
 const size=obj.getWorldScale(V())
 return {near:V(x,y,-.038).multiply(size),far:V(x,y,.038).multiply(size)}
}
function picnicCut(parent,i,bite){
 const group=picnicGroup('picnic-bite-'+(i+1)+'-'+bite,parent)
 group.quaternion.copy(axisQ(0,i?-.239:.079,0))
 const verts=[],colors=[],idx=[]
 const cuts=[0xf25c50,0xff8270,0xfe504a,0xff9d80].map(c=>new T.Color(c))
 for(let k=0;k<=64;k++){
  const [x,y,top]=picnicContour(i,k,bite)
  for(const [h,z,col] of [[y,.038,0],[top,.038,2],[top,-.038,2],[y,-.038,0],[top,.038,1],[top,-.038,3]]){
   verts.push(x,h,z);colors.push(...cuts[col].toArray())
  }
  if(!k)continue
  const j=k*6
  for(const [a,b] of [[0,1],[2,3],[4,5],[3,0]])idx.push(j-6+a,j+a,j+b,j-6+a,j+b,j-6+b)
 }
 idx.push(0,1,2,0,2,3,384,386,385,384,387,386)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 geo.setIndex(idx);geo.computeVertexNormals()
 picnicPart(group,geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.56,side:T.DoubleSide})).name='picnic-pulp-'+(i+1)+'-'+bite
 if(bite===1)for(const side of [-1,1])for(const k of [13,20,26,36,44,51]){
  const [x,y,top]=picnicContour(i,k,1)
  const seed=picnicPart(group,new T.SphereGeometry(1,6,4),0x3d211a,x,mix(y,top,k%2?.42:.63),side*.038)
  seed.scale.set(.0045,.0078,.002);seed.rotation.z=x*4
 }
 group.visible=false
 return group
}
function picnicBite(i){
 const obj=get('1f_watermelon_slice_'+(i+1))
 if(!picnicSlices[i]){
  const old=obj.children.filter(n=>n.isMesh&&/西瓜紅肉|墨/.test(n.material.name)).map(n=>[n,n.visible])
  const cuts=[1,2].map(b=>picnicCut(obj,i,b))
  picnicSlices[i]={obj,old,cuts}
 }
 const {old,cuts}=picnicSlices[i]
 const u=t-.23*i,bite=Number(u>=3.62)+Number(u>=6.07)
 if(bite){
  for(const [m]of old)m.visible=false
  cuts[bite-1].visible=true
 }
 obj.userData.picnicBites=bite
 obj.updateMatrixWorld(true)
}

// 手牌背紋與花色使用本機繪製的平面材質，兩面獨立、正面翻上後落在木台。
function picnicCardInk(rank,suit){
 return picnicPrint(256,360,(ctx,w,h)=>{
  ctx.fillStyle='#fff9e9';ctx.beginPath();ctx.roundRect(1,1,w-2,h-2,16);ctx.fill()
  ctx.strokeStyle='#916e52';ctx.lineWidth=3;ctx.stroke()
  if(!rank){
   ctx.fillStyle='#204565';ctx.fillRect(12,12,w-24,h-24)
   ctx.strokeStyle='#f4cf89';ctx.lineWidth=4;ctx.strokeRect(18,18,w-36,h-36)
   ctx.save();ctx.beginPath();ctx.rect(24,24,w-48,h-48);ctx.clip()
   ctx.strokeStyle='#69a2ac';ctx.lineWidth=2
   for(let y=0;y<410;y+=24)for(let x=(y/24%2)*24;x<310;x+=48){
    for(const r of [8,16,24]){ctx.beginPath();ctx.arc(x,y,r,P,2*P);ctx.stroke()}
   }
   ctx.restore();ctx.translate(w/2,h/2);ctx.rotate(P/4)
   ctx.fillStyle='#f8e4ac';ctx.fillRect(-34,-34,68,68);ctx.fillStyle='#d55845';ctx.fillRect(-22,-22,44,44)
   return
  }
  ctx.fillStyle='♥♦'.includes(suit)?'#c53338':'#172f45'
  ctx.textAlign='center';ctx.textBaseline='middle'
  for(let i=0;i<2;i++){
   ctx.font='bold 54px Georgia, serif';ctx.fillText(rank,34,39)
   ctx.font='46px serif';ctx.fillText(suit,34,84)
   ctx.translate(w,h);ctx.rotate(P)
  }
  const dots={
   A:[[0,0]],2:[[0,-1],[0,1]],3:[[0,-1],[0,0],[0,1]],
   4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]]
  }
  ctx.font=(rank==='A'?153:74)+'px serif'
  for(const [x,y]of dots[rank])ctx.fillText(suit,w/2+x*51,h/2+y*100)
 })
}
function picnicDeal(){
 const group=picnicGroup('picnic-cards'),back=picnicCardInk()
 const geo=new T.PlaneGeometry(.078,.11)
 const piles=[['A♥','4♣','3♠','5♦','2♥'],['5♠','2♦','A♣','4♥','3♦']].map((hand,i)=>hand.map((code,j)=>{
  const g=picnicGroup('picnic-card-'+(i+1)+'-'+(j+1),group)
  g.userData.face=code
  picnicPart(g,geo,picnicCardInk(...code),0,0,.00036)
  picnicPart(g,geo,back,0,0,-.00036).rotation.y=P
  return g
 }))
 const stack=picnicGroup('picnic-deck',group)
 stack.position.set(18.43,.606,8.173);stack.rotation.y=.18
 picnicPart(stack,new T.BoxGeometry(.076,.021,.107),0xe8d4b6,0,.0105,0)
 for(const h of [.006,.013,.019])picnicPart(stack,new T.BoxGeometry(.0762,.0009,.1072),0x9e8264,0,h,0)
 picnicPart(stack,geo,back,0,.0211,0).rotation.x=-P*.5
 return {group,piles}
}
function picnicTurn(i){
 const last=i?1:2,j=Math.min(last,Math.max(0,Math.floor((t-2*i)/4)))
 const q=t-2*i-4*j
 return {q,j,pick:ramp(-.15,.21,q)-ramp(.25,.57,q),reach:ramp(.31,1.09,q)-ramp(1.39,2.12,q)}
}
function picnicHand(a,l,turn){
 const {reach,pick}=turn,throwing=l.pref==='right'
 const sign=l.side,held=a.limbs.find(v=>v.pref==='left').side
 const fan=a.place(held*.102,.409,.255+.068*reach)
 const take=a.place(held*.046,.442,.264)
 const target=throwing?a.place(sign*.09,.371,.249).lerp(take,pick).lerp(a.place(sign*.081,.146,.536),reach):fan
 const dir=a.f.clone().addScaledVector(a.side,-sign*(throwing?.42+.64*pick:.36)).addScaledVector(Y,throwing?.32-.75*reach:.39).normalize()
 const hint=a.side.clone().multiplyScalar(sign*.72).addScaledVector(Y,-.94).addScaledVector(a.f,-.21)
 clothReach(a,1,l,target,dir,Y,throwing?.33+.2*reach:.42,hint)
}
function picnicPinch(a,hand){
 const get=part=>a.vrm.humanoid.getRawBoneNode(hand+part)
 const thumb=get('ThumbDistal'),tip=get('IndexIntermediate')||get('IndexProximal')
 if(thumb&&tip)return wp(tip).lerp(wp(thumb),.46)
 return wp(tip||get('MiddleProximal')||get('Hand'))
}
function picnicPlay(a,i){
 const {q,j,reach}=picnicTurn(i)
 const fan=picnicPinch(a,'left'),pinch=picnicPinch(a,'right')
 const held=a.limbs.find(l=>l.pref==='left').side
 const give=ramp(.11,.26,q),drop=ramp(1.09,1.38,q)
 const turn=axisQ(-.39-.22*reach,a.yaw+P,0)
 const hand=axisQ(-.36-1.11*reach,a.yaw+P+.16*held,.08*held)
 const carry=V(0,.037,0).applyQuaternion(hand).add(pinch)
 const pile=picnicCards.piles[i]
 for(let k=0;k<pile.length;k++){
  const g=pile[k],round=k*2+i
  const used=k<j||k===j&&drop>=1
  const active=k===j&&!used&&give>0
  const target=V(18.4+(i?.056:-.056),.607+.001*round,8.437+(i?1:-1)*.073+(k-1)*.058)
  const flat=axisQ(-P/2,a.yaw+P+.14*s(2.41*round+.5),0)
  g.userData.state=used?'played':active?(drop?'release':'playing'):'held'
  g.userData.role=a.i
  if(used){g.position.copy(target);g.quaternion.copy(flat);continue}
  const split=k-j-(pile.length-j-1)*.5
  const spread=-split*held*.29
  const facing=turn.clone().multiply(axisQ(0,0,spread))
  const grip=V(split*.007*held,.041,k*.0014).applyQuaternion(facing).add(fan)
  g.position.copy(grip);g.quaternion.copy(facing)
  if(active){
   g.position.lerp(carry,give).lerp(target,drop)
   g.position.y+=.022*s(P*drop)
   g.quaternion.slerp(hand,give).slerp(flat,drop)
  }
 }
}
function picnicReset(){
 if(picnicCards)picnicCards.group.visible=false
 if(picnicMeal)picnicMeal.visible=false
 for(const {old,cuts,obj} of picnicSlices){
  for(const [n,v]of old)n.visible=v
  for(const m of cuts)m.visible=false
  delete obj.userData.picnicBites
 }
}
function picnicTick(id,A,B){
 if(id==='cards'){
  picnicCards??=picnicDeal()
  const g=picnicCards.group;g.visible=true
  picnicPlay(A,0);picnicPlay(B,1)
  g.userData.played=picnicCards.piles.flat().filter(m=>m.userData.state==='played').length
  g.updateMatrixWorld(true)
 }else if(id==='meal'||id==='melon'){
  if(id==='meal'){
   picnicMeal??=picnicWeave()
   picnicMeal.visible=true;picnicMeal.updateMatrixWorld(true)
  }
  picnicBite(0);picnicBite(1)
 }
}

// INT-11　桶面、沖洗泡沫和入池階差。僅讀播放時間與此幀的角色和道具，無累計狀態。
let spaKit
const spaPlane=new T.Plane(V(0,1,0),-.523),spaSaved=new Map()
let spaClipping
function spaReset(){
 if(!spaKit)return
 spaKit.root.visible=false
 if(spaClipping!==undefined){R.localClippingEnabled=spaClipping;spaClipping=undefined}
 for(const [obj,values] of spaSaved)Object.assign(obj,values)
 spaSaved.clear()
}
function spaCreate(){
 const root=new T.Group();root.name='spa-effects';scene.add(root)
 const mat=(color,opacity=1)=>new T.MeshPhongMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,shininess:85,specular:0xe7ffff,side:T.DoubleSide})
 const add=(name,g,m)=>{
  const n=new T.Mesh(g,m);n.name='spa-'+name;n.visible=false;n.frustumCulled=false;root.add(n);return n
 }
 const water=mat(0x76d6e6,.74),foam=mat(0xf3ffff,.92),ring=mat(0xd6fcff,.84)
 const pale=mat(0xa2aaa0),stone=mat(0x657576)
 const geo=(count,indices)=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage))
  g.setIndex(indices);return g
 }
 const line=name=>{
  const idx=[]
  for(let i=0;i<9;i++)for(let j=0;j<7;j++){
   const a=i*7+j,b=i*7+(j+1)%7
   idx.push(a,b,a+7,b,b+7,a+7)
  }
  const n=add(name,geo(70,idx),water);n.renderOrder=4;return n
 }
 const disc=name=>{
  const idx=[]
  for(let i=0;i<64;i++)idx.push(0,1+i,2+i)
  return add(name,geo(66,idx),water)
 }
 const beads=(name,m)=>{
  const n=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),m,32)
  n.name='spa-'+name;n.frustumCulled=false;n.visible=false;n.renderOrder=6;root.add(n);return n
 }
 const ripple=name=>add(name,new T.TorusGeometry(1,.032,4,28),ring)
 const units=[0,1].map(i=>{
  const stairs=[],side=i?-1:1,x=i?3.479:.735
  // 每個岩席的三段水下踏面、池沿及入池時可扶的矮階。
  for(const [k,[offset,width,height]] of [[0,.34,i?.824:.752],[.215,.132,.598],[.397,.318,.437],[.715,.318,.353],[1.037,.326,.298]].entries()){
   const h=height-.275,base=add('step-'+i+'-'+k,new T.BoxGeometry(width,h,.632),stone)
   base.position.set(x+side*offset,height-h/2,10.27);stairs.push(base)
   const top=add('step-cap-'+i+'-'+k,new T.BoxGeometry(width+.004,.024,.638),pale)
   top.position.set(base.position.x,height-.012,10.27);stairs.push(top)
  }
  return {water:disc('bucket-surface-'+i),pour:line('pour-'+i),tap:line('tap-'+i),
    spill:line('spill-'+i),foam:beads('foam-'+i,foam),drops:beads('drops-'+i,ring),
    rings:[ripple('ripple-'+i+'-0'),ripple('ripple-'+i+'-1')],stairs}
 })
 const pool=get('1f_onsen_pool'),soft=pool.material.clone()
 soft.transparent=true;soft.opacity=.77;soft.depthWrite=false
 return {root,units,pool,soft}
}
function spaShowRing(n,p,size,aspect=1){
 n.visible=true;n.position.copy(p);n.scale.set(size,size*aspect,size)
 n.rotation.x=-P/2;n.renderOrder=5
}
function spaDot(n,j,p,r,vertical=1){
 n.visible=true
 n.setMatrixAt(j,new T.Matrix4().makeScale(r,r*vertical,r).setPosition(p))
 n.count=j+1;n.instanceMatrix.needsUpdate=true
}
// 曲線切線的法平面上做七角截面，使用原物件的實際世界座標接上水口。
function spaJet(n,a,b,width,bow=0){
 if(width<.00015)return
 const g=n.geometry,attr=g.attributes.position,d=b.clone().sub(a)
 n.visible=true
 for(let i=0;i<=9;i++){
  const u=i/9,f=.43*u+.57*u*u,p=a.clone().lerp(b,u)
  p.y=mix(a.y,b.y,f)+4*bow*u*(1-u)
  const axis=V(d.x,d.y*(.43+1.14*u)+4*bow*(1-2*u),d.z).normalize()
  const side=V(1,0,0).cross(axis).normalize(),right=axis.clone().cross(side)
  const r=width*(1-.31*u)*(1+.041*s(t*29-9*u))
  for(let j=0;j<7;j++){
   const q=p.clone().addScaledVector(right,c(j*2*P/7)*r).addScaledVector(side,s(j*2*P/7)*r)
   attr.setXYZ(i*7+j,q.x,q.y,q.z)
  }
 }
 attr.needsUpdate=true;g.computeVertexNormals()
}
// 將實際斜桶內緣的錐台與水準面相交，取得液面多邊形。開始倒水後不再回填。
function spaBucketSurface(n,o,amount,tilt){
 if(amount<=0)return
 const rows=[[],[]],poly=[],b=wp(o)
 const plane=Math.min(b.y+.029+.094*amount,b.y+.177*c(tilt)-.148*s(tilt)+.007)
 const add=(p,q)=>{
  if((p.y<plane)===(q.y<plane))return
  poly.push(p.clone().lerp(q,(plane-p.y)/(q.y-p.y)))
 }
 for(let j=0;j<28;j++){
  const a=2*P*j/28
  for(let h=0;h<=1;h++){
   const radius=h?.257:.206
   rows[h].push(V(c(a)*radius,h?.306:.036,s(a)*radius).applyMatrix4(o.matrixWorld))
  }
 }
 for(let j=0;j<28;j++){
  add(rows[0][j],rows[1][j])
  for(const row of rows)add(row[j],row[(j+1)%28])
 }
 if(poly.length<3)return
 const center=poly.reduce((p,q)=>p.add(q),V()).multiplyScalar(1/poly.length)
 const ang=p=>Math.atan2(p.z-center.z,p.x-center.x)
 poly.sort((a,b)=>ang(a)-ang(b))
 const g=n.geometry,pos=g.attributes.position
 pos.setXYZ(0,center.x,center.y+.001*s(10*t),center.z)
 for(let k=0;k<=poly.length;k++){
  const p=poly[k%poly.length]
  pos.setXYZ(k+1,p.x,p.y+.0015*s(3*ang(p)+8*t),p.z)
 }
 g.setDrawRange(0,3*poly.length);pos.needsUpdate=true;g.computeVertexNormals()
 n.visible=true;n.userData.level=plane-b.y
}
const spaHeadCache=new WeakMap()
function spaCrown(a){
 // 從可見頭髮或頭部網格取靠近頭頂中央的最高點，避免將髮飾當作受水面。
 if(!spaHeadCache.has(a)){
  const points=[]
  a.root.traverseVisible(n=>{
   if(!n.isSkinnedMesh)return
   const {index,groups,attributes:{position}}=n.geometry
   for(const g of groups.length?groups:[{start:0,count:index?.count??position.count,materialIndex:0}]){
    const name=[].concat(n.material)[g.materialIndex]?.name||n.name
    if(!/hair|face|髮|髪|頭/i.test(name)||/outline/i.test(name))continue
    for(let k=g.start;k<g.start+g.count;k+=13)points.push([n,index?index.getX(k):k])
   }
  })
  spaHeadCache.set(a,points)
 }
 const head=wp(a.head),v=V(),p=head.clone().addScaledVector(Y,.145).addScaledVector(a.f,.03)
 let best=-Infinity
 for(const [n,j] of spaHeadCache.get(a)){
  n.getVertexPosition(j,v);v.applyMatrix4(n.matrixWorld)
  const d=Math.hypot(v.x-head.x-.028*a.f.x,v.z-head.z-.028*a.f.z)
  if(d>.077||v.y>head.y+.251||v.y<head.y+.07)continue
  const score=v.y-.85*d
  if(score>best){p.copy(v);best=score}
 }
 return p
}
function bathShelf(k,i,dock){
 if(!k.rack){
  // 以一組可移動木托架補足水盆下緣到坐姿手掌的高度。僅在沐浴預覽出現。
  const group=k.rack=new T.Group()
  group.name='spa-湯桶木托架-'+i;spaKit.root.add(group)
  const wood=[0x9f6238,0xb47847,0x714029].map(color=>new T.MeshStandardMaterial({color,roughness:.71}))
  function timber(x,y,z,w,h,d,j){
   const o=new T.Mesh(new T.BoxGeometry(w,h,d),wood[j]);o.position.set(x,y,z)
   o.castShadow=o.receiveShadow=true;group.add(o)
  }
  for(let j=0;j<5;j++)timber(0,-.016,(j-2)*.072,.414,.032,.068,j%2)
  for(const x of [-.149,.149]){
   timber(x,-.053,0,.047,.042,.328,2)
   for(const z of [-.124,.124])timber(x,-.268,z,.043,.388,.043,0)
   timber(x,-.353,0,.025,.037,.226,2)
  }
  timber(0,-.15,0,.299,.048,.033,0)
 }
 k.rack.position.copy(dock);k.rack.visible=true
}
function spaBath(a,i,k){
 const st=a.bathing
 bathShelf(k,i,st.dock)
 const o=get(st.id);o.updateWorldMatrix(true,false)
 spaBucketSurface(k.water,o,st.amount,st.tilt)
 if(st.flow>0){
  const lip=V(0,.31,-.278).applyMatrix4(o.matrixWorld),head=spaCrown(a)
  const wall=V(0,.108,-.213).applyMatrix4(o.matrixWorld)
  spaJet(k.spill,wall,lip,.021*st.flow)
  spaJet(k.pour,lip,head,.024*Math.sqrt(st.flow),.011)
  for(let j=0;j<23;j++){
   const u=(4.3*t+j*.618)%1,q=j*2.4,r=.021+.143*u
   const p=head.clone().add(V(c(q)*r,.074*4*u*(1-u)-.191*u*u,s(q)*r))
   spaDot(k.drops,j,p,(.004+.004*(1-u))*st.flow,1+1.45*u)
  }
 }
 const scrub=st.scrub*ramp(17.48,18.18)
 if(scrub<=0)return
 const cloth=get(st.tag);cloth.updateWorldMatrix(true,false)
 const pos=cloth.geometry.attributes.position,pts=[]
 for(let j=0;j<pos.count;j++)if(pos.getY(j)>.012&&Math.abs(pos.getX(j))>.023)pts.push(j)
 for(let j=0;j<30&&pts.length;j++){
  const p=V().fromBufferAttribute(pos,pts[Math.floor(((.619*j+.12)%1)*pts.length)])
  const r=.009+.007*(.5+.5*s(5.8*t+2.12*j))
  p.y+=.004;p.applyMatrix4(cloth.matrixWorld)
  spaDot(k.foam,j,p,r*scrub,.88)
 }
}
// 岩席、矮階、足浴平台、池內座階。下池與上岸共享同一套承托及逐腳落點。
function spaPose(a,i){
 const side=i?-1:1,base=i?3.479:.735,seat=i?.824:.752
 const u=ramp(2.1+i*.12,4.55+i*.12)-ramp(8+i*.12,11+i*.12)
 const p=ramp(.025,.295,u),q=ramp(.316,.59,u),w=ramp(.597,.97,u)
 const offset=.193*p+.221*q+(i?.315:.361)*w
 const y=seat+(.598-seat)*p+(.437-.598)*q+(.353-.437)*w
 const x=base+side*offset,yaw=side*P/2
 const spa={u,side,base,yaw,y}
 act(a,{...pair(x,10.27,yaw,y,.292),spa,low:u,lean:.13+.09*s(P*u),nod:.15,turn:.12*s(t)})
}
function spaLeg(a,l,b){
 const delay=l.side===1?0:.151
 const first=ramp(.125+delay,.317+delay,b.u),second=ramp(.529+delay,.719+delay,b.u)
 const stride=.389+.324*first+.355*second
 const floor=.437-.084*first-.055*second
 const lift=.088*(s(P*first)+s(P*second))
 const p=V(b.base+b.side*stride,floor+lift+l.stepSole,10.27-l.side*b.side*.107)
 // 按匯入角色腿長縮短跨距，垂直高度仍對齊鞋底及踏面。
 const hip=wp(l.UpperLeg),reach=Math.sqrt(Math.max(0,(l.stepLength-.002)**2-(hip.y-p.y)**2-(hip.z-p.z)**2))
 if(Math.abs(p.x-hip.x)>reach)p.x=hip.x+Math.sign(p.x-hip.x)*reach
 ik(l.UpperLeg,l.LowerLeg,l.Foot,p,rot(V(l.side*.28,.8,.55),b.yaw))
 boneWorld(l.Foot,axisQ(0,b.yaw,0).multiply(l.footQ))
}
function spaSpring(a,i,k){
 for(const n of k.stairs)n.visible=true
 a.root.traverseVisible(n=>{
  if(!n.isMesh)return
  for(const m of [].concat(n.material)){
   if(spaSaved.has(m))continue
   spaSaved.set(m,{clippingPlanes:m.clippingPlanes,clipping:m.clipping,clipIntersection:m.clipIntersection})
   m.clippingPlanes=[...(m.clippingPlanes||[]),spaPlane];m.clipping=true;m.clipIntersection=false
  }
 })
 const water=.53
 let count=0
 const cut=(b,d,size,aspect)=>{
  const p=wp(b),q=wp(d)
  if(count>=2||(p.y-water)*(q.y-water)>0||Math.abs(q.y-p.y)<1e-6)return
  const hit=p.lerp(q,(water-p.y)/(q.y-p.y))
  hit.y=.533+.0015*s(t*3+i)
  spaShowRing(k.rings[count++],hit,size+.007*s(t*4+i),aspect)
 }
 cut(a.hip,a.chest,.138,1.23)
 for(const l of a.limbs){
  cut(l.Foot,l.LowerLeg,.074,1.04)
  cut(l.LowerLeg,l.UpperLeg,.095,1.1)
 }
}
function spaTick(id,A,B){
 if(!['bath','spring'].includes(id))return
 spaKit??=spaCreate()
 const {root,pool,soft,units}=spaKit
 root.visible=true;root.userData.clip=id
 for(const n of root.children)n.visible=false
 if(id==='spring'){
  spaClipping=R.localClippingEnabled;R.localClippingEnabled=true
  spaSaved.set(pool,{material:pool.material})
  pool.material=soft
 }
 const draw=id==='bath'?spaBath:spaSpring
 draw(A,0,units[0]);draw(B,1,units[1])
}

// INT-11 廚房。全數依目前播放秒數重建，沒有跨幀積分或隨機粒子。
function cookwareReset(){
 if(kitchenKit)kitchenKit.group.visible=false
}
// 鍋身半徑 159 mm，握桿沿鍋側，兩端以弧形耳座固定。座標以鍋底中央為原點。
const potEar={x:.201,y:.149,r:.00775}
function attachPotEars(handles){
 const {x,y,r}=potEar
 // 取鍋身的磚紅釉和蓋鈕底座的黃銅色，避免改寫共用材質。
 function swatch(id,name,base){
  let color=base
  get(id).traverse(o=>{if(o.material?.name===name)color=o.material.color})
  return color
 }
 const clay=swatch(cookPot,'clay',new T.Color(.318547,.059511,.036889))
 const brass=swatch(cookPot+'_lid','真鍮',new T.Color(.7454,.3763,.08228))
 const enamel=new T.MeshStandardMaterial({vertexColors:true,roughness:.43})
 const xyz=[],normals=[],colors=[],faces=[]
 function append(geometry,position,scale,rotation,tint){
  const m=new T.Matrix4().compose(position,rotation,scale)
  geometry.applyMatrix4(m)
  const {attributes:{position:pos,normal:n},index}=geometry
  const off=xyz.length/3
  for(let j=0;j<pos.count;j++){
   xyz.push(pos.getX(j),pos.getY(j),pos.getZ(j))
   const h=n.getY(j)
   normals.push(n.getX(j),h,n.getZ(j))
   const {r,g,b}=tint
   colors.push(r,g,b)
  }
  for(let j=0;j<(index?.count??pos.count);j++)faces.push(off+(index?index.getX(j):j))
  geometry.dispose()
 }
 const path=new T.CurvePath()
 const tip=V(.150,.136,.049),a=V(x,y,.030),b=V(x,y,-.030)
 path.add(new T.CubicBezierCurve3(tip,V(.172,.14,.0575),V(x,y,.054),a))
 path.add(new T.LineCurve3(a,b))
 path.add(new T.CubicBezierCurve3(b,V(x,y,-.054),V(.172,.14,-.0575),V(.150,.136,-.049)))
 append(new T.TubeGeometry(path,24,r,12,false),V(),V(1,1,1),Q(),clay)
 for(const sign of [-1,1]){
  const angle=sign*.314,normal=V(c(angle),0,s(angle)),base=normal.clone().multiplyScalar(.159)
  // 耳座上端與彎管相接，下端為圓頭鉚釘。
  const tab=new T.Shape()
  tab.moveTo(-.012,-.009);tab.lineTo(-.012,.01)
  tab.quadraticCurveTo(-.012,.017,0,.017);tab.quadraticCurveTo(.012,.017,.012,.01)
  tab.lineTo(.012,-.009);tab.quadraticCurveTo(.012,-.018,0,-.018)
  tab.quadraticCurveTo(-.012,-.018,-.012,-.009)
  const plate=new T.ExtrudeGeometry(tab,{depth:.0032,bevelThickness:.001,bevelSize:.001,bevelSegments:1,curveSegments:3})
  append(plate,base.clone().addScaledVector(normal,-.0028).setY(.127),V(.83,.87,1),axisQ(0,P/2-angle,0),clay.clone().multiplyScalar(.76))
  append(new T.SphereGeometry(1,10,6),base.clone().addScaledVector(normal,.0009).setY(.118),V(.0031,.004,.004),axisQ(0,-angle,0),brass)
 }
 const geo=new T.BufferGeometry()
 for(const [key,v]of [['position',xyz],['normal',normals],['color',colors]])geo.setAttribute(key,new T.Float32BufferAttribute(v,3))
 geo.setIndex(faces);geo.computeBoundingSphere()
 for(const sign of [-1,1]){
  const bar=new T.Mesh(geo,enamel)
  bar.name=sign>0?'左鍋耳・磚紅釉':'右鍋耳・磚紅釉'
  bar.rotation.y=sign>0?0:P;bar.castShadow=true;bar.receiveShadow=true;handles.add(bar)
 }
}
function cookwareBuild(){
 const make=(p,name)=>{const g=new T.Group();g.name=name;p.add(g);return g}
 const group=make(scene,'和風廚房・料理及刷洗'),handles=make(group,'雙耳握把')
 const mat=(color,roughness=.54,metalness=0,opacity=1)=>new T.MeshStandardMaterial({color,roughness,metalness,opacity,transparent:opacity<1,depthWrite:opacity===1})
 const ink=mat(0x265461),glaze=mat(0xfaf2d9,.24),gold=mat(0xc49055,.39,.61),walnut=mat(0x613420),cedar=mat(0xaf6934),steel=mat(0x98aeb5,.32,.65)
 const rubber=mat(0xb54c34,.8),rim=mat(0xffbf74),reinforced=mat(0x76382e),soap=mat(0xd9f3ed,.18,.01,.84)
 const flow=mat(0x72c7de,.13,.08,.64),glint=mat(0xe1f9ff,.11,.04,.78)
 const ball=new T.SphereGeometry(1,10,7)
 function mesh(p,g,m,x=0,y=0,z=0){
  const n=new T.Mesh(g,m);p.add(n);n.position.set(x,y,z);n.castShadow=!m.transparent;return n
 }
 function orb(p,m,x,y,z,a,b=a,d=a){
  const n=mesh(p,ball,m,x,y,z);n.scale.set(a,b,d);return n
 }
 function rod(p,m,x,y,z,r,h,b=r){return mesh(p,new T.CylinderGeometry(r,b,h,14),m,x,y,z)}
 function ring(p,m,y,r,w){
  const n=mesh(p,new T.TorusGeometry(r,w,6,32),m,0,y,0);n.rotation.x=P/2;return n
 }
 function shape(p,m,profile,segments=32){
  return mesh(p,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments),m)
 }
 attachPotEars(handles)
 function bowl(name,trim){
  const g=make(group,name)
  shape(g,glaze,[[0,.006],[.033,.006],[.035,0],[.042,0],[.043,.009],[.056,.013],[.073,.03],[.087,.059],[.092,.078],[.091,.081],[.086,.081],[.08,.061],[.066,.035],[.052,.023],[.035,.017],[0,.017]])
  ring(g,trim,.077,.09,.0025);ring(g,trim,.058,.086,.0017);ring(g,gold,.068,.0885,.001)
  ring(g,trim,.004,.042,.001)
  for(let i=0;i<12;i++){
   const a=i*P/6
   for(const d of [-1,1]){
    const leaf=orb(g,trim,.08*s(a+d*.044),.045,.08*c(a+d*.044),.003,.007,.0016)
    leaf.rotation.set(.46,a+d*.044,d*.64,'YXZ')
   }
  }
  return g
 }
 const dish=bowl('餐碗・青海波',ink),washBowl=bowl('清洗碗・朱葉',rubber)
 dish.position.set(12.05,1.588,2.794)
 const broth=rod(dish,mat(0x924221,.19),0,.029,0,.073,.018,.054)
 // 勺口朝局部 +Y，勺柄沿 +Z。內外兩層保留一圈捲邊。
 const ladle=make(group,'深湯勺・山毛櫸柄')
 const bright=mat(0xb2c2c7,.26,.27)
 const cup=shape(ladle,steel,[[0,0],[.016,.001],[.031,.005],[.043,.012],[.053,.022],[.059,.034],[.060,.044],[.0575,.044],[.056,.034],[.050,.024],[.041,.015],[.030,.009],[.015,.005],[0,.004]],36)
 cup.name='湯勺・凹面'
 ring(ladle,bright,.044,.059,.0024)
 const neck=new T.CubicBezierCurve3(V(0,.036,.056),V(0,.050,.083),V(0,.018,.104),V(0,.018,.177))
 mesh(ladle,new T.TubeGeometry(neck,12,.0072,10),bright)
 for(const [z,r,h,m]of [[.271,.007,.190,bright],[.437,.0155,.152,cedar],[.361,.016,.012,gold],[.513,.0158,.009,walnut]]){
  const n=rod(ladle,m,0,.018,z,r,h);n.rotation.x=P/2
 }
 for(const z of [.392,.484])orb(ladle,gold,0,.033,z,.003)
 const scoop=rod(ladle,broth.material,0,.028,0,.054,.018,.042)
 scoop.name='勺內湯汁'
 const saucer=make(group,'夾菜小碟')
 saucer.position.set(11.923,1.588,3.002)
 shape(saucer,glaze,[[0,0],[.05,0],[.076,.014],[.077,.018],[.071,.018],[.046,.007],[0,.007]])
 ring(saucer,ink,.017,.074,.0017)
 const sticks=[0,1].map(i=>{
  const baton=make(group,'塗箸・'+(i+1))
  rod(baton,cedar,0,.086,0,.0047,.172,.0021)
  rod(baton,rubber,0,.235,0,.0053,.126,.0047)
  for(const y of [.179,.271,.281])ring(baton,gold,y,.0049,.0009)
  return baton
 })
 const pieces=make(group,'筑前煮・盛菜'),flavors=[mat(0xe9782c),mat(0xffd688),mat(0x90512c),mat(0x628544)]
 const morsels=Array.from({length:16},(_,j)=>{
  const m=flavors[j%4]
  const bit=mesh(pieces,j%4===0?new T.CylinderGeometry(.015,.017,.014,6):new T.DodecahedronGeometry(.018),m)
  if(j%4===3)bit.scale.set(1.5,.52,.58)
  bit.rotation.set(.35*c(4*j),j*1.1,.46*s(2*j));return bit
 })
 const sponge=make(group,'海綿・菜瓜布')
 function pad(y,h,m){
  const g=new T.BoxGeometry(.079,h,.057,6,2,6),a=g.attributes.position
  for(let i=0;i<a.count;i++){
   const x=a.getX(i),z=a.getZ(i),dx=Math.max(0,Math.abs(x)-.027),dz=Math.max(0,Math.abs(z)-.016)
   const k=Math.max(0,1-.0125/Math.max(.0125,Math.hypot(dx,dz)))
   a.setXYZ(i,x-Math.sign(x)*dx*k,a.getY(i),z-Math.sign(z)*dz*k)
  }
  g.computeVertexNormals();mesh(sponge,g,m,0,y,0)
 }
 pad(.004,.008,mat(0x236c54));pad(.019,.023,mat(0xf4c243))
 const pore=mat(0xd29229)
 for(let i=0;i<13;i++)orb(sponge,pore,.03*s(7*i),.0304,.021*c(5*i),.0017,.0006,.0013)
 const stain=make(washBowl,'醬汁痕跡'),foam=make(washBowl,'細泡沫')
 for(let i=0;i<11;i++)orb(stain,broth.material,.029*c(i*2.4),.0183,.028*s(i*2.4),.007,.002,.006)
 for(let i=0;i<30;i++){
  const r=.011+.04*((i*7%19)/19)
  orb(foam,soap,r*s(i*2.4),.026+.009*(i%4)/4,r*c(i*2.4),.004+.005*(i%5)/5)
 }
 const suds=make(group,'鍋內刷洗泡沫')
 for(let i=0;i<54;i++)orb(suds,i%4?soap:glint,0,0,0,.001)
 const stream=make(group,'水龍頭・流束及飛濺')
 const jets=[rod(stream,flow,0,0,0,.0088,1,.0068),rod(stream,glint,.004,0,.005,.0018,1,.0012)]
 const drops=Array.from({length:18},(_,i)=>orb(stream,i%2?flow:glint,0,0,0,.0021,.0033,.0021))
 const rings=[0,1].map(()=>ring(stream,glint,0,.023,.001))
 const sauce=rod(group,broth.material,0,0,0,.012,1,.009)
 sauce.name='出鍋湯汁'
 const mitts=['left','right'].map(side=>{
  const oven=make(group,side==='left'?'左隔熱手套':'右隔熱手套')
  const palm=orb(oven,rubber,0,0,0,1)
  const cuff=rod(oven,reinforced,0,0,0,.038,1,.045),trim=rod(oven,rim,0,0,0,.046,.008)
  const fingers=['Thumb','Index','Middle','Ring','Little'].map(name=>{
   const segs=[0,1,2].map(j=>orb(oven,j===2?reinforced:rubber,0,0,0,1))
   return {name,segs}
  })
  return {oven,palm,cuff,trim,fingers,side}
 })
 return {group,handles,sticks,dish,broth,pieces,saucer,ladle,scoop,suds,morsels,sponge,washBowl,stain,foam,stream,jets,drops,rings,sauce,mitts}
}

// 刷鍋與刷碗共用同一塊海綿。路徑由時間決定，可任意往回拖曳。
function potScrub(p,H){
 const take=pulse(15.6,16.05,19.34,19.70)
 const travel=pulse(16.08,16.97,18.57,19.30)
 const rub=pulse(16.92,17.03,18.46,18.61)
 const wall=pulse(17.68,18.00,18.43,18.63)
 const a=(t-17)*9.1,b=(t-17.94)*15
 const home=V(11.225,H+.002,.87)
 const center=p.clone().add(V(.019+.043*c(a),.0182,.004+.031*s(a)))
 const angle=-.135+.32*s(b)
 const side=p.clone().add(V(.141*c(angle),.082+.022*c(b),.141*s(angle)))
 center.lerp(side,wall)
 center.y+=.022*s(P*wall)
 const blend=sm((travel-.27)/.49)
 const pos=keyV(home,center,blend)
 pos.y=mix(home.y,center.y,travel)+.268*s(P*travel)
 // 轉到內壁時，深綠刷面朝外，手指留在鍋內一側。
 const q=axisQ(0,mix(.30*s(a)*rub,-angle,wall),P*.5*wall)
 const at=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(pos)
 return {take,travel,rub,wall,pos,q,at,goal:at(0,.052,.002)}
}
function brushHand(a,l,k){
 const w=k.take
 const joint=l.MiddleProximal||l.Hand
 const dest=wp(joint).lerp(k.goal,w).addScaledVector(Y,.103*s(P*w))
 const aim=wp(joint).sub(wp(l.Hand)).normalize().lerp(V(-.15,-.96,-.26).applyQuaternion(k.q),w).normalize()
 cookwareReach(l,dest,aim)
 const across=V(1,0,0).applyQuaternion(k.q)
 clothReach(a,1,l,dest,aim,across,.29+.21*w,V(.66,-.67,.54).lerp(V(.20,.9,-.86),sm((k.travel-.12)/.54)))
 function curl(n,next,goal){
  const m=a.bone('right'+n),d=a.bone('right'+next)
  if(!m||!d)return
  const q=m.quaternion.clone();point(m,d,goal);m.quaternion.copy(q.slerp(m.quaternion,w))
 }
 for(const [i,name]of ['Index','Middle','Ring','Little'].entries()){
  const x=(i-1.5)*.015
  curl(name+'Proximal',name+'Intermediate',k.at(x,.033,-.026))
  curl(name+'Intermediate',name+'Distal',k.at(x,.016,-.030))
 }
 curl('ThumbMetacarpal','ThumbProximal',k.at(-.037,.028,.016))
 curl('ThumbProximal','ThumbDistal',k.at(-.039,.018,.014))
}
function potBubbles(k){
 const {p}=k.frame
 const suds=pulse(16.94,17.67,18.79,19.52)
 k.suds.visible=suds>0
 if(!k.suds.visible)return
 k.suds.position.copy(p)
 const spin=(t-17)*1.9
 for(const [i,n]of k.suds.children.entries()){
  const wall=i>=38
  const phase=i*2.399+.15*s(spin+i)
  const radius=.022+.088*((i*13)%37)/37
  const a=-.22+.54*s(i*5.12)
  if(wall)n.position.set(.139*c(a),.041+.067*((i*11)%17)/17,.139*s(a))
  else n.position.set(radius*c(phase),.023,radius*s(phase))
  const amount=wall?pulse(17.82+i%6*.049,18.28,18.72,19.27):pulse(16.89+i%8*.033,17.42,18.85,19.52)
  const r=(.004+.008*(i%7)/6)*amount*(1+.14*c(spin*3+i))
  n.scale.set(r,r*(wall?1:.65),r)
 }
}
// 左手穩住餐碗，右手沿內壁刷洗。
function cookwareSink(){
 const H=.60+cookHeight()-.074
 const grip=pulse(21.4,22.14,26.48,26.98),lift=pulse(22.19,22.97,25.82,26.46)
 const scour=pulse(22.86,23.12,24.36,24.62),flush=pulse(24.51,24.86,25.51,25.81)
 const bowl=keyV(t<23?V(10.91,H+.002,.708):cleanSpot(cleanIndex,H),V(11.03,H+.019,.675),lift)
 bowl.y+=.077*s(P*lift)
 bowl.lerp(V(11.064,H+.044,.605),flush)
 const travel=pulse(22.23,22.98,24.45,25.34),arc=(t-23)*7.3
 const sponge=keyV(V(11.225,H+.002,.87),bowl.clone().add(V(.016*s(arc)*scour,.019+.003*scour,.012*c(arc)*scour)),travel)
 sponge.y+=.134*s(P*travel)
 // 從靠身一側拿起，提碗後再轉向水槽。手指和碗沿一起轉。
 const yaw=2.46*(1-lift)*ramp(24,25)+.29*flush
 const rim=(x,y,z)=>bowl.clone().add(V(x,y,z).applyAxisAngle(Y,yaw))
 return {bowl,sponge,scour,grip,lift,flush,yaw,rim,angle:.16*s(arc)*scour}
}
function cookwareReach(l,dest,aim){
  const mid=l.MiddleProximal||l.Hand
  if(mid===l.Hand)return
  // 短臂角色讓手掌沿前臂方向延伸，不拉長骨頭。
  const shoulder=wp(l.UpperArm),elbow=wp(l.LowerArm),wrist=wp(l.Hand)
  const armLen=shoulder.distanceTo(elbow)+elbow.distanceTo(wrist)-.002
  const handLen=Math.max(.001,wrist.distanceTo(wp(mid)))
  const dir=dest.clone().sub(shoulder),len=Math.max(.001,dir.length());dir.normalize()
  const need=T.MathUtils.clamp((len*len+handLen*handLen-armLen*armLen)/(2*len*handLen),-1,1),along=aim.dot(dir)
  if(need>along)aim.addScaledVector(dir,-along).setLength(Math.sqrt(Math.max(0,1-need*need))).addScaledVector(dir,need).normalize()
}
function cookwareWashHands(a,l){
 const k=cookwareSink(),left=l.pref==='left'
 const g=left?k.rim(-.103,.074,.008):k.sponge.clone().add(V(0,.049,.001))
 const incoming=left?V(mix(-.39,.56,k.lift),-.36,-.75):V(-.28,-.39,-.88)
 const joint=l.MiddleProximal||l.Hand,rest=wp(joint)
 const w=k.grip
 if(w<=0)return
 // 提腕跨過鍋耳及水槽邊緣，再壓住海綿。
 const dest=rest.lerp(g,w).addScaledVector(Y,.172*s(P*w))
 const aim=wp(joint).sub(wp(l.Hand)).normalize().lerp(incoming,w).normalize()
 cookwareReach(l,dest,aim)
 clothReach(a,1,l,dest,aim,left?V(.15,1,0):V(1,.03,0),.2+(left?.57:.35)*w,V(l.side*-.64,-.67,.46))
 function curl(name,part,next,target){
  const m=a.bone(l.pref+name+part),n=a.bone(l.pref+name+next)
  if(!m||!n)return
  const q=m.quaternion.clone();point(m,n,target);m.quaternion.copy(q.slerp(m.quaternion,w))
 }
 for(const [i,name]of ['Index','Middle','Ring','Little'].entries()){
  const h=(i-1.5)*.014
  curl(name,'Proximal','Intermediate',left?k.rim(-.092,.084,h):k.sponge.clone().add(V(h,.029,-.026)))
  curl(name,'Intermediate','Distal',left?k.rim(-.073,.075,h):k.sponge.clone().add(V(h,.013,-.026)))
 }
 const target=left?k.rim(-.092,.049,.026):k.sponge.clone().add(V(-.029,.021,.022))
 curl('Thumb','Metacarpal','Proximal',target);curl('Thumb','Proximal','Distal',target)
}
function cookwareGlove(a,m){
 const bone=x=>a.bone(m.side+x),wrist=wp(bone('Hand')),elbow=wp(bone('LowerArm'))
 const end=bone('MiddleProximal')?wp(bone('MiddleProximal')):wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(),.063)
 const f=end.clone().sub(wrist).normalize()
 const width=bone('IndexProximal')&&bone('LittleProximal')?wp(bone('IndexProximal')).sub(wp(bone('LittleProximal'))):a.side.clone().multiplyScalar(.058)
 const normal=width.clone().cross(f).normalize()
 const span=T.MathUtils.clamp(width.length(),.044,.068)
 const hand=T.MathUtils.clamp(end.distanceTo(wrist),.047,.087)
 m.palm.position.copy(wrist).lerp(end,.5)
 m.palm.scale.set(span*.5+.022,hand*.5+.024,.029)
 m.palm.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(f.clone().cross(normal).normalize(),f,normal))
 const cuff=wrist.clone().sub(elbow).normalize()
 m.cuff.quaternion.setFromUnitVectors(Y,cuff)
 m.cuff.scale.y=.064;m.cuff.position.copy(wrist).addScaledVector(cuff,-.024)
 m.trim.quaternion.copy(m.cuff.quaternion);m.trim.position.copy(wrist).addScaledVector(cuff,-.052)
 for(const {name,segs}of m.fingers){
  const thumb=name==='Thumb'
  const joints=(thumb?['Metacarpal','Proximal','Distal']:['Proximal','Intermediate','Distal']).map(key=>bone(name+key))
  const r=thumb?.015:name==='Little'?.011:.0128
  const p=joints.map(j=>j?wp(j):null)
  if(thumb&&!p[0])p[0]=wrist
  p.push(p[1]&&p[2]?p[2].clone().addScaledVector(p[2].clone().sub(p[1]).normalize(),.017):null)
  for(let j=0;j<3;j++){
   const n=segs[j],a=p[j],b=p[j+1]
   n.visible=!!(a&&b)
   if(!n.visible)continue
   n.position.copy(a).lerp(b,.5);n.scale.set(r,b.distanceTo(a)*.5+.009,r)
   n.quaternion.setFromUnitVectors(Y,b.clone().sub(a).normalize())
  }
 }
}
function holdLadle(b,k,ladleBase,q,reach){
 const {ladle}=k
 ladle.position.copy(ladleBase);ladle.quaternion.copy(q)
 const local=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(ladleBase)
 const center=local(0,.018,.46),l=b.limbs.find(it=>it.pref==='right')
 const goal=local(.003,.044,.46)
 if(reach>0){
  const mid=l.MiddleProximal||l.Hand
  const dest=wp(mid).lerp(goal,reach).addScaledVector(Y,.095*s(reach*P))
  const aim=wp(mid).sub(wp(l.Hand)).normalize().lerp(V(.08,-.12,.986),reach).normalize()
  cookwareReach(l,dest,aim)
  clothReach(b,1,l,dest,aim,V(-.28,.96,.09),.2+.7*reach,V(-.66,-.67,-.54))
  function bend(key,next,target){
   const u=b.bone('right'+key),v=b.bone('right'+next)
   if(!u||!v)return
   const prev=u.quaternion.clone();point(u,v,target);u.quaternion.copy(prev.slerp(u.quaternion,reach))
  }
  for(const [j,name] of ['Index','Middle','Ring','Little'].entries()){
   const z=.46+(j-1.5)*.015
   bend(name+'Proximal',name+'Intermediate',local(-.022,.023,z))
   bend(name+'Intermediate',name+'Distal',local(-.010,.001,z))
  }
  bend('ThumbMetacarpal','ThumbProximal',local(.019,.025,.445))
  bend('ThumbProximal','ThumbDistal',local(.015,.007,.445))
  b.vrm.humanoid.update();b.root.updateMatrixWorld(true)
 }
 return {center,goal,local}
}
function cookwareTick(A){
 const k=kitchenKit,{H,rinse,p}=k.frame
 const {sponge,washBowl,stain,foam,stream,jets,drops,rings}=k
 const sink=cookwareSink()
 washBowl.position.copy(sink.bowl);washBowl.rotation.y=sink.yaw
 const {scrub}=k.frame
 sponge.position.copy(scrub.take>0?scrub.pos:sink.sponge)
 if(scrub.take>0)sponge.quaternion.copy(scrub.q)
 else sponge.rotation.set(0,sink.angle,0)
 potBubbles(k)
 const soil=1-ramp(23,24.39),bubbles=pulse(22.98,23.76,24.54,25.53)
 stain.visible=soil>0;stain.scale.set(soil,1,soil)
 foam.visible=bubbles>0;foam.scale.set(bubbles,1,bubbles)
 for(const m of k.mitts)cookwareGlove(A,m)
 const flow=rinse+sink.flush
 const away=sm((Math.hypot(11.064-p.x,.57-p.z)-.135)/.038)
 const src=V(11.064,H+.287,.57),hit=V(11.064,t<21?mix(p.y+.025,H-.153,away):sink.bowl.y+.026,.57)
 stream.visible=flow>.001
 for(const [i,jet]of jets.entries()){
  jet.position.set(src.x+i*.004,(hit.y+src.y)*.5,src.z+i*.005)
  jet.scale.set(flow,src.y-hit.y,flow)
 }
 for(const [i,drop]of drops.entries()){
  const f=(i*.382+t*3.67)%1,a=i*2.4,r=.007+.034*f
  drop.position.copy(hit).addScaledVector(V(r*s(a),.033*4*f*(1-f),r*c(a)),flow)
  drop.visible=f<.91
 }
 for(const [i,ring]of rings.entries()){
  const f=(i*.5+t*3.21)%1;ring.position.copy(hit);ring.scale.setScalar((.23+1.12*f)*flow)
 }
 // 指根世界座標對握持姿勢的偏差。僅為可達性，不能代表逐頂點的表面碰撞。
 const error=(actor,side,g)=>{
  const mid=actor.vrm.humanoid.getRawBoneNode(side+'MiddleProximal')
  return mid?Math.round(10000*wp(mid).distanceTo(g))/10:null
 }
 const reachErrorMm={}
 if(sink.grip===1){
  reachErrorMm.bowl=error(A,'left',sink.rim(-.103,.074,.008))
  reachErrorMm.sponge=error(A,'right',sink.sponge.clone().add(V(0,.049,.001)))
 }
 if(t>=4.35&&t<=10.07||t>=11.46&&t<=21.08){
  for(const l of A.limbs){
   if(l.pref==='right'&&scrub.take>0){
    if(scrub.take===1)reachErrorMm.scrubber=error(A,l.pref,scrub.goal)
   }else reachErrorMm[l.pref]=error(A,l.pref,l.potEarGoal)
  }
 }
 k.group.userData={ bowl:sink.bowl.toArray(),sponge:sponge.position.toArray(),potScrub:scrub.rub,potWall:scrub.wall,scour:sink.scour,water:flow,
 source:src.toArray(),impact:hit.toArray(),reachErrorMm}
 k.group.updateWorldMatrix(true,true)
}

// 中島三張椅的編號對應實際模型。值為當餐預約的席位，分菜者也算一位。
const isKitchen=id=>['cook','serve','cleanup'].includes(id)
const stoolX=j=>origin('1f_bar_stool_'+(j+1)).x
const diningY=1.588
let cleanIndex=0
function mealPlan(){
 const seats=[0,1,2].filter(i=>$('place'+i).checked),n=seats.length
 const order=[...seats.slice(1).reverse(),seats[0]]
 const service=n*3.86+.52,walk=service+.39,eat=walk+6.85
 return {n,seats,order,service,walk,eat,end:eat+7.49,washed:10.62+n*9.62}
}
function diningActors(){
 const main=swap?1:0
 return now.id==='serve'?[main,1-main,2].slice(0,mealPlan().n).filter(i=>!!bedActor(i)):[main]
}
function labelSeats(){
 const {n,seats}=mealPlan(),roles=swap?'BAC':'ABC'
 for(const i of [0,1,2]){
  const j=seats.indexOf(i)
  $('p'+i).textContent=j<0?'空位':roles[j]+(j?'':' 分菜')
 }
 $('portions').textContent=n+' 人 · '+n+' 碗'+(n===1?'　含自己':'　含分菜者')
}
function setMenu(){
 const m=mealPlan(),id=now.id
 if(id==='serve')now.len=+m.end.toFixed(2)
 if(id==='cleanup')now.len=+m.washed.toFixed(2)
 $('slider').max=now.len
 for(const b of document.querySelectorAll('[data-kitchen]'))b.setAttribute('aria-current',b.dataset.kitchen===id?'step':'false')
 labelSeats()
 const cues=id==='cook'?[[.75,'開蓋'],[3.62,'看鍋'],[5.3,'端鍋'],[7.65,'放穩']]:
 id==='serve'?[[1.18,'從鍋裡舀'],...m.order.map((j,i)=>[2.65+3.86*i,'盛給 '+(j+1)+' 號席']),[m.walk+.05,'繞到座位'],[m.eat-.63,'坐下'],[m.eat+1.57,'一起吃']]:
 [[2,'端空鍋'],[6.6,'刷鍋底'],[7.53,'刷鍋壁'],[8.78,'沖鍋'],...m.seats.map((j,i)=>[13.0+i*9.62,'收 '+(j+1)+' 號碗']),[16.65,'刷碗'],[18.1,'沖碗']]
 $('kCue').replaceChildren()
 for(const [time,name] of cues){
  const btn=document.createElement('button');btn.textContent=name;btn.dataset.step=time.toFixed(2)
  btn.onclick=()=>{frame();seek(time);play(true)}
  $('kCue').append(btn)
 }
}
function bindKitchen(){
 for(const b of document.querySelectorAll('[data-kitchen]'))b.onclick=()=>select(shows.find(row=>row.id===b.dataset.kitchen),true)
 for(const j of [0,1,2])$('place'+j).onchange=e=>{
  if(!mealPlan().n){e.target.checked=true;$('kStatus').textContent='至少保留分菜者的座位';return}
  const resume=playing;play(false);t=0
  if(now.id==='serve')selectBeds(false)
  setMenu();samplePaths();updateRouteBar();frame();render();play(resume)
 }
}
function inKitchenTime(u,fn){
 const previous=t
 try{t=u;return fn()}finally{t=previous}
}
function tableware(k){
 if(!k.settings){
  k.settings=[0,1,2].map(i=>{
   const copy=(src,name)=>{const obj=src.clone();obj.name=name+'・'+(i+1);k.group.add(obj);return obj}
   const bowl=copy(k.dish,'中島餐碗'),bits=copy(k.pieces,'餐碗配料')
   const marks=k.stain.clone();bowl.add(marks)
   return {bowl,broth:bowl.children[k.dish.children.indexOf(k.broth)],marks,bits,sticks:k.sticks.map((v,j)=>copy(v,'塗箸'+(j+1)))}
  })
 }
 for(const n of k.group.children)n.visible=false
 k.handles.visible=k.group.visible=true
}
function tablePos(j){return V(stoolX(j),diningY,2.928)}
function cleanSpot(i,H){return V(10.563,H+.002+.044*i,.714)}
function returnPos(i){return V(stoolX(i),diningY,2.745)}
function kitchenShow(id,A,B){
 const m=mealPlan()
 if(!capturing){
  const active=diningActors()
  for(const a of [A,B,bedGuest])if(a){
   a.root.visible=active.includes(a.i)
   if(!a.root.visible)a.rig.show(false)
  }
  const k=kitchenKit??=makeKitchenKit()
  tableware(k)
  k.group.userData={};k.frame=null
  for(const tag of ['1f_fruit_bowl',...[1,2,3,4,5,6].map(i=>'1f_mandarin_'+i)])hide(tag)
 }
 if(id==='serve')return serveMeal(A,B,m)
 if(id==='cleanup')return clearKitchen(A,m)
 kitchenScene(A)
 if(capturing)return
 const k=kitchenKit
 for(const g of k.mitts){g.oven.visible=true;cookwareGlove(A,g)}
 k.group.userData={stage:id,heat:cookHeight(),n:m.n,filled:0}
 $('kStatus').textContent=(t<3.31?'揭蓋查看燉菜':t<4.49?'握好鍋耳':t<7.58?'端到中島':'輕放鍋子')+'　爐面 '+Math.round(cookHeight()*100)+' cm'
}
function plateAt(k,j,amount,dirty=false){
 const d=k.settings[j],{bowl,broth,bits,marks}=d
 bowl.visible=true;bowl.position.copy(tablePos(j));bowl.rotation.set(0,0,0)
 if(d.foam)d.foam.visible=false
 marks.visible=dirty;marks.scale.set(1,1,1)
 broth.visible=amount>.001;broth.scale.set(.76+.24*amount,.1+amount,.76+.24*amount);broth.position.y=.022+.018*amount
 bits.visible=amount>.001
 for(const [i,n]of bits.children.entries()){
  n.position.copy(bowl.position).add(V(.048*s(2.4*i),.046+.012*amount+.023*(i%3)/2,.041*c(2.4*i)))
  n.visible=i<Math.ceil(16*amount)
  n.scale.set(i%4===3?1.5:.99,i%4===3?.52:1,i%4===3?.58:1).multiplyScalar(.72+.28*amount)
 }
 return d
}
// 先提過鍋沿再移向席位。柄朝向站在中島內側的分菜者，勺口獨立翻轉。
function serviceState(m){
 const i=Math.max(0,Math.min(m.n-1,Math.floor((t-.26)/3.86))),u=t-.26-i*3.86
 const target=m.order[i],x=stoolX(target)
 const dip=ramp(.59,.93,u)-ramp(1.08,1.43,u),slide=ramp(1.39,2.29,u)-ramp(2.81,3.84,u)
 const tip=ramp(2.21,2.48,u)-ramp(2.62,2.89,u)
 const take=ramp(.82,1.11,u),pour=ramp(2.21,2.62,u)
 const lift=pulse(.39,.84,m.service-.25,m.service+.06),reach=pulse(.01,.37,m.service+.08,m.service+.41)
 const rest=V(11.68,1.59,2.733)
 const ladle=rest.clone().lerp(V(mix(12.05,x+.057,slide),1.842-(.096+.057*i/m.n)*dip-.044*slide+.046*s(slide*P),2.48+.45*slide),lift)
 ladle.y+=.133*s(lift*P)
 const q=axisQ(-lift*(.056+(.172+.204*i/m.n)*dip+.063*slide),P+.11*(1-lift)+.993*lift*(1-slide),-1.32*tip)
 const pos=mix(11.94,x+.17,slide)
 const hostX=mix(11.93,pos,lift)
 return {i,u,target,x,dip,slide,tip,take,pour,lift,reach,ladle,q,hostX}
}
function servingPose(m,o){
 const {walk,eat,seats}=m,at=stoolX(seats[0])
 const f=t-walk,side=at>=12.8?1:-1,edge=side>0?13.478:10.59,turn=side*P/2
 if(f<0)return {x:o.hostX,z:2.014,yaw:0,walk:.34*s(P*o.slide),stride:Math.abs(o.hostX-12.18)*P/.34,lean:.084+.255*o.slide+.074*(1-o.lift),nod:.25-.14*o.slide}
 const stop=at+.392*side
 const k=path([[0,11.93,2.014,0],[.44,11.93,1.975,turn],[1.83,edge,1.928,turn],[2.25,edge,2.18,0],[3.76,edge,3.789,0],[4.11,edge,4.028,-turn],[4.88,stop,4.047,-turn],[5.13,stop,3.982,-turn*2],[5.76,stop,3.477,-turn*2],[6.18,at+.222*side,3.401,-turn*2],[6.79,at,3.57,-turn*2]],f)
 k.sit=ramp(5.74,6.78,f);k.seat=1.337;k.lean=.21*(ramp(5.42,5.76,f)-ramp(6.02,6.68,f));k.nod=.112
 return k
}
function ladleMeal(a,k,o,m){
 const {ladle,q,reach,i,take,pour,tip,target,u}=o
 const {scoop,sauce,pieces}=k
 k.ladle.visible=true
 const {local,center,goal}=holdLadle(a,k,ladle,q,reach)
 const lip=local(.059,.044,0),landing=tablePos(target).add(V(0,.068,0))
 const flow=ramp(2.20,2.34,u)-ramp(2.51,2.64,u)
 const fill=take*(1-pour)
 scoop.visible=fill>.001;scoop.scale.set(.5+.5*fill,fill,.5+.5*fill);scoop.position.y=.014+.014*fill
 sauce.visible=flow>.001;sauce.position.copy(lip).lerp(landing,.5)
 sauce.scale.set(flow,lip.distanceTo(landing),flow);sauce.quaternion.setFromUnitVectors(Y,lip.clone().sub(landing).normalize())
 pieces.visible=take>0&&pour<1
 for(const [j,n]of pieces.children.entries()){
  const step=ramp(2.19+.009*j,2.48+.009*j,u)
  const edge=local(.059,.05,.018*c(2.4*j))
  const radius=.01+.03*((j*7)%16)/16
  n.position.copy(local(radius*s(j*2.4),.014+.022*take+.009*(j%3),radius*c(j*2.4))).lerp(edge,sm(step/.4)).lerp(landing.clone().add(V(.042*s(2.4*j),0,.043*c(2.4*j))),sm((step-.4)/.6))
  n.scale.set(j%4===3?1.5:1,j%4===3?.52:1,j%4===3?.58:1).multiplyScalar(take)
  n.visible=step<1
 }
 const food=get(cookPot+'_chikuzenni'),removed=(i+take)/m.n
 food.visible=removed<1;food.scale.y=cache.get(food).scale.y*(1-.86*removed);food.position.y=.014*removed;food.updateMatrixWorld(true)
 const mid=a.vrm.humanoid.getRawBoneNode('rightMiddleProximal')
 return {ladleHeld:reach===1,ladleGrip:center.toArray(),ladleFill:fill,ladleTip:tip,cup:ladle.toArray(),remaining:1-removed,focusX:ladle.x,reachErrorMm:reach===1&&mid?{ladle:wp(mid).distanceTo(goal)*1000}:{}}
}
// 筷尖對準該位角色的嘴，取菜、入口和咀嚼略為錯開。
function mealBeat(m,index){
 const v=t-m.eat-index*.16
 const grasp=ramp(.02,.46,v)-ramp(5.58,6.03,v)
 const hold=ramp(.48,.97,v)-ramp(5.02,5.56,v)
 let bite=0,open=0,portion=0,at=0
 for(let j=0;j<2;j++){
  const u=v-j*2.135
  const eat=ramp(1.04,1.79,u)-ramp(2.04,2.78,u)
  bite+=eat;open+=ramp(1.56,1.75,u)-ramp(1.93,2.09,u)
  portion+=.5*ramp(1.13,1.96,u)
  if(eat>0)at=j
 }
 return {grasp,hold,bite,open,portion,at,v}
}
function dine(a,d,idx,j,b){
 const {grasp,hold,bite,open,portion,at,v}=b
 let sticksMm=null
 const lip=a.headPos.clone().add(V(0,.0045,.085*a.headY*a.sign).applyQuaternion(a.head.getWorldQuaternion(Q())))
 const x=stoolX(j),side=-a.limbs.find(l=>l.pref==='right').side
 const rest=V(x+.146*side,1.594,2.851)
 const pick=V(x+.015*side,1.668,2.976)
 const target=lip.clone().add(V(0,-.006,-.009))
 const tip=rest.lerp(pick,hold).lerp(target,bite)
 tip.y+=.116*s(P*hold)+.074*s(P*bite)
 const axis=V(0,0,1).lerp(V(.51*side,.43,.77),hold).lerp(V(.82*side,-.32,-.49),bite).normalize()
 const spread=axis.clone().cross(Y).normalize()
 for(const [k,n]of d.sticks.entries()){
  n.visible=true;n.position.copy(tip).addScaledVector(spread,(k-.5)*(.016-.007*hold+.005*bite))
  n.quaternion.setFromUnitVectors(Y,axis.clone().addScaledVector(spread,(k-.5)*.041*hold).normalize())
 }
 if(grasp>0){
  const arm=a.limbs.find(l=>l.pref==='right'),pin=tip.clone().addScaledVector(axis,.232-.036*hold)
  const aim=V(-.42*side,-.24,-.8).lerp(V(-.88*side,.02,.16),bite).normalize()
  const up=V(.33*side,.95,-.2)
  const goal=wp(arm.MiddleProximal||arm.Hand).lerp(pin,grasp).addScaledVector(Y,.09*s(P*grasp))
  cookwareReach(arm,goal,aim)
  clothReach(a,1,arm,goal,aim,up,.75,V(side*.8,-.94,.34))
  a.vrm.humanoid.update();a.root.updateMatrixWorld(true)
  const raw=a.vrm.humanoid.getRawBoneNode('rightMiddleProximal')
  if(grasp===1&&raw)sticksMm=wp(raw).distanceTo(pin)*1000
 }
 if(bite>0&&v<2.06+2.135*at){
  const food=d.bits.children[at?4:8]
  food.visible=true;d.bits.visible=true;food.position.copy(tip)
  food.scale.setScalar(.96*(1-ramp(1.78,1.99,v-2.135*at)))
 }
 a.vrm.expressionManager?.setValue('aa',open*.5)
 a.wasEating=!!open;a.vrm.expressionManager?.update()
 return {actor:a.i,seat:j+1,served:1-portion,sticksMm,grasp,bite,open,lip:lip.toArray(),tip:tip.toArray()}
}
function serveMeal(A,B,m){
 const k=kitchenKit,o=serviceState(m),host=servingPose(m,o)
 if(!capturing){
  inKitchenTime(8.16,()=>kitchenScene(A,true))
  follow=$('kFollow').checked?V(mix(12.05,host.x,.25),1.524,2.666+.52*ramp(m.walk,m.eat)):null
 }
 const entries=[],actors=[A,B,bedGuest]
 for(const [idx,j] of m.seats.entries()){
  const a=actors[idx],x=stoolX(j),b=mealBeat(m,idx)
  const n=m.order.indexOf(j),fill=ramp(.26+3.86*n+2.33,.26+3.86*n+2.63)
  const d=capturing?null:plateAt(k,j,fill*(1-b.portion),b.portion>.98)
  const seated=idx>0||t>=m.eat-.01
  const push=ramp(6.13,6.82,b.v),reset=ramp(5.83,6.1,b.v)-ramp(6.53,7.14,b.v)
  if(!capturing)d.bowl.position.lerp(returnPos(j),push)
  if(a){
   const watch=1-ramp(m.service,m.service+.42)
   const glance=T.MathUtils.clamp(Math.atan2(x-o.ladle.x,3.55-o.ladle.z),-.58,.58)*watch*(1-.8*fill)
   const eager=.5+.5*s(2.28*t+idx)
   const sitIn=idx?1:ramp(m.eat-.87,m.eat-.02)
   const seat=idx?pair(x,3.523,P,1.337):{...host}
   seat.z-=.047*(idx?0:sitIn)+reset*.074
   const lean=.157+.019*watch+.014*eager+.141*b.hold-.15*b.bite+.222*b.grasp*(1-b.hold)+.321*reset
   act(a,{...seat,lean:mix(seat.lean||0,lean,sitIn),turn:glance,nod:mix(seat.nod||0,.23+.078*watch+.031*eager-.132*b.bite,sitIn),
    hands:(sign,r,l)=>{const near=x-.166*sign
     const palm=V(near,1.634,3.083)
     if(l.pref==='left'&&reset>0){
      palm.lerp(V(x-.037,1.654,3.019-.183*Math.min(.46,push)),reset)
      return [palm,sitIn]
     }
     return [palm,sitIn*(l.pref==='right'?.82:.93)]}})
  }
  if(capturing)continue
  let status=null
  if(a&&seated)status=dine(a,d,idx,j,b)
  else for(const [idx,n]of d.sticks.entries()){
   n.visible=true;n.position.set(x+.146+.016*(idx-.5),1.594,2.851);n.rotation.set(P/2,0,0)
  }
  entries.push({...status,actor:a?.i??null,seat:j+1,seated,fill,portion:b.portion})
 }
 if(capturing)return
 const h=ladleMeal(A,k,o,m)
 for(const a of actors)if(a?.root.visible)a.rig.show($('bones'+a.i).checked)
 const stage=t<m.service?'分菜':t<m.walk?'放回湯勺':t<m.eat-1.15?'繞到座位':t<m.eat?'分菜者入座':t<m.eat+5.61?'一起用餐':'用餐結束，推回空碗'
 k.group.userData={...h,stage,n:m.n,order:m.order,entries,active:o.target+1,plated:entries.filter(e=>e.fill===1).length}
 $('kStatus').textContent=!bedGuest&&m.n===3?'正在準備第三位角色…':stage==='分菜'?'第 '+(o.i+1)+' 碗 · '+(o.u<1.24?'舀起燉菜':o.u<2.2?'移向餐碗':o.u<2.9?'盛入 '+(o.target+1)+' 號碗':'收勺'):stage
}
function clearKitchen(A,m){
 const first=t<10.62,index=first?0:Math.min(m.n-1,Math.floor((t-10.62)/9.62)),u=t-10.62-index*9.62
 cleanIndex=index
 const mark=first?10.7+t:Math.min(27,22.14+Math.max(0,u-4.52)),washing=!first&&u>=4.52
 const k=kitchenKit,H=.60+cookHeight()-.074
 const j=m.seats[index],x=stoolX(j)
 // 每件待洗餐具從自己的席位移到水槽，再留在各自的瀝水位。
 inKitchenTime(mark,()=>{
  kitchenScene(A,!first&&!washing)
  if(capturing)return
  k.sponge.visible=true
  k.washBowl.visible=false
  for(const g of k.mitts)g.oven.visible=first&&mark<21.3
  cookwareTick(A)
 })
 let picked=null
 if(!first&&!washing){
  const from=index?10.995:11.645
  const k0=path([[0,from,1.069,P],[.38,from+.09,1.30,1.45*P],[1.37,x,1.84,2*P],[1.67,x,2.073,2*P],[2.53,x,2.073,2*P],[2.97,x-.053,1.81,1.52*P],[3.96,11.107,1.375,1.25*P],[4.52,10.995,1.069,P]],u)
  const take=ramp(1.49,1.91,u),lift=ramp(1.91,2.5,u),place=ramp(4.05,4.52,u)
  const reach=take-lift
  const mid=V(k0.x,1.653,k0.z).addScaledVector(dir(k0.yaw),.337)
  picked=returnPos(j).lerp(mid,lift).lerp(V(10.91,H+.002,.708),place)
  picked.y+=.042*s(P*lift)+.032*s(P*place)
  act(A,{...k0,nod:.19+.18*reach,lean:.06+.615*reach+.18*place,hands:(sg,r,l)=>{
   const pos=picked.clone().addScaledVector(dir(k0.yaw+P/2),sg*(.094-.052*reach)).addScaledVector(dir(k0.yaw),-.016-.090*reach).addScaledVector(Y,.066)
   if(l.pref==='left')pos.lerp(picked.clone().add(V(-.103,.074,.008)),place)
   else pos.lerp(V(11.225,H+.051,.871),place)
   return [pos,take]
  }})
  if(!capturing){
   follow=$('kFollow').checked?V(k0.x,1.5,k0.z).lerp(picked,.46):null
   k.group.userData.reachErrorMm={}
   for(const l of A.limbs)if(take>0){
    const hand=l.MiddleProximal||l.Hand
    const front=dir(k0.yaw),out=dir(k0.yaw+P/2).multiplyScalar(l.side)
    const goal=picked.clone().addScaledVector(out,.094-.052*reach).addScaledVector(front,-.016-.090*reach).addScaledVector(Y,.066)
    const left=l.pref==='left'
    if(left)goal.lerp(picked.clone().add(V(-.103,.074,.008)),place)
    else goal.lerp(V(11.225,H+.051,.871),place)
    const dest=wp(hand).lerp(goal,take)
    const aim=front.clone().multiplyScalar(.62+reach).addScaledVector(Y,-.23).addScaledVector(out,-.63).normalize()
    cookwareReach(l,dest,aim)
    clothReach(A,1,l,dest,aim,Y,.68,out.addScaledVector(Y,-.82).addScaledVector(front,-.48))
    if(take===1)k.group.userData.reachErrorMm['collect'+l.pref]=wp(hand).distanceTo(goal)*1000
   }
   A.vrm.humanoid.update();A.root.updateMatrixWorld(true);A.rig.show($('bones'+A.i).checked)
  }
 }
 if(capturing)return
 const completed=first?0:index+Number(u>=8.84)
 for(const [i,a]of m.seats.entries()){
  if(i===index&&washing){
   // 同一只餐碗從餐桌到水槽，保留藍釉碗沿，疊上刷洗的泡沫。
   const d=plateAt(k,a,0,k.stain.visible)
   d.marks.scale.copy(k.stain.scale)
   d.bowl.position.copy(k.washBowl.position);d.bowl.quaternion.copy(k.washBowl.quaternion)
   k.washBowl.visible=false
   if(!d.foam){d.foam=k.foam.clone();d.bowl.add(d.foam)}
   d.foam.visible=k.foam.visible;d.foam.scale.copy(k.foam.scale)
   continue
  }
  const d=plateAt(k,a,0,first||i>=index)
  if(!first&&i<index)d.bowl.position.copy(cleanSpot(i,H))
  else d.bowl.position.copy(i===index&&picked?picked:returnPos(a))
 }
 const stage=first?mark<15.9?'端空鍋到水槽':mark<17.82?'刷洗鍋底':mark<18.68?'沿鍋壁刷洗':mark<19.68?'沖淨空鍋':'放鍋瀝水':u<2.48?'收起餐碗':u<5.33?'送到水槽':u<7.01?'刷洗餐碗':u<8.29?'沖淨餐碗':'放碗瀝水'
 Object.assign(k.group.userData,{stage,n:m.n,completed,active:first?null:j+1})
 $('kStatus').textContent=stage+(first?'':' · '+(index+1)+' / '+m.n+' 碗')
}

// INT-12。逐幀重算可見皮膚、衣物、鞋髮及配件的世界頂點。
let contactSerial=0
const contactWorld=new WeakMap(), contactTrees=new WeakMap(),contactEdits=[]
function contactReset(){

 for(let j=contactEdits.length-1;j>=0;j--)contactEdits[j]()
 contactEdits.length=0
}
function drawn(n){
 return [].concat(n.material).some(m=>m?.visible&&m.opacity!==0&&!m.isOutline&&!/outline/i.test(m.name))
}
function skinWorld(n){
 let w=contactWorld.get(n),g=n.geometry
 if(!w||w.g!==g){
  const {index,attributes:{position}}=g,ids=new Set(),limit=index?.count??position.count
  for(const group of (Array.isArray(n.material)&&g.groups.length?g.groups:[{start:0,count:limit,materialIndex:0}])){
   const m=[].concat(n.material)[group.materialIndex]
   if(!m?.visible||m.isOutline||/outline/i.test(m.name)||!m.opacity)continue
   for(let j=Math.max(g.drawRange.start,group.start);j<Math.min(limit,g.drawRange.start+g.drawRange.count,group.start+group.count);j++)ids.add(index?index.getX(j):j)
  }
  w={g,ids:Uint32Array.from(ids),xyz:new Float64Array(3*position.count),lo:[],hi:[]}
  contactWorld.set(n,w)
 }
 if(w.frame===contactSerial)return w
 w.frame=contactSerial
 const {lo,hi,xyz,ids}=w,p=V(),{skinIndex:ix,skinWeight:weights,position:pos}=g.attributes
 const activeMorph=n.morphTargetInfluences?.some(v=>v!==0)
 const fast=n.isSkinnedMesh&&!window.ctNative
 if(fast){
   const pre=new T.Matrix4().multiplyMatrices(n.matrixWorld,n.bindMatrixInverse)
   const bones=w.transforms??=[]
   for(let k=0;k<n.skeleton.bones.length;k++){
    const b=bones[k]??=new T.Matrix4()
    b.multiplyMatrices(pre,n.skeleton.bones[k].matrixWorld).multiply(n.skeleton.boneInverses[k]).multiply(n.bindMatrix)
   }
 }
 for(let j=0;j<3;j++){lo[j]=Infinity;hi[j]=-Infinity}
 for(let k=0;k<ids.length;k++){
  const i=ids[k]
  if(fast){
   if(activeMorph)T.Mesh.prototype.getVertexPosition.call(n,i,p)
   else p.fromBufferAttribute(pos,i)
   let x=0,y=0,z=0
   for(let h=0;h<4;h++){
    const f=weights.getComponent(i,h);if(!f)continue
    const m=w.transforms[ix.getComponent(i,h)].elements
    x+=f*(m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12])
    y+=f*(m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13])
    z+=f*(m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14])
   }
   xyz[3*i]=x;xyz[3*i+1]=y;xyz[3*i+2]=z
  }else n.getVertexPosition(i,p).applyMatrix4(n.matrixWorld).toArray(xyz,3*i)
  for(let j=0;j<3;j++){const x=xyz[3*i+j];if(x<lo[j])lo[j]=x;if(x>hi[j])hi[j]=x}
 }
 return w
}
function ctTree(tris){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
 for(const tri of tris)for(const p of tri)for(let j=0;j<3;j++){if(p[j]<lo[j])lo[j]=p[j];if(p[j]>hi[j])hi[j]=p[j]}
 if(tris.length<=10)return {lo,hi,tris}
 const r=hi.map((x,j)=>x-lo[j]),k=r.indexOf(Math.max(...r))
 const mean=p=>p[0][k]+p[1][k]+p[2][k]
 tris.sort((a,b)=>mean(a)-mean(b))
 const m=tris.length>>1
 return {lo,hi,axis:k,l:ctTree(tris.slice(0,m)),r:ctTree(tris.slice(m))}
}
function ctTarget(n,name){
 const g=n.geometry,{attributes:{position},index}=g
 let data=contactTrees.get(g)
 const limit=Math.min(index?.count??position.count,g.drawRange.start+g.drawRange.count),version=[position.version,index?.version,g.drawRange.start,limit,...(n.morphTargetInfluences||[])].join(',')
 if(!data||data.version!==version||data.position!==position){
  const pts=[],tris=[],p=V()
  const v=k=>{const j=index?index.getX(k):k;return pts[j]??(pts[j]=n.getVertexPosition(j,p).toArray())}
  for(let i=g.drawRange.start;i+2<limit;i+=3)tris.push([v(i),v(i+1),v(i+2)])
  if(!tris.length)return
  const tree=ctTree(tris),bounds=new T.Box3(V(...tree.lo),V(...tree.hi))
  data={version,position,tree,bounds};contactTrees.set(g,data)
 }
 const box=data.bounds.clone().applyMatrix4(n.matrixWorld)
 if(!Number.isFinite(box.min.x)||Math.abs(n.matrixWorld.determinant())<1e-12)return
 const me=n.matrixWorld.clone().invert().elements
 const minScaleSq=1/(me[0]**2+me[1]**2+me[2]**2+me[4]**2+me[5]**2+me[6]**2+me[8]**2+me[9]**2+me[10]**2)
 return {n,name,tree:data.tree,minScaleSq,m:n.matrixWorld,im:n.matrixWorld.clone().invert(),lo:box.min.toArray(),hi:box.max.toArray()}
}
// 三個獨立軸向雙向射線。合併共邊重複命中，避免將開口薄面誤算為封閉體積。
function ctRay(tree,p,k,u,v,hits){
 if(p[u]<tree.lo[u]||p[u]>tree.hi[u]||p[v]<tree.lo[v]||p[v]>tree.hi[v])return
 if(!tree.tris){ctRay(tree.l,p,k,u,v,hits);ctRay(tree.r,p,k,u,v,hits);return}
 for(const [a,b,c]of tree.tris){
  const x=b[u]-a[u],y=b[v]-a[v],z=c[u]-a[u],w=c[v]-a[v],d=x*w-y*z
  if(Math.abs(d)<1e-15)continue
  const px=p[u]-a[u],py=p[v]-a[v],s=(px*w-py*z)/d,t=(x*py-y*px)/d
  if(s>=-1e-9&&t>=-1e-9&&s+t<=1.000000001)hits.push(a[k]+s*(b[k]-a[k])+t*(c[k]-a[k]))
 }
}
// 每個候選點在目標真實三角面上求最近點。世界尺度直接納入距離，不以包圍盒深度替代。
const ctTri=new T.Triangle(),ctNearP=V(),ctBoxP=V()
function ctNearest(tree,p,a,closest,o){
 let lower=0
 for(let j=0;j<3;j++){
  const d=Math.max(0,tree.lo[j]-a[j],a[j]-tree.hi[j])
  lower+=d*d
 }
 if(lower*o.minScaleSq>closest.d2)return
 if(!tree.tris){
  const d=tree.axis,first=a[d]<(tree.lo[d]+tree.hi[d])*.5
  ctNearest(first?tree.l:tree.r,p,a,closest,o);ctNearest(first?tree.r:tree.l,p,a,closest,o);return
 }
 for(const [v,b,c]of tree.tris){
  ctTri.a.fromArray(v).applyMatrix4(o.m)
  ctTri.b.fromArray(b).applyMatrix4(o.m)
  ctTri.c.fromArray(c).applyMatrix4(o.m)
  ctTri.closestPointToPoint(p,ctNearP)
  const d=ctNearP.distanceToSquared(p)
  if(d<closest.d2){closest.d2=d;closest.e.subVectors(ctNearP,p)}
 }
}

function ctInside(o,p){
 let count=0;const hits=[],exits=[]
 for(let k=0;k<3;k++){
  hits.length=0;ctRay(o.tree,p,k,(k+1)%3,(k+2)%3,hits)
  if(hits.length>1){
   hits.sort((a,b)=>a-b)
   let prev=-Infinity,lo=-Infinity,hi=Infinity,l=0,r=0
   for(const t of hits){
    if(t-prev<1e-7)continue
    prev=t
    if(t<p[k]){l++;lo=t}else{r++;hi=Math.min(hi,t)}
   }
   if((l&1)&&(r&1)){
    count++
    for(const t of [lo,hi]){const v=V();v.setComponent(k,t-p[k]);exits.push(v.applyMatrix3(new T.Matrix3().setFromMatrix4(o.m)))}
   }
  }
  if(count===0&&k===1)return
 }
 if(count<2)return
 exits.sort((a,b)=>a.lengthSq()-b.lengthSq())
 return exits
}
const contactExtra={study:[]}
function ctObjects(id){
 const objs=[],done=new Set()
 for(const tag of [...studyProps,'2f_study_pad']){
  get(tag)?.traverseVisible(n=>{
   if(!n.isMesh||!drawn(n)||done.has(n))return
   done.add(n)
   const o=ctTarget(n,tag)
   if(o)objs.push(o)
  })
 }
 return ctStitch(objs)
}
function ctBodies(actors){
 const rows=[]
 for(const [j,a]of actors.entries())if(a.root.visible)a.body.traverseVisible(n=>{
  if(n.isMesh&&drawn(n)){
   const w=skinWorld(n)
   if(w.ids.length)rows.push({n,w,role:j,mat:[].concat(n.material)[0].name})
  }
 })
 return rows
}
function ctSolid(rows,objs,repair){
 const found=new Map(),v=V(),p=[],changes=[]
 for(const row of rows){
  const {n,w,role,mat}=row,{xyz,lo,hi,ids}=w
  for(const o of objs){
   const a=o.lo,b=o.hi,r=o.tree
   if(lo[0]>b[0]||lo[1]>b[1]||lo[2]>b[2]||hi[0]<a[0]||hi[1]<a[1]||hi[2]<a[2])continue
   for(let j=0;j<ids.length;j++){
    const i=ids[j],k=3*i,x=xyz[k],y=xyz[k+1],z=xyz[k+2]
    if(x<a[0]||y<a[1]||z<a[2]||x>b[0]||y>b[1]||z>b[2])continue
    v.set(x,y,z).applyMatrix4(o.im).toArray(p)
    if(p[0]<=r.lo[0]||p[1]<=r.lo[1]||p[2]<=r.lo[2]||p[0]>=r.hi[0]||p[1]>=r.hi[1]||p[2]>=r.hi[2])continue
    const exits=ctInside(o,p);if(!exits)continue
    const closest={d2:exits[0].lengthSq()*1.0001,e:exits[0].clone()}
    ctNearest(r,ctBoxP.set(x,y,z),p,closest,o)
    const depth=Math.sqrt(closest.d2)
    exits.unshift(closest.e)
    if(depth<1e-6)continue
    const key=role+' '+o.name
    let rec=found.get(key)
    if(!rec){rec={name:key,hits:0,over:0,depth:0};found.set(key,rec)}
    rec.hits++
    if(depth>.001)rec.over++
    if(depth>rec.depth)Object.assign(rec,{depth,mat,i,at:[x,y,z].map(q=>+q.toFixed(4)),mesh:n.name,target:o.n.name,piece:o.piece})
    if(repair)changes.push({row,o,i,x,y,z,exits,depth})
   }
  }
 }
 return {solid:[...found.values()],changes}
}
$('fix').onchange=()=>{samplePaths();updateRouteBar();render()}
function contactPass(id,actors){
 if(!contactExtra[id]||(!window.auditOn&&!$('fix').checked))return
 scene.updateMatrixWorld(true);contactSerial++
 const objs=ctObjects(id)
 let rows=$('fix').checked?ctBodies(actors):[]
 if($('fix').checked)rows=repairContact(id,actors,rows,objs)
 if(window.auditOn){
  window.ctNative=true;contactSerial++;rows=ctBodies(actors);window.ctNative=false
  const {solid}=ctSolid(rows,objs,false)
  const duo=duoScan(id,actors)
  window.frameReport={id,time:t,below:rows.filter(r=>r.w.lo[1]<3.60).map(r=>[r.role,r.mat,r.w.lo[1]]),v:rows.reduce((sum,r)=>sum+r.w.ids.length,0),objects:objs.length,solid,duo}
 }
}

// glTF 會依材質拆開同一個鍋、桶或托盤的內外壁。先按共同邊重接外殼，
// 再把物理上不相連的殼分開查詢，保留容器內腔、開口及不同移動件。
const ctShellCache=new WeakMap()
function ctShells(items){
 const first=items[0]
 const signature=items.map(o=>o.n.geometry.id+'-'+o.n.geometry.attributes.position.version).join(',')
 const old=ctShellCache.get(first.n)
 let hulls=old?.signature===signature?old.hulls:null
 if(!hulls){
  const tris=[],edges=new Map(),parents=[],points=new Map()
  function id(p){
   const key=Math.round(p[0]*1e5)+','+Math.round(p[1]*1e5)+','+Math.round(p[2]*1e5)
   if(!points.has(key))points.set(key,points.size)
   return points.get(key)
  }
  function root(q){while(parents[q]!==q){parents[q]=parents[parents[q]];q=parents[q]}return q}
  function collect(b){
   if(!b.tris){collect(b.l);collect(b.r);return}
   for(const tri of b.tris){
    const j=tris.length;parents.push(j);tris.push(tri)
    const a=tri.map(id)
    for(let k=0;k<3;k++){
     const u=a[k],v=a[(k+1)%3]
     if(u===v)continue
     const e=Math.min(u,v)*1e7+Math.max(u,v)
     if(edges.has(e))parents[root(j)]=root(edges.get(e));else edges.set(e,j)
    }
   }
  }
  for(const o of items)collect(o.tree)
  const groups=new Map()
  for(let j=0;j<tris.length;j++){
   const r=root(j)
   if(!groups.has(r))groups.set(r,[])
   groups.get(r).push(tris[j])
  }
  hulls=[]
  for(const group of groups.values()){
   const tree=ctTree(group),bounds=new T.Box3(V(...tree.lo),V(...tree.hi))
   hulls.push({tree,bounds})
  }
  ctShellCache.set(first.n,{signature,hulls})
 }
 return hulls.map(({tree,bounds},i)=>{
   const box=bounds.clone().applyMatrix4(first.m)
   return {...first,tree,lo:box.min.toArray(),hi:box.max.toArray(),piece:i}
 })
}
function ctStitch(objs){
 const groups=new Map(),out=[]
 for(const o of objs){
  const n=o.n
  if(!/^2f_/.test(n.name)||n.morphTargetInfluences?.length||n.isSkinnedMesh||
    !n.parent||n.name.replace(/_\d+$/,'')!==n.parent.name){out.push(o);continue}
  const key=n.parent.id+'-'+o.name+'-'+o.m.elements.join(',')
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(o)
 }
 for(const items of groups.values())out.push(...ctShells(items))
 return out
}

// INT-12P。只檢查不同 VRM 的可見實體表面，包含衣物、頭髮和附件，排除描邊。
// 每幀先比較角色、網格的世界包圍盒。近距離才建立三角形樹，依實際變形更新各節點範圍。
const duoScan = (() => {
  const trees = new WeakMap(), rigid = new WeakMap(), anatomy = new WeakMap();
  const eps = 1e-7; // 公尺。略過共面、只碰到邊界和數值噪音。
  const shown = m => m && m.visible !== false && !m.isOutline && !/outline|描邊/i.test(m.name || '');
  const overlap = (a,b) => a.hi[0]>=b.lo[0] && b.hi[0]>=a.lo[0]
    && a.hi[1]>=b.lo[1] && b.hi[1]>=a.lo[1] && a.hi[2]>=b.lo[2] && b.hi[2]>=a.lo[2];

  // 少數 VRM 使用獨立剛體附件。按目前 matrixWorld 取得頂點，避免漏掉頭飾等部件。
  function rigidWorld(n) {
    const count = n.geometry.attributes.position.count;
    let w = rigid.get(n);
    if (!w || w.xyz.length !== count*3) {
      w = {xyz:new Float64Array(count*3),lo:[],hi:[]};
      rigid.set(n,w);
    }
    const {lo,hi,xyz} = w, v = V();
    lo[0]=lo[1]=lo[2]=Infinity;
    hi[0]=hi[1]=hi[2]=-Infinity;
    for (let i=0;i<count;i++) {
      n.getVertexPosition(i,v).applyMatrix4(n.matrixWorld).toArray(xyz,3*i);
      for (let k=0;k<3;k++) {
        const x = xyz[3*i+k];
        if (x<lo[k]) lo[k]=x;
        if (x>hi[k]) hi[k]=x;
      }
    }
    return w;
  }
  function collect(a,slot) {
    const meshes=[], lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
    const root = a.root || a.body;
    if (!root?.visible) return null;
    root.traverseVisible(n => {
      if (!n.isMesh || !n.geometry.attributes.position) return;
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      if (!mats.some(shown)) return;
      const w = n.isSkinnedMesh ? skinWorld(n) : rigidWorld(n);
      if (!w || !w.xyz.length || w.ids?.length===0) return;
      for (let k=0;k<3;k++) {
        lo[k]=Math.min(lo[k],w.lo[k]);
        hi[k]=Math.max(hi[k],w.hi[k]);
      }
      meshes.push({n,mats,w,a,slot,tree:null});
    });
    return meshes.length ? {slot,lo,hi,meshes} : null;
  }

  // 以初次相近時的三角形重心做 Morton 排序。分組跨幀重用，變形後只重算包圍盒。
  function spread(value) {
    let v=Math.max(0,Math.min(1023,value|0));
    v=(v|(v<<16))&0x030000ff;
    v=(v|(v<<8))&0x0300f00f;
    v=(v|(v<<4))&0x030c30c3;
    return (v|(v<<2))&0x09249249;
  }
  function build(m) {
    const geo=m.n.geometry, {index,groups,drawRange}=geo, {lo,hi,ids,xyz}=m.w;
    const size=geo.attributes.position.count, count=index?.count ?? size;
    const start=drawRange?.start || 0, stop=Math.min(count,start+(drawRange?.count ?? count));
    const rows=groups.length ? groups : [{start:0,count,materialIndex:0}];
    const valid=new Uint8Array(size);
    if (ids) for (const i of ids) valid[i]=1;
    else valid.fill(1);
    const seen=new Uint8Array(Math.ceil(count/3)), tri=[], tags=[], codes=[];
    const sx=341/Math.max(1e-9,hi[0]-lo[0]),sy=341/Math.max(1e-9,hi[1]-lo[1]),sz=341/Math.max(1e-9,hi[2]-lo[2]);
    for (const row of rows) {
      const mi=m.mats.length===1?0:row.materialIndex??0;
      if (!shown(m.mats[mi])) continue;
      const end=Math.min(stop,row.start+row.count);
      for (let j=Math.max(row.start,start);j+2<end;j+=3) {
        const f=(j/3)|0;
        if (seen[f]) continue;
        const a=index?index.getX(j):j, b=index?index.getX(j+1):j+1, c=index?index.getX(j+2):j+2;
        if (!valid[a] || !valid[b] || !valid[c] || a===b || a===c || b===c) continue;
        seen[f]=1;
        const x=a*3,y=b*3,z=c*3;
        const kx=spread((xyz[x]+xyz[y]+xyz[z]-3*lo[0])*sx);
        const ky=spread((xyz[x+1]+xyz[y+1]+xyz[z+1]-3*lo[1])*sy);
        const kz=spread((xyz[x+2]+xyz[y+2]+xyz[z+2]-3*lo[2])*sz);
        tri.push(x,y,z); tags.push(mi); codes.push(kx|(ky<<1)|(kz<<2));
      }
    }
    const len=tags.length,order=new Uint32Array(len);
    for (let i=0;i<len;i++) order[i]=i;
    order.sort((a,b)=>codes[a]-codes[b]);
    let base=1;
    while(base*10<len) base*=2;
    const boxes=new Float64Array(12*base), idx=new Uint32Array(len*3), mat=new Uint32Array(len);
    const bounds=new Uint32Array(base+1), off=new Uint32Array(base+1), points=[];
    const mark=new Uint32Array(size);
    for (let k=0;k<base;k++) {
      const begin=Math.floor(k*len/base), end=Math.floor((k+1)*len/base);
      bounds[k]=begin; off[k]=points.length;
      for (let f=begin;f<end;f++) {
        const item=order[f];
        mat[f]=tags[item];
        for (let j=0;j<3;j++) {
          const x=tri[item*3+j];
          idx[f*3+j]=x;
          if (mark[x/3]!==k+1) { mark[x/3]=k+1; points.push(x); }
        }
      }
    }
    bounds[base]=len;off[base]=points.length;
    const tree={geo,index,idx,mat,base,boxes,bounds,off,points:Uint32Array.from(points)};
    trees.set(m.n,tree);
    return tree;
  }
  function fit(m) {
    if (m.tree) return m.tree;
    let tree=trees.get(m.n);
    if (!tree || tree.geo!==m.n.geometry || tree.index!==m.n.geometry.index) tree=build(m);
    const {boxes,base,off,points}=tree, v=m.w.xyz;
    for (let k=0;k<base;k++) {
      let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity;
      for (let j=off[k],end=off[k+1];j<end;j++) {
        const i=points[j],a=v[i],b=v[i+1],c=v[i+2];
        if (a<x) x=a; if (a>X) X=a;
        if (b<y) y=b; if (b>Y) Y=b;
        if (c<z) z=c; if (c>Z) Z=c;
      }
      const p=(base+k)*6;
      boxes[p]=x; boxes[p+1]=y; boxes[p+2]=z;
      boxes[p+3]=X;boxes[p+4]=Y;boxes[p+5]=Z;
    }
    for (let p=(base-1)*6;p>=6;p-=6) {
      const i=p*2;
      for (let j=0;j<3;j++) {
        boxes[p+j]=Math.min(boxes[i+j],boxes[i+6+j]);
        boxes[p+3+j]=Math.max(boxes[i+3+j],boxes[i+9+j]);
      }
    }
    m.tree=tree;
    return tree;
  }

  // 兩片三角形必須各自穿過對面的平面，且在兩平面的交線上有正長度的共同區間。
  // scratch[0..2] 為單位法線，[3..5] 為對面三頂點的有號距離，[6..7] 為區間。
  const cutA=new Float64Array(8),cutB=new Float64Array(8);
  function plane(p,i,j,k,q,a,b,c,scratch) {
    const x=p[i],y=p[i+1],z=p[i+2];
    const ux=p[j]-x,uy=p[j+1]-y,uz=p[j+2]-z,vx=p[k]-x,vy=p[k+1]-y,vz=p[k+2]-z;
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    const mag=nx*nx+ny*ny+nz*nz;
    if (mag<1e-26) return 0;
    const da=nx*(q[a]-x)+ny*(q[a+1]-y)+nz*(q[a+2]-z);
    const db=nx*(q[b]-x)+ny*(q[b+1]-y)+nz*(q[b+2]-z);
    const dc=nx*(q[c]-x)+ny*(q[c+1]-y)+nz*(q[c+2]-z);
    const extent=Math.min(Math.max(da,db,dc),-Math.min(da,db,dc));
    if (extent<=0) return 0;
    const f=1/Math.sqrt(mag);
    scratch[0]=nx*f; scratch[1]=ny*f; scratch[2]=nz*f;
    scratch[3]=da*f; scratch[4]=db*f; scratch[5]=dc*f;
    return extent*f;
  }
  function segment(a,b,c,d) {
    const x=d[3],y=d[4],z=d[5];
    let v,w;
    if ((x>0)===(y>0)) {
      v=c+(a-c)*z/(z-x); w=c+(b-c)*z/(z-y);
    } else if ((x>0)===(z>0)) {
      v=b+(a-b)*y/(y-x); w=b+(c-b)*y/(y-z);
    } else {
      v=a+(b-a)*x/(x-y); w=a+(c-a)*x/(x-z);
    }
    d[6]=Math.min(v,w); d[7]=Math.max(v,w);
  }
  function cross(p,i,j,k,q,a,b,c) {
    for (let t=0;t<3;t++) {
      if (Math.min(p[i+t],p[j+t],p[k+t])>Math.max(q[a+t],q[b+t],q[c+t]) ||
          Math.max(p[i+t],p[j+t],p[k+t])<Math.min(q[a+t],q[b+t],q[c+t])) return 0;
    }
    const db=plane(p,i,j,k,q,a,b,c,cutB);
    if (db<=eps) return 0;
    const da=plane(q,a,b,c,p,i,j,k,cutA);
    if (da<=eps) return 0;
    const x=Math.abs(cutA[1]*cutB[2]-cutA[2]*cutB[1]);
    const y=Math.abs(cutA[2]*cutB[0]-cutA[0]*cutB[2]);
    const z=Math.abs(cutA[0]*cutB[1]-cutA[1]*cutB[0]);
    const axis=x>=y && x>=z ? 0 : y>=z ? 1 : 2;
    segment(p[i+axis],p[j+axis],p[k+axis],cutA);
    segment(q[a+axis],q[b+axis],q[c+axis],cutB);
    if (Math.min(cutA[7],cutB[7])-Math.max(cutA[6],cutB[6])<=eps) return 0;
    // 局部法線穿越量取兩方向較保守的短側。不能解讀為分離整個角色所需位移。
    return Math.min(da,db);
  }

  function bones(m) {
    if (anatomy.has(m.n)) return anatomy.get(m.n);
    const humanoid=m.a.vrm?.humanoid, labels=new Map();
    if (humanoid) {
      for (const [name,label] of Object.entries({hips:'骨盆',spine:'軀幹',chest:'軀幹',upperChest:'軀幹',neck:'頸',head:'頭'})) {
        const b=humanoid.getRawBoneNode(name);
        if (b) labels.set(b,label);
      }
      for (const side of ['left','right']) {
        for (const [name,label] of Object.entries({Shoulder:'肩',UpperArm:'上臂',LowerArm:'前臂',Hand:'手',UpperLeg:'大腿',LowerLeg:'小腿',Foot:'腳',Toes:'腳'})) {
          const b=humanoid.getRawBoneNode(side+name);
          if (b) labels.set(b,(side==='left'?'左':'右')+label);
        }
      }
    }
    const parts=m.n.skeleton.bones.map(b=>{
      while (b && !labels.has(b)) b=b.parent;
      return labels.get(b) || '';
    });
    anatomy.set(m.n,parts);
    return parts;
  }
  function label(m,f) {
    const tree=m.tree, mat=m.mats[tree.mat[f]]?.name || m.n.name || '';
    if (/hair|髮|髪/i.test(mat)) return '頭髮';
    if (/face|eye|lip|mouth|顔|臉/i.test(mat)) return '臉';
    let limb='';
    if (m.n.isSkinnedMesh) {
      const {skinIndex,skinWeight}=m.n.geometry.attributes;
      const parts=bones(m);
      let best=0;
      if (skinIndex && skinWeight) for (let i=0;i<3;i++) {
        const id=tree.idx[3*f+i]/3;
        for (let j=0;j<4;j++) {
          const w=skinWeight.getComponent(id,j);
          if (w>best) { best=w; limb=parts[skinIndex.getComponent(id,j)] || ''; }
        }
      }
    }
    const fabric=/shoe|boot|靴|鞋/i.test(mat)?'鞋':/tops|shirt|jacket|上衣/i.test(mat)?'上衣':
      /bottom|pants|skirt|褲|裙/i.test(mat)?'下身衣物':/cloth|dress|衣/i.test(mat)?'衣物':
      /accessory|飾/i.test(mat)?'配件':'';
    return [limb,fabric].filter(Boolean).join('・') || mat.slice(0,38) || '網格';
  }
  function walk(a,i,b,j,out) {
    const u=a.tree,v=b.tree,A=u.boxes,B=v.boxes,x=6*i,y=6*j;
    if (A[x]>B[y+3] || A[x+3]<B[y] || A[x+1]>B[y+4] || A[x+4]<B[y+1] || A[x+2]>B[y+5] || A[x+5]<B[y+2]) return;
    if (i<u.base && (j>=v.base || A[x+3]-A[x]+A[x+4]-A[x+1]+A[x+5]-A[x+2] >= B[y+3]-B[y]+B[y+4]-B[y+1]+B[y+5]-B[y+2])) {
      walk(a,i*2,b,j,out); walk(a,i*2+1,b,j,out); return;
    }
    if (j<v.base) { walk(a,i,b,j*2,out); walk(a,i,b,j*2+1,out); return; }
    const p=a.w.xyz,q=b.w.xyz,ii=i-u.base,jj=j-v.base;
    for (let f=u.bounds[ii];f<u.bounds[ii+1];f++) {
      const aa=u.idx[3*f],ab=u.idx[3*f+1],ac=u.idx[3*f+2];
      for (let g=v.bounds[jj];g<v.bounds[jj+1];g++) {
        const d=cross(p,aa,ab,ac,q,v.idx[3*g],v.idx[3*g+1],v.idx[3*g+2]);
        if (!(d>eps)) continue;
        const name='雙人 '+a.slot+' '+label(a,f)+' × '+b.slot+' '+label(b,g);
        const row=out.get(name);
        if (row) { row.hits++; row.depth=Math.max(row.depth,d); }
        else out.set(name,{name,hits:1,depth:d});
      }
    }
  }

  return function duoScan(id,actors) {
    if (!actors || actors.length<2) return [];
    const out=new Map(), seen=new Set(), slots=new Set(), live=[];
    for (let j=0;j<actors.length;j++) {
      const a=actors[j];
      if (!a || seen.has(a.root || a.body)) continue;
      seen.add(a.root || a.body);
      let slot=Number.isInteger(a.i) ? a.i+1 : j+1;
      while (slots.has(slot)) slot++;
      slots.add(slot);
      const row=collect(a,slot);
      if (row) live.push(row);
    }
    live.sort((a,b)=>a.slot-b.slot);
    for (let i=0;i<live.length;i++) for (let j=i+1;j<live.length;j++) {
      const a=live[i], b=live[j];
      if (!overlap(a,b)) continue;
      for (const left of a.meshes) {
        if (!overlap(left.w,b)) continue;
        for (const right of b.meshes) {
          if (!overlap(left.w,right.w)) continue;
          fit(left);fit(right);
          walk(left,1,right,1,out);
        }
      }
    }
    return [...out.values()];
  };
})();

// 多重接觸時不能只向最近的面推（例如海綿與碗、雙筷）。
// 先沿真正表面法向，再局部找同時離開相鄰固體、位移最小的方向。
function ctLocalExit(h,objs,reach=.074){
 const {x,y,z,exits,depth}=h
 const set=objs.filter(o=>x>o.lo[0]-reach&&x<o.hi[0]+reach&&y>o.lo[1]-reach&&y<o.hi[1]+reach&&z>o.lo[2]-reach&&z<o.hi[2]+reach)
 const point=V(),p=[]
 function clear(d){
  for(const o of set){
   const a=x+d.x,b=y+d.y,c=z+d.z
   if(a<o.lo[0]||a>o.hi[0]||b<o.lo[1]||b>o.hi[1]||c<o.lo[2]||c>o.hi[2])continue
   point.set(a,b,c).applyMatrix4(o.im).toArray(p)
   if(ctInside(o,p))return false
  }
  return true
 }
 let best=null,limit=reach
 for(const v of exits){
  const len=v.length()+.00028
  if(len>=limit)continue
  const delta=v.clone().setLength(len)
  if(clear(delta)){best=delta;limit=len}
 }
 if(best&&limit<.0025)return best
 for(let k=0;k<24;k++){
  const dy=1-(k+.5)/12,r=Math.sqrt(1-dy*dy)
  const d=V(r*c(2.399963*k),dy,r*s(2.399963*k))
  let lower=depth
  for(let len=Math.max(depth+.00038,.00045);len<limit;len=len*1.74+.00051){
   if(!clear(d.clone().multiplyScalar(len))){lower=len;continue}
   let hi=len
   for(let i=0;i<5;i++){
    const m=(lower+hi)/2
    if(clear(d.clone().multiplyScalar(m)))hi=m;else lower=m
   }
   best=d.multiplyScalar(hi);limit=hi
   break
  }
 }
 return best
}

// 由加權綁定矩陣反推物件空間的修正，每次換幀先復原。
function moveSkin(row,i,delta){
 const {n,w}=row,{position,skinIndex,skinWeight}=n.geometry.attributes
 let m=n.matrixWorld
 if(n.isSkinnedMesh){
  if(!w.bones||w.serial!==contactSerial){
   w.serial=contactSerial
   const pre=new T.Matrix4().multiplyMatrices(n.matrixWorld,n.bindMatrixInverse)
   w.bones=n.skeleton.bones.map((b,k)=>new T.Matrix4().multiplyMatrices(pre,b.matrixWorld).multiply(n.skeleton.boneInverses[k]).multiply(n.bindMatrix).elements)
  }
  m=new T.Matrix4();const e=m.elements;e.fill(0)
  for(let j=0;j<4;j++){
   const f=skinWeight.getComponent(i,j);if(!f)continue
   const b=w.bones[skinIndex.getComponent(i,j)]
   for(let k=0;k<12;k++)e[k]+=b[k]*f
  }
 }
 const inv=new T.Matrix3().setFromMatrix4(m)
 if(Math.abs(inv.determinant())<1e-12)return
 const v=delta.clone().applyMatrix3(inv.invert())
 if(!Number.isFinite(v.lengthSq())||(n.isSkinnedMesh&&v.lengthSq()>.9))return
 if(!w.original){
  const arr=w.original=new Map()
  contactEdits.push(()=>{for(const [idx,p] of arr)position.setXYZ(idx,...p);position.needsUpdate=true;w.original=null})
 }
 if(!w.original.has(i))w.original.set(i,[position.getX(i),position.getY(i),position.getZ(i)])
 position.setXYZ(i,position.getX(i)+v.x,position.getY(i)+v.y,position.getZ(i)+v.z)
 for(let j=0;j<3;j++){
  const u=w.xyz[i*3+j]+=delta.getComponent(j)
  if(u<w.lo[j])w.lo[j]=u;if(u>w.hi[j])w.hi[j]=u
 }
}
function supportFix(id,rows,objs){
 for(const row of rows){
  const {w,n}=row,{ids,xyz}=w
  for(const i of ids){
   const x=xyz[i*3],y=xyz[i*3+1],z=xyz[i*3+2]
   // 坐墊上緣平順承接衣料，避開往坐墊底部及側壁突出的頂點。
   let h=3.60025
   if(z>2.015&&z<2.77&&x>10.47&&x<11.87){
    const u=sm(Math.min((x-10.47)/.125,(11.87-x)/.125,(z-2.015)/.115,(2.77-z)/.15))
    h+=.234*u
   }
   const gap=y-h
   if(gap<.009&&(h>3.601||gap<0))moveSkin(row,i,V(0,.00045+.00855*Math.exp((gap-.009)/.00855)-gap,0))
   if(z<1.99&&z>1.657&&x>10.51&&x<11.83&&y>4.013&&y<4.065){
    const top=4.0565+(x>10.62&&x<10.99&&z<1.93?.013:0)
    const diff=top-y
    if(diff>0)moveSkin(row,i,V(0,diff,0))
   }
  }
  if(w.original)n.geometry.attributes.position.needsUpdate=true
 }
}
function repairContact(id,actors,rows,objs){
 supportFix(id,rows,objs)
 for(let pass=0;pass<9;pass++){
  const {changes}=ctSolid(rows,objs,true)
  if(!changes.length)break
  const set=new Map()
  for(const h of changes){
   const {row,o,i,x,y,z,exits,depth}=h
   const key=row.n.id+':'+i
   if(set.get(key)?.depth>=depth)continue
   let e=exits[0]
   const delta=(pass>=2&&ctLocalExit(h,objs,.074))||e.clone().setLength(Math.min(e.length()+.00032,.056))
   set.set(key,{row,i,delta,depth})
  }
  for(const {row,i,delta} of set.values())moveSkin(row,i,delta)
  for(const {w,n} of rows)if(w.original)n.geometry.attributes.position.needsUpdate=true
 }
 for(const {w,n} of rows)if(w.original)n.geometry.attributes.position.needsUpdate=true
 return rows
}

const ready=init().catch(e=>{$('status').textContent='預覽未載入。'+e.message;console.error(e);throw e})
window.lab={ready,get feeding(){return now.id==='fish'?fishState:null},get pads(){return padInfo},get kitchen(){return {plan:mealPlan(),kit:kitchenKit}},get beds(){return {slots:bedSlots.slice(),guest:bedGuest,ready:bedLoading,manual:bedManual}},get guests(){return teaPeople},people,props,shows,clipRows,select,seek,play,get,render,get trajectories(){return trajectories},capObjects,wp,orbit,R,camera,scene}
