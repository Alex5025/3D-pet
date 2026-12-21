import { createModelLibrary } from './modelLibrary';
import { isDeepStrictEqual } from 'node:util';
import type { AppearanceChange } from '../preload/index';
import { parseCharacterParameters } from '../shared/character';
import { readModelFile } from './modelFile';
import { app, dialog, type BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import { modelHash } from './characterStore';
import { createResourceScope } from './resourceScope';
import { join } from 'node:path';
import { stat, lstat, realpath } from 'node:fs/promises';

/* 外觀相關的 IPC 註冊(位置/光影/晃動/服裝/頭像/預設姿勢/模型讀檔)。
 * 從 index.ts 的 whenReady 巨型閉包抽出來:這組的依賴最單純——
 * 只要「讀寫某寵的設定」與「推播給哪個視窗」,不碰 agent/佇列/中控那些狀態。
 * 依賴以 deps 傳入而非 import,避免把 index.ts 的模組狀態變成隱性全域。 */

export interface AppearanceIpcDeps<TProfile> {
  /** 目前的疊層視窗(可能尚未建立/已銷毀)。 */
  overlay: () => BrowserWindow | null;
  /** 設定面板視窗。 */
  settings: () => BrowserWindow | null;
  serializeCharacter: <T>(operation: () => Promise<T>) => Promise<T>;
  selectedPetId: () => string;
  getPet: (id: string) => TProfile | null;
  modelsDir: () => string;
  motionFiles: () => string[];
  updatePet: (id: string, patch: Partial<TProfile>, model?: { path: string; hash: string }) => TProfile | null;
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
    enabled: boolean; characterReady?: boolean; characterError?: string; characterRevision?: number;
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

  const libraries = new WeakMap<Electron.WebContents, ReturnType<typeof createModelLibrary>>();
  function library(event: Electron.IpcMainInvokeEvent) {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== settings()?.webContents) return;
    let value = libraries.get(event.sender);
    if (!value) {
      value = createModelLibrary(deps.modelsDir, () => app.getPath('sessionData'));
      libraries.set(event.sender, value);
    }
    return value;
  }
  ipcMain.handle('list-library-models', event => library(event)?.list() ?? []);
  ipcMain.handle('get-model-thumbnail', (event, id: string, render: boolean) =>
    library(event)?.thumbnail(id, render === true).catch(() => null) ?? null);
  ipcMain.handle('save-model-thumbnail', (event, id: string, url: string) =>
    library(event)?.save(id, url).catch(() => false) ?? false);

  // 暫存選檔授權，不接受渲染程序傳入的檔案路徑，也不長駐模型位元組。
  let candidate: { token: string; path: string; hash: string; id: string; revision: number; sender: number } | undefined;
  ipcMain.handle('pick-preview-model', async (event, id: string, revision: number, modelId?: string) => {
    const panel = settings();
    if (!panel || event.sender !== panel.webContents || !event.senderFrame || event.senderFrame !== event.sender.mainFrame) return null;
    const current = () => settings() === panel && deps.selectedPetId() === id && getPet(id)?.enabled
      && (getPet(id)?.characterRevision ?? 0) === revision;
    if (!current()) return null;
    let path: string;
    if (modelId !== undefined) {
      const entry = await library(event)?.resolve(modelId);
      if (!entry) return null;
      path = entry.path;
    } else {
      app.focus({ steal: true });
      const result = await dialog.showOpenDialog(panel, {
        defaultPath: deps.modelsDir(), properties: ['openFile'], filters: [{ name: 'VRM', extensions: ['vrm'] }],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      path = await realpath(result.filePaths[0]);
    }
    const bytes = await readModelFile(path);
    if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2) throw Error('MODEL_FORMAT');
    const hash = modelHash(bytes);
    if (!current()) return null;
    const token = randomUUID();
    candidate = { id, revision, token, path, hash, sender: event.sender.id };
    return { token, path };
  });

  ipcMain.handle('get-preview-motion', async (event, file: string) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== settings()?.webContents) return null;
    if (typeof file !== 'string' || /[\\/]/.test(file) || !deps.motionFiles().includes(file)) return null;
    const path = join(motionsDir(), file);
    try {
      if (!(await lstat(path)).isFile()) return null;
      return await readModelFile(path, true);
    } catch { return null; }
  });

  ipcMain.handle('apply-appearance', (event, change: AppearanceChange) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== settings()?.webContents) return null;
    return deps.serializeCharacter(async () => {
      const base = change?.base;
      if (!base || typeof base.id !== 'string' || !base.characterId) return null;
      const id = base.id;
      let model: { path: string; hash: string } | undefined;
      let materialKeys: Set<string> | undefined;
      if (change.modelToken) {
        const selected = candidate;
        if (!selected || selected.token !== change.modelToken || selected.id !== id
          || selected.revision !== (base.characterRevision ?? 0) || selected.sender !== event.sender.id) return null;
        try {
          const bytes = await readModelFile(selected.path);
          if (candidate !== selected || settings()?.webContents !== event.sender || modelHash(bytes) !== selected.hash) return null;
          if (change.wardrobe) {
            const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as { materials?: { name?: string }[] };
            materialKeys = new Set(gltf.materials?.map(m => m.name ?? ''));
          }
          model = { path: selected.path, hash: selected.hash };
        } catch { return null; }
      }
      // 外部切換時仍需允許儲存原角色，不能改用新選取的 ID。
      const profile = getPet(id);
      if (!profile?.enabled || !profile.characterReady || profile.characterError
        || profile.characterId !== base.characterId || profile.characterRevision !== base.characterRevision
        || !isDeepStrictEqual(profile.sway, base.sway)
        || profile.vrmPath !== base.vrmPath || !isDeepStrictEqual(profile.lighting, base.lighting)
        || !isDeepStrictEqual({ ...profile.wardrobe }, { ...base.wardrobe })) return null;
      let parsed;
      try {
        parsed = parseCharacterParameters({ name: id, sway: change.sway, lighting: change.lighting, wardrobe: change.wardrobe });
      } catch { return null; }
      const patch: Pick<AppearanceChange, 'lighting' | 'wardrobe' | 'sway'> = {};
      if (parsed.sway) patch.sway = parsed.sway;
      if (parsed.lighting) patch.lighting = parsed.lighting;
      if (parsed.wardrobe) {
        const keys = materialKeys ?? new Set(wardrobeLists.get(id)?.map(item => item.key));
        if (Object.keys(parsed.wardrobe).some(key => !keys.has(key))) return null;
        patch.wardrobe = { ...profile.wardrobe, ...parsed.wardrobe };
      }
      if (!model && !Object.keys(patch).length) return null;
      const saved = updatePet(id, patch as Partial<TProfile>, model);
      if (!saved) return null;
      if (model) candidate = undefined;
      if (saved.sway) overlay()?.webContents.send('apply-sway', id, saved.sway);
      if (saved.lighting) overlay()?.webContents.send('apply-lighting', id, saved.lighting);
      overlay()?.webContents.send('apply-wardrobe', id, saved.wardrobe ?? {});
      return saved;
    });
  });

  ipcMain.handle('get-lighting', (_event, id: string) => getPet(id)?.lighting ?? null);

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

  /* VRM 讀檔快取:N 隻寵物用同一個模型檔時開機只讀一次磁碟(VRM 可達十幾 MB)。
   * mtime 變了就重讀;開機潮過後(30s 無新請求)整批釋放,不長駐大 buffer。 */
  const vrmReadCache = new Map<string, { mtimeMs: number; data: Promise<Buffer> }>();
  let vrmCacheSweep: NodeJS.Timeout | null = null;
  ipcMain.handle('get-boot-vrm', async (event, id: string) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== overlay()?.webContents) return null;
    const profile = getPet(id);
    if (!profile) return null;
    return loadModel(profile.vrmPath ?? defaultVrmPath());
  });

  ipcMain.handle('get-settings-preview-vrm', async (event, id: string, revision: number, token?: string) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || event.sender !== settings()?.webContents) return null;
    const profile = getPet(id);
    if (!profile || id !== deps.selectedPetId()) return null;
    const path = profile.vrmPath ?? defaultVrmPath();
    const current = () => id === deps.selectedPetId() && getPet(id) === profile
      && profile.enabled && profile.characterReady && !profile.characterError
      && (profile.characterRevision ?? 0) === revision && (profile.vrmPath ?? defaultVrmPath()) === path;
    if (!current()) return null;
    if (token) {
      const selected = candidate;
      if (!selected || selected.token !== token || selected.id !== id || selected.revision !== revision || selected.sender !== event.sender.id) return null;
      const bytes = await readModelFile(selected.path).catch(() => null);
      return current() && bytes && modelHash(bytes) === selected.hash ? bytes : null;
    }
    const bytes = await loadModel(path);
    return current() ? bytes : null;
  });

  async function loadModel(path: string): Promise<Buffer | null> {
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
  }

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
