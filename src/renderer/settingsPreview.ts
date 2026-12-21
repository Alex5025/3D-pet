import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Vector3 } from 'three';
import type { PetProfile, Sway, WardrobeItem } from '../preload/index';
import { t } from '../shared/i18n';
import { createViewer, type Lighting, type Viewer } from './viewer';
import { applyWardrobe, highlightWardrobe, wardrobeItems } from './wardrobe';

interface PreviewState {
  highlight: string | null;
  profile: PetProfile | null;
  modelToken?: string;
  sway: Sway;
  lighting: Lighting;
  wardrobe: Record<string, boolean>;
}

export function createSettingsPreview(container: HTMLElement, status: HTMLElement,
  onModel: (token: string, items: WardrobeItem[] | null) => void,
  onMotion: (file: string | null, error?: boolean) => void) {
  let viewer: Viewer | undefined;
  let controls: OrbitControls | undefined;
  let state: PreviewState | undefined;
  let key = '';
  let generation = 0;
  let suspended = false;
  let closed = false;
  let failed = false;
  let lastWardrobe = '';

  let highlighted: string | null = null;
  let restore: (() => void) | undefined;
  function clearHighlight(): void {
    restore?.();
    restore = undefined;
    highlighted = null;
  }

  // 短暫水平位移，讓原本靜止的模型也能透過彈簧骨骼展示晃動。
  let swayFrame = 0;
  function sampleSway(): void {
    const instance = viewer;
    if (!instance?.currentVrm() || swayFrame) return;
    const start = performance.now();
    const move = (now: number): void => {
      const t = Math.min(1, Math.max(0, (now - start) / 850));
      instance.root.position.x = t === 1 ? 0 : 0.012 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t);
      instance.wake();
      swayFrame = t === 1 ? 0 : requestAnimationFrame(move);
    };
    swayFrame = requestAnimationFrame(move);
  }

  let playId = 0;
  function stop(): void {
    playId++;
    cancelAnimationFrame(swayFrame);
    swayFrame = 0;
    if (viewer) viewer.root.position.x = 0;
    viewer?.stopVRMA();
    onMotion(null);
  }

  async function play(file: string, pose = false): Promise<void> {
    stop();
    if (!file) return;
    const instance = viewer;
    if (!instance?.currentVrm()) { onMotion(null, true); return; }
    const id = playId;
    onMotion(file);
    try {
      const bytes = await window.pet.getPreviewMotion(file);
      if (id !== playId) return;
      if (!bytes) throw Error('MOTION_UNAVAILABLE');
      await instance.playVRMA(bytes, false, pose ? undefined : () => {
        if (id === playId) stop();
      });
    } catch {
      if (id !== playId) return;
      stop();
      onMotion(null, true);
    }
  }

  function release(): void {
    stop();
    clearHighlight();
    generation++;
    controls?.dispose();
    controls = undefined;
    void viewer?.dispose();
    viewer = undefined;
    lastWardrobe = '';
    key = '';
    failed = false;
  }

  function apply(): void {
    if (!viewer?.currentVrm() || !state) return;
    viewer.setLighting(state.lighting);
    viewer.setSway(state.sway);
    const wardrobe = JSON.stringify(state.wardrobe);
    if (highlighted !== state.highlight || lastWardrobe !== wardrobe) clearHighlight();
    if (lastWardrobe !== wardrobe) {
      applyWardrobe(viewer, state.wardrobe);
      lastWardrobe = wardrobe;
    }
    if (state.highlight && !highlighted) {
      highlighted = state.highlight;
      restore = highlightWardrobe(viewer, highlighted);
    }
  }

  async function load(profile: PetProfile, request: number): Promise<void> {
    const token = state?.modelToken;
    try {
      const bytes = await window.pet.getSettingsPreviewVrm(profile.id, profile.characterRevision ?? 0, token);
      if (generation !== request) return;
      if (!bytes) throw Error('PREVIEW_UNAVAILABLE');
      const instance = createViewer({ transparent: true, container });
      viewer = instance;
      const vrm = await instance.loadFromBuffer(bytes);
      if (generation !== request) return;

      // 用頭骨高度估計身高，避免表情變形的包圍盒讓角色縮得太小。
      const head = vrm.humanoid.getNormalizedBoneNode('head')?.getWorldPosition(new Vector3()).y;
      const height = head && head > 0 ? head * 1.15 : 2;
      const camera = instance.camera;
      // 直式畫布也要容納張開的雙手，預留指尖與晃動空間。
      const hands = (['leftHand', 'rightHand'] as const).map(bone =>
        Math.abs(vrm.humanoid.getNormalizedBoneNode(bone)?.getWorldPosition(new Vector3()).x ?? 0));
      const halfHeight = Math.max(height * 0.56, (Math.max(...hands) + height * 0.13) / camera.aspect);
      const distance = halfHeight / Math.tan(camera.fov * Math.PI / 360);
      camera.position.set(0, height / 2, distance);
      controls = new OrbitControls(camera, instance.renderer.domElement);
      controls.target.set(0, height / 2, 0);
      controls.enablePan = false;
      controls.minDistance = distance * 0.25;
      controls.maxDistance = distance * 1.6;
      controls.addEventListener('change', instance.wake);
      controls.update();
      instance.enableRootMotionSway();
      apply();
      // 只在載入時計算一次，讓指尖貼近框內左右邊緣，之後保留使用者的縮放。
      instance.requestAlphaScan((widthRatio, heightRatio) => {
        if (generation !== request || !controls) return;
        const scale = Math.max(widthRatio / 0.98, heightRatio / 0.95, 0.6);
        camera.position.z = distance * scale;
        controls.update();
        instance.wake();
      });
      status.textContent = t('settings.previewHint');
      if (token) onModel(token, wardrobeItems(instance));
    } catch {
      if (generation !== request) return;
      const failedKey = key;
      release();
      key = failedKey;
      failed = true;
      status.textContent = t('settings.loadFailed');
      if (token) onModel(token, null);
    }
  }

  function refresh(): void {
    const profile = state?.profile;
    if (closed || suspended || document.hidden || container.hidden || !profile?.enabled || !profile.characterReady || profile.characterError) {
      release();
      status.textContent = profile?.characterError ? t('settings.loadFailed') : t('settings.previewUnavailable');
      return;
    }
    const next = JSON.stringify([profile.id, profile.characterId, profile.characterRevision, profile.vrmPath, state?.modelToken]);
    if (key !== next) {
      release();
      key = next;
      void load(profile, generation);
    }
    status.textContent = failed ? t('settings.loadFailed') : controls ? t('settings.previewHint') : t('settings.previewLoading');
    apply();
  }

  document.addEventListener('visibilitychange', refresh);
  window.pet.onPowerProfile(({ paused }) => {
    suspended = paused;
    refresh();
  });
  window.addEventListener('pagehide', () => {
    closed = true;
    document.removeEventListener('visibilitychange', refresh);
    release();
  }, { once: true });

  return { play, stop, sampleSway, update(next: PreviewState) { state = next; refresh(); } };
}
