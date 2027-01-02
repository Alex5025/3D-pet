import { MAX_HOUSE_SCREEN_RATIO } from './houseSize';

export const HOUSE_QUALITY = {
  high: { scale: 1, idleFps: 30, textureSize: 2048, shadowSize: 2048 },
  medium: { scale: 0.75, idleFps: 24, textureSize: 1024, shadowSize: 1024 },
  low: { scale: 0.5, idleFps: 15, textureSize: 512, shadowSize: 0 },
} as const;

export type HouseQuality = keyof typeof HOUSE_QUALITY;
export const DEFAULT_HOUSE_QUALITY: HouseQuality = 'medium';

export function isHouseQuality(value: unknown): value is HouseQuality {
  return typeof value === 'string' && Object.hasOwn(HOUSE_QUALITY, value);
}

// 以 16 吋 MacBook 的邏輯尺寸為基準，先取整數視窗尺寸，再換算 Retina 像素。
const maxWidth = Math.floor(1728 * MAX_HOUSE_SCREEN_RATIO) * 2;
const maxHeight = Math.floor(1117 * MAX_HOUSE_SCREEN_RATIO) * 2;

/** 以視窗實際像素為基準，維持長寬比並限制繪圖負載。 */
export function houseResolution(width: number, height: number, pixelRatio: number, quality: HouseQuality) {
  const scale = Math.min(pixelRatio, 2, maxWidth / width, maxHeight / height) * HOUSE_QUALITY[quality].scale;
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
