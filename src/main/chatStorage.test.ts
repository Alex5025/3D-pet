import assert from 'node:assert/strict';
import { app, dialog, type BrowserWindow } from 'electron';
import Database from 'better-sqlite3';
import { readdirSync, statSync, mkdirSync, writeFileSync, readFileSync, mkdtempSync, realpathSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createCharacters } from './characters';
import { CharacterStore, atomicYaml, modelHash, migrateCharacterDatabase } from './characterStore';
import { createChat } from './chat';
import { HistoryStore } from './historyStore';
import type { PetProfile } from './runtimeTypes';
import type { AgentEvent } from '../shared/agentEvents';

const root = realpathSync.native(mkdtempSync(join(__dirname, 'chat-storage-')));
process.env['VRM_PET_DATA_DIR'] = root;
process.env['HOME'] = root;
process.env['APPDATA'] = root;
process.env['VRM_PET_AGENT_MOCK'] = '1';
const timeout = setTimeout(() => { console.error('對話儲存整合測試逾時'); app.exit(1); }, 15000);
void app.whenReady().then(async () => {
  const history = new HistoryStore(join(root, 'runtime_data/history.sqlite'));
  history.initialize();
  const observer = new Database(history.filePath);
  const profile = { id: 'fox', name: '狐狸', enabled: true, workspacePath: root,
    projects: [{ workspacePath: root, agent: { kind: 'codex' as const } }],
  } as PetProfile;
  const events: AgentEvent[] = [];
  const win = { webContents: { send(channel: string, _id: string, event: AgentEvent) { if (channel === 'chat-event-apply') events.push(event); } } } as unknown as BrowserWindow;
  const profiles = new Map([[profile.id, profile]]);
  const chat = createChat({ history, win, getPet: id => profiles.get(id ?? 'fox') ?? null, finishLedgerTask() {}, scheduleControlStatus() {},
    pets: profiles, taskLedger: new Map(), runningTaskByPet: new Map(), motionFiles: [], motionsDir: () => root,
    projectFor: () => profile.projects![0], petRefFiles: new Map(), refKey: () => 'fox',
    scheduleConfigFlush() { history.saveLiveSettings({ initialized: true, selectedPetId: profile.id, pets: [{ ...profile, projects: profile.projects! }] }); },
  });
  const waitFor = async (check: () => boolean) => {
    const end = Date.now() + 5000;
    while (!check()) { if (Date.now() > end) throw new Error('等待對話逾時'); await new Promise(r => setTimeout(r, 10)); }
  };
  const send = (text: string) => { chat.chatQueue.enqueue({ assignee: profile.id, workspacePath: root, text, images: [], source: 'bubble' }); chat.dispatchAll(); };
  try {
    await chat.start();
    const save = history.saveTurn.bind(history);
    let attempts = 0;
    history.saveTurn = turn => {
      if (turn.status === 'completed' && attempts++ === 0) throw Object.assign(new Error('不應外傳'), { code: 'SQLITE_BUSY' });
      save(turn);
    };
    send('SLOW 測試串流');
    await waitFor(() => !!observer.prepare("SELECT 1 FROM turns WHERE status='running' AND length(reply)>0").get());
    assert.equal(events.some(event => event.kind === 'done'), false, '完成前已落盤部分串流');
    await waitFor(() => events.some(event => event.kind === 'done'));
    assert.ok(events.some(event => event.kind === 'tool' && event.name === 'HISTORY_TEMPORARILY_UNAVAILABLE'));
    const folder = history.filePath + '.pending';
    assert.equal(readdirSync(folder).length, 1);
    if (process.platform !== 'win32') assert.equal(statSync(join(folder, readdirSync(folder)[0])).mode & 0o777, 0o600);
    await waitFor(() => !!observer.prepare("SELECT 1 FROM turns WHERE status='completed'").get());
    assert.equal((observer.prepare('SELECT status FROM turns').get() as { status: string }).status, 'completed');
    assert.equal(attempts, 2);
    assert.deepEqual(readdirSync(folder), []);
    assert.ok(history.latest('fox', root)?.reply.includes('測試串流'));
    assert.ok(profile.projects![0].agent?.sessionId);
    assert.equal(history.projectBinding('fox', root)?.sessionId, profile.projects![0].agent?.sessionId, '真實 session 事件回存專案綁定');
    chat.clearTranscript('fox');
    assert.equal(history.latest('fox', root), null);
    assert.equal((observer.prepare('SELECT count(*) AS n FROM turns').get() as { n: number }).n, 1);
    send('SLOW 移除');
    await waitFor(() => chat.liveTranscripts.has('fox'));
    send('排隊');
    assert.equal(chat.chatQueue.size('fox'), 1);
    chat.completedTranscripts.set(chat.chatKey('fox', 'other'), { user: '舊', reply: '舊', at: 1 });
    profiles.delete('fox');
    const closing = chat.bridge!.closePetSession('fox');
    chat.clearTranscript('fox');
    chat.clearChatQueue('fox');
    await closing;
    assert.equal(chat.chatQueue.size('fox'), 0);
    assert.equal(chat.liveTranscripts.size + chat.chatRevisions.size + chat.completedTranscripts.size, 0);
    assert.equal(chat.bridge!.petStates().length, 0);
    profiles.set('fox', profile);
    let permanent = 0;
    history.saveTurn = turn => {
      if (turn.user === 'SLOW 退出' && turn.status !== 'running') {
        permanent++;
        throw Object.assign(new Error('內部資訊'), { code: 'SQLITE_CONSTRAINT_TRIGGER' });
      }
      save(turn);
    };
    send('SLOW 退出');
    await waitFor(() => events.filter(event => event.kind === 'text').length >= 4);
    chat.dispose();
    assert.equal(permanent, 1);
    assert.equal(readdirSync(folder).length, 1);
    history.saveTurn = save;
    history.close(); history.initialize();
    assert.deepEqual(readdirSync(folder), []);
    assert.deepEqual(observer.prepare("SELECT status FROM turns WHERE user='SLOW 退出'").get(), { status: 'interrupted' });
    assert.equal(existsSync(join(root, 'runtime_data/history.sqlite')), true);
    const stored = history.latest('fox', root);
    history.close(); history.initialize();
    assert.deepEqual(history.latest('fox', root), stored, '重啟後讀回上一輪');
    await testPetChanges();
    console.log('通過：Electron 原生 SQLite、實際 MockProvider 串流秒存、結束落盤、新對話與重啟回填');
  } finally {
    chat.dispose(); history.close(); observer.close(); clearTimeout(timeout);
    rmSync(root, { recursive: true, force: true });
  }
  app.exit(0);
}).catch(error => { console.error(error); clearTimeout(timeout); app.exit(1); });

async function testPetChanges(): Promise<void> {
  const simulated = join(root, process.platform === 'win32' ? '' : 'Library/Application Support', 'VRM Pet', 'runtime-data');
  mkdirSync(simulated, { recursive: true });
  const protectedPath = join(simulated, 'characters.sqlite');
  const fixture = new Database(protectedPath);
  fixture.exec('CREATE TABLE legacy (id INTEGER)');
  fixture.close();
  const unchanged = readFileSync(protectedPath);
  assert.throws(() => migrateCharacterDatabase(protectedPath), /開發版不可升級/);
  assert.deepEqual(readFileSync(protectedPath), unchanged);
  const custom = join(root, 'custom-shared.sqlite');
  writeFileSync(custom, unchanged);
  assert.throws(() => migrateCharacterDatabase(custom), /開發版不可升級/);
  assert.deepEqual(readFileSync(custom), unchanged);
  const model = join(root, 'model.vrm');
  writeFileSync(model, 'model');
  const shared = join(root, 'characters.yaml');
  process.env['VRM_PET_SHARED_CHARACTERS'] = shared;
  atomicYaml(shared, { schemaVersion: 3, characters: [{ schemaVersion: 1, id: 'fox', modelHash: modelHash(readFileSync(model)),
    vrmPath: model, parameters: { name: '狐狸', persona: '個性', wardrobe: { coat: false } } }] });
  atomicYaml(join(root, 'app.yaml'), { schemaVersion: 2, initialized: true, port: 5173, charactersPath: shared,
    selectedPetId: 'fox', defaultWorkspaceRoot: root, pets: [{ id: 'fox', name: '狐狸', enabled: false, workspacePath: root,
      projects: [{ workspacePath: root }, { workspacePath: join(root, 'other') }] }] });
  const history = new HistoryStore(join(root, 'history.sqlite'));
  const cleared: string[] = [];
  let broadcast: PetProfile[] = [];
  const win = { webContents: { send(channel: string, profiles: PetProfile[]) {
    if (channel === 'pet-profiles-apply') broadcast = structuredClone(profiles);
  } } } as unknown as BrowserWindow;
  const pets = createCharacters({
    history, runtimeDataDir: () => root, defaultVrmPath: () => model, modelsDir: () => root,
    settingsWin: null, controlWin: null, win, bridge: null, sendRefFiles() {}, dispatchAll() {},
    refreshCursorPoll() { throw new Error('模擬提交後通知失敗'); },
    scheduleIdleMotion() {}, scheduleControlStatus() {}, refreshTray() {}, cancelIdleMotion() {},
    clearChatQueue() {}, clearTranscript(id) { cleared.push(id); },
  });
  const originalDialog = dialog.showOpenDialog;
  const observer = new Database(history.filePath);
  try {
    await pets.loadConfig();
    assert.equal(pets.removePet('fox'), false);
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    await pets.createNewPet();
    assert.equal(pets.pets.size, 1);
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [model] });
    observer.exec("CREATE TRIGGER fail_live BEFORE UPDATE ON live_settings BEGIN SELECT RAISE(ABORT, '交易失敗'); END;");
    await assert.rejects(pets.createNewPet(), /CHARACTER_STORAGE_FAILED/);
    assert.equal(pets.registry.selectedPetId, 'fox');
    assert.equal(pets.pets.size, 1);
    pets.characters.loadForWake();
    assert.equal(pets.characters.all().length, 1);
    observer.exec('DROP TRIGGER fail_live');
    const added = await pets.createNewPet();
    assert.ok(added);
    assert.equal(history.liveSettings()?.selectedPetId, added.id);
    const external = new CharacterStore(pets.characters.filePath);
    external.loadForWake();
    external.update(added.id, { name: '外部改名', persona: '外部更新' });
    external.flush();
    assert.ok(pets.updatePet(added.id, { wardrobe: { coat: true } }));
    pets.sendPetProfiles();
    assert.equal(broadcast.find(p => p.id === added.id)?.persona, '外部更新');
    assert.equal(pets.getPet(added.id)?.name, '外部改名');
    assert.equal(history.liveSettings()?.pets.find(p => p.id === added.id)?.name, '外部改名');
    const before = readFileSync(pets.characters.filePath);
    observer.exec("CREATE TRIGGER fail_live BEFORE UPDATE ON live_settings BEGIN SELECT RAISE(ABORT, '交易失敗'); END;");
    assert.equal(pets.removePet('fox'), false);
    assert.equal(pets.getPet('fox')?.projects?.length, 2);
    assert.deepEqual(cleared, []);
    observer.exec('DROP TRIGGER fail_live');
    assert.equal(pets.removePet('fox'), true);
    assert.deepEqual(cleared, ['fox']);
    assert.deepEqual(readFileSync(pets.characters.filePath), before);
    assert.equal(history.liveSettings()?.pets.length, 1);
    assert.equal(existsSync(join(root, '.trash')), false);
  } finally {
    dialog.showOpenDialog = originalDialog;
    observer.close();
    pets.dispose();
    history.close();
  }
}
