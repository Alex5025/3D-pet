// 匯入多人試作的正規化骨骼取樣，每個動作只存一次，跨區由清冊參照。
const fs = require('node:fs');
const { Euler } = require('three');
const path = require('node:path');
const { root, quat, vec, encode, json, save } = require('./vrma.cjs');
const { bones } = require(root + '/shared/humanoid.json');
const seats = require(root + '/shared/seated.json');
const source = process.argv[2];
const read = name => JSON.parse(fs.readFileSync(path.join(source, name)));
// 已入庫的 VRMA 是獨立來源。一般重建不依賴原試作頁面或取樣目錄。
const previous = source ? null : require(root + '/catalog.json');
const { actors, shows } = source ? read('actors.json') : {actors:[], shows:[]};
const digest = previous?.sourceSHA256 ?? fs.readFileSync(path.join(source, 'preview.sha'), 'utf8').slice(0, 64);
if (!/^[0-9a-f]{64}$/.test(digest) || (source && actors.length !== 3)) throw Error('取樣資料不完整');

const outdoor = new Set(['1f_genkan_path','1f_courtyard','1f_side_garden','1f_onsen_yard']);
const deckVariants = id => [id, id+'-left', id+'-right'];
const rooms = [
  ['1f_genkan', '玄關', [], ['stand', 'walk']],
  ['1f_stair_bay', '箱階段木梯', [], ['stand']],
  ['1f_music', '黑膠音樂室', [], ['stand'], true],
  ['1f_buffer', '湯前廊道', ['bench', 'drink'], ['stand'], true],
  ['1f_changing', '更衣區', ['wash', 'dry', 'bath'], ['stand']],
  ['1f_wash', '沖洗間', ['bath'], ['stand']],
  ['1f_kitchen', '開放式廚房', ['cook', 'serve', 'cleanup'], ['stretch']],
  ['1f_tatami', '榻榻米茶室', ['tea', 'mikan'], ['tea']],
  ['1f_engawa', '木製緣側', deckVariants('melon'), ['stand']],
  ['2f_game', '電玩室', ['sofa'], ['stand'], true],
  ['2f_study', '圓窗書房', ['study'], ['read'], true],
  ['2f_bedroom', '星飾臥室', ['sleep'], ['stand']],
  ['2f_terrace_left', '空中茶座露台', [], ['tea'], true],
  ['2f_stargaze', '觀星露台', [], ['stretch']],
  ['1f_genkan_path', '玄關參道', ['path'], ['walk']],
  ['1f_courtyard', '錦鯉池與拱橋', ['fish'], ['stand']],
  ['1f_side_garden', '側庭竹林與木台', ['parasol', ...deckVariants('cards'), ...deckVariants('meal'), 'dry'], ['flowers']],
  ['1f_onsen_yard', '露天溫泉', ['spring', 'sake'], ['stand']],
].map(([id, title, groups, basic, chair]) => ({
  id, title, zone: outdoor.has(id) ? 'out' : id.slice(0,2), groups, basic, seats: chair ? seats.map(p => p.id) : [],
}));

// 小屋程式的週期性姿勢另存離線參考，隨機相位固定為零，行走保留原地踏步。
function cycle(id, title) {
  const walking = id === 'walk';
  const reach = id === 'read' || id === 'flowers';
  const len = 2 * Math.PI / (walking ? 6 : 1.35);
  const n = Math.ceil(len * 30);
  const times = Array.from({length:n+1}, (_, i) => i * len / n);
  const keys = times.map(time => {
    const wave = Math.sin(time * (walking ? 6 : 1.35));
    const angles = {
      head: [walking ? 0 : reach ? .18 : .04, .08 * wave, 0],
      spine: [walking ? .04 : id === 'flowers' ? .17 + .06 * wave : .02 * wave, 0, 0],
    };
    for (const [side, s] of [['left', 1], ['right', -1]]) {
      const step = walking ? s * wave : 0;
      angles[side+'UpperLeg'] = [.40 * step, 0, 0];
      angles[side+'LowerLeg'] = [Math.max(0, -step) * .42, 0, 0];
      angles[side+'UpperArm'] = [walking ? -step * .30 : reach ? -.45 : -.12, 0,
        -s * (id === 'stretch' ? -.68 - .45 * wave : 1.17)];
      angles[side+'LowerArm'] = [walking ? -.25 : reach ? -.72 - s * wave * .21 :
        id === 'tea' && s < 0 ? -1.1 - .5 * wave : -.18, 0, 0];
    }
    return angles;
  });
  const tracks = Object.keys(keys[0]).map(name => [name, 'rotation', times,
    keys.map(k => quat().setFromEuler(new Euler(...k[name])).toArray())]);
  const file = 'shared/basic/' + id + '.vrma';
  save(file, encode(bones, id, tracks));
  return { id, file, title, seconds: len };
}
const basic = Object.entries({
  stand:'站立待機', walk:'原地步行', read:'閱讀', stretch:'伸展', flowers:'賞花', tea:'品茶',
}).map(entry => cycle(...entry));

function convert(actor, role, file, samples, name, floor) {
  const reverse = new Map(Object.entries(actor.map).map(([key, [node]]) => [node, key]));
  const flip = a => a.map((n, j) => actor.version === '0' && (j === 0 || j === 2) ? -n : n);
  const rig = Object.entries(actor.map).map(([key, [, up]]) => ({
    name: key, parent: reverse.get(up) ?? null, offset: flip(actor.rest[key].position),
  }));
  const scale = actor.scale[0];
  const origin = [samples[0][role].p[0], floor, samples[0][role].p[2]];
  const times = samples.map(row => row[0]);
  const pathKeys = samples.map(row => vec(...row[role].p).sub(vec(...origin)).divideScalar(scale).toArray());
  const tracks = [['hips', 'translation', times, pathKeys]];
  rig.forEach(({name}, i) => {
    if (name.endsWith('Eye')) return;
    let last;
    const keys = samples.map(row => {
      const { r, q } = row[role];
      const value = quat(...flip(r[i]));
      if (name === 'hips') value.premultiply(quat(...q));
      value.normalize();
      if (last && value.dot(last) < 0) value.fromArray(value.toArray().map(n => -n));
      last = value;
      return value.toArray();
    });
    const fixed = keys.every(k => k.every((v, j) => Math.abs(v - keys[0][j]) < 1e-8));
    tracks.push([name, 'rotation', fixed ? [0, times.at(-1)] : times, fixed ? [keys[0], keys.at(-1)] : keys]);
  });
  save(file, encode(rig, name, tracks));
  return { file, scale, origin };
}

const pairs = previous?.pairs ?? shows.map(({id, title, len, ids, activity=id, modes}) => {
  const links = rooms.filter(room => room.groups.includes(id)).map(room => room.id);
  if (!links.length || !/^[a-z]+(?:-left|-right)?$/.test(id)) throw Error('尚未分類 ' + id);
  const room = id === 'bath' ? '1f_wash' : links[0];
  const floor = outdoor.has(room) ? 0 : room.startsWith('2f') ? 3.6 : .60;
  const frames = read(id + '.frames');
  if (Math.abs(frames.at(-1)[0]-len) > 1e-7 || frames.length !== 1 + Math.ceil(len * 15)) throw Error(id);
  const clips = actors.flatMap((actor, k) => {
    if (!frames.some(row => row[k+1]?.v)) return [];
    if (!frames.every(row => row[k+1]?.v)) throw Error(id + ' 角色中途切換可見性');

    const key = id + '-' + 'ABC'[k];
    return convert(actor, k+1, 'rooms/' + room + '/' + key + '.vrma', frames, key, floor);
  });
  const names = {kneel:'跪坐', left:'左側坐', right:'右側坐'};
  const variation = modes ? ' · A '+names[modes[0]]+'、B '+names[modes[1]] : '';
  return {id, title:title+variation, activity, modes, rooms:links, objects:ids, seconds:len, samples:frames.length, clips};
});
const groupIds = new Set(rooms.flatMap(room=>room.groups));
if (new Set(pairs.map(p => p.activity)).size !== 21 || pairs.length !== groupIds.size ||
    new Set(pairs.map(p => p.id)).size !== pairs.length) throw Error('場景不完整');
const { floors } = require('../../docs/design/pet-house-floorplan.json');
const ids = Object.values(floors).flatMap(f=>f.rooms.map(v=>v.id)).filter(id=>!id.startsWith('2f_void_'));
if (rooms.length !== ids.length || !ids.every(id=>rooms.some(r=>r.id===id))) throw Error('平面圖分區不符');
for (const p of pairs) {
  p.rooms = rooms.filter(r=>r.groups.includes(p.id)).map(r=>r.id);
  if (!p.rooms.length || p.clips.length !== ({ cook:1, cleanup:1, sleep:3, serve:3 }[p.id] ?? 2) || p.clips.some(c=>!fs.existsSync(path.join(root, c.file)))) {
    throw Error('缺少房間或骨架 ' + p.id);
  }
}
const catalog = {schema:2, space:'VRM1', unit:'m', sourceSHA256:digest, rooms, basic, pairs, seats};
json('catalog.json', catalog);
for (const room of rooms) {
  const files = [
    ...(room.basic.length ? ['shared/basic.blend'] : []),
    ...(room.seats.length ? ['shared/chairs.blend'] : []),
    ...basic.filter(p => room.basic.includes(p.id)).map(p => p.file),
    ...seats.filter(p => room.seats.includes(p.id)).map(p => p.file),
    ...pairs.filter(p => room.groups.includes(p.id)).flatMap(p => [
      p.clips[0].file.replace('-A.vrma', '.blend'), ...p.clips.map(c => c.file),
    ]),
  ];
  json('rooms/' + room.id + '/index.json', {title:room.title, catalog:'../../catalog.json',
    files:files.map(f => path.posix.relative('rooms/' + room.id, f))});
}
console.log(rooms.length, pairs.length, seats.length, basic.length);
