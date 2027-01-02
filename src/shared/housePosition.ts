/** 小屋在所選螢幕可移動範圍內的百分比，從左上角開始計算。 */
export interface HousePosition {
  readonly x: number;
  readonly y: number;
}

export const DEFAULT_HOUSE_POSITION: HousePosition = { x: 100, y: 100 };

function isPercent(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function isHousePosition(value: unknown): value is HousePosition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  const { x, y } = value as Partial<HousePosition>;
  return keys.length === 2 && keys.includes('x') && keys.includes('y') && isPercent(x) && isPercent(y);
}
