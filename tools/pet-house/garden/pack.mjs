// 從正式房屋只擷取側庭及其相依資料。所有材質、路線和傘的動作沿用同一次匯出。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (path) => new URL(path, import.meta.url);
const model = here('../../../models/pet-house/pet-house.glb');
const source = readFileSync(model);
const end = 20 + source.readUInt32LE(12);
const house = JSON.parse(source.subarray(20, end));
const bin = source.subarray(end + 8);
const names = ['1f_side_parasol_close', '1f_side_parasol_detach', '1f_side_garden_walk'];
const garden = {
  asset: house.asset,
  extensionsUsed: house.extensionsUsed,
  scene: 0,
  scenes: [{ nodes: [] }],
  nodes: [],
  animations: [],
};
const chunks = [];
let size = 0;

// 同一塊頂點資料、貼圖、材質只打包一次。
function select(kind, visit = () => {}) {
  const indices = new Map();
  garden[kind] = [];
  return (id) => {
    if (id === undefined) return undefined;
    if (!indices.has(id)) {
      const value = structuredClone(house[kind][id]);
      indices.set(id, garden[kind].push(value) - 1);
      visit(value);
    }
    return indices.get(id);
  };
}

const view = select('bufferViews', (v) => {
  const offset = v.byteOffset ?? 0;
  if (v.buffer !== 0 || offset + v.byteLength > bin.length) throw Error('房屋緩衝區異常');
  const pad = (4 - v.byteLength % 4) % 4;
  chunks.push(bin.subarray(offset, offset + v.byteLength), Buffer.alloc(pad));
  v.byteOffset = size;
  size += v.byteLength + pad;
});
const accessor = select('accessors', (a) => {
  a.bufferView = view(a.bufferView);
  if (a.sparse) {
    for (const entry of [a.sparse.indices, a.sparse.values]) entry.bufferView = view(entry.bufferView);
  }
});
const image = select('images', (i) => {
  if (i.uri) throw Error('預覽只支援內嵌貼圖');
  i.bufferView = view(i.bufferView);
});
const sampler = select('samplers');
const texture = select('textures', (t) => {
  t.source = image(t.source);
  t.sampler = sampler(t.sampler);
});
function textures(obj) {
  for (const [key, val] of Object.entries(obj)) {
    if (key.endsWith('Texture')) val.index = texture(val.index);
    else if (val && typeof val === 'object') textures(val);
  }
}
const material = select('materials', textures);
const mesh = select('meshes', (m) => {
  for (const p of m.primitives) {
    p.indices = accessor(p.indices);
    p.material = material(p.material);
    for (const values of [p.attributes, ...(p.targets ?? [])]) {
      for (const name of Object.keys(values)) values[name] = accessor(values[name]);
    }
  }
});
const node = select('nodes', (n) => {
  n.children = n.children?.map(node);
  n.mesh = mesh(n.mesh);
});
const children = new Set(house.nodes.flatMap((n) => n.children ?? []));
house.nodes.forEach(({ name, extras }, index) => {
  if (children.has(index)) return;
  if (name.startsWith('1f_side_') || name === 'spot_side_garden' || name === '1f_genkan_path'
      || /^1f_path_stones(?:_[2-6])?$/.test(name)
      || (name.startsWith('1f_yard_grass_') && extras?.brush !== undefined)) {
    garden.scenes[0].nodes.push(node(index));
  }
});
for (const name of names) {
  const clip = structuredClone(house.animations.find((a) => a.name === name));
  if (!clip) throw Error('找不到動作 ' + name);
  for (const { target } of clip.channels) target.node = node(target.node);
  for (const s of clip.samplers) {
    s.input = accessor(s.input);
    s.output = accessor(s.output);
  }
  garden.animations.push(clip);
}
if (!garden.nodes.some((n) => n.name === '1f_side_parasol_holder')) throw Error('缺少側庭木製收傘筒');
if (garden.nodes.filter((n) => n.extras?.brush !== undefined).length !== 18
    || garden.nodes.filter((n) => n.extras?.step_number).length !== 6) {
  throw Error('缺少庭院下草或踏步石');
}
garden.buffers = [{ byteLength: size }];
const json = Buffer.from(JSON.stringify(garden));
const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
json.copy(padded);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + padded.length + size, 8);
header.writeUInt32LE(padded.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(size);
binHeader.write('BIN', 4);
const glb = Buffer.concat([header, padded, binHeader, ...chunks]);

const bundle = await build({
  entryPoints: [fileURLToPath(here('preview.js'))],
  bundle: true, minify: true, format: 'iife', write: false,
});
const license = readFileSync(new URL('../LICENSE', import.meta.resolve('three')), 'utf8');
const page = readFileSync(here('index.html'), 'utf8')
  .replace('/* LICENSE */', () => '/*\n' + license + '\n*/')
  .replace('/* SCRIPT */', () => bundle.outputFiles[0].text.replace(/<\//g, '<\\/'))
  .replace('<!-- MODEL -->', () => glb.toString('base64'));
writeFileSync(new URL('side-garden.html', model), page);
console.log('側庭預覽', garden.nodes.length, '節點', garden.images.length, '張貼圖', Buffer.byteLength(page), '位元組');
