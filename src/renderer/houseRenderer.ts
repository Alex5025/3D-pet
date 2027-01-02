import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { HOUSE_QUALITY, houseResolution, type HouseQuality } from '../shared/houseQuality';

const STATIC_LAYER = 1;

/** 透明材質要和角色、水面一起排序。動畫節點下的所有子網格都保持動態。 */
export function separateBackground(room: THREE.Group, clips: THREE.AnimationClip[]): void {
  room.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
    if (!materials.some(m => m.transparent)) object.layers.set(STATIC_LAYER);
  });
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const { nodeName } = THREE.PropertyBinding.parseTrackName(track.name);
      room.getObjectByName(nodeName)?.traverse(object => object.layers.set(0));
    }
  }
}

/** 只調整小屋的貼圖。保留原始解碼結果，升回高清時不放大低解析圖，也不重新下載。 */
export function houseTextures(room: THREE.Group) {
  const images = new Map<THREE.Source, { original: ImageBitmap | HTMLImageElement; maps: Set<THREE.Texture> }>();
  room.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const entry of Object.values(material)) {
        if (!(entry instanceof THREE.Texture)) continue;
        const original = entry.image;
        if (!(original instanceof ImageBitmap || original instanceof HTMLImageElement)) continue;
        if (Math.max(original.width, original.height) <= HOUSE_QUALITY.low.textureSize) continue;
        const source = images.get(entry.source) ?? { original, maps: new Set<THREE.Texture>() };
        source.maps.add(entry);
        images.set(entry.source, source);
      }
    }
  });
  return (quality: HouseQuality) => {
    for (const [source, { original, maps }] of images) {
      const ratio = Math.min(1, HOUSE_QUALITY[quality].textureSize / Math.max(original.width, original.height));
      const width = Math.max(1, Math.round(original.width * ratio));
      const height = Math.max(1, Math.round(original.height * ratio));
      if (source.data.width === width && source.data.height === height) continue;
      if (ratio < 1) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(original, 0, 0, width, height);
        source.data = canvas;
      } else {
        source.data = original;
      }
      for (const texture of maps) {
        texture.dispose();
        texture.needsUpdate = true;
      }
    }
  };
}

export function createHouseRenderer(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, powerPreference: 'low-power' });
  document.body.append(renderer.domElement);
  scene.add(sun.target);
  for (const child of scene.children) if (child instanceof THREE.Light) child.layers.enable(STATIC_LAYER);
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.normalBias = 0.025;
  sun.shadow.bias = -0.00035;
  const color = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
  const display = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const output = new OutputPass();
  const fxaa = new ShaderPass(FXAAShader);
  fxaa.renderToScreen = true;
  const background = new THREE.WebGLRenderTarget(1, 1, {
    colorSpace: THREE.SRGBColorSpace, depthTexture: new THREE.DepthTexture(1, 1),
  });
  // 一起保存顏色與深度，讓角色仍能走到欄杆後方、魚仍能游到橋下。
  const backdrop = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { image: { value: background.texture }, depth: { value: background.depthTexture } },
    depthFunc: THREE.AlwaysDepth,
    vertexShader: FXAAShader.vertexShader,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D image, depth;
      void main() {
        gl_FragColor = texture2D(image, vUv);
        gl_FragDepth = texture2D(depth, vUv).r;
      }`,
  }));
  let cacheEnabled = false, refresh = true;
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    refresh = renderer.shadowMap.needsUpdate = true;
    render();
  });

  // 抗鋸齒在離屏緩衝區切換，WebGL 上下文、模型和動畫都保留。
  function resize(quality: HouseQuality): void {
    const { width, height } = houseResolution(innerWidth, innerHeight, devicePixelRatio, quality);
    renderer.setSize(width, height, false);
    const samples = quality === 'high' ? Math.min(4, renderer.capabilities.maxSamples) : 0;
    if (color.samples !== samples) {
      color.dispose();
      color.samples = samples;
    }
    color.setSize(width, height);
    display.setSize(width, height);
    if (cacheEnabled) background.setSize(width, height);
    refresh = true;
    output.renderToScreen = samples > 0;
    fxaa.uniforms.resolution.value.set(1 / width, 1 / height);
  }

  // 房屋只在載入和切換畫質時重算靜態陰影，水紋和角色不寫入陰影圖。
  function configureRoom(room: THREE.Group, bounds: THREE.Box3, quality: HouseQuality, isDiorama: boolean): void {
    renderer.domElement.dataset.room = isDiorama ? 'diorama' : 'simple';
    cacheEnabled = isDiorama && quality !== 'high';
    if (!cacheEnabled) background.dispose();
    camera.layers.set(0);
    if (!cacheEnabled) camera.layers.enable(STATIC_LAYER);
    const size = HOUSE_QUALITY[quality].shadowSize;
    if (sun.shadow.map && sun.shadow.map.width !== size) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    renderer.shadowMap.enabled = sun.castShadow = size > 0;
    if (!size) return;
    room.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.receiveShadow = true;
      const mats: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
      object.castShadow = isDiorama ? object.layers.isEnabled(STATIC_LAYER) : !mats.some(m => m.transparent);
    });
    const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
    bounds.getCenter(sun.target.position);
    sun.position.set(-3, 6, 4).setLength(radius * 2).add(sun.target.position);
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, far: radius * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  function invalidateBackground(): void {
    refresh = true;
  }

  function render(): void {
    if (cacheEnabled && refresh) {
      camera.layers.set(STATIC_LAYER);
      renderer.setRenderTarget(background);
      renderer.render(scene, camera);
      camera.layers.set(0);
      refresh = false;
    }
    renderer.setRenderTarget(color);
    if (cacheEnabled) {
      backdrop.render(renderer);
      renderer.autoClear = false;
    }
    renderer.render(scene, camera);
    renderer.autoClear = true;
    output.render(renderer, display, color, 0, false);
    if (!output.renderToScreen) fxaa.render(renderer, color, display, 0, false);
  }
  return { render, resize, configureRoom, invalidateBackground };
}
