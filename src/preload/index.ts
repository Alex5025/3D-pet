import type { AppDialogOptions } from '../renderer/appDialog';
import type { PetProject } from '../shared/projects';
import type { HouseQuality } from '../shared/houseQuality';
import type { HousePosition } from '../shared/housePosition';
import type { HouseDisplays } from '../shared/houseDisplay';
import type { HouseView } from '../shared/houseView';
import type { CharacterFileResult } from '../shared/character';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AgentBinding, AgentEvent, AgentKind } from '../shared/agentEvents';
import type { ChatImage, ChatSendResult, ChatTranscript, ControlStatusSnapshot, QueuedMessageSummary, ScreenCaptureResult } from '../shared/chat';
import type {
  ProjectSandboxSettings,
  ProjectSandboxSettingsInput,
  ProjectSandboxSettingsResult,
} from '../shared/sandboxSettings';

// 在目前視窗顯示提示，不建立會搶走鍵盤焦點的新視窗。
let quitHint: HTMLDivElement | undefined;
ipcRenderer.on('quit-hint', (_event, message: string, duration: number) => {
  if (!message) {
    const previous = quitHint;
    if (!previous) return;
    previous.lastElementChild?.remove();
    setTimeout(() => {
      previous.remove();
      if (quitHint === previous) quitHint = undefined;
    }, 800);
    return;
  }
  if (!document.body) return;
  quitHint?.remove();
  const hint = document.createElement('div');
  hint.popover = 'manual';
  hint.setAttribute('role', 'status');
  hint.textContent = message;
  hint.style.cssText = `
    position: fixed; inset: 16% auto auto 50%; transform: translateX(-50%);
    margin: 0; padding: 14px 22px; border: 1px solid #ffffff30; border-radius: 12px;
    background: #232329f5; color: white; font: 600 15px system-ui;
    box-shadow: 0 6px 24px #0004; pointer-events: none; overflow: hidden;
  `;
  const bar = document.createElement('div');
  bar.style.cssText = 'position:absolute; inset:auto 0 0; height:3px; background:#afa3ff; transform-origin:left;';
  hint.append(bar);
  document.body.append(hint);
  hint.showPopover();
  bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration, fill: 'forwards' });
  quitHint = hint;
});

export type { AgentBinding, AgentEvent, AgentKind };

export interface AgentModelInfo {
  id: string;
  label: string;
  efforts: string[];
  isDefault?: boolean;
  /** 不指定力度時 CLI 實際會用的值(知道才填)。 */
  defaultEffort?: string;
}

export interface PetState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  camZ: number;
}

export interface Lighting {
  type: 'directional' | 'point';
  ambient: number;
  directional: number;
  x: number;
  y: number;
  z: number;
  shade: number;
  /** 色溫(Kelvin,1800~12000;缺此欄視為 6500 中性白)。 */
  temperature?: number;
}

export interface Sway {
  hair: number;
  cloth: number;
  chest: number;
  tail: number;
}

export interface WardrobeItem {
  key: string;
  label: string;
}

export interface PetProfile {
  projects?: PetProject[];
  characterId?: string;
  characterReady?: boolean;
  characterRevision?: number;
  characterError?: string;
  id: string;
  name: string;
  enabled: boolean;
  workspacePath?: string;
  /** 舊欄位,已遷移為 agent。 */
  codexSessionId?: string;
  agent?: AgentBinding;
  /** 角色個性設定(自由文字):注入 agent 對話的 system prompt;v3 的表演風格也會用它。 */
  persona?: string;
  vrmPath?: string;
  state?: PetState;
  lighting?: Lighting;
  sway?: Sway;
  wardrobe?: Record<string, boolean>;
  defaultPose?: string;
  /** 待機動作(motions/ 檔名):main 以隨機間隔從中挑一個播放。 */
  idleMotions?: string[];
}

export interface AppearanceChange {
  base: Pick<PetProfile, 'id' | 'characterId' | 'characterRevision' | 'vrmPath' | 'lighting' | 'wardrobe' | 'sway'>;
  modelToken?: string;
  sway?: Sway;
  lighting?: Lighting;
  wardrobe?: Record<string, boolean>;
}

export type SettingsTab = 'light' | 'char' | 'appearance' | 'motion' | 'project' | 'subagents';

export interface PetCollection {
  pets: PetProfile[];
  selectedPetId: string;
}

/** 參考檔案(拖放到寵物身上):絕對路徑注入 AI 對話;當次對話有效。 */
export interface RefFile {
  path: string;
  isDir: boolean;
}

/** 功率檔位(main 的 powerMonitor 推播):renderer 據此調整渲染節流;paused = 鎖屏/睡眠全停。 */
export interface PowerProfile {
  tier: string;
  paused: boolean;
  idleSkip: number;
  idleDelayMs: number;
  activeSkip: number;
}

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

const api = {
  characterFile: (petId: string, action: 'import' | 'export'): Promise<CharacterFileResult> => ipcRenderer.invoke('character-file', petId, action),
  retryCharacterStorage: (): Promise<string> => ipcRenderer.invoke('character-storage-retry'),
  characterStorageStatus: (): Promise<string> => ipcRenderer.invoke('character-storage-status'),
  onCharacterStorageError: (callback: (message: string) => void) => ipcRenderer.on('character-storage-error', (_event, message: string) => callback(message)),
  onPrompt: (receive: (options: Omit<AppDialogOptions, 'preview'>, image?: ChatImage) => void) =>
    ipcRenderer.once('app-prompt-content', (_event, options, image) => receive(options, image)),
  respondToPrompt: (response: number): void => ipcRenderer.send('app-prompt-response', response),
  setInteractive: (value: boolean) => ipcRenderer.send('set-interactive', value),
  setInputMode: (value: boolean): Promise<void> => ipcRenderer.invoke('set-input-mode', value),
  onCursor: (callback: (point: { x: number; y: number }) => void) =>
    ipcRenderer.on('cursor', (_event, point) => callback(point)),

  getPetCollection: (): Promise<PetCollection> => ipcRenderer.invoke('get-pet-collection'),
  roleSettings: (request: import('../shared/subagents').RoleRequest): Promise<import('../shared/subagents').RoleResult | { canceled: true } | null> =>
    ipcRenderer.invoke('role-settings', request),
  createPet: (): Promise<PetProfile | null> => ipcRenderer.invoke('create-pet'),
  removePet: (petId: string): Promise<boolean> => ipcRenderer.invoke('remove-pet', petId),
  selectPet: (petId: string): Promise<PetProfile | null> => ipcRenderer.invoke('select-pet', petId),
  updatePetMeta: (
    petId: string,
    patch: Pick<Partial<PetProfile>, 'name' | 'enabled' | 'agent' | 'persona' | 'idleMotions'>,
    characterId?: string,
  ): Promise<PetProfile | null> => ipcRenderer.invoke('update-pet-meta', petId, patch, characterId),
  onPetProfiles: (callback: (pets: PetProfile[], selectedPetId: string) => void) =>
    ipcRenderer.on('pet-profiles-apply', (_event, pets, selectedPetId) => callback(pets, selectedPetId)),
  onSelectedPet: (callback: (petId: string) => void) =>
    ipcRenderer.on('selected-pet-apply', (_event, petId) => callback(petId)),
  onHouseRoster: (callback: (ids: string[]) => void) =>
    ipcRenderer.on('pet-house-roster', (_event, ids: string[]) => callback(ids)),
  requestHouseRoster: () => ipcRenderer.send('pet-house-roster-ready'),
  getHouseSize: (): Promise<number | null> => ipcRenderer.invoke('house-size-get'),
  previewHouseSize: (value: number | null, displayId: number) => ipcRenderer.send('house-size-preview', value, displayId),
  setHouseSize: (value: number, displayId: number): Promise<number | null> => ipcRenderer.invoke('house-size-set', value, displayId),
  getHouseDisplays: (): Promise<HouseDisplays | null> => ipcRenderer.invoke('house-display-get'),
  setHouseDisplay: (id: number | null): Promise<HouseDisplays | null> => ipcRenderer.invoke('house-display-set', id),
  onHouseDisplays: (callback: (state: HouseDisplays) => void) => {
    ipcRenderer.on('house-displays-changed', (_event, state: HouseDisplays) => callback(state));
  },
  getHousePosition: (): Promise<HousePosition | null> => ipcRenderer.invoke('house-position-get'),
  previewHousePosition: (value: HousePosition | null, displayId: number) => ipcRenderer.send('house-position-preview', value, displayId),
  setHousePosition: (value: HousePosition, displayId: number): Promise<HousePosition | null> =>
    ipcRenderer.invoke('house-position-set', value, displayId),
  getHouseQuality: (): Promise<HouseQuality | null> => ipcRenderer.invoke('house-quality-get'),
  previewHouseView: (value: HouseView | null, displayId: number) => ipcRenderer.send('house-view-preview', value, displayId),
  setHouseView: (value: HouseView, displayId: number): Promise<HouseView | null> =>
    ipcRenderer.invoke('house-view-set', value, displayId),
  onHouseView: (callback: (view: HouseView) => void) => {
    ipcRenderer.on('house-view-apply', (_event, view: HouseView) => callback(view));
  },
  setHouseQuality: (value: HouseQuality, displayId: number): Promise<HouseQuality | null> =>
    ipcRenderer.invoke('house-quality-set', value, displayId),
  onHouseQuality: (callback: (quality: HouseQuality) => void) =>
    ipcRenderer.on('house-quality-apply', (_event, quality: HouseQuality) => callback(quality)),
  getHouseModel: (id: string): Promise<{ bytes: ArrayBuffer; wardrobe: Record<string, boolean> } | null> =>
    ipcRenderer.invoke('get-pet-house-model', id),
  onPetRestart: (callback: (petId: string) => void) =>
    ipcRenderer.on('pet-runtime-restart', (_event, petId) => callback(petId)),

  getState: (petId: string): Promise<Partial<PetState> | null> => ipcRenderer.invoke('get-state', petId),
  saveState: (petId: string, state: PetState) => ipcRenderer.send('save-state', petId, state),
  setPetState: (petId: string, state: PetState) => ipcRenderer.send('set-state', petId, state),
  onState: (callback: (petId: string, state: Partial<PetState>) => void) =>
    ipcRenderer.on('apply-state', (_event, petId, state) => callback(petId, state)),

  showMenu: (petId: string) => ipcRenderer.send('show-menu', petId),
  /* 自繪右鍵選單(petMenu.ts)的動作:回 main 走與 Tray 選單相同的函式。 */
  getMenuWorkArea: (): Promise<{ x: number; y: number; width: number; height: number } | null> =>
    ipcRenderer.invoke('get-menu-work-area'),
  playMotion: (petId: string, file: string) => ipcRenderer.send('menu-play-motion', petId, file),
  stopMotion: (petId: string) => ipcRenderer.send('menu-stop-motion', petId),
  openSettings: (tab: SettingsTab, petId: string) =>
    ipcRenderer.send('menu-open-settings', tab, petId),
  openControlPanel: (tab?: 'sandbox') => ipcRenderer.send('menu-open-control', tab),
  resetPetState: (petId: string) => ipcRenderer.send('menu-reset-state', petId),
  restartPet: (petId: string) => ipcRenderer.send('menu-restart-pet', petId),
  guardAppearance: (enabled: boolean) => ipcRenderer.send('appearance-guard', enabled),
  onSettingsClose: (callback: () => Promise<boolean>) =>
    ipcRenderer.on('confirm-settings-close', async () => {
      ipcRenderer.send('settings-close-result', await callback().catch(() => false));
    }),
  onModelRequest: (callback: (id: string) => Promise<boolean>) =>
    ipcRenderer.on('confirm-model-change', async (_event, id: string, reply: string) => {
      if (!reply.startsWith('model-change-')) return;
      ipcRenderer.send(reply, await callback(id).catch(() => false));
    }),
  onSwitchTab: (callback: (tab: string) => void) =>
    ipcRenderer.on('switch-tab', (_event, tab) => callback(tab)),

  selectProject: (petId: string, workspacePath: string): Promise<boolean> => ipcRenderer.invoke('select-project', petId, workspacePath),
  openWorkspace: (petId: string): Promise<string> => ipcRenderer.invoke('open-workspace', petId),
  chooseWorkspace: (petId: string): Promise<string | null> =>
    ipcRenderer.invoke('choose-workspace', petId),
  /** 角色分頁與桌寵右鍵選單的「選擇 VRM 檔」(開檔對話框由 main 處理)。 */
  chooseVrmFile: (petId: string): Promise<void> => ipcRenderer.invoke('choose-vrm', petId),
  /* i18n:各視窗開機取語言、設定面板改語言、切換廣播。 */
  getLocale: (): Promise<string> => ipcRenderer.invoke('locale-get'),
  getLocalePref: (): Promise<string> => ipcRenderer.invoke('locale-pref-get'),
  setLocale: (locale: string): Promise<string> => ipcRenderer.invoke('locale-set', locale),
  onLocale: (callback: (locale: string) => void) =>
    ipcRenderer.on('locale-apply', (_event, locale) => callback(locale)),

  getWorkspaceRoot: (): Promise<string> => ipcRenderer.invoke('workspace-root-get'),
  chooseWorkspaceRoot: (): Promise<string> => ipcRenderer.invoke('choose-workspace-root'),
  onWorkspaceRoot: (callback: (root: string) => void) =>
    ipcRenderer.on('workspace-root-apply', (_event, root) => callback(root)),
  getProjectSandboxSettings: (petId: string): Promise<ProjectSandboxSettingsResult> =>
    ipcRenderer.invoke('sandbox-settings-get', petId),
  setProjectSandboxSettings: (
    petId: string,
    settings: ProjectSandboxSettingsInput,
  ): Promise<ProjectSandboxSettingsResult> => ipcRenderer.invoke('sandbox-settings-set', petId, settings),

  listAgentModels: (kind: AgentKind): Promise<AgentModelInfo[]> =>
    ipcRenderer.invoke('agent-models', kind).then(result => result.list),
  getAgentModelResult: (kind: AgentKind): Promise<{ status: 'ok' | 'fresh-cache' | 'cached' | 'failed'; code?: string; list: AgentModelInfo[] }> =>
    ipcRenderer.invoke('agent-models', kind),
  captureScreen: (petId: string): Promise<ScreenCaptureResult> =>
    ipcRenderer.invoke('chat-capture-screen', petId),
  chatSend: (petId: string, text: string, images: ChatImage[] = [], workspacePath?: string): Promise<ChatSendResult> =>
    ipcRenderer.invoke('chat-send', petId, text, images, workspacePath),
  removeQueuedMessage: (petId: string, taskId: string) =>
    ipcRenderer.send('chat-queue-remove', petId, taskId),
  getChatQueue: (petId: string): Promise<QueuedMessageSummary[]> =>
    ipcRenderer.invoke('chat-queue-get', petId),
  onChatQueue: (callback: (petId: string, list: QueuedMessageSummary[]) => void) =>
    ipcRenderer.on('chat-queue-apply', (_event, petId, list) => callback(petId, list)),
  /** offset 為零時回填最新狀態，正數只讀取之前的文字問答。 */
  getChatTranscript: (petId: string, workspacePath?: string, offset = 0): Promise<ChatTranscript | null> =>
    ipcRenderer.invoke('chat-transcript-get', petId, workspacePath, offset),
  chatCancel: (petId: string, workspacePath?: string) => ipcRenderer.send('chat-cancel', petId, workspacePath),
  chatApproval: (petId: string, requestId: string, allow: boolean, feedback?: string) =>
    ipcRenderer.send('chat-approval', petId, requestId, allow, feedback),
  newSession: (petId: string) => ipcRenderer.send('new-session', petId),

  /* 中控面板專用:指派任務(assignee 缺 = 投公用池,可限定工作區)、全量狀態快照、公用池撤單、系統操作。 */
  controlEnqueue: (text: string, assignee?: string, restrictWorkspace?: string): Promise<ChatSendResult> =>
    ipcRenderer.invoke('control-enqueue', text, assignee, restrictWorkspace),
  getControlStatus: (): Promise<ControlStatusSnapshot | null> =>
    ipcRenderer.invoke('control-status-get'),
  onControlStatus: (callback: (snapshot: ControlStatusSnapshot) => void) =>
    ipcRenderer.on('control-status-apply', (_event, snapshot) => callback(snapshot)),
  removeUnboundTask: (taskId: string): Promise<boolean> =>
    ipcRenderer.invoke('chat-unbound-remove', taskId),
  openRuntimeFolder: (): Promise<string> => ipcRenderer.invoke('open-runtime-folder'),
  systemRestart: () => ipcRenderer.send('system-restart'),
  systemQuit: () => ipcRenderer.send('system-quit'),

  /* 參考檔案(拖放到寵物身上;當次對話有效,不落盤)。
   * Electron 33 已移除 File.path,取絕對路徑必須經 preload 的 webUtils。 */
  getFilePath: (file: File): string => webUtils.getPathForFile(file),
  addRefFiles: (petId: string, paths: string[]) => ipcRenderer.send('ref-files-add', petId, paths),
  chooseRefFiles: (petId: string): Promise<void> => ipcRenderer.invoke('choose-ref-files', petId),
  removeRefFile: (petId: string, path: string) => ipcRenderer.send('ref-files-remove', petId, path),
  onRefFiles: (callback: (petId: string, list: RefFile[]) => void) =>
    ipcRenderer.on('ref-files-apply', (_event, petId, list) => callback(petId, list)),
  /** 檔案拖曳開始時 main 詢問各寵的螢幕矩形(要在哪裡亮接收窗)。 */
  onPetRectsRequest: (callback: () => void) => ipcRenderer.on('pet-rects-request', () => callback()),
  sendPetRects: (rects: { petId: string; name: string; left: number; top: number; right: number; bottom: number }[]) =>
    ipcRenderer.send('pet-rects', rects),

  openExternal: (url: string) => ipcRenderer.send('open-external', url),
  onChatEvent: (callback: (petId: string, event: AgentEvent, workspacePath?: string, revision?: number) => void) =>
    ipcRenderer.on('chat-event-apply', (_event, petId, agentEvent, workspacePath, revision) => callback(petId, agentEvent, workspacePath, revision)),

  onPowerProfile: (callback: (profile: PowerProfile) => void) =>
    ipcRenderer.on('power-profile-apply', (_event, profile) => callback(profile)),

  onVrm: (callback: (petId: string, buffer: ArrayBuffer) => void) =>
    ipcRenderer.on('vrm-buffer', (_event, petId, bytes: Uint8Array) =>
      callback(petId, toArrayBuffer(bytes))
    ),
  listLibraryModels: (): Promise<{ id: string; name: string; folder: string }[]> =>
    ipcRenderer.invoke('list-library-models'),
  getModelThumbnail: async (id: string, render = false): Promise<string | ArrayBuffer | null> => {
    const value: Uint8Array | string | null = await ipcRenderer.invoke('get-model-thumbnail', id, render);
    return typeof value === 'string' || !value ? value : toArrayBuffer(value);
  },
  saveModelThumbnail: (id: string, url: string): Promise<boolean> =>
    ipcRenderer.invoke('save-model-thumbnail', id, url),
  pickPreviewModel: (id: string, revision: number, modelId?: string): Promise<{ token: string; path: string } | null> =>
    ipcRenderer.invoke('pick-preview-model', id, revision, modelId),
  getPreviewMotion: async (file: string): Promise<ArrayBuffer | null> => {
    const bytes: Uint8Array | null = await ipcRenderer.invoke('get-preview-motion', file);
    return bytes ? toArrayBuffer(bytes) : null;
  },
  getSettingsPreviewVrm: async (petId: string, revision: number, token?: string): Promise<ArrayBuffer | null> => {
    const bytes: Uint8Array | null = await ipcRenderer.invoke('get-settings-preview-vrm', petId, revision, token);
    return bytes ? toArrayBuffer(bytes) : null;
  },
  getBootVrm: async (petId: string): Promise<ArrayBuffer | null> => {
    const bytes: Uint8Array | null = await ipcRenderer.invoke('get-boot-vrm', petId);
    return bytes ? toArrayBuffer(bytes) : null;
  },
  onVRMA: (callback: (petId: string, buffer: ArrayBuffer, lowPower: boolean) => void) =>
    ipcRenderer.on('vrma-play', (_event, petId, bytes: Uint8Array, lowPower?: boolean) =>
      callback(petId, toArrayBuffer(bytes), lowPower === true)
    ),
  onVRMAStop: (callback: (petId: string) => void) =>
    ipcRenderer.on('vrma-stop', (_event, petId) => callback(petId)),
  onExpression: (callback: (petId: string, name: string) => void) =>
    ipcRenderer.on('expression-apply', (_event, petId, name) => callback(petId, name)),
  getDefaultPose: async (petId: string): Promise<ArrayBuffer | null> => {
    const bytes: Uint8Array | null = await ipcRenderer.invoke('get-default-pose', petId);
    return bytes ? toArrayBuffer(bytes) : null;
  },
  getMotionList: (): Promise<string[]> => ipcRenderer.invoke('motion-list'),
  setDefaultPose: (petId: string, file: string | null) =>
    ipcRenderer.send('set-default-pose', petId, file),

  onSway: (callback: (petId: string, sway: Partial<Sway>) => void) =>
    ipcRenderer.on('apply-sway', (_event, petId, sway) => callback(petId, sway)),

  sendWardrobeList: (petId: string, list: WardrobeItem[]) =>
    ipcRenderer.send('wardrobe-list', petId, list),
  getWardrobe: (petId: string): Promise<{ list: WardrobeItem[]; states: Record<string, boolean> }> =>
    ipcRenderer.invoke('get-wardrobe', petId),
  onWardrobe: (callback: (petId: string, states: Record<string, boolean>) => void) =>
    ipcRenderer.on('apply-wardrobe', (_event, petId, states) => callback(petId, states)),
  onWardrobeList: (callback: (petId: string, list: WardrobeItem[]) => void) =>
    ipcRenderer.on('wardrobe-list-apply', (_event, petId, list) => callback(petId, list)),

  sendAvatarIcons: (petId: string, icons: { top: string; side: string }) =>
    ipcRenderer.send('avatar-icons', petId, icons),
  onAvatarIcons: (callback: (petId: string, icons: { top: string; side: string }) => void) =>
    ipcRenderer.on('avatar-icons-apply', (_event, petId, icons) => callback(petId, icons)),

  applyAppearance: (change: AppearanceChange): Promise<PetProfile | null> =>
    ipcRenderer.invoke('apply-appearance', change),
  getLighting: (petId: string): Promise<Partial<Lighting> | null> =>
    ipcRenderer.invoke('get-lighting', petId),
  onLighting: (callback: (petId: string, lighting: Partial<Lighting>) => void) =>
    ipcRenderer.on('apply-lighting', (_event, petId, lighting) => callback(petId, lighting))
};

contextBridge.exposeInMainWorld('pet', api);

export type PetApi = typeof api;
declare global {
  interface Window {
    pet: PetApi;
  }
}
