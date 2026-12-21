import { readModelFile } from './modelFile';
import { app, BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { createResourceScope } from './resourceScope';
import type { PetProfile } from './runtimeTypes';

interface HouseDeps {
  readonly pets: Map<string, PetProfile>;
  appearance(id: string): { path: string; wardrobe: Record<string, boolean> } | null;
  defaultVrmPath(): string;
}

export function createPetHouse(deps: HouseDeps, platform = process.platform) {
  const scope = createResourceScope();
  let house: BrowserWindow | null = null;
  let previous = '';
  function locate(): void {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const w = Math.min(460, width), h = Math.min(360, height);
    house?.setBounds({ x: x + Math.max(0, width - w - 12), y: y + Math.max(0, height - h - 8), width: w, height: h });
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
    locate();
    house.once('closed', () => {
      house = null;
      scope.dispose();
    });
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      scope.listen(screen, event, locate);
    }
    const dev = !app.isPackaged && process.env['ELECTRON_RENDERER_URL'];
    const loading = dev ? house.loadURL(`${dev}/petHouse.html`) : house.loadFile(join(__dirname, '../renderer/petHouse.html'));
    void loading.catch(error => console.error('[pet-house]', error));
  }
  function rosterReady(event: Electron.IpcMainEvent): void {
    if (event.sender !== house?.webContents) return;
    previous = '';
    sync();
  }
  function dispose(): void {
    scope.dispose();
    house?.destroy();
    house = null;
  }
  return { start, dispose, sync };
}
