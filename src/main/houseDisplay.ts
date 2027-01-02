import { screen } from 'electron';
import type { HouseProfile, HouseSettings } from '../shared/houseDisplay';
import { DEFAULT_HOUSE_POSITION } from '../shared/housePosition';
import { DEFAULT_HOUSE_QUALITY } from '../shared/houseQuality';
import { DEFAULT_HOUSE_SIZE } from '../shared/houseSize';
import { DEFAULT_HOUSE_VIEW } from '../shared/houseView';

/** 跟隨主螢幕及斷線暫用主螢幕時，都使用實際顯示小屋的螢幕設定。 */
export function activeHouseDisplay(settings: HouseSettings) {
  const id = settings.houseDisplayId;
  const target = id === undefined ? undefined : screen.getAllDisplays().find(display => display.id === id);
  const display = target ?? screen.getPrimaryDisplay();
  const profile: HouseProfile = settings.houseProfiles?.[display.id] ?? {
    size: settings.houseSize ?? DEFAULT_HOUSE_SIZE,
    position: settings.housePosition ?? DEFAULT_HOUSE_POSITION,
    quality: settings.houseQuality ?? DEFAULT_HOUSE_QUALITY,
    view: DEFAULT_HOUSE_VIEW,
  };
  return { display, profile };
}
