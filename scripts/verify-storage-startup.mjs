import { testRoot, testEnvironment } from './scratch.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, realpathSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { parse } from 'smol-toml';
import YAML from 'yaml';
const require = createRequire(import.meta.url);

const root = realpathSync.native(mkdtempSync(join(testRoot, 'storage-startup-')));
const legacy = join(root, 'runtime-data');
const home = join(root, 'home');
mkdirSync(home);
const profile = { HOME: home, USERPROFILE: home, CODEX_HOME: join(home, '.codex') };
if (process.platform === 'win32') {
  // Electron 會查詢 Windows 的已知資料夾，讓它們和測試用的 USERPROFILE 一致。
  profile.APPDATA = join(home, 'AppData', 'Roaming');
  profile.LOCALAPPDATA = join(home, 'AppData', 'Local');
  for (const path of [profile.APPDATA, profile.LOCALAPPDATA, join(home, 'Documents')]) {
    mkdirSync(path, { recursive: true });
  }
}
const shared = join(root, 'shared/characters.yaml');
mkdirSync(join(legacy, 'transcripts'), { recursive: true }); mkdirSync(join(root, 'shared'));
const model = resolve('models/AvatarSample_A.vrm');
const hash = value => createHash('sha256').update(value).digest('hex');
writeFileSync(shared, YAML.stringify({ schemaVersion: 3, characters: [{ schemaVersion: 1, id: 'storage-test', modelHash: hash(readFileSync(model)), vrmPath: model, parameters: { name: '儲存測試' } }] }));
const config = { schemaVersion: 2, initialized: true, port: 54329, charactersPath: shared, selectedPetId: 'storage-test',
  pets: [{ id: 'storage-test', name: '儲存測試', enabled: true, workspacePath: root, projects: [{ workspacePath: root, agent: { kind: 'codex', sessionId: 'previous-session', effort: 'low' } }] }] };
writeFileSync(join(legacy, 'app.yaml'), YAML.stringify(config));
writeFileSync(join(legacy, 'transcripts', `${hash(JSON.stringify(['storage-test', root]))}.json`), JSON.stringify({ user: '遷移前問題', reply: '遷移前回覆', at: Date.now() }));
const original = readFileSync(join(legacy, 'app.yaml'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 隔離腳本實際核對 Electron 身分和 PID 描述符，攔截所有終止訊號。
function probeCleanup(directory) {
  const result = spawnSync(process.execPath, ['-e', `
    const kill = process.kill;
    process.kill = (id, signal) => {
      if (signal !== 0) { console.log('INTERCEPTED', signal); throw Error('僅攔截，不送訊號'); }
      return kill(id, 0);
    };
    import('./scripts/cleanup-dev.mjs');
  `], { env: { ...testEnvironment(), VRM_PET_DATA_DIR: directory }, encoding: 'utf8', timeout: 10000 });
  assert.ifError(result.error);
  return result;
}
async function timed(operation, describe) {
  let timer;
  try {
    return await Promise.race([operation, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(describe())), 10_000);
    })]);
  } finally { clearTimeout(timer); }
}

let child, socket, debugPort, devServer;
async function launch(args = []) {
  let port;
  let errors = '';
  child = spawn(require('electron'), ['.', '--remote-debugging-port=0', ...args], {
    cwd: process.cwd(), env: { ...testEnvironment(), ...profile, ELECTRON_RENDERER_URL: devServer?.resolvedUrls.local[0].replace(/\/$/, ''),
      VRM_PET_DATA_DIR: root, VRM_PET_SHARED_CHARACTERS: shared, VRM_PET_AGENT_MOCK: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', chunk => { errors += chunk; port ??= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(errors)?.[1]; });
  child.stdout.on('data', chunk => { errors += chunk; });
  const deadline = Date.now() + 25000;
  let target;
  let pages = '尚未連線';
  while (!target && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(errors);
    if (port) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        target = targets.find(t => /index\.html/.test(t.url));
        pages = targets.map(t => t.url.match(/[\w-]+\.html/)?.[0] ?? t.type).join(', ') || '無頁面';
      } catch (error) { pages = error.cause?.code ?? error.name; }
    }
    if (!target) await sleep(100);
  }
  if (!target) throw new Error(`啟動逾時（CDP ${pages}）：${errors}`);
  debugPort = port;
  socket = new WebSocket(target.webSocketDebuggerUrl);
  return connectPage(socket, deadline);
}
async function connectPage(connection, deadline) {
  let seq = 0;
  const pending = new Map();
  const disconnect = event => {
    for (const [id, request] of pending) request.reject(Object.assign(
      Error(`CDP ${event.type}，請求 #${id}`), { code: 'CDP_DISCONNECTED' }));
    pending.clear();
  };
  connection.addEventListener('close', disconnect);
  connection.addEventListener('error', disconnect);
  await timed(once(connection, 'open'), () => 'CDP 連線逾時');
  connection.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    pending.get(result.id)?.resolve(result);
  });
  const evaluate = async expression => {
    const id = ++seq;
    try {
      const reply = new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        connection.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      });
      const response = await timed(reply, () => `頁面評估逾時 #${id}，CDP 狀態 ${connection.readyState}`);
      const exception = response.result?.exceptionDetails;
      if (exception || response.error) throw Error(`頁面評估失敗 #${id}，${response.error?.code ?? exception.exception?.className ?? '例外'}`);
      return response.result.result.value;
    } finally { pending.delete(id); }
  };
  while (!(await evaluate('typeof window.pet !== "undefined"'))) { if (Date.now() > deadline) throw Error('preload 逾時'); await sleep(100); }
  return evaluate;
}
async function verifyRoles(overlay) {
  const dir = join(home, '.codex', 'agents');
  mkdirSync(dir, { recursive: true });
  const config = join(home, '.codex', 'config.toml');
  const original = '# preserve\n';
  writeFileSync(config, original);
  for (const role of ['alpha', 'beta']) {
    writeFileSync(join(dir, role + '.toml'), `name = "${role}"
description = "Test"
developer_instructions = "Test"`);
  }
  await overlay('window.pet.openSettings("subagents", "storage-test")');
  const deadline = Date.now() + 25000;
  let target;
  while (!target && Date.now() < deadline) {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
    target = targets.find(t => /settings\.html/.test(t.url));
    if (!target) await sleep(100);
  }
  assert.ok(target);
  const connection = new WebSocket(target.webSocketDebuggerUrl);
  try {
    const page = await connectPage(connection, deadline);
    const wait = async expression => {
      while (!await page(expression)) {
        if (Date.now() > deadline) throw Error(expression);
        await sleep(60);
      }
    };
    await wait('document.querySelector("#roles[open]:not([hidden]) fieldset:enabled") !== null');
    await page('document.querySelector("#roles-on").click()');
    await page('document.querySelector("#roles-list input").click()');
    await page('document.querySelector("#roles-list textarea").value = "Test rule"; document.querySelector("#roles-list textarea").dispatchEvent(new Event("input"))');
    await page('document.querySelector("#roles-preview").click()');
    await wait('!document.querySelector("#roles pre").hidden');
    const files = await page('document.querySelector("#roles pre").textContent');
    assert.match(files, /agents.alpha/);
    assert.match(files, /~\/\.codex\/agents\/alpha.toml/);
    assert.equal(existsSync(join(root, 'AGENTS.md')), false);
    assert.equal(existsSync(join(root, '.codex', 'config.toml')), false);
    assert.doesNotMatch(files, /beta/);
    const confirmTrust = async (sign, accept) => {
      let prompt;
      while (!prompt) {
        const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
        prompt = targets.find(t => /prompt\.html/.test(t.url));
        if (Date.now() > deadline) throw Error('未出現信任確認視窗');
        if (!prompt) await sleep(60);
      }
      assert.equal(new URL(prompt.url).search, '', '路徑等敏感內容不可帶入網址');
      const connection = new WebSocket(prompt.webSocketDebuggerUrl);
      try {
        const dialog = await connectPage(connection, deadline);
        while (!await dialog('!!document.querySelector("dialog.app-dialog[open]")')) {
          if (Date.now() > deadline) throw Error('信任對話框未顯示');
          await sleep(60);
        }
        const detail = await dialog('document.querySelector("dialog p").textContent');
        const [path, blank, ...lines] = detail.split(/\r?\n/);
        assert.equal(path, '~/.codex/config.toml');
        assert.equal(blank, '');
        assert.ok(lines.every(line => line.startsWith(sign + ' ')));
        // Windows 路徑的反斜線在 TOML 中會被跳脫，解析後再核對實際的專案鍵。
        const { projects } = parse(lines.map(line => line.slice(2)).join('\n'));
        assert.deepEqual(Object.keys(projects), [root]);
        assert.equal(projects[root].trust_level, 'trusted');
        assert.ok(await dialog('document.activeElement.matches("button.cancel")'));
        assert.ok(await dialog('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth'));
        // 在主程序收到回覆後提示視窗立即關閉，排程點擊以先送出 CDP 回覆。
        await dialog(`void setTimeout(() => document.querySelector("dialog button.${accept ? 'primary' : 'cancel'}").click(), 20)`);
        await wait('!document.querySelector("#roles fieldset").disabled');
      } finally { connection.close(); }
    };
    const decide = async (choice, trust = false) => {
      await wait('document.querySelectorAll("dialog.app-dialog[open] button").length === 3');
      await page(`document.querySelectorAll("dialog.app-dialog[open] button")[${choice}].click()`);
      if (trust) await confirmTrust('+', true);
      await wait('!document.querySelector("dialog[open]") && !document.querySelector("#roles fieldset").disabled');
    };
    const leave = () => page('document.querySelector("[data-tab=light]").click()');
    const back = () => page('document.querySelector("[data-tab=project]").click()');
    await overlay('window.pet.openControlPanel()');
    await decide(0);
    await page('window.close()');
    await decide(0);
    assert.equal(await page('document.querySelector("#roles-list textarea").value'), 'Test rule');
    await overlay('window.pet.systemQuit()');
    await decide(0);
    assert.equal(existsSync(join(root, 'AGENTS.md')), false);
    const edit = value => page(`document.querySelector("#roles-list textarea").value = ${JSON.stringify(value)}; document.querySelector("#roles-list textarea").dispatchEvent(new Event("input"))`);
    await edit('');
    await leave();
    await decide(2);
    assert.ok(await page('document.querySelector("#tab-project").classList.contains("active")'));
    const failure = await page('document.querySelector("#roles [role=alert]").textContent');
    assert.ok(failure);
    await page('window.close()');
    await wait('!!document.querySelector("dialog[open] h2")');
    assert.ok(failure.startsWith(await page('document.querySelector("dialog[open] h2").textContent')));
    await decide(0);
    assert.equal(existsSync(join(root, 'AGENTS.md')), false);
    await edit('Test rule');
    await page('document.querySelector("#roles-save").click()');
    await confirmTrust('+', false);
    assert.equal(readFileSync(config, 'utf8'), original);
    assert.equal(existsSync(join(root, 'AGENTS.md')), false);
    assert.equal(await page('document.querySelector("#roles-list textarea").value'), 'Test rule');
    await leave();
    await decide(2, true);
    assert.match(readFileSync(config, 'utf8'), /trust_level = "trusted"/);
    await wait('!!document.querySelector("#tab-light.active")');
    await back();
    const read = await page(`window.pet.roleSettings({ action: 'read', id: 'storage-test', workspace: ${JSON.stringify(root)} })`);
    assert.match(readFileSync(join(root, 'AGENTS.md'), 'utf8'), /Test rule/);
    assert.match(readFileSync(join(root, '.codex', 'config.toml'), 'utf8'), /agents.alpha/);
    assert.deepEqual(read.selection, { enabled: true, rules: { alpha: 'Test rule' } });
    const applyRoles = () => page('document.querySelector("#roles-save").click()');
    const assertLeft = async () => {
      await wait('!!document.querySelector("#tab-light.active, dialog[open]")');
      assert.equal(await page('document.querySelector("dialog[open] h2")?.textContent ?? null'), null);
      await back();
    };
    await edit('Direct save');
    await applyRoles();
    await wait('!document.querySelector("#roles fieldset").disabled');
    await leave();
    await assertLeft();
    assert.match(readFileSync(join(root, 'AGENTS.md'), 'utf8'), /Direct save/);
    await page('document.querySelector("#roles-all").click(); document.querySelector("#roles-save").click(); document.querySelector("[data-tab=light]").click()');
    await wait('!document.querySelector("#roles fieldset").disabled');
    await assertLeft();
    assert.match(readFileSync(join(root, '.codex', 'config.toml'), 'utf8'), /agents.beta/);
    await edit('Unapplied');
    await page('document.querySelector("#roles summary").click()');
    await decide(0);
    assert.ok(await page('document.querySelector("#roles").open'));
    await leave();
    await decide(1);
    await back();
    assert.equal(await page('document.querySelector("#roles-list textarea").value'), 'Direct save');
    await page('document.querySelector("#roles-on").click(); document.querySelector("#roles-on").click()');
    await leave();
    await wait('!!document.querySelector("#tab-light.active")');
    await back();
    await page('document.querySelector("#roles-none").click(); document.querySelector("#roles-save").click()');
    await wait('!document.querySelector("#roles fieldset").disabled');
    const cleared = await page(`window.pet.roleSettings({ action: 'read', id: 'storage-test', workspace: ${JSON.stringify(root)} })`);
    assert.deepEqual(cleared.selection.rules, {});
    await page('document.querySelector("#roles-on").click(); document.querySelector("#roles-save").click()');
    await confirmTrust('-', false);
    assert.match(readFileSync(config, 'utf8'), /trust_level = "trusted"/);
    assert.match(readFileSync(join(root, '.codex', 'config.toml'), 'utf8'), /enabled = true/);
    await page('document.querySelector("#roles-save").click()');
    await confirmTrust('-', true);
    assert.equal(readFileSync(config, 'utf8').trim(), original.trim());
    assert.match(readFileSync(join(root, '.codex', 'config.toml'), 'utf8'), /enabled = false/);
    // 模擬原本已有手動開關的寵物專案，從面板直接套用後關窗。
    const local = join(root, '.codex', 'config.toml');
    writeFileSync(local, '[agents]\nenabled = false # keep\nmax_threads = 4\n');
    await page('document.querySelector("#roles-reload").click()');
    await wait('!document.querySelector("#roles fieldset").disabled');
    await page('document.querySelector("#roles-on").click(); document.querySelector("#roles-list input").click()');
    await applyRoles();
    await confirmTrust('+', true);
    assert.match(readFileSync(local, 'utf8'), /enabled = true # keep/);
    assert.equal(parse(readFileSync(local, 'utf8')).agents.max_threads, 4);
    assert.equal(parse(readFileSync(config, 'utf8')).projects[root].trust_level, 'trusted');
    assert.ok(await page('!!document.querySelector("#roles > [role=status]").textContent'));
    await edit('Save before close');
    const closed = once(connection, 'close');
    await page('void setTimeout(() => { document.querySelector("#roles-save").click(); window.close(); }, 20)');
    await timed(closed, () => '直接套用成功後關窗仍遭攔截');
    assert.match(readFileSync(join(root, 'AGENTS.md'), 'utf8'), /Save before close/);
    console.log('通過：既有專案開關、套用後立即離頁、儲存失敗提示及成功關窗');
    console.log('通過：自訂信任視窗、取消保留草稿、新增與移除信任、關窗提醒、套用失敗留頁、捨棄與還原');
  } finally { connection.close(); }
}

async function verifyHouseSettings(overlay, initial, changes, initialSize, nextSize, initialDisplayId = null) {
  await overlay('window.pet.openControlPanel()');
  const deadline = Date.now() + 25000;
  const connections = [];
  async function page(name) {
    while (Date.now() < deadline) {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      const target = targets.find(t => t.url.includes(name + '.html'));
      if (!target) { await sleep(80); continue; }
      const connection = new WebSocket(target.webSocketDebuggerUrl);
      connections.push(connection);
      const evaluate = await connectPage(connection, deadline);
      if (name === 'petHouse') {
        // 桌面層被遮住時 Chromium 會暫停更新外框座標，僅在隔離驗證中保持此頁繪製。
        connection.send(JSON.stringify({ id: 0, method: 'Emulation.setFocusEmulationEnabled', params: { enabled: true } }));
      }
      return evaluate;
    }
    throw Error(name + ' 視窗未開啟');
  }
  async function wait(evaluate, condition) {
    while (!await evaluate(condition)) {
      if (Date.now() >= deadline) throw Error('小屋設定驗證逾時 ' + condition);
      await sleep(80);
    }
  }
  try {
    const control = await page('control');
    const house = await page('petHouse');
    await wait(control, '!!document.querySelector("#house-quality:enabled input:checked")');
    await wait(control, '!!document.querySelector("#house-size:enabled")');
    await wait(control, '!!document.querySelector("#house-presets:enabled")');
    await wait(control, '!!document.querySelector("#house-display:enabled option")');
    await wait(control, '!!document.querySelector("#house-view:enabled")');
    await control('document.querySelector("[data-tab=global]").click()');
    assert.equal(await house('window.pet.setHouseQuality("high")'), null);
    assert.equal(await house('window.pet.setHouseSize(100)'), null);
    assert.equal(await house('window.pet.setHousePosition({x:0,y:0})'), null);
    assert.equal(await house('window.pet.getHouseDisplays()'), null);
    assert.equal(await house('window.pet.setHouseDisplay(null)'), null);
    assert.equal(await control('window.pet.setHouseDisplay(-1)'), null);
    assert.equal(await control('window.pet.setHousePosition({x:0,y:-1})'), null);
    assert.equal(await control('window.pet.setHouseSize(101)'), null);
    assert.equal(await control('window.pet.setHouseQuality("invalid")'), null);
    const sizes = { high: 1, medium: 0.75, low: 0.5 };
    const room = existsSync(resolve('models/pet-house/pet-house.glb')) ? 'diorama' : 'simple';
    await wait(house, `!!document.querySelector('canvas[data-room=${room}]')`);
    await house('window.houseCanvas = document.querySelector("canvas"); true');
    await house('window.pet.onHouseView(view => { window.receivedView = view; }); true');
    const originalView = { yaw: -20, tilt: 17 };
    const customView = { yaw: 12, tilt: 21 };
    const gardenView = { yaw: 0, tilt: 30 };
    const displayId = await control('window.pet.getHouseDisplays().then(state => state.activeId)');
    assert.equal(await house(`window.pet.setHouseView({yaw:10, tilt:20}, ${displayId})`), null);
    assert.equal(await control(`window.pet.setHouseView({yaw:31, tilt:17}, ${displayId})`), null);
    await control(`window.yawSlider = document.querySelector('#house-yaw');
      window.tiltSlider = document.querySelector('#house-tilt');
      window.angles = document.querySelectorAll('#house-view-presets button'); true`);
    assert.deepEqual(await control('[yawSlider.min, yawSlider.max, tiltSlider.min, tiltSlider.max, angles.length]'),
      ['-30', '30', '10', '30', 6]);
    const readView = () => control('window.pet.getHouseDisplays().then(state => state.profile.view)');
    async function checkView({ yaw, tilt }) {
      await wait(control, `yawSlider.valueAsNumber === ${yaw} && tiltSlider.valueAsNumber === ${tilt}`);
      await wait(house, `window.receivedView?.yaw === ${yaw} && window.receivedView?.tilt === ${tilt}`);
      assert.deepEqual(await readView(), { yaw, tilt });
    }
    if (initialDisplayId === null) {
      assert.deepEqual(await readView(), originalView);
      const originalBounds = await house('[screenX, screenY, outerWidth, outerHeight, houseCanvas.width, houseCanvas.height]');
      for (const [index, yaw, tilt] of [[1, 0, 17], [2, -5, 17], [3, -25, 15], [4, 25, 15], [5, 0, 30], [0, -20, 17]]) {
        await control(`angles[${index}].click()`);
        await checkView({ yaw, tilt });
        assert.equal(await control(`angles[${index}].getAttribute('aria-pressed')`), 'true');
      }
      await control('yawSlider.value = "-30"; yawSlider.dispatchEvent(new Event("input"))');
      await wait(house, 'window.receivedView?.yaw === -30');
      assert.deepEqual(await readView(), originalView);
      await control('yawSlider.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))');
      await checkView(originalView);
      await control('yawSlider.value = "12"; yawSlider.dispatchEvent(new Event("input")); yawSlider.dispatchEvent(new Event("change"))');
      await checkView({ yaw: 12, tilt: 17 });
      await control('tiltSlider.value = "21"; tiltSlider.dispatchEvent(new Event("input")); tiltSlider.dispatchEvent(new Event("change"))');
      await checkView(customView);
      assert.equal(await control('document.querySelectorAll("#house-view-presets [aria-pressed=true]").length'), 0);
      assert.deepEqual(await house('[screenX, screenY, outerWidth, outerHeight, houseCanvas.width, houseCanvas.height]'), originalBounds);
    } else {
      assert.deepEqual(await readView(), customView);
      assert.deepEqual(await control('[yawSlider.valueAsNumber, tiltSlider.valueAsNumber]'), [12, 21]);
    }
    const checkBounds = async size => {
      await wait(house, `Math.abs(outerWidth - Math.min(screen.availWidth, Math.floor(screen.width * (${size} / 100 * Math.sqrt(0.65))))) <= 1 &&
        Math.abs(outerHeight - Math.min(screen.availHeight, Math.floor(screen.height * (${size} / 100 * Math.sqrt(0.65))))) <= 1`);
      assert.equal(await house('outerWidth * outerHeight * 100 <= screen.width * screen.height * 65'), true);
    };
    await control('window.sizeSlider = document.getElementById("house-size"); true');
    assert.equal(await control('sizeSlider.valueAsNumber'), initialSize);
    await checkBounds(initialSize);
    async function checkPosition(x, y) {
      await wait(control, `!!document.querySelector('#house-presets:enabled button[data-x="${x}"][data-y="${y}"][aria-pressed="true"]')`);
      assert.deepEqual(await control('window.pet.getHousePosition()'), { x, y });
      await wait(house, `Math.abs(screenX - screen.availLeft - 12 - (screen.availWidth - outerWidth - 24) * ${x} / 100) <= 1
        && Math.abs(screenY - screen.availTop - 8 - (screen.availHeight - outerHeight - 16) * ${y} / 100) <= 1`);
    }
    if (initialSize === 40) {
      await checkPosition(100, 100);
      await control('document.querySelector(\'#house-presets button[data-x="0"][data-y="0"]\').click()');
      await checkPosition(0, 0);
      await control('document.querySelector(\'#house-presets button[data-x="50"][data-y="50"]\').click()');
    }
    await checkPosition(50, 50);
    const { displays, selectedId } = await control('window.pet.getHouseDisplays()');
    assert.equal(selectedId, initialDisplayId, '重新啟動後應保留指定的螢幕');
    await control('window.displaySelect = document.getElementById("house-display"); true');
    assert.equal(await control('displaySelect.value'), String(initialDisplayId ?? ''));
    const primary = displays.find(d => d.primary);
    const current = displays.find(d => d.id === initialDisplayId) ?? primary;
    await wait(house, `screen.width === ${current.width} && screen.height === ${current.height}`);
    async function switchDisplay(id, target) {
      const selectValue = JSON.stringify(String(id ?? ''));
      await control(`displaySelect.value = ${selectValue}; displaySelect.dispatchEvent(new Event("change"))`);
      await wait(control, `!displaySelect.disabled && displaySelect.value === ${selectValue}`);
      const state = await control('window.pet.getHouseDisplays()');
      assert.equal(state.selectedId, id);
      assert.equal(state.activeId, target.id);
      await wait(house, `screen.width === ${target.width} && screen.height === ${target.height}`);
      return state.profile;
    }
    const external = displays.find(d => !d.primary);
    if (external) {
      const profile = await switchDisplay(external.id, external);
      if (initialDisplayId === null) {
        assert.deepEqual(profile, { size: 40, quality: 'medium', position: { x: 100, y: 100 }, view: originalView });
        await checkView(originalView);
        await control('angles[5].click()');
        await checkPosition(100, 100);
        await control('document.querySelector(\'#house-presets button[data-x="0"][data-y="0"]\').click()');
        await control('sizeSlider.valueAsNumber = 60; sizeSlider.dispatchEvent(new Event("change"))');
        await control('document.querySelector("#house-quality input[value=high]").click()');
      } else {
        assert.deepEqual(profile, { size: 60, quality: 'high', position: { x: 0, y: 0 }, view: gardenView });
      }
      await checkView(gardenView);
      await wait(control, 'sizeSlider.valueAsNumber === 60 && !!document.querySelector("#house-quality:enabled input[value=high]:checked")');
      await checkBounds(60);
      await checkPosition(0, 0);
      await wait(house, 'houseCanvas.width === Math.floor(innerWidth * Math.min(2, devicePixelRatio, 2786 / innerWidth, 1800 / innerHeight))');
    }
    const nextDisplayId = initialDisplayId === null ? primary.id : null;
    assert.deepEqual(await switchDisplay(nextDisplayId, primary), {
      size: initialSize, quality: initial, position: { x: 50, y: 50 }, view: customView,
    });
    if (external) await checkView(customView);
    assert.equal(await control('sizeSlider.valueAsNumber'), initialSize);
    await checkBounds(initialSize);
    await checkPosition(50, 50);
    const original = await house('[innerWidth, innerHeight]');
    for (const [i, key] of [initial, ...changes].entries()) {
      if (i) await control(`document.querySelector('#house-quality input[value=${key}]').click()`);
      await wait(control, `!!document.querySelector('#house-quality:enabled input[value=${key}]:checked')`);
      assert.equal(await control('window.pet.getHouseQuality()'), key);
      await wait(house, `(() => {
        const ratio = Math.min(2, devicePixelRatio, 2786 / innerWidth, 1800 / innerHeight) * ${sizes[key]};
        return houseCanvas.width === Math.floor(innerWidth * ratio) && houseCanvas.height === Math.floor(innerHeight * ratio);
      })()`);
      assert.deepEqual(await house('[innerWidth, innerHeight]'), original);
      assert.equal(await house(`houseCanvas === document.querySelector('canvas[data-room=${room}]') &&
        houseCanvas.clientWidth === innerWidth && houseCanvas.clientHeight === innerHeight`), true);
    }
    if (nextSize === 40) {
      await control('document.getElementById("house-size-reset").click()');
    } else {
      await control(`sizeSlider.valueAsNumber = ${nextSize}; sizeSlider.dispatchEvent(new Event("input"))`);
      await checkBounds(nextSize);
      assert.equal(await control('window.pet.getHouseSize()'), initialSize, '拖曳預覽不應寫入設定');
      await control('sizeSlider.dispatchEvent(new Event("change"))');
    }
    await wait(control, `window.pet.getHouseSize().then(size => size === ${nextSize} && sizeSlider.valueAsNumber === size)`);
    await checkBounds(nextSize);
    if (nextSize === 100) {
      for (const id of ['house-size-value', 'house-size-note']) {
        assert.match(await control(`document.getElementById("${id}").textContent`), /\b65%/);
      }
      const sides = await control('[document.getElementById("house-marker").style.width, document.getElementById("house-marker").style.height]');
      for (const side of sides) {
        assert.ok(side.endsWith('%') && Math.abs(parseFloat(side) - Math.sqrt(0.65) * 100) < 0.001);
      }
    }
    await checkPosition(50, 50);
    if (nextSize === 40) {
      await control('document.getElementById("house-view-reset").click()');
      await checkView(originalView);
      await checkPosition(50, 50);
      await control('document.getElementById("house-position-reset").click()');
      await checkPosition(100, 100);
    }
    assert.equal(await control('window.pet.getHouseQuality()'), changes.at(-1));
    assert.equal(await house('houseCanvas === document.querySelector("canvas")'), true);
    console.log('通過：小屋六組視角、拖曳與取消、分螢幕記憶、重啟還原、畫質、定位及大小上限', initial, ...changes, initialSize, nextSize);
    return nextDisplayId;
  } finally { for (const connection of connections) connection.close(); }
}
async function verifyPetHouse(overlay) {
  const deadline = Date.now() + 25000;
  let target;
  while (!target && Date.now() < deadline) {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
    target = targets.find(t => /petHouse\.html/.test(t.url));
    if (!target) await sleep(100);
  }
  assert.ok(target, '應建立桌寵小屋視窗');
  const connection = new WebSocket(target.webSocketDebuggerUrl);
  try {
    const house = await connectPage(connection, deadline);
    while (!(await house('!!document.querySelector("canvas")'))) {
      if (Date.now() > deadline) throw Error('小屋畫布初始化逾時');
      await sleep(100);
    }
    await house('window.pet.onHouseRoster(ids => { window.roster = ids; }); true');
    for (const enabled of [false, true]) {
      const expected = enabled ? [] : ['storage-test'];
      const pet = await overlay(`window.pet.updatePetMeta("storage-test", { enabled: ${enabled} })`);
      assert.equal(pet.enabled, enabled);
      const until = Date.now() + 10000;
      while (await house('window.roster?.length') !== expected.length && Date.now() < until) await sleep(100);
      assert.deepEqual(await house('window.roster'), expected);
      assert.equal(await house('window.pet.getHouseModel("storage-test").then(m => !!m?.bytes.byteLength)'), !enabled);
    }
  } finally { connection.close(); }
}
async function quit(evaluate) {
  const controller = new AbortController();
  const exited = once(child, 'exit', { signal: controller.signal });
  let status = '尚未回覆';
  // Electron 可能在回覆 CDP 前正常退出，仍以實際退出碼驗證。
  const quitRequest = evaluate('window.pet.systemQuit()').then(() => {
    status = '已回覆';
  }, error => {
    status = error.message;
    if (error.code !== 'CDP_DISCONNECTED') throw error;
  });
  try {
    const [code, signal] = await timed(Promise.race([exited, quitRequest.then(() => exited)]),
      () => `結束逾時，systemQuit ${status}`);
    assert.ok(code === 0 && signal === null, `結束異常 code=${code} signal=${signal}，systemQuit ${status}`);
  } finally { controller.abort(); }
  socket.close(); socket = null; child = null;
}
try {
  process.env.VRM_PET_AGENT_SELFTEST = 'codex';
  assert.equal(testEnvironment().VRM_PET_AGENT_SELFTEST, undefined);
  for (const page of ['index', 'settings', 'control', 'prompt', 'petHouse']) {
    const html = readFileSync(resolve('out/renderer', page + '.html'), 'utf8');
    const policies = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/gi)];
    assert.equal(policies.length, 1, page);
    assert.ok(policies[0].index < html.indexOf('<script'), page);
    const policy = policies[0][1].replaceAll('&#39;', "'");
    assert.match(policy, /(?:^|;\s*)script-src 'self'(?:;|$)/, page);
    assert.match(policy, /(?:^|;\s*)connect-src 'self' blob:(?:;|$)/, page);
  }
  if (process.argv.includes('--dev-renderer')) {
    const { createServer, loadConfigFromFile } = await import('vite');
    // 沿用專案 CSP 和模型外掛，避免 serve 分支初始化本機實例。
    const { config } = await loadConfigFromFile({ command: 'build', mode: 'development' }, 'electron.vite.config.ts');
    devServer = await createServer({ ...config.renderer, configFile: false,
      server: { host: '127.0.0.1', port: 0, fs: { allow: [resolve('src'), resolve('node_modules')] } } });
    await devServer.listen();
  }
  let evaluate = await launch();
  await evaluate('console.warn("[overlay] snapshot failed private-test-value")');
  if (process.platform === 'darwin') {
    const other = join(root, 'other');
    const dir = join(other, '3D-pet/instances');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'pet-system.pid'), String(child.pid));
    const wrong = probeCleanup(other);
    assert.doesNotMatch(wrong.stdout, /INTERCEPTED/);
    assert.match(wrong.stderr, /PID 對應其他程序/);
    const right = probeCleanup(root);
    assert.match(right.stdout, /INTERCEPTED SIGTERM/, right.stderr);
  }
  assert.equal((await evaluate('window.pet.getPetCollection()')).pets[0].agent.sessionId, 'previous-session');
  const migrated = await evaluate('window.pet.getChatTranscript("storage-test")');
  assert.ok(migrated, '遷移後應能以角色及工作區路徑讀回原對話');
  assert.equal(migrated.reply, '遷移前回覆');
  assert.equal(readFileSync(join(legacy, 'app.yaml'), 'utf8'), original, '遷移保留原檔');
  assert.equal((await evaluate('window.pet.chatSend("storage-test", "儲存啟動驗證")')).queued, true);
  const end = Date.now() + 6000;
  let transcript;
  do { await sleep(100); transcript = await evaluate('window.pet.getChatTranscript("storage-test")'); } while ((transcript?.running || !transcript?.reply?.includes('儲存啟動驗證')) && Date.now() < end);
  assert.equal(transcript.running, false);
  assert.ok(transcript.reply.includes('儲存啟動驗證'));
  const previous = 'window.pet.getChatTranscript("storage-test", undefined, 1)';
  assert.equal((await evaluate(previous)).reply, '遷移前回覆');
  assert.equal(await evaluate('window.pet.getChatTranscript("storage-test", "unbound", 1)'), null);
  await evaluate('(async () => { const p = (await window.pet.getPetCollection()).pets[0]; return window.pet.updatePetMeta(p.id, { agent: { ...p.agent, effort: "high" } }); })()');
  await verifyRoles(evaluate);
  const testHouse = ['darwin', 'win32'].includes(process.platform);
  const savedDisplayId = testHouse ? await verifyHouseSettings(evaluate, 'medium', ['high', 'low'], 40, 100) : null;
  await quit(evaluate);
  const logs = join(root, '3D-pet/instances/logs');
  const startupLog = readdirSync(logs).filter(name => /^main-.*\.log$/.test(name))
    .map(name => readFileSync(join(logs, name), 'utf8')).join('\n');
  assert.match(startupLog, /\[warn\] OVERLAY_MESSAGE SNAPSHOT_FAILED source=renderer line=\d+/);
  assert.doesNotMatch(startupLog, /private-test-value|ELECTRON_CSP_WARNING|OVERLAY_CRASH|DEFAULT_LOAD_FAILED/);
  if (process.platform === 'darwin') assert.equal(probeCleanup(root).status, 0, '過期 PID 不阻擋重新啟動');
  assert.equal(existsSync(join(root, 'runtime_data/history.sqlite')), true);
  assert.equal(existsSync(join(root, '3D-pet/instances/pet-system.pid')), true);
  let saved = YAML.parse(readFileSync(join(root, 'runtime_data/app.yaml'), 'utf8'));
  assert.equal(saved.port, 54329); assert.equal(saved.schemaVersion, 3); assert.equal(saved.pets, undefined); assert.ok(saved.charactersPath.endsWith('.sqlite'));
  // 快取刪除後，設定與 SQLite 仍完整；第二次啟動不重複覆蓋原設定。
  rmSync(join(root, '3D-pet/instances/Cache'), { recursive: true, force: true });
  evaluate = await launch();
  if (testHouse) await verifyHouseSettings(evaluate, 'low', ['medium'], 100, 40, savedDisplayId);
  assert.equal((await evaluate('window.pet.getChatTranscript("storage-test")')).reply, transcript.reply);
  assert.equal((await evaluate(previous)).user, '遷移前問題');
  assert.equal((await evaluate('window.pet.getPetCollection()')).pets[0].agent.effort, 'high');
  await evaluate('window.pet.newSession("storage-test")');
  const deadline = Date.now() + 5000;
  while (await evaluate('window.pet.getChatTranscript("storage-test")')) {
    if (Date.now() > deadline) throw Error('工作階段未清空');
    await sleep(50);
  }
  assert.equal((await evaluate('window.pet.getPetCollection()')).pets[0].agent.sessionId, undefined);
  assert.equal(await evaluate('window.pet.getChatTranscript("storage-test")'), null);
  assert.equal(await evaluate(previous), null);
  await quit(evaluate);
  // 同一個隔離資料庫改用外部設定路徑，檢查 CLI、PID、快取與日誌歸屬。
  const external = join(root, 'external config.yaml');
  const dataDir = join(root, 'runtime_data');
  const previousPid = readFileSync(join(root, '3D-pet/instances/pet-system.pid'), 'utf8');
  writeFileSync(external, YAML.stringify({ ...saved, dataDir }));
  evaluate = await launch(['--app-config', external]);
  assert.equal((await evaluate('window.pet.getPetCollection()')).pets[0].agent.effort, 'high');
  assert.equal(Number(readFileSync(join(dataDir, 'instances/pet-system.pid'), 'utf8')), child.pid);
  for (const dir of ['Cache', 'logs', 'temp']) assert.ok(existsSync(join(dataDir, 'instances', dir)));
  if (['darwin', 'win32'].includes(process.platform)) await verifyPetHouse(evaluate);
  await quit(evaluate);
  assert.equal(readFileSync(join(root, '3D-pet/instances/pet-system.pid'), 'utf8'), previousPid);
  assert.equal(YAML.parse(readFileSync(external, 'utf8')).dataDir, dataDir);
  console.log('通過：真實主程序啟動、小屋休眠與喚醒、舊資料遷移、IPC 對話與設定寫入、正常結束、刪除快取後重啟回填');
} finally {
  socket?.close(); child?.kill('SIGKILL');
  await devServer?.close();
  rmSync(root, { recursive: true, force: true });
}
