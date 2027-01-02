import { readModelFile } from './modelFile';
import { app, BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { createResourceScope } from './resourceScope';
import type { PetProfile } from './runtimeTypes';
import { activeHouseDisplay } from './houseDisplay';
import type { HouseSettings } from '../shared/houseDisplay';
import type { HouseQuality } from '../shared/houseQuality';
import { houseScreenRatio } from '../shared/houseSize';
import type { HousePosition } from '../shared/housePosition';
import { sameHouseView, type HouseView } from '../shared/houseView';

interface HouseDeps {
  readonly settings: HouseSettings;
  readonly pets: Map<string, PetProfile>;
  appearance(id: string): { path: string; wardrobe: Record<string, boolean> } | null;
  defaultVrmPath(): string;
}

function offset(space: number, margin: number, percent: number): number {
  const inset = Math.min(margin, Math.floor(space / 2));
  return inset + Math.round((space - 2 * inset) * percent / 100);
}

export function createPetHouse(deps: HouseDeps, platform = process.platform) {
  const scope = createResourceScope();
  let house: BrowserWindow | null = null;
  let previous = '';
  let appliedQuality: HouseQuality | undefined;
  let appliedView: HouseView | undefined;
  function houseBounds(size?: number, preview?: HousePosition): Electron.Rectangle {
    const { display, profile } = activeHouseDisplay(deps.settings);
    const { bounds, workArea: { x, y, width, height } } = display;
    const position = preview ?? profile.position;
    // Electron 的螢幕與視窗座標已使用相同單位。僅在渲染畫布套用 Retina 倍率。
    const ratio = houseScreenRatio(size ?? profile.size);
    const w = Math.max(1, Math.min(width, Math.floor(bounds.width * ratio)));
    const h = Math.max(1, Math.min(height, Math.floor(bounds.height * ratio)));
    return { x: x + offset(width - w, 12, position.x), y: y + offset(height - h, 8, position.y), width: w, height: h };
  }
  function applySize(size?: number): void {
    house?.setBounds(houseBounds(size));
  }
  function applyPosition(position?: HousePosition): void {
    house?.setBounds(houseBounds(undefined, position));
  }
  function applyQuality(): void {
    const { quality } = activeHouseDisplay(deps.settings).profile;
    if (appliedQuality === quality || !house) return;
    appliedQuality = quality;
    house.webContents.send('house-quality-apply', quality);
  }
  function applyView(preview?: HouseView): void {
    const view = preview ?? activeHouseDisplay(deps.settings).profile.view;
    if (!house || (appliedView && sameHouseView(appliedView, view))) return;
    appliedView = view;
    house.webContents.send('house-view-apply', view);
  }
  function sync(): void {
    if (!house) return;
    const ids = [...deps.pets.values()].filter(p => !p.enabled).map(p => p.id);
    const signature = JSON.stringify(ids);
    if (previous === signature) return;
    previous = signature;
    house.webContents.send('pet-house-roster', ids);
  }
  function start(): void {
    if ((platform !== 'darwin' && platform !== 'win32') || !scope.start()) return;
    scope.ipc.handle('get-pet-house-model', async (event, id: string) => {
      const pet = deps.pets.get(id);
      if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== house?.webContents || !pet || pet.enabled) return null;
      const saved = deps.appearance(id);
      if (!saved && pet.characterId) return null;
      const bytes = await readModelFile(saved?.path ?? pet.vrmPath ?? deps.defaultVrmPath()).catch(() => null);
      if (!bytes) return null;
      return { bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), wardrobe: saved?.wardrobe ?? pet.wardrobe ?? {} };
    });
    house = new BrowserWindow({
      ...houseBounds(),
      // Windows 使用一般非置頂視窗，避免遮住前景應用程式。
      ...(platform === 'darwin' ? { type: 'desktop' } : { minimizable: false }),
      title: 'VRM Pet House', show: false, transparent: true, frame: false,
      hasShadow: false, resizable: false, movable: false, focusable: false, fullscreenable: false, skipTaskbar: true,
      webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false },
    });
    if (platform === 'darwin') house.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
    house.setIgnoreMouseEvents(true);
    house.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    house.webContents.on('will-navigate', event => event.preventDefault());
    scope.ipc.on('pet-house-roster-ready', rosterReady);
    house.once('ready-to-show', () => house?.showInactive());
    house.once('closed', () => {
      house = null;
      scope.dispose();
    });
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      scope.listen(screen, event, () => {
        applySize();
        if (appliedView) applyView();
        if (appliedQuality !== undefined) applyQuality();
      });
    }
    const dev = !app.isPackaged && process.env['ELECTRON_RENDERER_URL'];
    const loading = dev ? house.loadURL(`${dev}/petHouse.html`) : house.loadFile(join(__dirname, '../renderer/petHouse.html'));
    void loading.catch(error => console.error('[pet-house]', error));
  }
  function rosterReady(event: Electron.IpcMainEvent): void {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== house?.webContents) return;
    appliedQuality = undefined;
    applyQuality();
    appliedView = undefined;
    applyView();
    previous = '';
    sync();
  }
  function dispose(): void {
    scope.dispose();
    house?.destroy();
    house = null;
  }
  return { start, dispose, sync, applyQuality, applySize, applyPosition, applyView };
}
