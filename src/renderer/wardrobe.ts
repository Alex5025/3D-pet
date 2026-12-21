import type { WardrobeItem } from '../preload/index';
import type * as THREE from 'three';
import type { Viewer } from './viewer';

export function eachMaterial(
  viewer: Viewer,
  callback: (material: THREE.Material, baseName: string) => void
): void {
  const vrm = viewer.currentVrm();
  if (!vrm) return;
  vrm.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material.name) callback(material, material.name.replace(/ \(Outline\)$/i, ''));
    }
  });
}

export function isWardrobeMaterial(name: string): boolean {
  return !/skin|face|eye|mouth|brow|lash/i.test(name);
}

export function applyWardrobe(viewer: Viewer, states: Record<string, boolean>): void {
  eachMaterial(viewer, (material, base) => {
    if (isWardrobeMaterial(base)) material.visible = states[base] !== false;
  });
  viewer.wake();
}

/** 只暫時變更預覽實例的顏色與可見性，保留原始貼圖、透明度與描邊。 */
export function highlightWardrobe(viewer: Viewer, key: string): () => void {
  const restore: (() => void)[] = [];
  const seen = new Set<THREE.Material>();
  eachMaterial(viewer, (material, base) => {
    if (base !== key || seen.has(material) || !isWardrobeMaterial(base)) return;
    seen.add(material);
    const { visible } = material;
    const target = material as THREE.MeshStandardMaterial;
    const original = target.color?.clone();
    const emissive = target.emissive?.clone();
    material.visible = true;
    // 白色布料在強光下已接近飽和，只加發光色會看不出差異。
    target.color?.setHex(0x00365c);
    target.emissive?.setHex(0x00b8ff);
    restore.push(() => {
      material.visible = visible;
      if (original) target.color.copy(original);
      if (emissive) target.emissive.copy(emissive);
    });
  });
  viewer.wake();
  return () => {
    for (const reset of restore) reset();
    viewer.wake();
  };
}

export function wardrobeItems(viewer: Viewer): WardrobeItem[] {
  const seen = new Map<string, string>();
  eachMaterial(viewer, (_material, base) => {
    if (!isWardrobeMaterial(base) || seen.has(base)) return;
    const label = base
      .replace(/^[FN]\d+_\d+_?\d*_/i, '')
      .replace(/_(CLOTH|HAIR)(_\d+)?( \(Instance\))?$/i, '');
    seen.set(base, label || base);
  });
  return [...seen].map(([key, label]) => ({ key, label }));
}
