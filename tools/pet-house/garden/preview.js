import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { kitten, butterfly } from './kitten.js';
import { start, visit, umbrella, advance } from './walk.mjs';

const $ = (selector) => document.querySelector(selector);
const canvas = $('canvas');
const hint = $('#hint');
const status = $('#status');
const state = start();
const buttons = Array.from({ length: 6 }, (_, index) => {
  const button = document.createElement('button');
  button.textContent = index + 1;
  button.setAttribute('aria-label', '走到第 ' + (index + 1) + ' 塊踏石');
  button.onclick = () => visit(state, index + 1);
  $('#stones').append(button);
  return button;
});
for (const button of document.querySelectorAll('button')) button.disabled = true;

function lighting(scene, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const sun = new THREE.DirectionalLight(0xffefd5, 2.03);
  sun.position.set(13, 9, 12);
  sun.target.position.set(17.4, 0, 7.8);
  Object.assign(sun.shadow.camera, { left: -4.4, right: 4.4, top: 4.4, bottom: -4.4, near: 2, far: 18 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .009;
  sun.shadow.bias = -.00015;
  sun.shadow.mapSize.set(1536,1536);
  sun.castShadow = true;
  scene.add(new THREE.HemisphereLight(0xfff9ec, 0xf5d8bf, 1.66), sun, sun.target);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(30,30), new THREE.ShadowMaterial({ opacity:.13 }));
  plane.rotation.x = -Math.PI/2;
  plane.receiveShadow = true;
  plane.position.set(17.4,-.065,7.8);
  scene.add(plane);
  // 展示底座只在預覽中出現，補上單獨取出的地面下緣。
  for (const [w,h,d,y,c] of [[5.51,.14,4.71,.005,0x57382b],[5.65,.237,4.85,.154,0xaa7040]]) {
    const slab = new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,.042), new THREE.MeshStandardMaterial({color:c}));
    slab.position.set(17.4,y,7.8);
    slab.castShadow = true;
    scene.add(slab);
  }
}

function frame(renderer, camera) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w,h,false);
  const ratio = w/h;
  const height = Math.max(7.42, 7.8/ratio);
  Object.assign(camera, { left:-height*ratio/2, right:height*ratio/2, top:height/2, bottom:-height/2 });
  camera.updateProjectionMatrix();
}

function describe(moving) {
  const { point, destination, target, shade } = state;
  let text;
  if (!moving && point === destination) {
    if (point <= 6) text = '停在第 ' + point + ' 塊踏石';
    else if (point === 7) text = '在草叢邊探一探';
    else if (point === 8) text = '在木台前等你';
    else text = shade === 0 ? '在傘下打個盹' : '在木台上打盹';
  } else if (point > 8) text = destination > point ? '跳上木台' : '跳下木台';
  else if (point > 6) text = '輕輕穿過草叢';
  else text = destination > point ? '沿著踏石往前走' : '沿著踏石往回走';
  if (status.textContent !== text) status.textContent = text;
  const phase = shade === target ? ['已撐開','原地收合','已收進傘筒'][target]
    : shade > 1 ? (target === 2 ? '收納中' : '安裝中')
    : target === 0 ? '撐開中' : '收合中';
  if ($('#shadeStatus').textContent !== phase) $('#shadeStatus').textContent = phase;
  $('#trip span').textContent = destination === 10 ? '沿原路回來' : target === 0 ? '去傘下休息' : '去木台休息';
  $('#trip svg').style.transform = destination === 10 ? 'rotate(180deg)' : '';
  $('#fold').textContent = ['原地收合','撐傘','裝回並撐傘'][target];
  $('#detach').textContent = target === 2 ? '只裝回' : '收進傘筒';
  for (const [i, b] of buttons.entries()) {
    b.setAttribute('aria-pressed', String(i+1 === Math.round(point)));
    b.toggleAttribute('data-next', i+1 === destination && i+1 !== Math.round(point));
  }
}

async function main() {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha:true, antialias:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-4,4,4,-4,.1,60);
  const focus = new THREE.Vector3(17.4,.82,7.8);
  camera.position.copy(focus).add(new THREE.Vector3(-4.6,10,11));
  camera.lookAt(focus);
  const bytes = Uint8Array.from(atob($('#asset').textContent.trim()), (c) => c.charCodeAt(0));
  const { scene: model, animations } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const named = (name) => model.getObjectByName(name);
  const shade = named('1f_side_parasol');
  const guide = named('spot_side_garden');
  const grass = model.children.filter((obj) => obj.userData.brush !== undefined);
  const trailGrass = named('1f_yard_grass_28');
  const plants = new Map();
  for (const obj of grass) {
    const leaves = [];
    obj.traverse((mesh) => {
      if (mesh.morphTargetDictionary?.Brush !== undefined) leaves.push(mesh);
    });
    if (!leaves.length) throw Error('下草缺少變形資料 ' + obj.name);
    plants.set(obj, { leaves, last: -5 });
  }
  const cat = kitten();
  const moth = butterfly();
  scene.add(model,cat.root,moth.root);
  lighting(scene, renderer);
  model.traverse((item) => {
    if (!item.isMesh) return;
    item.castShadow = true;
    item.receiveShadow = true;
    if (item.material.map) item.material.map.anisotropy = 4;
  });

  // 直接取用正式匯出的內插曲線，收合與拔出分開播放，允許中途反向。
  const track = (name, channel) => {
    const clip = animations.find((a) => a.name === '1f_side_' + name);
    const sample = clip.tracks.find((t) => t.name.endsWith('.' + channel)).createInterpolant();
    return { duration:clip.duration, at: (t) => sample.evaluate(t * clip.duration) };
  };
  const walk = track('garden_walk', 'position');
  const fold = track('parasol_close', 'morphTargetInfluences');
  const detach = track('parasol_detach', 'position');
  const turn = track('parasol_detach', 'quaternion');
  const shadeParts = [];
  shade.traverse((item) => {
    if (item.morphTargetInfluences) shadeParts.push(item);
  });
  if (!shadeParts.length || !plants.has(trailGrass)) throw Error('缺少傘面或下草');
  let time = 0;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = () => umbrella(state, state.target === 0 ? 1 : 0);
  const stow = () => umbrella(state, state.target === 2 ? 0 : 2);
  const touchGrass = (obj) => {
    plants.get(obj).last = time;
    if (!still.matches) moth.fly(obj,time);
  };
  const explore = () => {
    if (state.point === 7) touchGrass(trailGrass);
    visit(state,7);
  };
  const onDeck = () => visit(state,10);
  const targets = new Map([
    [named('1f_side_deck'), ['上木台休息', onDeck]],
    [shade, ['遮陽傘', stow]],
    [named('1f_side_parasol_holder'), ['收進傘筒／裝回', stow]],
    [named('1f_side_parasol_base'), ['木台傘座', () => umbrella(state,0)]],
  ]);
  for (const plant of grass) targets.set(plant,['撥動草葉', plant === trailGrass ? explore : () => touchGrass(plant)]);
  for (const obj of model.children) {
    const step = obj.userData.step_number;
    if (step) targets.set(obj, ['第 ' + step + ' 塊踏石', () => visit(state,step)]);
  }
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let hover;
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    pointer.set(x / rect.width * 2 - 1, 1 - y / rect.height * 2);
    ray.setFromCamera(pointer,camera);
    const hit = ray.intersectObjects([...targets.keys()])[0];
    let obj = hit?.object;
    while (obj && !targets.has(obj)) obj = obj.parent;
    // 細葉之間的空隙也能點到，已命中的踏石與木台優先。
    if (!obj) {
      let nearest = 16;
      for (const plant of grass) {
        const mid = plant.position.clone();
        mid.y += .17;
        mid.project(camera);
        const distance = Math.hypot((mid.x-pointer.x)*rect.width/2,(mid.y-pointer.y)*rect.height/2);
        if (distance < nearest) {
          nearest = distance;
          obj = plant;
        }
      }
    }
    if (event.type === 'click') {
      if (obj) targets.get(obj)[1]();
      hint.hidden = true;
      return;
    }
    if (event.pointerType !== 'mouse') return;
    if (obj !== hover && plants.has(obj)) touchGrass(obj);
    hover = obj;
    canvas.style.cursor = obj ? 'pointer' : '';
    hint.hidden = !obj;
    if (obj) {
      hint.textContent = targets.get(obj)[0];
      hint.style.top = Math.max(53,y)+'px';
      hint.style.left = THREE.MathUtils.clamp(x,64,rect.width-64)+'px';
    }
  }
  canvas.addEventListener('pointermove',pick);
  canvas.addEventListener('click',pick);
  canvas.addEventListener('pointerleave', () => { hover = null; hint.hidden = true; });
  $('#trip').onclick = () => visit(state, state.destination === 10 ? 1 : 10);
  $('#fold').onclick = toggle;
  $('#detach').onclick = () => umbrella(state, state.target === 2 ? 1 : 2);
  $('#brush').onclick = explore;
  const face = Math.atan2(camera.position.x-focus.x,camera.position.z-focus.z);
  $('#reset').onclick = () => {
    Object.assign(state,start());
    cat.root.rotation.y = face;
    moth.root.visible = false;
    for (const plant of plants.values()) plant.last = -5;
  };
  cat.root.rotation.y = face;
  const resize = () => frame(renderer,camera);
  new ResizeObserver(resize).observe(canvas);
  resize();
  let previous = 0, lastDisplay = '', settledAt = 0;
  const previousPoint = new THREE.Vector3();
  function draw(now) {
    requestAnimationFrame(draw);
    const idle = state.point === state.destination && state.shade === state.target && !moth.root.visible;
    if (document.hidden || now - previous < (idle && now-settledAt > 900 ? 1000/12 : 1000/45)) return;
    if (!idle) settledAt = now;
    const dt = Math.min((now-previous)/1000,.12);
    previous = now;
    time += dt;
    const before = state.point;
    previousPoint.fromArray(walk.at((before-1)/9));
    advance(state,dt,walk.duration,fold.duration,detach.duration);
    const { point, shade: amount } = state;
    const moving = point !== before;
    const lift = Math.max(0,amount-1);
    shade.position.fromArray(detach.at(lift));
    shade.quaternion.fromArray(turn.at(lift));
    const weights = fold.at(Math.min(1,amount));
    for (const part of shadeParts) {
      for (let i = 0; i < weights.length; i++) part.morphTargetInfluences[i] = weights[i];
    }
    if ((before < 7 && point >= 7) || (before > 7 && point <= 7)) touchGrass(trailGrass);
    moth.pose(time);
    const bend = 1 - THREE.MathUtils.smoothstep(Math.abs(point-7),0,.53);
    for (const [plant, {leaves,last}] of plants) {
      const age = time - last;
      const wave = age < .95 ? Math.sin(Math.PI * Math.sqrt(age / .95)) : 0;
      for (const mesh of leaves) {
        mesh.morphTargetInfluences[mesh.morphTargetDictionary.Brush] = Math.max(plant === trailGrass ? bend : 0, wave);
      }
    }
    guide.position.fromArray(walk.at((point-1)/9));
    cat.root.position.copy(guide.position);
    const dir = previousPoint.sub(guide.position);
    const yaw = moving ? Math.atan2(-dir.x,-dir.z) : point === 7 ? 1.13 : face;
    const delta = yaw-cat.root.rotation.y;
    cat.root.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta))*(1-Math.exp(-dt*10));
    cat.pose(still.matches ? 1 : time,point,moving,bend*(moth.root.visible ? -.24 : .93),point === 10,dt);
    const key = [Math.round(point),point>6,point>8,state.destination,moving,state.target,amount>1,amount===state.target,amount===1].join();
    if (lastDisplay !== key) {
      describe(moving);
      lastDisplay = key;
    }
    renderer.render(scene,camera);
  }
  draw(performance.now());
  for (const button of document.querySelectorAll('button')) button.disabled = false;
}

main().catch((error) => {
  status.textContent = '庭院載入失敗，請確認瀏覽器已啟用 WebGL 2。';
  console.error(error);
});
