// VRM 1.0 正規化骨架，公尺、Y 朝上、Z 朝前。四元數依 x y z w 排列。
const fs = require('node:fs');
const path = require('node:path');
const T = require('three');
const root = path.resolve(__dirname, '../../models/pet-house/rig-library');
const save = (p, value) => {
  const filename = path.join(root, p);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, value);
};
const json = (p, value) => save(p, JSON.stringify(value, null, 2) + '\n');
const vec = (...p) => new T.Vector3(...p);
const quat = (...v) => new T.Quaternion(...v);
function encode(bones, id, tracks) {
  const humanBones = {};
  const nodes = bones.map(({ name, offset }, node) => {
    humanBones[name] = { node };
    return { name, translation: offset };
  });
  const roots = [];
  bones.forEach(({ parent }, i) => {
    if (parent) (nodes[humanBones[parent].node].children ??= []).push(i);
    else roots.push(i);
  });
  const samplers = [], channels = [], accessors = [], bufferViews = [], chunks = [];
  const timeCache = new Map();
  let length = 0;
  function data(values, size) {
    const bytes = Buffer.from(Float32Array.from(values).buffer);
    const view = bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length }) - 1;
    length += bytes.length;
    chunks.push(bytes);
    const a = { bufferView: view, componentType: 5126, count: values.length / size, type: {1:'SCALAR',3:'VEC3',4:'VEC4'}[size] };
    if (size === 1) Object.assign(a, { min: [values[0]], max: [values.at(-1)] });
    return accessors.push(a) - 1;
  }
  for (const [name, property, times, keys] of tracks) {
    const key = times.join(',');
    if (!timeCache.has(key)) timeCache.set(key, data(times, 1));
    if (keys.length !== times.length || !keys.flat().every(Number.isFinite)) throw Error(id + ' / ' + name);
    const output = data(keys.flat(), property === 'translation' ? 3 : 4);
    const sampler = samplers.push({ input: timeCache.get(key), output, interpolation: 'LINEAR' }) - 1;
    channels.push({ sampler, target: { node: humanBones[name].node, path: property } });
  }
  const gltf = {
    asset: { version: '2.0', generator: '3D-pet / house-rigs' }, scene: 0, scenes: [{ nodes: roots }],
    extensionsUsed: ['VRMC_vrm_animation'],
    extensions: { VRMC_vrm_animation: { specVersion: '1.0', humanoid: { humanBones } } },
    nodes, animations: [{ name: id, samplers, channels }], accessors, bufferViews, buffers: [{ byteLength: length }]
  };
  const words = (...v) => Buffer.from(Uint32Array.from(v).buffer);
  const raw = Buffer.from(JSON.stringify(gltf));
  const padded = Buffer.concat([raw, Buffer.alloc((4 - raw.length % 4) % 4, 32)]);
  return Buffer.concat([words(0x46546c67, 2, 28 + padded.length + length, padded.length, 0x4e4f534a),
    padded, words(length, 0x004e4942), ...chunks]);
}
module.exports = { root, T, vec, quat, save, json, encode };
