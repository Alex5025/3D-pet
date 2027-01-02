/** 滑桿最大值以螢幕面積為準，寬高使用相同的縮放比例。 */
export const MAX_HOUSE_AREA_PERCENT = 65;
export const MAX_HOUSE_SCREEN_RATIO = Math.sqrt(MAX_HOUSE_AREA_PERCENT / 100);
export const MIN_HOUSE_SIZE = 20;
export const DEFAULT_HOUSE_SIZE = 40;
export const MAX_HOUSE_SIZE = 100;

export function isHouseSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_HOUSE_SIZE && value <= MAX_HOUSE_SIZE;
}

export function houseScreenRatio(size: number): number {
  return (isHouseSize(size) ? size : DEFAULT_HOUSE_SIZE) * MAX_HOUSE_SCREEN_RATIO / MAX_HOUSE_SIZE;
}
