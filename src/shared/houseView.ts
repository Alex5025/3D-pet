/** 水平角以正面為 0，俯角從水平線向下量，單位為度。 */
export interface HouseView {
  readonly yaw: number;
  readonly tilt: number;
}

export const HOUSE_VIEW_LIMITS = {
  yaw: { min: -30, max: 30 },
  tilt: { min: 10, max: 30 },
} as const;

export const DEFAULT_HOUSE_VIEW: HouseView = { yaw: -20, tilt: 17 };

export function sameHouseView(a: HouseView, b: HouseView): boolean {
  return a.yaw === b.yaw && a.tilt === b.tilt;
}

export function isHouseView(value: unknown): value is HouseView {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2) return false;
  const view = value as Partial<HouseView>;
  return (['yaw', 'tilt'] as const).every(key => {
    const angle = view[key];
    const { min, max } = HOUSE_VIEW_LIMITS[key];
    return Object.hasOwn(view, key) && typeof angle === 'number' && Number.isInteger(angle) && angle >= min && angle <= max;
  });
}
