/// <reference types="vite/client" />
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMUtils } from '@pixiv/three-vrm';
import type { ActivitySpot } from './petHouseScene';
import { houseTextures, separateBackground } from './houseRenderer';

// 只打包日式小屋主模型，避免連帶收錄骨架庫和編輯素材。
const models = import.meta.glob<string>('../../models/pet-house/pet-house.glb', {
  eager: true, query: '?url', import: 'default',
});

export async function loadDiorama() {
  const url = Object.values(models)[0];
  if (!url) return null;
  const { scene: room, animations } = await new GLTFLoader().loadAsync(url);
  const spots: ActivitySpot[] = [];
  const starts: number[] = [];
  const destinations = new Map<number, number>();
  // 只沿設計圖指定的同一條動線走動，避免沿用簡易房間的環狀路線穿牆或跨樓層。
  for (const name of ['stargaze_rail_patrol', 'study_bookshelf_patrol', 'kitchen_chef_patrol']) {
    const start = room.getObjectByName(name);
    const end = room.getObjectByName(name + '_end');
    if (!start || !end) continue;
    const i = spots.length;
    // 從露台右側出發，避免一開始就被臥室牆遮住。
    starts.push(name === 'stargaze_rail_patrol' ? i + 1 : i);
    for (const node of [start, end]) {
      spots.push({ position: node.getWorldPosition(new THREE.Vector3()), facing: 0,
        activity: name === 'study_bookshelf_patrol' ? 'read' : 'stretch' });
    }
    destinations.set(i, i + 1);
    destinations.set(i + 1, i);
  }
  room.traverse(node => {
    if (!node.name.startsWith('spot_') || node.userData.pose !== 'stand') return;
    starts.push(spots.length);
    spots.push({ position: node.getWorldPosition(new THREE.Vector3()), facing: 0, activity: 'flowers' });
  });
  if (!starts.length) { VRMUtils.deepDispose(room); return null; }
  const mixer = new THREE.AnimationMixer(room);
  const ambient = animations.filter(clip => /^1f_(?:koi_\d+_(?:route|swim)|.+_flow)$/.test(clip.name));
  separateBackground(room, ambient);
  for (const clip of ambient) mixer.clipAction(clip).play();
  return { room, spots, starts, destinations, mixer, textures: houseTextures(room) };
}
