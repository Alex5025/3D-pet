// 以角色原始的骨架與朝向復原世界座標，逐幀比對編碼後的位置。
const S = require('node:path').resolve(process.argv[2]);
const { root: L } = require('./vrma.cjs');
const fs=require('fs'),assert=require('assert/strict');
const {actors}=require(S+'/actors.json'),{pairs}=require(L+'/catalog.json');
const {Vector3:V, Quaternion:Q}=require('three');
assert.equal(require(L+'/catalog.json').sourceSHA256, fs.readFileSync(S+'/preview.sha','utf8').trim());
let max=0,count=0,frames=0;
for (const item of pairs){
 const samples=JSON.parse(fs.readFileSync(S+'/'+item.id+'.frames'));
 for(const [role,clip] of item.clips.entries()){
  const buf=fs.readFileSync(L+'/'+clip.file);
  const n=buf.readUInt32LE(12);
  const doc=JSON.parse(buf.subarray(20,n+20));
  const read=i=>{
   const v=doc.bufferViews[doc.accessors[i].bufferView];return new Float32Array(buf.buffer,buf.byteOffset+28+n+v.byteOffset,v.byteLength/4)
  };
  const a=actors[role];
  const reverser=new Map(Object.entries(a.map).map(([k,[node]])=>[node,k]));
  const tracks=new Map(), anim=doc.animations[0];
  for(const c of anim.channels){
    const sampler=anim.samplers[c.sampler];tracks.set(doc.nodes[c.target.node].name+c.target.path,read(sampler.output));
  }
  const shifts=tracks.get('hipstranslation');
  const vertex=new V(...clip.origin);
  frames+=samples.length;
  for(const [i,row] of samples.entries()){
   const src=row[role+1], ref={}, actual={};
   const root=new Q(...src.q).multiply(new Q(...a.body));
   for(const [j,key] of Object.keys(a.map).entries()){
    const parent = reverser.get(a.map[key][1]);
    const xyz = parent?new V(...a.rest[key].position).multiplyScalar(a.scale[0]).applyQuaternion(ref[parent].rot).add(ref[parent].xyz):new V(...src.p);
    ref[key]={xyz,rot:new Q(...src.r[j]).premultiply(parent?ref[parent].rot:root)};
    const k=tracks.get(key+'rotation');
    const rot=k?new Q().fromArray(k,k.length===8?0:i*4):new Q();
    const pos=parent?new V(...doc.nodes[j].translation).multiplyScalar(clip.scale).applyQuaternion(actual[parent].rot).add(actual[parent].pos):new V().fromArray(shifts,i*3).multiplyScalar(clip.scale).add(vertex);
    actual[key]={pos,rot:parent?rot.premultiply(actual[parent].rot):rot};
    max=Math.max(max,pos.distanceTo(xyz));count++;
   }
  }
 }
}
console.log('samples',frames,'points',count,'max m',max);assert(max<.00005);
