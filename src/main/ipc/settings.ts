import { roleSettings } from '../subagents';
import type { RoleRequest } from '../../shared/subagents';
import { isAgentKind } from '../../shared/agentEvents';
import { BrowserWindow, Tray, app, dialog, shell } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { parseCharacterExport, type CharacterFileResult } from '../../shared/character';
import { LOCALES, getLocale, resolveLocale, setLocale, t, type Locale } from '../../shared/i18n';
import type { ProjectSandboxSettingsInput, ProjectSandboxSettingsResult } from '../../shared/sandboxSettings';
import type { AgentBridge } from '../agent/bridge';
import { appPrompt } from '../appPrompt';
import { runtimeLayout } from '../runtimeStorage';
import { CharacterStore, applyCharacter, atomicYaml, parseCharacterYaml } from '../characterStore';
import { createResourceScope } from '../resourceScope';
import type { AppRegistry, PetProfile } from '../runtimeTypes';
import { readProjectSandboxSettings, writeProjectSandboxSettings } from '../sandboxConfig';

export interface IpcSettingsDeps {
  readonly win: BrowserWindow | null;
  readonly settingsWin: BrowserWindow | null;
  readonly controlWin: BrowserWindow | null;
  readonly refreshTray: () => void;
  readonly tray: Tray | null;
  readonly persistConfigSync: () => void;
  readonly storageError: string;
  readonly pets: Map<string, PetProfile>;
  readonly serializeCharacter: <T>(operation: () => Promise<T>) => Promise<T>;
  readonly getPet: (id?: string | undefined) => PetProfile | null;
  readonly characters: CharacterStore;
  readonly reportStorageError: (error: unknown) => void;
  readonly scheduleIdleMotion: (petId: string) => void;
  readonly sendPetProfiles: () => void;
  readonly chooseVrm: (petId: string, parent?: BrowserWindow | undefined) => Promise<void>;
  readonly selectProject: (profile: PetProfile, path: string) => boolean;
  readonly chooseWorkspace: (petId: string, parent?: BrowserWindow | undefined) => Promise<string | null>;
  readonly workspaceRoot: () => string;
  readonly registry: AppRegistry;
  readonly scheduleConfigFlush: () => void;
  readonly bridge: AgentBridge | null;
  readonly refreshMotions: () => Promise<void>;
  readonly motionFiles: string[];
  readonly setDefaultPose: (petId: string, file: string | null) => Promise<void>;
}

/** ipc/settings 的狀態與資源由此實例管理；建立時不註冊 IPC 或啟動背景工作。 */
export function createIpcSettings(deps: IpcSettingsDeps) {
  const scope = createResourceScope();
  function allowed(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent, ...windows: (BrowserWindow | null)[]): boolean {
    return !!event.senderFrame && event.senderFrame === event.sender.mainFrame &&
      windows.some(win => !!win && event.sender === win.webContents);
  }

  /** 集中套用:main 自己換語言 → 廣播三視窗 → Tray/標題/tooltip 重建 → 清模型清單快取(label 含翻譯)。 */
  function applyLocaleEverywhere(locale: Locale): void {
    setLocale(locale);
    deps.win?.webContents.send('locale-apply', locale);
    deps.settingsWin?.webContents.send('locale-apply', locale);
    deps.controlWin?.webContents.send('locale-apply', locale);
    deps.refreshTray();
    deps.tray?.setToolTip(t('tray.tooltip'));
    deps.settingsWin?.setTitle(t('window.settings'));
    deps.controlWin?.setTitle(t('window.control'));
    modelListCache.clear(); // claude 模型 label 含翻譯,舊語言快取要作廢
  }

  // 模型清單:codex 要跟 app-server 要(首次會 lazy 啟動),成功才快取(失敗可能只是還沒登入,下次再試)
  // 快取 10 分鐘 TTL:CLI 升版新增模型不用重啟 app 才看得到
  const modelListCache = new Map<string, { at: number; list: unknown[]; }>();
  async function start() {
    if (!scope.start()) return;
    let trustPending = false;
    scope.ipc.handle('role-settings', async (event, input: RoleRequest) => {
      const parent = deps.settingsWin;
      const frame = event.senderFrame;
      if (!parent || !allowed(event, parent) || typeof input?.id !== 'string' ||
        (input.action === 'save' && trustPending)) return null;
      const pet = deps.getPet(input.id);
      if (!pet?.workspacePath || pet.workspacePath !== input.workspace || (pet.agent?.kind ?? 'codex') !== 'codex') return null;
      try {
        return await roleSettings(runtimeLayout().runtime, { ...input, workspace: pet.workspacePath }, async (detail, remove) => {
          trustPending = true;
          try {
            const { response } = await appPrompt({
              parent, message: t(remove ? 'roles.removeTrust' : 'roles.trust'), detail: detail.trimEnd(),
              buttons: [t('quit.cancel'), t(remove ? 'roles.removeSave' : 'roles.trustSave')], cancelId: 0,
            });
            if (response !== 1) return false;
            // 等待期間可能已重載設定視窗、切換專案或移除寵物。
            const current = deps.getPet(input.id);
            if (scope.disposed || parent !== deps.settingsWin || parent.isDestroyed() ||
              frame !== parent.webContents.mainFrame || current?.workspacePath !== input.workspace ||
              (current?.agent?.kind ?? 'codex') !== 'codex') throw Error('STALE');
            return true;
          } finally { trustPending = false; }
        });
      } catch (error) {
        return error instanceof Error && error.message === 'CANCELLED' ? { canceled: true } : null;
      }
    });

    // 設定分頁與桌寵右鍵選單共用選檔流程;僅允許這兩個視窗操作既有寵物。
    scope.ipc.handle('character-storage-retry', (event) => {
      if (event.sender !== deps.settingsWin?.webContents) return '';
      deps.persistConfigSync();
      return deps.storageError;
    });

    scope.ipc.handle('character-storage-status', (event) => event.sender === deps.settingsWin?.webContents ? deps.storageError : '');

    scope.ipc.handle('character-file', async (event, id: string, action: unknown): Promise<CharacterFileResult> => {
      if (!allowed(event, deps.settingsWin) || !deps.pets.has(id)
        || (action !== 'import' && action !== 'export')) return { ok: false, message: '無法操作角色設定' };
      return deps.serializeCharacter(async () => {
        try {
          const profile = deps.getPet(id);
          if (!profile?.enabled || !profile.characterReady || !profile.characterId || profile.characterError) throw new Error(profile?.characterError ?? '請先喚醒寵物再匯入或匯出');
          const characterId = profile.characterId;
          const document = deps.characters.get(characterId);
          if (!document) throw new Error('尚未載入角色設定');
          const parent = deps.settingsWin!;
          app.focus({ steal: true });
          parent.focus();
          if (action === 'export') {
            const result = await dialog.showSaveDialog(parent, { title: t('settings.exportCharacter'), defaultPath: 'character.yaml', filters: [{ name: 'YAML', extensions: ['yaml', 'yml'] }] });
            if (result.canceled || !result.filePath) return { ok: false, canceled: true };
            if (deps.getPet(id)?.characterId !== characterId) throw new Error('角色已變更，請重新操作');
            deps.characters.flush();
            atomicYaml(result.filePath, { schemaVersion: 1, modelHash: document.modelHash, parameters: document.parameters });
          } else {
            const result = await dialog.showOpenDialog(parent, { title: t('settings.importCharacter'), properties: ['openFile'], filters: [{ name: t('settings.characterFile'), extensions: ['yaml', 'yml', 'json'] }] });
            const path = result.filePaths[0];
            if (result.canceled || !path) return { ok: false, canceled: true };
            if ((await stat(path)).size > 2_000_000) throw new Error('角色設定檔過大');
            const imported = parseCharacterExport(parseCharacterYaml(await readFile(path, 'utf8')));
            if (imported.modelHash !== document.modelHash) throw new Error('設定檔的 VRM 與目前模型不符');
            const answer = await appPrompt({ message: t('settings.confirmImport', { name: profile.name }), buttons: [t('quit.cancel'), t('settings.overwrite')], cancelId: 0 });
            if (answer.response !== 1) return { ok: false, canceled: true };
            if (deps.getPet(id)?.characterId !== characterId) throw new Error('角色已變更，請重新操作');
            deps.characters.update(characterId, imported.parameters);
            applyCharacter(profile, imported.parameters);
            profile.characterRevision = (profile.characterRevision ?? 0) + 1;
            deps.persistConfigSync();
            if (deps.storageError) throw new Error(deps.storageError);
            deps.scheduleIdleMotion(id);
            deps.sendPetProfiles();
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, message: 'CHARACTER_FILE_FAILED' };
        }
      });
    });

    scope.ipc.handle('choose-vrm', async (event, id: string) => {
      const fromSettings = !!deps.settingsWin && event.sender === deps.settingsWin.webContents;
      const fromOverlay = !!deps.win && event.sender === deps.win.webContents;
      if ((!fromSettings && !fromOverlay) || !deps.pets.has(id)) return;
      // 透明桌面疊層不掛 sheet,沿用 Tray 的獨立對話框;設定視窗則維持 sheet。
      await deps.chooseVrm(id, fromSettings ? deps.settingsWin ?? undefined : undefined);
    });

    scope.ipc.handle('select-project', (event, id: string, path: string) => {
      if (![deps.win?.webContents, deps.settingsWin?.webContents, deps.controlWin?.webContents].includes(event.sender)) return false;
      const profile = deps.getPet(id);
      return profile && typeof path === 'string' ? deps.selectProject(profile, path) : false;
    });

    scope.ipc.handle('open-runtime-folder', async (event): Promise<string> => {
      if (!deps.controlWin || event.sender !== deps.controlWin.webContents) return '未授權視窗';
      try {
        const error = await shell.openPath(runtimeLayout().runtime);
        return error ? '無法開啟執行資料夾（RUNTIME_OPEN_FAILED）' : '';
      } catch {
        return '無法開啟執行資料夾，請稍後重試。';
      }
    });

    scope.ipc.handle('open-workspace', async (event, id: string): Promise<string> => {
      if (!deps.settingsWin || event.sender !== deps.settingsWin.webContents) return '未授權視窗';
      const profile = deps.getPet(id);
      const path = profile?.workspacePath;
      if (!path || !profile.projects?.some((project) => project.workspacePath === path)) return '尚未選擇專案';
      try {
        if (!(await stat(path)).isDirectory()) return '專案路徑不是資料夾';
        const error = await shell.openPath(path);
        return error ? '無法開啟專案資料夾（WORKSPACE_OPEN_FAILED）' : '';
      } catch {
        return '專案資料夾不存在或無法存取，請確認工作目錄。';
      }
    });

    scope.ipc.handle('choose-workspace', (event, id: string) => {
      const parent = event.sender === deps.settingsWin?.webContents
        ? deps.settingsWin
        : event.sender === deps.controlWin?.webContents ? deps.controlWin : undefined;
      const fromOverlay = !!deps.win && event.sender === deps.win.webContents;
      if ((!parent && !fromOverlay) || !deps.pets.has(id)) return null;
      return deps.chooseWorkspace(id, parent);
    });

    /* ── 全域:新寵物預設工作根目錄 ── */
    scope.ipc.handle('workspace-root-get', event => allowed(event, deps.controlWin) ? deps.workspaceRoot() : '');

    scope.ipc.handle('choose-workspace-root', async (event): Promise<string> => {
      // 僅中控面板可變更(全域設定歸中控,循語言下拉的 sender 驗證慣例)
      if (!deps.controlWin || !allowed(event, deps.controlWin)) return '';
      app.focus({ steal: true }); // 背景 app 的 dialog 會被壓在其他視窗底下
      deps.controlWin.focus();
      const result = await dialog.showOpenDialog(deps.controlWin, {
        title: t('dialog.chooseWorkspaceRoot'),
        buttonLabel: t('common.select'),
        defaultPath: deps.workspaceRoot(),
        properties: ['openDirectory', 'createDirectory']
      });
      const path = result.filePaths[0];
      if (result.canceled || !path) return deps.workspaceRoot();
      deps.registry.defaultWorkspaceRoot = path;
      deps.scheduleConfigFlush();
      deps.controlWin?.webContents.send('workspace-root-apply', path);
      return path;
    });

    /* ── 全域:介面語言(i18n)── */
    scope.ipc.handle('locale-get', () => getLocale());
    // 各視窗開機都要,不限 sender
    scope.ipc.handle('locale-pref-get', (event) => {
      if (!deps.controlWin || event.sender !== deps.controlWin.webContents) return '';
      return deps.registry.locale ?? ''; // '' = 跟隨系統(下拉初始選中用)
    });

    scope.ipc.handle('locale-set', (event, value: string): Locale => {
      // 語言下拉在中控面板(循 workspace-root 的單一具名視窗慣例)
      if (!deps.controlWin || event.sender !== deps.controlWin.webContents) return getLocale();
      if (value === '') delete deps.registry.locale; // 跟隨系統
      else if (LOCALES.includes(value as Locale)) deps.registry.locale = value;
      else return getLocale();
      deps.scheduleConfigFlush();
      applyLocaleEverywhere(deps.registry.locale ? (deps.registry.locale as Locale) : resolveLocale(app.getLocale()));
      return getLocale();
    });

    /* ── 專案 Codex 沙盒設定──
     * 設定視窗明確按下後由 main 直接讀寫 <workspace>/.codex/config.toml；不啟動 agent、不跑 shell。 */
    scope.ipc.handle('sandbox-settings-get', async (event, id: string): Promise<ProjectSandboxSettingsResult> => {
      // 高風險通道只開放中控面板的「沙盒設定」分頁這一個具名視窗
      if (!deps.controlWin || event.sender !== deps.controlWin.webContents) {
        return { ok: false, message: t('sandbox.onlyControl') };
      }
      const profile = deps.getPet(id);
      if (!profile?.workspacePath) return { ok: false, message: t('sandbox.needWorkspace') };
      try {
        return {
          ok: true,
          message: t('sandbox.readOk'),
          settings: await readProjectSandboxSettings(profile.workspacePath),
        };
      } catch (error) {
        return { ok: false, message: 'SANDBOX_READ_FAILED' };
      }
    });

    scope.ipc.handle(
      'sandbox-settings-set',
      async (event, id: string, settings: ProjectSandboxSettingsInput): Promise<ProjectSandboxSettingsResult> => {
        if (!deps.controlWin || event.sender !== deps.controlWin.webContents) {
          return { ok: false, message: t('sandbox.onlyControl') };
        }
        const profile = deps.getPet(id);
        if (!profile?.workspacePath) return { ok: false, message: t('sandbox.needWorkspace') };
        try {
          return {
            ok: true,
            message: t('sandbox.writeOk'),
            settings: await writeProjectSandboxSettings(profile.workspacePath, settings),
          };
        } catch (error) {
          return { ok: false, message: 'SANDBOX_WRITE_FAILED' };
        }
      },
    );

    scope.ipc.handle('agent-models', async (event, kind: string) => {
      const failure = { status: 'failed', code: 'AGENT_MODELS_UNAVAILABLE', list: [] };
      if (!allowed(event, deps.win, deps.settingsWin) || !isAgentKind(kind) || !deps.bridge) return failure;
      const cached = modelListCache.get(kind);
      if (cached && Date.now() - cached.at < 600_000) return { status: 'fresh-cache', list: cached.list };
      try {
        const list = await deps.bridge.listModels(kind);
        modelListCache.set(kind, { at: Date.now(), list });
        return { status: 'ok', list };
      } catch (error) {
        const code = error instanceof Error && /^AGENT_MODELS_(ENDPOINT|TIMEOUT|HTTP_\d{3}|FAILED)$/.test(error.message)
          ? error.message : 'AGENT_MODELS_FAILED';
        return { status: cached ? 'cached' : 'failed', code, list: cached?.list ?? [] };
      }
    });

    scope.ipc.handle('motion-list', async event => {
      if (!allowed(event, deps.win, deps.settingsWin)) return [];
      await deps.refreshMotions();
      return deps.motionFiles;
    });

    scope.ipc.on('set-default-pose', (event, petId: string, file: string | null) => {
      if (!allowed(event, deps.win, deps.settingsWin) || !deps.pets.has(petId)) return;
      if (file !== null && (!deps.motionFiles.includes(file) || /[\\/]/.test(file))) return;
      void deps.setDefaultPose(petId, file).catch(() => console.warn('POSE_SAVE_FAILED'));
    });
  }
  return {

    start,
    dispose: () => scope.dispose(),
  };
}
export type IpcSettings = ReturnType<typeof createIpcSettings>;
