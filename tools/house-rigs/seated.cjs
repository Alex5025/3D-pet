const { T, root, vec, quat, json, save, encode } = require('./vrma.cjs');
const { bones } = require(root + '/shared/humanoid.json');
const specs = require(root + '/shared/seat-specs.json');
const degrees = Math.PI / 180;
const rotation = (v, k=1) => quat().setFromEuler(new T.Euler(...v.map(x => x * degrees * k), 'YXZ'));
const cross = (a,b) => vec().crossVectors(a,b).normalize();
const basis = (x,y,z) => quat().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z)).normalize();
function pose(spec, write) {
  const frames = {};
  for (const { name, parent, offset } of bones) {
    frames[name] = new T.Object3D();
    frames[name].position.fromArray(offset);
    if (parent) frames[parent].add(frames[name]);
  }
  const at = key => frames[key].getWorldPosition(vec());
  const world = (name,q) => {
    const b = frames[name];
    b.quaternion.copy(b.parent.getWorldQuaternion(quat()).invert().multiply(q)).normalize();
  };
  const set = (name, v, w=1) => frames[name].quaternion.copy(rotation(v,w));
  const seat = .432;
  frames.hips.position.set(0,seat+.106,0);
  for (const [key,w] of [['spine',.4],['chest',.35],['upperChest',.25]]) set(key,spec.body,w);
  set('neck',spec.head,.35);
  set('head',spec.head,.65);
  for (let i=0; i<2; i++) {
    const s = i ? -1 : 1;
    const side = i ? 'right' : 'left';
    const limb = k => side + k;
    const len = k => frames[limb(k)].position.length();
    const [kx,ky,ax,az,yaw] = spec.legs[i].map((v,j) => j===4?v:v/1000);
    const hip = at(limb('UpperLeg'));
    const knee = vec(kx,hip.y+ky,hip.z+Math.sqrt(len('LowerLeg')**2-(kx-hip.x)**2-ky**2));
    const ankle = knee.clone().add(vec(ax,-Math.sqrt(len('Foot')**2-ax**2-az**2),az));
    const thigh=knee.clone().sub(hip).normalize(), calf=ankle.clone().sub(knee).normalize();
    const bend=cross(thigh,calf);
    for (const [key,next,d] of [['UpperLeg','LowerLeg',thigh],['LowerLeg','Foot',calf]]) {
      const y=d.clone().negate();
      const rest=quat().setFromUnitVectors(frames[limb(next)].position.clone().normalize(),vec(0,-1,0));
      world(limb(key),basis(bend,y,cross(bend,y)).multiply(rest));
    }
    const pitch = Math.min(40,Math.max(-5,(ankle.y-.087)*446));
    world(limb('Foot'),rotation([pitch,yaw,0]));
    // 以手腕目標和手肘朝向解兩段手臂，保持各段原長。
    const [x,y,z,hx,hy,hz,style]=spec.arms[i];
    const target=vec(x,y,z).multiplyScalar(.001);
    const start=at(limb('UpperArm'));
    const ray=target.clone().sub(start);
    const u=len('LowerArm'),v=len('Hand');
    const d=T.MathUtils.clamp(ray.length(),Math.abs(u-v)+.001,u+v-.0005);
    ray.normalize();
    const sideDir=vec(hx,hy,hz).projectOnPlane(ray).normalize();
    const dist=(u*u+d*d-v*v)/(2*d);
    const delta=ray.clone().multiplyScalar(dist).addScaledVector(sideDir,Math.sqrt(Math.max(0,u*u-dist*dist)));
    const upper=delta.clone().normalize();
    const lower=ray.multiplyScalar(d).sub(delta).normalize();
    const normal=cross(upper,lower).multiplyScalar(-s);
    for (const [key,next,direction] of [['UpperArm','LowerArm',upper],['LowerArm','Hand',lower]]) {
      const axis=direction.clone().multiplyScalar(s);
      const rest=quat().setFromUnitVectors(frames[limb(next)].position.clone().normalize(),vec(s,0,0));
      world(limb(key),basis(axis,normal,cross(axis,normal)).multiply(rest));
    }
    // 手指延伸方向、掌心朝向、指節彎曲度與指間張角。
    const [dir,palm,curl,spread] = {
      wave:[[.14*s,1,.04],[.05*s,.05,1],5,13],
      near:[[-.42*s,.85,-.15],[0,0,-1],16,6],
      offer:[[.48*s,.74,.70],[-.28*s,.45,.45],12,9],
      talk:[[.67,.48,.33],[0,0,-1],12,6],
      rest:[[-.09*s,-.31,1],[0,-1,0],11,6],
      knee:[[-.26*s,-.40,1],[-.36*s,-1,0],14,7],
      brace:[[.38*s,-.28,.80],[0,-1,0],5,5],
      chin:[[-.44*s,.72,.13],[-s,.2,-.5],28,3],
      cheek:[[.23*s,.81,-.2],[-s,0,-.45],9,8],
      fold:[[-s,.04,-.14],[0,-.4,-1],20,4],
      foldLow:[[-s,.30,-.13],[0,.8,-1],24,4],
      show:[[s,.67,-.12],[0,-.2,1],8,6],
      guide:[[1,.29,-.09],[0,1,.4],8,5]
    }[style];
    const X=vec(...dir).normalize().multiplyScalar(s);
    const Y=vec(...palm).negate().projectOnPlane(X).normalize();
    const wrist=basis(X,Y,cross(X,Y));
    world(limb('Hand'),wrist);
    const fingers=['Index','Middle','Ring','Little'];
    for (let k=0; k<fingers.length; k++) {
      for (const [j,joint] of ['Proximal','Intermediate','Distal'].entries()) {
        set(limb(fingers[k]+joint),[0,j===0?s*(k-1.25)*spread:0,-s*(curl+k*.9)*[.9,1,.65][j]]);
      }
    }
    set(limb('ThumbMetacarpal'),[8,-s*spread,-s*9]);
    set(limb('ThumbProximal'),[0,-s*4,-s*curl*.6]);
    set(limb('ThumbDistal'),[0,s*4,-s*curl*.7]);
  }
  const angles=Object.fromEntries(bones.filter(b=>!b.name.endsWith('Eye')).map(({name})=>[name,frames[name].quaternion.toArray()]));
  const hips=frames.hips.position.toArray();
  const id='chair-'+spec.id;
  const file='shared/seated/'+id+'.vrma';
  const tracks=Object.entries(angles).map(([name,q])=>[name,'rotation',[0,1],[q,q]]);
  tracks.push(['hips','translation',[0,1],[hips,hips]]);
  if (write) save(file,encode(bones,id,tracks));
  const points=Object.fromEntries(bones.map(({name})=>[name,at(name).toArray().map(x=>+x.toFixed(6))]));
  return {id,file,title:spec.title,note:spec.note,seat,hips,angles,points};
}
const poses = specs.map(spec => pose(spec, require.main === module));
if (new Set(poses.map(p => p.id)).size !== 11) throw Error('坐姿編號異常');
if (require.main === module) {
  json('shared/seated.json', poses.map(({points,angles,...item})=>item));
}
module.exports = poses;
