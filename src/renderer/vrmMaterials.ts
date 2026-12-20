import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

/** MMD 轉製模型以 + 結尾的球面反光層需加法混合，否則會遮住底色。 */
export function fixSphereOverlayMaterials(target: VRM): void {
  target.scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!/\+\s*(\(.*\))?$/.test(material.name ?? '')) continue;
      material.blending = THREE.AdditiveBlending;
      material.transparent = true;
      material.depthWrite = false;
      material.needsUpdate = true;
    }
  });
}
