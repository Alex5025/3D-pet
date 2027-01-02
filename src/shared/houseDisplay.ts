import { isHousePosition, type HousePosition } from './housePosition';
import { isHouseQuality, type HouseQuality } from './houseQuality';
import { isHouseSize } from './houseSize';
import { DEFAULT_HOUSE_VIEW, isHouseView, type HouseView } from './houseView';

export interface HouseProfile {
  size: number;
  quality: HouseQuality;
  position: HousePosition;
  view: HouseView;
}

export interface HouseSettings {
  houseDisplayId?: number;
  houseProfiles?: Record<number, HouseProfile>;
  /** 舊版全域值只作為尚未設定過的螢幕初始值。 */
  houseSize?: number;
  houseQuality?: HouseQuality;
  housePosition?: HousePosition;
}

export interface HouseDisplays {
  /** null 表示跟隨系統主螢幕。拔除指定螢幕時保留原本選擇。 */
  selectedId: number | null;
  activeId: number;
  profile: HouseProfile;
  displays: Array<{ id: number; label: string; primary: boolean; width: number; height: number }>;
}

export function isHouseDisplayId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value !== -1;
}

export function readHouseProfiles(value: unknown): HouseSettings['houseProfiles'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const result: Record<number, HouseProfile> = {};
  for (const [key, item] of Object.entries(value)) {
    const id = Number(key);
    if (!isHouseDisplayId(id) || String(id) !== key || !item || typeof item !== 'object') continue;
    const { size, quality, position, view } = item as Partial<HouseProfile>;
    if (isHouseSize(size) && isHouseQuality(quality) && isHousePosition(position)) {
      // 舊螢幕設定沒有視角，僅補回這一項，保留其他設定。
      result[id] = { size, quality, position, view: isHouseView(view) ? view : DEFAULT_HOUSE_VIEW };
    }
  }
  return Object.keys(result).length ? result : undefined;
}
