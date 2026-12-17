import { readModelFile } from './modelFile';
import type { BrowserWindow } from 'electron';
import { createResourceScope } from './resourceScope';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';

/* 外觀相關的 IPC 註冊(位置/光影/晃動/服裝/頭像/預設姿勢/模型讀檔)。
 * 從 index.ts 的 whenReady 巨型閉包抽出來:這組的依賴最單純——
 * 只要「讀寫某寵的設定」與「推播給哪個視窗」,不碰 agent/佇列/中控那些狀態。
 * 依賴以 deps 傳入而非 import,避免把 index.ts 的模組狀態變成隱性全域。 */

export interface AppearanceIpcDeps<TProfile> {
  /** 目前的疊層視窗(可能尚未建立/已銷毀)。 */
  overlay: () => BrowserWindow | null;
  /** 設定面板視窗。 */
  settings: () => BrowserWindow | null;
  getPet: (id: string) => TProfile | null;
  updatePet: (id: string, patch: Partial<TProfile>) => TProfile | null;
  hasPet: (id: string) => boolean;
  /** 各寵的頭像小圖(renderer 拍好回報,設定面板顯示);記憶體暫存不落盤。 */
  avatarIcons: Map<string, { front: string; side: string }>;
  /** 各寵的服裝材質清單(renderer 解析模型後回報)。 */
  wardrobeLists: Map<string, { key: string; label: string }[]>;
  /** 共用動作目錄；與動作選單、手動播放使用同一路徑。 */
  motionsDir: () => string;
  /** 預設模型的實體路徑；沒有自訂 vrmPath 時由 main 讀取，避免 file:// 絕對網址失效。 */
  defaultVrmPath: () => string;
}

/** 註冊外觀 IPC;回傳 dispose 供測試或熱重載清理(正式流程 app 結束即釋放)。 */
export function registerAppearanceIpc<
  TProfile extends {
    characterId?: string; state?: unknown; lighting?: unknown; sway?: unknown;
    wardrobe?: Record<string, boolean>; vrmPath?: string; defaultPose?: string;
  }
>(deps: AppearanceIpcDeps<TProfile>): () => void {
  const scope = createResourceScope();
  const ipcMain = scope.ipc;
  const { overlay, settings, getPet, updatePet, hasPet, avatarIcons, wardrobeLists, motionsDir, defaultVrmPath } = deps;

  ipcMain.handle('get-state', (_event, id: string) => getPet(id)?.state ?? null);
  ipcMain.on('save-state', (event, id: string, state: unknown) => {
    const win = overlay();
    if (!win || event.sender !== win.webContents) return;
    if (!updatePet(id, { state } as Partial<TProfile>)) return;
    settings()?.webContents.send('apply-state', id, state);
  });
  ipcMain.on('set-state', (_event, id: string, state: unknown) => {
    if (!updatePet(id, { state } as Partial<TProfile>)) return;
    overlay()?.webContents.send('apply-state', id, state);
  });

  ipcMain.on('avatar-icons', (event, id: string, icons: { front: string; side: string }) => {
    const win = overlay();
    if (!win || event.sender !== win.webContents || !hasPet(id)) return;
    avatarIcons.set(id, icons);
    settings()?.webContents.send('avatar-icons-apply', id, icons);
  });

  ipcMain.handle('get-lighting', (_event, id: string) => getPet(id)?.lighting ?? null);
  ipcMain.on('set-lighting', (event, id: string, lighting: unknown, characterId?: string) => {
    if (characterId && getPet(id)?.characterId !== characterId) return;
    if (event.sender !== settings()?.webContents && event.sender !== overlay()?.webContents) return;
    const saved = updatePet(id, { lighting } as Partial<TProfile>);
    if (saved) overlay()?.webContents.send('apply-lighting', id, saved.lighting);
  });

  ipcMain.handle('get-sway', (_event, id: string) => getPet(id)?.sway ?? null);
  ipcMain.on('set-sway', (event, id: string, sway: unknown, characterId?: string) => {
    if (characterId && getPet(id)?.characterId !== characterId) return;
    if (event.sender !== settings()?.webContents && event.sender !== overlay()?.webContents) return;
    const saved = updatePet(id, { sway } as Partial<TProfile>);
    if (saved) overlay()?.webContents.send('apply-sway', id, saved.sway);
  });

  ipcMain.on('wardrobe-list', (event, id: string, list: { key: string; label: string }[]) => {
    const win = overlay();
    if (!win || event.sender !== win.webContents || !hasPet(id)) return;
    wardrobeLists.set(id, list);
    settings()?.webContents.send('wardrobe-list-apply', id, list);
  });
  ipcMain.handle('get-wardrobe', (_event, id: string) => ({
    list: wardrobeLists.get(id) ?? [],
    states: getPet(id)?.wardrobe ?? {}
  }));
  ipcMain.on('set-wardrobe', (event, id: string, key: string, visible: boolean) => {
    if (event.sender !== settings()?.webContents && event.sender !== overlay()?.webContents) return;
    if (typeof key !== 'string' || typeof visible !== 'boolean') return;
    const profile = getPet(id);
    if (!profile) return;
    const states = { ...(profile.wardrobe ?? {}), [key]: visible };
    const saved = updatePet(id, { wardrobe: states } as Partial<TProfile>);
    if (saved) overlay()?.webContents.send('apply-wardrobe', id, saved.wardrobe);
  });

  /* VRM 讀檔快取:N 隻寵物用同一個模型檔時開機只讀一次磁碟(VRM 可達十幾 MB)。
   * mtime 變了就重讀;開機潮過後(30s 無新請求)整批釋放,不長駐大 buffer。 */
  const vrmReadCache = new Map<string, { mtimeMs: number; data: Promise<Buffer> }>();
  let vrmCacheSweep: NodeJS.Timeout | null = null;
  ipcMain.handle('get-boot-vrm', async (event, id: string) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== overlay()?.webContents) return null;
    const profile = getPet(id);
    if (!profile) return null;
    const path = profile.vrmPath ?? defaultVrmPath();
    try {
      const mtimeMs = (await stat(path)).mtimeMs;
      const hit = vrmReadCache.get(path);
      const entry = hit && hit.mtimeMs === mtimeMs ? hit : { mtimeMs, data: readModelFile(path) };
      vrmReadCache.set(path, entry);
      if (vrmCacheSweep) clearTimeout(vrmCacheSweep);
      vrmCacheSweep = setTimeout(() => vrmReadCache.clear(), 30_000);
      return await entry.data;
    } catch {
      vrmReadCache.delete(path);
      return null;
    }
  });

  ipcMain.handle('get-default-pose', async (event, id: string) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== overlay()?.webContents) return null;
    const file = getPet(id)?.defaultPose;
    if (!file || /[\\/]/.test(file)) return null;
    try {
      return await readModelFile(join(motionsDir(), file), true);
    } catch {
      return null;
    }
  });

  scope.add(() => {
    if (vrmCacheSweep) clearTimeout(vrmCacheSweep);
    vrmReadCache.clear();
  });
  return () => scope.dispose();
}
