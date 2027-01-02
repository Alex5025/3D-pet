import { testRoot, testEnvironment } from './scratch.mjs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, truncate, utimes, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import YAML from 'yaml';

if (!process.versions.electron) {
  const require = createRequire(import.meta.url);
  execFileSync(require('electron'), [fileURLToPath(import.meta.url)], { env: { ...testEnvironment(), ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit' });
  process.exit(0);
}
const require = createRequire(import.meta.url);

// 模擬 Electron 邊界，直接執行正式模組；不啟動日常桌寵或讀取其設定。
const root = testRoot;
await mkdir(root, { recursive: true });
const scratch = await mkdtemp(join(root, 'main-modules-'));
const mock = `
import { EventEmitter } from 'node:events';
export const ipcMain = new EventEmitter();
ipcMain.handlers = new Map();
ipcMain.handle = (name, handler) => {
  if (ipcMain.handlers.has(name)) throw new Error('重複 handle: ' + name);
  ipcMain.handlers.set(name, handler);
};
ipcMain.removeHandler = name => ipcMain.handlers.delete(name);
export const app = Object.assign(new EventEmitter(), {
  focus() {}, getLocale: () => 'zh-TW', getPath: () => ${JSON.stringify(scratch)}, getAppPath: () => ${JSON.stringify(scratch)}, isPackaged: false,
});
export const screen = Object.assign(new EventEmitter(), {
  getPrimaryDisplay: () => ({ id: 0, label: 'Main', bounds: { x: 0, y: 0, width: 800, height: 600 }, workArea: { x: 0, y: 0, width: 800, height: 560 } }),
  getAllDisplays: () => [screen.getPrimaryDisplay()],
  getCursorScreenPoint: () => ({ x: 10, y: 20 }),
});
export const powerMonitor = Object.assign(new EventEmitter(), {
  isOnBatteryPower: () => false, getCurrentThermalState: () => 'nominal',
});
export class BrowserWindow extends EventEmitter {
  static instances = [];
  constructor(options) {
    super(); this.options = options; this.destroyed = false; this.bounds = options;
    this.webContents = Object.assign(new EventEmitter(), {
      ipc: new EventEmitter(), isCrashed: () => false, mainFrame: {}, setWindowOpenHandler() {},
      send: (...args) => this.sent.push(args), reload: () => { this.reloaded = true; },
    });
    this.sent = []; BrowserWindow.instances.push(this);
  }
  isDestroyed() { return this.destroyed; }
  close() {
    let cancelled = false;
    this.emit('close', { preventDefault() { cancelled = true; } });
    if (!cancelled) this.destroy();
  }
  destroy() { if (!this.destroyed) { this.destroyed = true; this.emit('closed'); } }
  focus() {} show() {} showInactive() { this.shownInactive = true; } setTitle() {} setAlwaysOnTop() {} setVisibleOnAllWorkspaces(value) { this.allSpaces = value; }
  setFocusable(value) { this.focusable = value; }
  setIgnoreMouseEvents(value) { this.ignoreMouse = value; }
  getBounds() { return this.bounds; } setBounds(bounds) { this.bounds = bounds; }
  setOpacity() {} loadFile(path) { this.loadedFile = path; return Promise.resolve(); } loadURL(url) { this.loadedUrl = url; return Promise.resolve(); }
}
export const desktopCapturer = {};
export const systemPreferences = {};
export const dialog = {};
export const shell = {};
export const Menu = {};
export const nativeImage = {};
export class Tray {}
`;
const modules = ['petHouse', 'modelFile', 'runtimeStorage', 'diagnostics', 'windows', 'resourceScope', 'power', 'lifecycle', 'motions', 'characters', 'drop', 'chatQueue', 'historyStore', 'characterStore'];
const ipcNames = ['overlay', 'pets', 'references', 'chat', 'settings', 'control', 'menu'];
const entry = [...modules.map(n => `export * from './src/main/${n}';`), ...ipcNames.map(n => `export * from './src/main/ipc/${n}';`),
  `export * from './src/shared/houseDisplay';`, `export * from './src/renderer/houseCamera';`, `export * from 'electron';`].join('\n');
try {
  const output = join(scratch, 'modules.cjs');
  await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, outfile: output,
    bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', plugins: [{ name: 'electron-test', setup(b) {
      b.onResolve({ filter: /[./]dragMonitor$/ }, () => ({ path: 'dragMonitor', namespace: 'mock-drag' }));
      b.onLoad({ filter: /.*/, namespace: 'mock-drag' }, () => ({ contents: 'export const createDragMonitor = () => ({ setActive() {}, dispose() {} });', loader: 'js' }));
      b.onResolve({ filter: /^better-sqlite3$/ }, () => ({ path: require.resolve('better-sqlite3'), external: true }));
      b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: mock, loader: 'js' }));
    } }],
  });
  const api = createRequire(import.meta.url)(output);
  const originalView = { yaw: -20, tilt: 17 };
  const petsView = { yaw: -5, tilt: 17 };
  const gardenView = { yaw: 0, tilt: 30 };
  {
    const legacy = { size: 73, quality: 'low', position: { x: 43, y: 27 } };
    for (const view of [undefined, null, { yaw: 80, tilt: 20 }, { yaw: 10 }]) {
      assert.deepEqual(api.readHouseProfiles({ 7: { ...legacy, view } }), { 7: { ...legacy, view: originalView } });
    }
    const { Box3, OrthographicCamera, Vector3 } = require('three');
    const bounds = new Box3(new Vector3(-1, -2, -4), new Vector3(21, 8, 12));
    const camera = new OrthographicCamera();
    for (const aspect of [16 / 9, 9 / 16, 1728 / 1117, 21 / 9]) {
      for (const yaw of [-30, -25, -20, -5, 0, 25, 30]) for (const tilt of [10, 15, 17, 30]) {
        api.frameHouseCamera(camera, bounds, aspect, { yaw, tilt });
        const dir = camera.position.clone().sub(bounds.getCenter(new Vector3())).normalize();
        assert.ok(Math.abs(Math.atan2(dir.x, dir.z) * 180 / Math.PI - yaw) < 0.21);
        assert.ok(Math.abs(Math.asin(dir.y) * 180 / Math.PI - tilt) < 0.05);
        for (const x of [-1, 21]) for (const y of [-2, 8]) for (const z of [-4, 12]) {
          const point = new Vector3(x, y, z).project(camera);
          assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1);
        }
      }
    }
  }
  for (const [name, limit] of [['test.vrm', 256], ['test.vrma', 32]]) {
    const path = join(scratch, name);
    await writeFile(path, '');
    await truncate(path, limit * 1024 * 1024 + 1);
    await assert.rejects(api.readModelFile(path, name.endsWith('.vrma')), /MODEL_SIZE/);
    await rm(path);
  }
  const terminal = [];
  const original = { log: console.log, warn: console.warn, error: console.error };
  for (const level of Object.keys(original)) console[level] = (...args) => terminal.push(args.join(' '));
  const errorListeners = [process.stdout, process.stderr].map(stream => stream.listenerCount('error'));
  const restoreLogging = api.installRuntimeLogging();
  try {
    console.error('[main] private-prompt', 'test-token');
    console.warn('PRIVATE_TOKEN');
    console.warn('[private-prompt] test-token');
    console.warn('DeprecationWarning: test-token');
    console.log('[power] 功率檔位 → eco(battery=true thermal=fair screenOff=false)');
    console.error('[storage] 清理失敗', Object.assign(new Error('test-token'), { code: 'EACCES' }));
    api.traceRequest(() => console.error('[history]', 'HISTORY_TURN_CONFLICT'));
    const beforeDisconnect = terminal.length;
    process.stderr.emit('error', Object.assign(new Error('測試管線已關閉'), { code: 'EPIPE' }));
    console.warn('[agent]', 'SHUTDOWN_FAILED');
    assert.equal(terminal.length, beforeDisconnect);
    console.log('[main]', 'MAIN_EVENT');
    assert.equal(terminal.length, beforeDisconnect + 1);
    process.stdout.emit('error', Object.assign(new Error('測試管線已關閉'), { code: 'EPIPE' }));
    console.log('[main]', 'MAIN_EVENT');
    assert.equal(terminal.length, beforeDisconnect + 1);
    api.recordRequest(performance.now() - 100, true);
    api.recordRequest(performance.now() - 20, false);
  } finally {
    restoreLogging();
    Object.assign(console, original);
  }
  assert.deepEqual([process.stdout, process.stderr].map(stream => stream.listenerCount('error')), errorListeners);
  const log = await readFile(join(api.runtimeLayout().logs, `main-${new Date().toISOString().slice(0, 10)}.log`), 'utf8');
  for (const output of [log, terminal.join('\n')]) {
    assert.match(output, /\[error\] \[main\] source=main line=\d+/);
    assert.match(output, /\[warn\] MAIN_EVENT DEPRECATION_WARNING/);
    assert.match(output, /\[log\] \[power\] tier=eco/);
    assert.match(output, /\[error\] \[storage\] PRUNE_FAILED EACCES/);
    assert.match(output, /\[error\] \[history\] HISTORY_TURN_CONFLICT trace=[a-f0-9-]+/);
    assert.doesNotMatch(output, /private-prompt|test-token|PRIVATE_TOKEN/);
  }
  assert.match(log, /\[warn\] \[agent\] SHUTDOWN_FAILED/);

  assert.match(log, /IPC total=2 recent=2 errorRate=0.5000 p95ms=\d+ p99ms=\d+/);
  const defaults = new Proxy({}, { get: () => () => undefined });
  const names = ipcNames.map(n => 'createIpc' + n[0].toUpperCase() + n.slice(1));
  const expected = JSON.parse(await readFile(new URL('./fixtures/main-ipc-channels.json', import.meta.url), 'utf8'));
  // pet-rects 由拖放服務註冊，其餘通道由 IPC 模組註冊。
  for (let run = 0; run < 2; run++) {
    const services = [...names.map(name => api[name](defaults)), api.createDrop(defaults)];
    for (const service of services) { await service.start(); await service.start(); }
    const registered = [
      ...[...api.ipcMain.handlers.keys()].map(name => ({ kind: 'handle', name })),
      ...api.ipcMain.eventNames().map(name => ({ kind: 'on', name })),
    ].sort((a, b) => a.name.localeCompare(b.name));
    assert.deepEqual(registered, expected, 'IPC 名稱與註冊類型不得改變');
    for (const name of api.ipcMain.eventNames()) assert.equal(api.ipcMain.listenerCount(name), 1);
    for (const service of services.reverse()) { service.dispose(); service.dispose(); }
    assert.equal(api.ipcMain.handlers.size, 0);
    assert.equal(api.ipcMain.eventNames().length, 0);
  }
  // 中控以正斜線顯示 Windows 目錄，領單時必須使用角色實際綁定的路徑。
  {
    const native = String.raw`C:\Users\tester\project`;
    const other = String.raw`C:\Users\tester\other`;
    const controlWin = { webContents: {} };
    const chatQueue = api.createChatQueue();
    const taskLedger = new Map();
    const ipc = api.createIpcControl({
      controlWin, chatQueue, taskLedger,
      pets: new Map([['fox', { projects: [{ workspacePath: native }] }]]),
      chatDispatcher: { dispatchAll() {} },
    });
    ipc.start();
    try {
      const taskText = '模型載入與光影'.repeat(30);
      const publish = path => api.ipcMain.handlers.get('control-enqueue')({ sender: controlWin.webContents }, taskText, undefined, path);
      assert.equal(publish('C:/Users/tester/unknown').queued, false);
      assert.equal(publish('C:/Users/tester/project').queued, true);
      assert.equal([...taskLedger.values()][0].text, taskText);
      assert.equal([...taskLedger.values()][0].workspacePath, native);
      assert.equal(chatQueue.claimUnbound('cat', other), undefined);
      assert.equal(chatQueue.claimUnbound('fox', other, [native])?.workspacePath, native);
    } finally { ipc.dispose(); }
  }
  // 右鍵選單使用實際內容起點與工作區；包含 macOS 下移、負座標螢幕與頁面縮放。
  let menuBounds = { x: 0, y: 38, width: 1440, height: 900 };
  let menuWorkArea = { x: 0, y: 38, width: 1440, height: 790 };
  let menuZoom = 1;
  let menuDestroyed = false;
  const menuWindow = {
    isDestroyed: () => menuDestroyed,
    getContentBounds: () => menuBounds,
    webContents: { getZoomFactor: () => menuZoom },
  };
  api.screen.getDisplayMatching = (bounds) => {
    assert.deepEqual(bounds, menuBounds);
    return { workArea: menuWorkArea };
  };
  const menuIpc = api.createIpcMenu({ win: menuWindow });
  await menuIpc.start();
  const readMenuArea = api.ipcMain.handlers.get('get-menu-work-area');
  const menuEvent = { sender: menuWindow.webContents };
  assert.deepEqual(readMenuArea(menuEvent), { x: 0, y: 0, width: 1440, height: 790 });
  menuBounds = { x: -1440, y: -900, width: 1440, height: 900 };
  menuWorkArea = { x: -1380, y: -862, width: 1380, height: 862 };
  menuZoom = 2;
  assert.deepEqual(readMenuArea(menuEvent), { x: 30, y: 19, width: 690, height: 431 });
  assert.equal(readMenuArea({ sender: {} }), null, '只有疊層可讀選單範圍');
  menuDestroyed = true;
  assert.equal(readMenuArea(menuEvent), null, '已關閉視窗不可讀取');
  menuIpc.dispose();

  // 執行中的泡泡設定也必須保存，並在新設定寫入後等待舊 session 關閉。
  const activePet = { id: 'fox', name: '狐狸', workspacePath: '/project', agent: { kind: 'codex', sessionId: 'existing' } };
  const sharedMotions = join(scratch, 'shared-motions');
  await mkdir(sharedMotions);
  const poseData = Buffer.from('共用預設姿勢');
  await writeFile(join(sharedMotions, 'default.vrma'), poseData);
  activePet.defaultPose = 'default.vrma';
  const petWindow = { webContents: {} };
  const previewWindow = { webContents: { mainFrame: {} } };
  const previewModel = join(scratch, 'preview.vrm');
  const previewBytes = Buffer.from('預覽模型');
  await writeFile(previewModel, previewBytes);
  Object.assign(activePet, { enabled: true, characterReady: true, characterRevision: 1, vrmPath: previewModel });
  const changes = [];
  const petIpc = api.createIpcPets(new Proxy({
    serializeCharacter: operation => operation(),
    motionFiles: ['default.vrma'], modelsDir: () => scratch,
    wardrobeLists: new Map([['fox', [{ key: 'coat', label: '外套' }]]]),
    settingsWin: previewWindow, registry: { selectedPetId: 'fox' },
    win: petWindow, getPet: () => activePet, motionsDir: () => sharedMotions,
    updatePet: (_id, patch) => { Object.assign(activePet, patch); changes.push('saved'); return activePet; },
    sendPetProfiles: () => changes.push('broadcast'),
    bridge: {
      petStates: () => [{ petId: 'fox', workspacePath: '/project', running: true }],
      closePetSession: async () => { assert.equal(activePet.agent.model, 'new-model'); await Promise.resolve(); changes.push('closed'); },
    },
  }, { get(target, key) { return key in target ? target[key] : defaults[key]; } }));
  await petIpc.start();
  const readPose = api.ipcMain.handlers.get('get-default-pose');
  petWindow.webContents.mainFrame = {};
  const poseEvent = { sender: petWindow.webContents, senderFrame: petWindow.webContents.mainFrame };
  const previewEvent = { sender: previewWindow.webContents, senderFrame: previewWindow.webContents.mainFrame };
  const listLibraryModels = api.ipcMain.handlers.get('list-library-models');
  const thumbnail = api.ipcMain.handlers.get('get-model-thumbnail');
  const saveThumbnail = api.ipcMain.handlers.get('save-model-thumbnail');
  const pickModel = api.ipcMain.handlers.get('pick-preview-model');
  const nestedModel = join(sharedMotions, 'preview.vrm');
  await writeFile(nestedModel, previewBytes);
  // 同大小覆寫在 Windows 可能落在同一個時間刻度，固定原檔時間以確保版本可區分。
  await utimes(nestedModel, 946684800, 946684800);
  assert.deepEqual(await listLibraryModels(poseEvent), []);
  assert.deepEqual(await listLibraryModels({ ...previewEvent, senderFrame: {} }), []);
  const rows = (await listLibraryModels(previewEvent)).filter(item => item.name === 'preview.vrm');
  assert.deepEqual(rows.map(item => item.folder).sort(), ['', 'shared-motions']);
  const nestedId = rows.find(item => item.folder).id;
  assert.equal(await thumbnail(poseEvent, nestedId, true), null);
  assert.equal(await thumbnail(previewEvent, nestedModel, true), null);
  assert.equal(await thumbnail(previewEvent, nestedId, false), null, '損壞的模型不提供縮圖');
  assert.equal(await saveThumbnail(previewEvent, nestedId, 'invalid'), false);
  await assert.rejects(pickModel(previewEvent, 'fox', 1, nestedModel), /IPC_REQUEST_FAILED/);
  await writeFile(nestedModel, '替換原檔');
  assert.equal(await thumbnail(previewEvent, nestedId, true), null);
  await assert.rejects(pickModel(previewEvent, 'fox', 1, nestedId), /IPC_REQUEST_FAILED/);
  await rm(nestedModel);
  const previewMotion = api.ipcMain.handlers.get('get-preview-motion');
  assert.deepEqual(await previewMotion(previewEvent, 'default.vrma'), poseData);
  assert.equal(await previewMotion(poseEvent, 'default.vrma'), null);
  assert.equal(await previewMotion({ ...previewEvent, senderFrame: {} }, 'default.vrma'), null);
  assert.equal(await previewMotion(previewEvent, '../default.vrma'), null);
  await writeFile(join(sharedMotions, 'unlisted.vrma'), poseData);
  assert.equal(await previewMotion(previewEvent, 'unlisted.vrma'), null);
  const readPreview = api.ipcMain.handlers.get('get-settings-preview-vrm');
  assert.equal(await readPreview(previewEvent, 'fox', 1, 'unissued'), null);
  assert.equal(await readPreview(poseEvent, 'fox', 1), null);
  assert.equal(await readPreview({ ...previewEvent, senderFrame: {} }, 'fox', 1), null);
  assert.equal(await readPreview(previewEvent, 'other', 1), null);
  assert.equal(await readPreview(previewEvent, 'fox', 0), null);
  assert.equal(await api.ipcMain.handlers.get('get-boot-vrm')(previewEvent, 'fox'), null);
  const stale = readPreview(previewEvent, 'fox', 1);
  activePet.characterRevision++;
  assert.equal(await stale, null, '換模後不可回傳舊請求的資料');
  assert.deepEqual(await readPreview(previewEvent, 'fox', 2), previewBytes);
  activePet.enabled = false;
  assert.equal(await readPreview(previewEvent, 'fox', 2), null);
  activePet.enabled = true;
  assert.equal(await readPose({ ...poseEvent, senderFrame: {} }, 'fox'), null);
  assert.deepEqual(await readPose(poseEvent, 'fox'), poseData, '啟動姿勢必須讀共用動作目錄，不依賴 worktree 資料目錄');
  activePet.defaultPose = undefined;
  assert.equal(await readPose(poseEvent, 'fox'), null, '未指定姿勢不載入');
  activePet.defaultPose = 'missing.vrma';
  assert.equal(await readPose(poseEvent, 'fox'), null, '缺少動作不阻止模型啟動');

  await api.ipcMain.handlers.get('update-pet-meta')({ sender: petWindow.webContents }, 'fox', {
    agent: { kind: 'codex', sessionId: 'existing', model: 'new-model', effort: 'high', permission: 'auto' },
  });
  assert.deepEqual(changes, ['saved', 'broadcast', 'closed']);
  assert.equal(activePet.agent.effort, 'high');
  assert.equal(activePet.agent.permission, 'auto');
  changes.length = 0;
  await api.ipcMain.handlers.get('update-pet-meta')({ sender: petWindow.webContents }, 'fox', { agent: { ...activePet.agent } });
  assert.deepEqual(changes, ['saved', 'broadcast'], '重選相同設定不中斷');
  changes.length = 0;
  activePet.characterId = 'fox';
  petWindow.webContents.send = channel => changes.push(channel);
  const apply = api.ipcMain.handlers.get('apply-appearance');
  const draft = {
    base: { id: 'fox', characterId: 'fox', vrmPath: previewModel, characterRevision: 2 },
    lighting: { type: 'directional', ambient: 1, directional: 2, x: 0, y: 1, z: 2, shade: 0.3, temperature: 6500 },
    wardrobe: { coat: false }, sway: { hair: 1.5, cloth: 1, chest: 1, tail: 1 },
  };
  assert.equal(await apply(poseEvent, draft), null);
  assert.equal(await apply(previewEvent, { ...draft, modelToken: crypto.randomUUID() }), null);
  assert.equal(await apply(previewEvent, { ...draft, sway: { ...draft.sway, hair: 3 } }), null);
  assert.equal(await apply({ ...previewEvent, senderFrame: {} }, draft), null);
  assert.equal(await apply(previewEvent, { ...draft, base: { ...draft.base, characterRevision: 1 } }), null);
  assert.equal(await apply(previewEvent, { ...draft, wardrobe: { unknown: false } }), null);
  assert.equal(await apply(previewEvent, { ...draft, lighting: { ...draft.lighting, shade: NaN } }), null);
  assert.deepEqual(changes, []);
  assert.equal((await apply(previewEvent, draft)).wardrobe.coat, false);
  assert.deepEqual(changes, ['saved', 'apply-sway', 'apply-lighting', 'apply-wardrobe']);
  assert.equal(await apply(previewEvent, draft), null, '不接受已過期的外觀草稿');
  petIpc.dispose();
  const registry = { selectedPetId: 'fox' };
  const windows = api.createWindows({ registry, selectPet() {} });
  assert.equal(api.BrowserWindow.instances.length, 0, '建立服務不開視窗');
  api.app.isPackaged = true;
  process.env.ELECTRON_RENDERER_URL = 'http://127.0.0.1:1';
  const overlay = windows.createOverlay();
  const stopLogging = api.installRuntimeLogging();
  try {
    const details = { sourceId: 'file:///private/test-token/viewer.ts?secret', lineNumber: 42 };
    overlay.webContents.emit('console-message', { ...details, level: 'info', message: '[viewer] vrm loaded' });
    overlay.webContents.emit('console-message', { ...details, level: 'warning', message: 'Electron Security Warning (Insecure Content-Security-Policy)' });
    overlay.webContents.emit('console-message', { ...details, level: 'error', message: 'private-prompt\n[log] FORGED' });
  } finally { stopLogging(); }
  const overlayLog = await readFile(join(api.runtimeLayout().logs, `main-${new Date().toISOString().slice(0, 10)}.log`), 'utf8');
  assert.match(overlayLog, /\[log\] OVERLAY_MESSAGE VRM_LOADED source=viewer line=42/);
  assert.match(overlayLog, /\[warn\] OVERLAY_MESSAGE ELECTRON_CSP_WARNING source=electron/);
  assert.match(overlayLog, /\[error\] OVERLAY_MESSAGE UNCLASSIFIED source=viewer line=42/);
  assert.doesNotMatch(overlayLog, /private-prompt|test-token|secret|FORGED/);
  assert.ok(overlay.loadedFile.endsWith('index.html'));
  assert.equal(overlay.loadedUrl, undefined);
  assert.equal(windows.createOverlay(), overlay, '不重複建立疊層');
  const calls = [];
  const settings = api.createIpcSettings(new Proxy({
    get win() { return windows.win; }, get settingsWin() { return windows.settingsWin; },
    get controlWin() { return windows.controlWin; }, pets: new Map([['fox', {}]]),
    workspaceRoot: () => '/private-workspace',
    bridge: { listModels: async kind => {
      if (kind === 'claude') throw new Error('AGENT_MODELS_TIMEOUT');
      return kind === 'codex' ? [{ id: 'fixture' }] : [];
    } },
    motionFiles: ['pose.vrma'], refreshMotions: async () => {},
    setDefaultPose: async (...args) => { calls.push(args); },
    chooseVrm: async (...args) => { calls.push(args); },
    chooseWorkspace: async (...args) => { calls.push(args); },
  }, { get(target, key) { return key in target ? target[key] : defaults[key]; } }));
  await settings.start();
  const workspace = api.ipcMain.handlers.get('choose-workspace');
  await workspace({ sender: overlay.webContents }, 'fox');
  assert.deepEqual(calls.pop(), ['fox', undefined], '泡泡可立即選工作目錄');
  await workspace({ sender: {} }, 'fox');
  assert.equal(calls.length, 0);
  const choose = api.ipcMain.handlers.get('choose-vrm');
  await choose({ sender: overlay.webContents }, 'fox');
  assert.deepEqual(calls.pop(), ['fox', undefined], '疊層不作為 sheet 父窗');
  windows.openSettings('char', 'fox');
  const first = windows.settingsWin;
  assert.equal(first.options.height, 560, '設定視窗不得超過可用螢幕高度');
  await choose({ sender: first.webContents }, 'fox');
  assert.deepEqual(calls.pop(), ['fox', first]);
  await choose({ sender: overlay.webContents }, 'fox');
  assert.deepEqual(calls.pop(), ['fox', undefined]);
  const sender = { senderFrame: first.webContents.mainFrame };
  first.webContents.ipc.emit('appearance-guard', sender, true);
  let exits = 0;
  windows.confirmExit(() => exits++);
  windows.confirmExit(() => exits++);
  assert.equal(first.sent.filter(([name]) => name === 'confirm-settings-close').length, 1);
  first.webContents.ipc.emit('settings-close-result', sender, false);
  assert.equal(exits, 0);
  windows.confirmExit(() => exits++);
  first.webContents.ipc.emit('settings-close-result', sender, true);
  assert.equal(exits, 1);
  first.webContents.ipc.emit('appearance-guard', sender, true);
  windows.openControlPanel();
  assert.equal(first.isDestroyed(), false);
  assert.equal(windows.controlWin, null);
  first.webContents.ipc.emit('settings-close-result', sender, false);
  assert.equal(first.isDestroyed(), false);
  windows.openControlPanel();
  first.webContents.ipc.emit('settings-close-result', sender, true);
  assert.equal(first.isDestroyed(), true);
  assert.equal(windows.settingsWin, null);
  await choose({ sender: first.webContents }, 'fox');
  await choose({ sender: {} }, 'fox');
  await choose({ sender: overlay.webContents }, 'missing');
  assert.equal(calls.length, 0, '舊視窗、未知 sender 與無效角色不可選模型');
  const control = windows.controlWin;
  assert.ok(first.loadedFile.endsWith('settings.html'));
  assert.ok(control.loadedFile.endsWith('control.html'));
  api.app.isPackaged = false;
  control.webContents.mainFrame = {};
  const trusted = { sender: control.webContents, senderFrame: control.webContents.mainFrame };
  const invalid = { ...trusted, senderFrame: {} };
  assert.equal(api.ipcMain.handlers.get('workspace-root-get')(trusted), '/private-workspace');
  assert.equal(api.ipcMain.handlers.get('workspace-root-get')(invalid), '');
  assert.equal(await api.ipcMain.handlers.get('choose-workspace-root')(invalid), '');
  assert.deepEqual(await api.ipcMain.handlers.get('motion-list')(trusted), []);
  assert.equal((await api.ipcMain.handlers.get('agent-models')(trusted, 'codex')).status, 'failed');
  overlay.webContents.mainFrame = {};
  const overlayEvent = { sender: overlay.webContents, senderFrame: overlay.webContents.mainFrame };
  assert.deepEqual(await api.ipcMain.handlers.get('motion-list')(overlayEvent), ['pose.vrma']);
  assert.equal((await api.ipcMain.handlers.get('agent-models')(overlayEvent, 'codex')).status, 'ok');
  const listModels = api.ipcMain.handlers.get('agent-models');
  assert.equal((await listModels(overlayEvent, 'codex')).status, 'fresh-cache');
  assert.deepEqual(await listModels(overlayEvent, 'claude'), { status: 'failed', list: [], code: 'AGENT_MODELS_TIMEOUT' });
  api.ipcMain.emit('set-default-pose', trusted, 'fox', 'pose.vrma');
  api.ipcMain.emit('set-default-pose', overlayEvent, 'fox', '../pose.vrma');
  assert.equal(calls.length, 0);
  api.ipcMain.emit('set-default-pose', overlayEvent, 'fox', 'pose.vrma');
  assert.deepEqual(calls.pop(), ['fox', 'pose.vrma']);
  windows.openSettings();
  assert.equal(control.isDestroyed(), true);
  assert.ok(windows.settingsWin.loadedUrl.startsWith(process.env.ELECTRON_RENDERER_URL));
  delete process.env.ELECTRON_RENDERER_URL;
  await choose({ sender: windows.settingsWin.webContents }, 'fox');
  assert.equal(calls.pop()[1], windows.settingsWin, '重開後使用新視窗授權');
  windows.setInputMode(true); windows.setInteractive(true); windows.syncOverlayMouseEvents();
  assert.equal(overlay.ignoreMouse, false);
  const originalTimer = globalThis.setTimeout;
  const originalClear = globalThis.clearTimeout;
  const originalError = console.error;
  const overlayErrors = [];
  try {
    const timers = new Set();
    console.error = (...args) => overlayErrors.push(args);
    globalThis.setTimeout = (callback, delay) => {
      const handle = { callback, delay };
      timers.add(handle);
      return handle;
    };
    globalThis.clearTimeout = handle => { timers.delete(handle); };
    for (const expected of [1000, 2000, 4000, null]) {
      overlay.reloaded = false;
      overlay.webContents.emit('render-process-gone', {}, { reason: 'test' });
      assert.equal(overlay.reloaded, false);
      assert.equal(timers.size, expected === null ? 0 : 1);
      const [timer] = timers;
      timers.delete(timer);
      assert.equal(timer?.delay ?? null, expected);
      timer?.callback();
      assert.equal(overlay.reloaded, expected !== null);
    }
    assert.deepEqual(overlayErrors, [...Array(4).fill(['OVERLAY_CRASH']), ['OVERLAY_RETRY_EXHAUSTED']]);
  } finally {
    globalThis.setTimeout = originalTimer;
    globalThis.clearTimeout = originalClear;
    console.error = originalError;
  }
  assert.equal(overlay.ignoreMouse, true);
  assert.equal(overlay.focusable, false);
  overlay.destroy();
  await choose({ sender: overlay.webContents }, 'fox');
  assert.equal(calls.length, 0, '已關閉疊層不可操作');
  settings.dispose(); windows.dispose();

  const powerWindow = new api.BrowserWindow({ x: 0, y: 0, width: 800, height: 600 });
  for (let run = 0; run < 2; run++) {
    const pauses = [];
    const settingsWin = { webContents: { send: (channel, profile) => {
      if (channel === 'power-profile-apply') pauses.push(profile.paused);
    } } };
    const power = api.createPower({ win: powerWindow, settingsWin, pets: new Map([['fox', { enabled: true }]]), dragMonitor: null });
    await power.start(); await power.start();
    assert.equal(api.screen.listenerCount('display-added'), 1);
    assert.equal(api.powerMonitor.listenerCount('suspend'), 1);
    api.powerMonitor.emit('suspend');
    assert.equal(power.isIdleMotionPaused(), true);
    api.powerMonitor.emit('resume');
    assert.equal(power.isIdleMotionPaused(), false);
    assert.deepEqual(pauses.slice(-2), [true, false], '設定預覽須同步休眠與喚醒');
    power.dispose(); power.dispose();
    assert.equal(api.screen.eventNames().length, 0);
    assert.equal(api.powerMonitor.eventNames().length, 0);
    assert.equal(powerWindow.webContents.listenerCount('did-finish-load'), 0);
  }
  // 真正建立檔案 watcher，確認清理關閉且不留下回呼。
  const motionDir = join(scratch, 'motions'); await mkdir(motionDir);
  let refreshes = 0;
  for (let run = 0; run < 2; run++) {
    const motions = api.createMotions({ motionsDir: () => motionDir, pets: new Map(), refreshTray: () => refreshes++ });
    await motions.start(); await motions.start();
    assert.ok(motions.motionsWatcher);
    motions.dispose(); motions.dispose();
    assert.equal(motions.motionsWatcher, null);
  }
  await writeFile(join(motionDir, 'test.vrma'), 'test');

  let fired = 0;
  const scope = api.createResourceScope();
  const emitter = new EventEmitter();
  const foreign = () => {};
  api.ipcMain.on('foreign', foreign);
  scope.ipc.on('foreign', () => fired++);
  scope.timeout(() => fired++, 5);
  scope.interval(() => fired++, 5);
  scope.listen(emitter, 'test', () => fired++);
  scope.dispose(); scope.dispose();
  emitter.emit('test'); api.ipcMain.emit('foreign');
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(fired, 0); assert.equal(refreshes, 0);
  assert.equal(api.ipcMain.listenerCount('foreign'), 1, '只移除自身監聽器');
  api.ipcMain.removeListener('foreign', foreign);

  // 真正讀寫隔離 YAML，涵蓋角色服務的喚醒、立即儲存與外部個性重新載入。
  const runtime = join(scratch, 'runtime-data');
  const project = join(scratch, 'project');
  await mkdir(runtime); await mkdir(project);
  const model = join(scratch, 'model.vrm'); await writeFile(model, 'fixture');
  const charactersPath = join(scratch, 'characters.yaml');
  const stored = { schemaVersion: 3, characters: [{ schemaVersion: 1, id: 'fox',
    modelHash: createHash('sha256').update('fixture').digest('hex'), vrmPath: model,
    parameters: { name: '測試角色', persona: '原個性' } }] };
  await writeFile(charactersPath, YAML.stringify(stored));
  await writeFile(join(runtime, 'app.yaml'), YAML.stringify({ schemaVersion: 2, initialized: true, port: 52749,
    charactersPath, selectedPetId: 'fox', pets: [{ id: 'fox', name: '測試角色', enabled: true,
      workspacePath: project, projects: [{ workspacePath: project }] }] }));
  const closing = Promise.withResolvers();
  const started = Promise.withResolvers();
  const characterService = api.createCharacters(new Proxy({
    history: undefined, configPath: join(runtime, 'app.yaml'), runtimeDataDir: () => runtime, defaultVrmPath: () => model, modelsDir: () => scratch,
    bridge: { closePetSession(id) { started.resolve(id); return closing.promise; } },
    win: null, settingsWin: null, controlWin: null,
  }, { get(target, key) { return key in target ? target[key] : defaults[key]; } }));
  characterService.prepareStore(); await characterService.loadConfig();
  await characterService.initializeCharacters();
  assert.equal(characterService.getPet('fox').characterReady, true);
  assert.equal(characterService.getPet('fox').persona, '原個性');
  characterService.updatePet('fox', { persona: '即時更新' });
  const observer = new api.CharacterStore(charactersPath); observer.loadForWake();
  assert.equal(observer.get('fox').parameters.persona, '即時更新');
  let settled = false;
  const sleeping = characterService.setPetEnabled('fox', false).then(() => { settled = true; });
  assert.equal(await started.promise, 'fox');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  closing.resolve();
  await sleeping;
  assert.equal(characterService.getPet('fox').characterReady, false);
  stored.characters[0].parameters.persona = '外部個性';
  observer.update('fox', stored.characters[0].parameters); observer.flush();
  await characterService.setPetEnabled('fox', true);
  assert.equal(characterService.getPet('fox').persona, '外部個性');
  assert.equal(characterService.getPet('fox').characterReady, true);
  // 角色與 Agent 同時修改時，本地寫入失敗不能套用或廣播未提交設定。
  const Database = require('better-sqlite3');
  const inspector = new Database(join(runtime, 'history.sqlite'));
  const savedProfile = structuredClone(characterService.getPet('fox'));
  inspector.exec("CREATE TRIGGER fail_live BEFORE UPDATE ON live_settings BEGIN SELECT RAISE(ABORT, 'injected write failure'); END;");
  assert.equal(characterService.updatePet('fox', { persona: '不可套用', agent: { kind: 'codex', sessionId: 'unsaved', permission: 'auto' } }), null);
  assert.deepEqual(characterService.getPet('fox'), savedProfile);
  observer.loadForWake();
  assert.equal(observer.get('fox').parameters.persona, '外部個性');
  assert.ok(characterService.storageError);
  assert.doesNotMatch(characterService.storageError, /injected/);
  inspector.exec('DROP TRIGGER fail_live');
  characterService.updatePet('fox', { agent: { kind: 'codex', sessionId: 'kept', permission: 'ask' } });
  const beforeSession = structuredClone(characterService.getPet('fox'));
  const history = new api.HistoryStore(join(runtime, 'history.sqlite'));
  const sessionWorkspace = characterService.getPet('fox').workspacePath;
  const conversation = history.conversation('fox', sessionWorkspace);
  inspector.exec("CREATE TRIGGER fail_conversation BEFORE UPDATE ON conversations BEGIN SELECT RAISE(ABORT, 'injected conversation failure'); END;");
  assert.equal(characterService.newSession('fox'), false);
  assert.deepEqual(characterService.getPet('fox'), beforeSession);
  assert.equal(history.projectBinding('fox', sessionWorkspace).sessionId, 'kept');
  assert.equal(history.conversation('fox', sessionWorkspace), conversation);
  inspector.exec('DROP TRIGGER fail_conversation');
  assert.equal(characterService.newSession('fox'), true);
  assert.equal(history.projectBinding('fox', sessionWorkspace).sessionId, undefined);
  assert.notEqual(history.conversation('fox', sessionWorkspace), conversation);
  assert.equal(characterService.storageError, '');
  // 實際注入即時設定寫入失敗，確認畫質、資料庫和送往小屋的通知一致。
  {
    const controlWin = new api.BrowserWindow({});
    const event = { sender: controlWin.webContents, senderFrame: controlWin.webContents.mainFrame };
    const registry = characterService.registry;
    const applied = [];
    const sizes = [];
    const positions = [];
    const views = [];
    const service = api.createIpcSettings({
      controlWin, registry,
      persistConfigSync: characterService.persistConfigSync,
      applyHouseQuality() { applied.push(getDisplays(event).profile.quality); },
      applyHouseSize(value = getDisplays(event).profile.size) { sizes.push(value); },
      applyHousePosition(value = getDisplays(event).profile.position) { positions.push(value); },
      applyHouseView(value = getDisplays(event).profile.view) { views.push(value); },
    });
    await service.start();
    const get = api.ipcMain.handlers.get('house-quality-get');
    const getDisplays = api.ipcMain.handlers.get('house-display-get');
    const set = api.ipcMain.handlers.get('house-quality-set');
    assert.equal(get(event), 'medium');
    assert.equal(get({ ...event, senderFrame: {} }), null);
    assert.equal(set({ ...event, senderFrame: {} }, 'high'), null);
    for (const invalid of ['ultra', 'constructor', '__proto__', null, 1]) assert.equal(set(event, invalid), null);
    assert.equal(set(event, 'high'), 'high');
    assert.equal(set(event, 'high'), 'high');
    const getSize = api.ipcMain.handlers.get('house-size-get');
    const setSize = api.ipcMain.handlers.get('house-size-set');
    assert.equal(getSize(event), 40);
    const foreignFrame = { ...event, senderFrame: {} };
    assert.equal(getSize(foreignFrame), null);
    assert.equal(setSize(foreignFrame, 100), null);
    api.ipcMain.emit('house-size-preview', foreignFrame, 100);
    for (const invalid of [-1, 0, 19, 50.5, 101, NaN, Infinity, '90', {}, null]) {
      assert.equal(setSize(event, invalid), null);
    }
    api.ipcMain.emit('house-size-preview', event, 80);
    assert.equal(getSize(event), 40);
    assert.equal(history.liveSettings().houseProfiles[0].size, 40);
    assert.equal(setSize(event, 100), 100);
    assert.equal(history.liveSettings().houseProfiles[0].size, 100);
    const getPosition = api.ipcMain.handlers.get('house-position-get');
    const setPosition = api.ipcMain.handlers.get('house-position-set');
    const topLeft = { x: 0, y: 0 };
    const custom = { x: 37, y: 82 };
    assert.deepEqual(getPosition(event), { x: 100, y: 100 });
    assert.equal(getPosition(foreignFrame), null);
    assert.equal(setPosition(foreignFrame, topLeft), null);
    api.ipcMain.emit('house-position-preview', foreignFrame, topLeft);
    for (const invalid of [null, 10, [], {}, { x: 0 }, { ...custom, z: 1 }, ...[-1, 1.5, 101, NaN, Infinity, '50'].flatMap(n =>
      [{ x: n, y: 50 }, { x: 50, y: n }])]) {
      assert.equal(setPosition(event, invalid), null);
      if (invalid !== null) api.ipcMain.emit('house-position-preview', event, invalid);
    }
    api.ipcMain.emit('house-position-preview', event, topLeft);
    assert.deepEqual(getPosition(event), { x: 100, y: 100 });
    assert.deepEqual(history.liveSettings().houseProfiles[0].position, { x: 100, y: 100 });
    assert.deepEqual(setPosition(event, custom), custom);
    assert.deepEqual(history.liveSettings().houseProfiles[0].position, custom);
    api.ipcMain.emit('house-position-preview', event, topLeft);
    api.ipcMain.emit('house-position-preview', event, null);
    assert.deepEqual(positions, [topLeft, custom, topLeft, custom]);
    const setView = api.ipcMain.handlers.get('house-view-set');
    const previewView = (view, id) => api.ipcMain.emit('house-view-preview', event, view, id);
    for (const invalid of [undefined, null, {}, [], { ...petsView, extra: 0 }, { yaw: 0 }, { tilt: 20 },
      ...[-31, 31, 0.1, '0', NaN, Infinity].map(yaw => ({ yaw, tilt: 15 })),
      ...[9, 31, 17.5, '15', NaN, Infinity].map(tilt => ({ yaw: 0, tilt }))]) {
      assert.equal(setView(event, invalid, 0), null);
      if (invalid !== null) previewView(invalid, 0);
    }
    assert.equal(setView(foreignFrame, petsView, 0), null);
    assert.equal(setView(event, petsView), null);
    api.ipcMain.emit('house-view-preview', foreignFrame, petsView, 0);
    previewView(petsView, 34);
    assert.deepEqual(views, []);
    previewView({ yaw: -30, tilt: 10 }, 0);
    assert.deepEqual(history.liveSettings().houseProfiles[0].view, originalView);
    previewView(null, 0);
    assert.deepEqual(views, [{ yaw: -30, tilt: 10 }, originalView]);
    assert.deepEqual(setView(event, petsView, 0), petsView);
    const setDisplay = api.ipcMain.handlers.get('house-display-set');
    const primary = api.screen.getPrimaryDisplay();
    const external = { id: 34, label: 'External', bounds: { x: -1280, y: 0, width: 1280, height: 720 } };
    let displays = [primary, external];
    api.screen.getAllDisplays = () => displays;
    assert.equal(getDisplays(foreignFrame), null);
    assert.equal(setDisplay(foreignFrame, 34), null);
    for (const invalid of [undefined, -1, 90, 34.1, '34', { id: 34 }, NaN, Infinity]) {
      assert.equal(setDisplay(event, invalid), null);
    }
    assert.equal(getDisplays(event).selectedId, null);
    assert.deepEqual(setDisplay(event, 34), { selectedId: 34, activeId: 34,
      profile: { size: 40, quality: 'medium', position: { x: 100, y: 100 }, view: originalView }, displays: [
      { id: 0, label: 'Main', primary: true, width: 800, height: 600 },
      { id: 34, label: 'External', primary: false, width: 1280, height: 720 },
    ] });
    const primaryProfile = { quality: 'high', size: 100, position: custom, view: petsView };
    const externalProfile = { quality: 'low', size: 60, position: { x: 15, y: 85 }, view: gardenView };
    assert.deepEqual(views.at(-1), originalView);
    assert.deepEqual(setView(event, gardenView, 34), gardenView);
    assert.equal(setSize(event, 60, 34), 60);
    assert.equal(set(event, 'low', 34), 'low');
    assert.deepEqual(setPosition(event, externalProfile.position, 34), externalProfile.position);
    assert.deepEqual(history.liveSettings().houseProfiles, { 0: primaryProfile, 34: externalProfile });
    displays = [primary];
    api.screen.emit('display-removed');
    assert.deepEqual(controlWin.sent.at(-1), ['house-displays-changed', getDisplays(event)]);
    assert.equal(getDisplays(event).selectedId, 34);
    assert.equal(getDisplays(event).activeId, 0);
    assert.deepEqual(getDisplays(event).profile, primaryProfile);
    assert.equal(setSize(event, 24, 34), null);
    const beforeStale = views.length;
    assert.equal(setView(event, originalView, 34), null);
    previewView(originalView, 34);
    assert.equal(views.length, beforeStale);
    assert.equal(setPosition(event, topLeft, 34), null);
    assert.equal(set(event, 'medium', 34), null);
    api.ipcMain.emit('house-size-preview', event, 24, 34);
    assert.deepEqual(sizes, [80, 100, 60]);
    assert.equal(setSize(event, 84, 0), 84);
    displays = [primary, external];
    api.screen.emit('display-added');
    assert.equal(getDisplays(event).activeId, 34);
    assert.deepEqual(getDisplays(event).profile, externalProfile);
    displays = [primary];
    api.screen.emit('display-removed');
    assert.equal(setDisplay(event, 34), null);
    assert.equal(setDisplay(event, null).selectedId, null);
    assert.equal(history.liveSettings().houseDisplayId, undefined);
    displays = [primary, external];
    api.screen.emit('display-added');
    assert.deepEqual(controlWin.sent.at(-1), ['house-displays-changed', getDisplays(event)]);
    assert.deepEqual(setDisplay(event, 0).profile, { ...primaryProfile, size: 84 });
    assert.deepEqual(setDisplay(event, 34).profile, externalProfile);
    assert.equal(history.liveSettings().houseDisplayId, 34);
    assert.deepEqual(getPosition(event), externalProfile.position);
    inspector.exec("CREATE TRIGGER fail_quality BEFORE UPDATE ON live_settings BEGIN SELECT RAISE(ABORT, 'quality failure'); END;");
    assert.equal(setDisplay(event, null), null);
    assert.equal(getDisplays(event).selectedId, 34);
    assert.equal(history.liveSettings().houseDisplayId, 34);
    api.ipcMain.emit('house-position-preview', event, topLeft);
    assert.equal(setPosition(event, topLeft), null);
    assert.deepEqual(getPosition(event), externalProfile.position);
    assert.deepEqual(positions.slice(-2), [topLeft, externalProfile.position]);
    previewView(petsView, 34);
    assert.equal(setView(event, petsView, 34), null);
    assert.deepEqual(views.slice(-2), [petsView, gardenView]);
    assert.deepEqual(getDisplays(event).profile.view, gardenView);
    assert.equal(set(event, 'medium'), null);
    assert.equal(get(event), 'low');
    api.ipcMain.emit('house-size-preview', event, 20);
    assert.equal(setSize(event, 20), null);
    assert.equal(getSize(event), 60);
    assert.deepEqual(history.liveSettings().houseProfiles, { 0: { ...primaryProfile, size: 84 }, 34: externalProfile });
    assert.deepEqual(sizes, [80, 100, 60, 84, 20, 60]);
    assert.deepEqual(applied, ['high', 'medium', 'low', 'high', 'high', 'low']);
    service.dispose();
    controlWin.destroy();
  }
  inspector.close(); history.close();
  characterService.dispose();
  for (const platform of ['win32', 'darwin']) {
    let workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    let bounds = { ...workArea, height: 1080 };
    api.screen.getPrimaryDisplay = () => ({ id: 0, workArea, bounds });
    const external = {
      id: 34, bounds: { x: -1080, y: -600, width: 1080, height: 1920 },
      workArea: { x: -1080, y: -560, width: 1080, height: 1880 },
    };
    let connected = true;
    api.screen.getAllDisplays = () => [api.screen.getPrimaryDisplay(), ...(connected ? [external] : [])];
    let displayId;
    let size;
    let position;
    let houseProfiles;
    const pets = new Map(['a', 'b'].map(id => [id, { id, enabled: true }]));
    const house = api.createPetHouse({
      get settings() { return { houseSize: size, housePosition: position, houseDisplayId: displayId, houseProfiles }; },
      pets, appearance: () => null, defaultVrmPath: () => resolve('models/AvatarSample_A.vrm'),
    }, platform);
    const count = api.BrowserWindow.instances.length;
    house.start(); house.start();
    assert.equal(api.BrowserWindow.instances.length, count + 1);
    const win = api.BrowserWindow.instances.at(-1);
    assert.equal(win.options.type, platform === 'darwin' ? 'desktop' : undefined);
    assert.equal(win.allSpaces, platform === 'darwin' ? true : undefined);
    assert.equal(win.options.focusable, false);
    assert.equal(win.options.transparent, true);
    assert.equal(win.options.skipTaskbar, true);
    assert.equal(win.ignoreMouse, true);
    win.emit('ready-to-show');
    assert.equal(win.shownInactive, true);
    const { x, y, width, height } = win.getBounds();
    assert.deepEqual({ x, y, width, height }, { x: 1289, y: 684, width: 619, height: 348 });
    house.applyPosition({ x: 0, y: 0 });
    assert.deepEqual(win.bounds, { x: 12, y: 8, width, height });
    position = { x: 50, y: 50 };
    house.applyPosition();
    assert.deepEqual(win.bounds, { x: 651, y: 346, width, height });
    house.applySize(100);
    assert.deepEqual(win.bounds, { x: 187, y: 85, width: 1547, height: 870 });
    size = 100;
    displayId = 34;
    house.applyPosition();
    assert.deepEqual(win.bounds, { x: -975, y: -393, width: 870, height: 1547 });
    house.applyPosition({ x: 100, y: 100 });
    assert.deepEqual(win.bounds, { x: -882, y: -235, width: 870, height: 1547 });
    connected = false;
    api.screen.emit('display-removed');
    assert.deepEqual(win.bounds, { x: 187, y: 85, width: 1547, height: 870 });
    connected = true;
    api.screen.emit('display-added');
    assert.deepEqual(win.bounds, { x: -975, y: -393, width: 870, height: 1547 });
    displayId = undefined;
    position = undefined;
    house.applySize(20);
    assert.deepEqual(win.bounds, { x: 1599, y: 858, width: 309, height: 174 });
    size = 100;
    house.applySize();
    assert.deepEqual(win.bounds, { x: 361, y: 162, width: 1547, height: 870 });
    workArea = { x: -1280, y: 40, width: 1280, height: 680 };
    bounds = { x: -1280, y: 0, width: 1280, height: 720 };
    api.screen.emit('display-metrics-changed');
    assert.deepEqual(win.bounds, { x: -1043, y: 132, width: 1031, height: 580 });
    position = { x: 25, y: 75 };
    api.screen.emit('display-metrics-changed');
    assert.deepEqual(win.bounds, { x: -1212, y: 111, width: 1031, height: 580 });
    position = undefined;
    workArea = { x: 40, y: 0, width: 400, height: 320 };
    bounds = { ...workArea };
    api.screen.emit('display-removed');
    assert.deepEqual(win.bounds, { x: 106, y: 55, width: 322, height: 257 });
    for (const [width, height] of [[1728, 1117], [1366, 768], [900, 1600], [3440, 1440], [3840, 2160]]) {
      bounds = { x: 0, y: 0, width, height };
      workArea = { ...bounds, y: 32, height: height - 80 };
      api.screen.emit('display-added');
      assert.equal(win.bounds.width, Math.floor(width * Math.sqrt(0.65)));
      assert.equal(win.bounds.height, Math.floor(height * Math.sqrt(0.65)));
      assert.ok(win.bounds.width * win.bounds.height * 100 <= width * height * 65);
    }

    const event = { sender: win.webContents, senderFrame: win.webContents.mainFrame };
    const model = api.ipcMain.handlers.get('get-pet-house-model');
    api.ipcMain.emit('pet-house-roster-ready', event);
    pets.get('a').enabled = false;
    house.sync(); house.sync();
    assert.equal(await model({ ...event, senderFrame: {} }, 'a'), null);
    assert.ok((await model(event, 'a')).bytes.byteLength > 0);
    pets.get('b').enabled = false;
    house.sync();
    pets.get('a').enabled = true;
    house.sync();
    assert.equal(await model(event, 'a'), null);
    pets.get('b').enabled = true;
    house.sync();
    assert.deepEqual(win.sent.shift(), ['house-quality-apply', 'medium']);
    assert.deepEqual(win.sent.shift(), ['house-view-apply', originalView]);
    assert.deepEqual(win.sent, [[], ['a'], ['a', 'b'], ['b'], []].map(ids => ['pet-house-roster', ids]));
    const beforeView = win.getBounds();
    const beforeMessages = win.sent.length;
    house.applyView(petsView);
    house.applyView(petsView);
    assert.equal(win.sent.length, beforeMessages + 1);
    assert.deepEqual(win.sent.at(-1), ['house-view-apply', petsView]);
    assert.deepEqual(win.getBounds(), beforeView);
    displayId = 34;
    houseProfiles = { 34: { quality: 'low', size: 50, position: { x: 0, y: 0 }, view: gardenView } };
    api.screen.emit('display-added');
    assert.deepEqual(win.bounds, { x: -1068, y: -552, width: 435, height: 773 });
    assert.deepEqual(win.sent.at(-2), ['house-view-apply', gardenView]);
    assert.deepEqual(win.sent.at(-1), ['house-quality-apply', 'low']);
    connected = false;
    api.screen.emit('display-removed');
    assert.deepEqual(win.sent.at(-2), ['house-view-apply', originalView]);
    assert.deepEqual(win.sent.at(-1), ['house-quality-apply', 'medium']);
    connected = true;
    api.screen.emit('display-added');
    assert.deepEqual(win.sent.at(-2), ['house-view-apply', gardenView]);
    assert.deepEqual(win.sent.at(-1), ['house-quality-apply', 'low']);
    if (platform === 'win32') win.close();
    house.dispose(); house.dispose();
    assert.ok(win.isDestroyed());
    assert.equal(api.screen.eventNames().length, 0);
    assert.equal(api.ipcMain.listenerCount('pet-house-roster-ready'), 0);
    assert.equal(api.ipcMain.handlers.has('get-pet-house-model'), false);
  }

  const order = [];
  let exitRequests = 0;
  const lifecycle = api.createLifecycle({
    confirmExit() { exitRequests++; },
    pets: new Map(), stopBackground() { order.push('background'); throw new Error('預期測試錯誤'); },
    stopAgents() { order.push('agents'); }, persistConfigSync() { order.push('save'); },
    closeWindows() { order.push('windows'); },
  });
  lifecycle.start(); lifecycle.start();
  if (process.platform === 'darwin') {
    const win = new api.BrowserWindow({});
    win.isFocused = () => true;
    let ignored = false;
    win.webContents.isDestroyed = () => false;
    win.webContents.setIgnoreMenuShortcuts = value => { ignored = value; };
    api.app.emit('browser-window-created', {}, win);
    const key = (type, overrides = {}) => win.webContents.emit('before-input-event', {}, {
      type, key: 'q', meta: true, ...overrides,
    });
    key('keyDown', { code: 'KeyQ', key: 'ㄆ' });
    assert.equal(ignored, true);
    key('keyUp', { code: 'KeyQ', key: 'ㄆ' });
    assert.equal(ignored, false);
    key('keyDown', { shift: true });
    assert.equal(ignored, false);
    for (const cancel of [
      () => key('keyUp'), () => key('keyUp', { key: 'Meta', meta: false }), () => win.emit('blur'),
    ]) {
      key('keyDown');
      assert.equal(ignored, true);
      cancel();
      assert.equal(ignored, false);
      key('keyDown', { isAutoRepeat: true });
      assert.equal(ignored, false);
    }
    key('keyDown');
    const [channel, message, duration] = win.sent.at(-1);
    assert.equal(channel, 'quit-hint');
    assert.match(message, /⌘Q/);
    key('keyDown', { isAutoRepeat: true });
    await new Promise(resolve => setTimeout(resolve, duration + 50));
    assert.equal(exitRequests, 1);
    assert.equal(ignored, false);
    win.webContents.emit('destroyed');
    assert.equal(win.webContents.listenerCount('before-input-event'), 0);
  }
  const cleanupErrors = [];
  try {
    console.error = (...args) => cleanupErrors.push(args);
    lifecycle.shutdownSync(); lifecycle.shutdownSync();
  } finally { console.error = originalError; lifecycle.dispose(); }
  assert.deepEqual(cleanupErrors, [['CLEANUP_BACKGROUND_FAILED']]);
  assert.deepEqual(order, ['background', 'agents', 'save', 'windows']);
  assert.equal(api.app.listenerCount('before-quit'), 0);
  console.log('通過：IPC 契約、重複註冊／清理、視窗重新授權、崩潰恢復、省電監聽、動作 watcher 與結束儲存');
} finally {
  await rm(scratch, { recursive: true, force: true });
}
