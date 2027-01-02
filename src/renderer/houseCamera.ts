import * as THREE from 'three';
import { DEFAULT_HOUSE_VIEW, sameHouseView, type HouseView } from '../shared/houseView';

/** 相機繞小屋中心移動。將外框八角投影到相機座標，橫直螢幕都保留完整構圖。 */
export function frameHouseCamera(
  camera: THREE.OrthographicCamera, bounds: THREE.Box3, aspect: number, view: HouseView,
): void {
  const center = bounds.getCenter(new THREE.Vector3());
  const diagonal = bounds.max.distanceTo(bounds.min);
  const { degToRad } = THREE.MathUtils;
  // 原始視角在面板上以整數顯示，還原時保留設計圖的精確方向。
  const direction = sameHouseView(view, DEFAULT_HOUSE_VIEW)
    ? new THREE.Vector3(-0.36, 0.324, 1)
    : new THREE.Vector3().setFromSphericalCoords(1, degToRad(90 - view.tilt), degToRad(view.yaw));
  camera.position.copy(center).add(direction.setLength(diagonal + 5));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const projected = bounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new THREE.Vector3());
  const halfHeight = Math.max(projected.y, projected.x / aspect) * 0.52;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.left = -halfHeight * aspect;
  camera.right = halfHeight * aspect;
  camera.far = 3 * diagonal + 20;
  camera.updateProjectionMatrix();
}
