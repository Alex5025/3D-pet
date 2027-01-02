// 從隨庫的 VRMA 正算關節位置。只在離線圖鑑打開播放器時才讀取這份預覽。
const fs = require('node:fs');
const { root, save, vec, quat } = require('./vrma.cjs');
const catalog = require(root + '/catalog.json');
const previews = {};
function preview(clip) {
  const file = fs.readFileSync(root + '/' + clip.file);
  const size = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20,20+size));
  const {nodes, animations:[anim]} = gltf;
  const data = i => {
    const view = gltf.bufferViews[gltf.accessors[i].bufferView];
    return new Float32Array(file.buffer, file.byteOffset+28+size+view.byteOffset, view.byteLength/4);
  };
  const parents = new Array(nodes.length).fill(-1);
  const rests = nodes.map(({translation,children=[]},i) => {
    for (const j of children) parents[j] = i;
    return vec(...translation);
  });
  const times = anim.samplers.map(s => data(s.input)).sort((a,b) => b.length-a.length)[0];
  const rotations = [], translations = [];
  for (const {target,sampler} of anim.channels) {
    const keys = data(anim.samplers[sampler].output);
    (target.path === 'rotation' ? rotations : translations)[target.node] = keys;
    if (keys.length > 8 && keys.length !== times.length*(target.path === 'rotation' ? 4 : 3)) throw Error(clip.file);
  }
  const skeleton = clip.id?.startsWith('chair-') ? 'pose' : 'body';
  const pick = nodes.map((n,i) => i).filter(i => skeleton === 'pose' ||
    !/Thumb|Index|Ring|Little|Middle(?!Proximal)/.test(nodes[i].name));
  const joints = pick.map(i => [nodes[i].name, pick.indexOf(parents[i])]);
  if (previews[skeleton] && JSON.stringify(previews[skeleton]) !== JSON.stringify(joints)) throw Error('關節順序不一致');
  previews[skeleton] = joints;
  const frames = [], scale = clip.scale ?? 1, origin = vec(...(clip.origin ?? [0,0,0]));
  const step = skeleton === 'pose' ? [0] : Array.from(times.keys());
  for (const frame of step) {
    const world = [], spin = [];
    for (let i=0; i<nodes.length; i++) {
      const p = parents[i];
      const q = rotations[i], t = translations[i];
      const rotation = q ? quat().fromArray(q,q.length===8?0:4*frame) : quat();
      const position = t ? vec().fromArray(t,t.length===6?0:3*frame) : rests[i].clone();
      if (p !== -1) {
        position.applyQuaternion(spin[p]).add(world[p]);
        rotation.premultiply(spin[p]);
      }
      world.push(position);
      spin.push(rotation);
    }
    for (const i of pick) {
      const xyz = world[i].multiplyScalar(scale).add(origin).multiplyScalar(1000).round().toArray();
      if (xyz.some(n=>!Number.isFinite(n)||Math.abs(n)>32767)) throw Error(clip.file);
      frames.push(...xyz);
    }
  }
  previews[clip.file] = Buffer.from(Int16Array.from(frames).buffer).toString('base64');
}
for (const clip of [...catalog.seats,...catalog.basic,...catalog.pairs.flatMap(p=>p.clips)]) preview(clip);
save('previews/motion.js', 'window.houseMotion=' + JSON.stringify(previews) + ';\n');
save('previews/catalog.js', 'window.houseCatalog=' + JSON.stringify(catalog) + ';\n');
