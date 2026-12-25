import { execFileSync } from 'node:child_process';
import { realpathSync, rmSync, writeFileSync } from 'node:fs';
import { testRoot } from './scratch.mjs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { parse } from 'smol-toml';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 以假 app-server 驗證實際 provider 的 RPC 與核准事件,不存取使用者筆記。
const dir = realpathSync.native(await mkdtemp(join(testRoot, 'codex-approvals-')));
const home = join(dir, 'home');
process.env.HOME = process.env.USERPROFILE = home;
assert.equal(homedir(), home);
process.env.OPENAI_API_KEY = 'dummy';
let provider;
const deadline = setTimeout(() => { rmSync(dir, { recursive: true, force: true }); console.error('FAIL: 核准測試逾時'); process.exit(1); }, 25_000);
try {
  await build({ stdin: { contents: "export * from './src/main/agent/codexProvider'; export * from './src/main/agent/bridge'; export * from './src/main/subagents';",
    resolveDir: process.cwd(), loader: 'ts' }, bundle: true,
    platform: 'node', format: 'esm', outfile: join(dir, 'provider.mjs') });
  await writeFile(join(dir, 'codex.cjs'), `
if (process.env.OPENAI_API_KEY) throw Error('環境變數外洩');
const readline = require('node:readline');
const fs = require('node:fs');
const file = name => require('node:path').join(__dirname, name);
fs.writeFileSync(file('server.pid'), String(process.pid));
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\\n');
let policy, threadId, expected;
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize' && !msg.params.capabilities?.experimentalApi) {
    send({ id: msg.id, error: { message: 'granular requires experimentalApi' } });
    return;
  }
  if (msg.method === 'thread/start' || msg.method === 'thread/resume') {
    fs.writeFileSync(file('params.json'), JSON.stringify(msg.params));
    policy = msg.params.approvalPolicy;
    threadId = msg.params.threadId || 'test-thread';
    if (threadId === 'with-child') {
      const helper = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 5000)'], { stdio: 'ignore' });
      fs.writeFileSync(file('helper.pid'), String(helper.pid));
    }
    if (msg.params.sandbox !== 'workspace-write') throw Error('沙盒不符');
    send({ id: msg.id, result: { thread: { id: threadId } } });
  } else if (msg.method === 'thread/inject_items') {
    fs.writeFileSync(file('context.json'), JSON.stringify(msg.params));
    send({ id: msg.id, result: {} });
  } else if (msg.method === 'turn/start') {
    threadId = msg.params.threadId;
    expected = JSON.parse(msg.params.input[0].text);
    if (expected.stuck) {
      fs.writeFileSync(file('stuck'), '1');
      return;
    }
    send({ id: msg.id, result: {} });
    const autoPolicy = JSON.stringify({ granular: { sandbox_approval: false, rules: false,
      skill_approval: false, request_permissions: false, mcp_elicitations: true } });
    if (expected.permission === 'auto' ? JSON.stringify(policy) !== autoPolicy : policy !== 'untrusted') {
      send({ method: 'turn/completed', params: { threadId, turn: { status: 'failed',
        error: { message: 'MCP tool call requires approval, but approval policy is never' } } } });
    } else {
      send({ id: 100, method: 'mcpServer/elicitation/request', params: {
        threadId: expected.orphan ? 'unknown-thread' : threadId,
        serverName: expected.serverName ?? 'apple-notes', mode: expected.url ? 'url' : 'form',
        message: '核准建立筆記', requestedSchema: { type: 'object',
          properties: expected.form ? { answer: { type: 'string' } } : {} } } });
    }
  } else if (msg.method === 'thread/unsubscribe') {
    fs.writeFileSync(file('unsubscribed'), msg.params.threadId);
    send({ id: msg.id, result: {} });
  } else if (msg.id === 100 && msg.result) {
    const ok = msg.result.action === expected.action &&
      (expected.action === 'accept' ? JSON.stringify(msg.result.content) === '{}' : msg.result.content === null);
    send({ method: 'turn/completed', params: { threadId,
      turn: { status: ok ? 'completed' : 'failed' } } });
  } else if (msg.method) send({ id: msg.id, result: {} });
});
`, { mode: 0o755 });
  const { createCodexProvider, createAgentBridge, initializeRoles, roleSettings, roleContext } = await import(pathToFileURL(join(dir, 'provider.mjs')).href);
  process.env.CODEX_HOME = join(dir, 'wrong-home');
  const roles = join(home, '.codex', 'agents');
  await mkdir(roles, { recursive: true });
  for (const name of ['chosen', 'excluded']) {
    await writeFile(join(roles, name + '.toml'), `name = "${name}"
description = "Test"
developer_instructions = "Test"`);
  }
  const projectConfig = join(dir, '.codex', 'config.toml');
  const instructions = join(dir, 'AGENTS.md');
  const originalConfig = '# 保留沙盒設定\nsandbox_mode = "workspace-write"\n[sandbox_workspace_write]\nnetwork_access = false\n';
  await mkdir(join(dir, '.codex'));
  await writeFile(projectConfig, originalConfig);
  await writeFile(instructions, '# 保留原有指令\n');
  initializeRoles(dir, dir);
  const initialConfig = await readFile(projectConfig, 'utf8');
  const initialRules = await readFile(instructions, 'utf8');
  assert.ok(initialConfig.startsWith(originalConfig));
  assert.ok(initialRules.startsWith('# 保留原有指令\n'));
  assert.equal(roleContext(dir, dir).agents.enabled, false);
  const input = { action: 'read', workspace: dir };
  const { revision, roles: listed } = await roleSettings(dir, input);
  assert.deepEqual(listed.map(role => role.name).sort(), ['chosen', 'excluded']);
  const selection = { enabled: true, rules: { chosen: '測試委派條件' } };
  const save = { ...input, revision, selection, action: 'save' };
  const globalConfig = join(home, '.codex', 'config.toml');
  const original = '# keep\n[projects."/other"]\ntrust_level = "trusted"\n';
  await writeFile(globalConfig, original);
  const workspacePath = join(dir, '專案 A & B');
  await mkdir(workspacePath);
  const runTrust = (...args) => execFileSync(process.execPath, ['scripts/codex-trust.mjs', ...args], { encoding: 'utf8' });
  assert.match(runTrust('add', workspacePath, '--preview'), /專案 A & B/);
  assert.equal(await readFile(globalConfig, 'utf8'), original);
  runTrust('add', workspacePath);
  assert.match(await readFile(globalConfig, 'utf8'), /專案 A & B/);
  runTrust('remove', workspacePath);
  assert.equal((await readFile(globalConfig, 'utf8')).trim(), original.trim());
  await writeFile(globalConfig, original);
  const preview = (await roleSettings(dir, { ...save, action: 'preview' })).preview;
  assert.match(preview, /trust_level = "trusted"/);
  await assert.rejects(() => roleSettings(dir, save, async () => false), /CANCELLED/);
  await assert.rejects(() => roleSettings(dir, save, async () => {
    await writeFile(join(roles, 'added.toml'), 'name = "added"\ndescription = "Test"\ndeveloper_instructions = "Test"');
    return true;
  }), /STALE/);
  await rm(join(roles, 'added.toml'));
  assert.equal(await readFile(globalConfig, 'utf8'), original);
  assert.equal(roleContext(dir, dir).agents.enabled, false);
  await assert.rejects(() => roleSettings(dir, save, () => {
    writeFileSync(globalConfig, '# concurrent edit');
    return true;
  }), /STALE/);
  assert.equal(await readFile(globalConfig, 'utf8'), '# concurrent edit');
  assert.equal(await readFile(projectConfig, 'utf8'), initialConfig);
  assert.equal(await readFile(instructions, 'utf8'), initialRules);
  assert.equal(roleContext(dir, dir).agents.enabled, false);
  await writeFile(globalConfig, '[projects.' + JSON.stringify(dir) + ']\ntrust_level = "untrusted"');
  await assert.rejects(() => roleSettings(dir, save, () => true), /UNTRUSTED/);
  await writeFile(globalConfig, original);
  const enabledEmpty = await roleSettings(dir, { ...save, selection: { enabled: true, rules: {} } }, (_, remove) => !remove);
  assert.match(await readFile(globalConfig, 'utf8'), /trust_level = "trusted"/);
  const saved = await roleSettings(dir, { ...save, revision: enabledEmpty.revision });
  const trusted = await readFile(globalConfig, 'utf8');
  assert.equal(parse(trusted).projects[dir].trust_level, 'trusted');
  const published = await readFile(projectConfig, 'utf8');
  assert.ok(published.startsWith(originalConfig));
  assert.equal(parse(published).agents.chosen.config_file, '~/.codex/agents/chosen.toml');
  assert.match(await readFile(instructions, 'utf8'), /測試委派條件/);
  assert.deepEqual(JSON.parse(runTrust('status', dir)), {
    globalAgents: 2, projectAgents: 0, trusted: true, projectRules: true, projectConfig: true,
  });
  assert.ok(trusted.startsWith(original));
  await roleSettings(dir, { ...save, revision: saved.revision });
  assert.equal(await readFile(globalConfig, 'utf8'), trusted);
  await assert.rejects(() => roleSettings(dir, save), /STALE/);
  const disable = { ...save, revision: saved.revision, selection: { enabled: false, rules: {} } };
  assert.match((await roleSettings(dir, { ...disable, action: 'preview' })).preview, /- trust_level/);
  await assert.rejects(() => roleSettings(dir, disable, () => false), /CANCELLED/);
  assert.equal(await readFile(globalConfig, 'utf8'), trusted);
  assert.equal(roleContext(dir, dir).agents.enabled, true);
  await roleSettings(dir, disable, (_, remove) => remove);
  assert.equal((await readFile(globalConfig, 'utf8')).trim(), original.trim());
  assert.equal(roleContext(dir, dir).agents.enabled, false);
  assert.equal(await readFile(projectConfig, 'utf8'), initialConfig);
  assert.equal(await readFile(instructions, 'utf8'), initialRules);
  const extra = '# keep project settings\nother = 42\n';
  await writeFile(globalConfig, trusted + extra);
  await roleSettings(dir, save);
  await roleSettings(dir, disable, (_, remove) => remove);
  assert.equal(await readFile(globalConfig, 'utf8'), trusted.replace(/trust_level = "trusted"\n\n$/, '\n') + extra);
  await roleSettings(dir, save, (_, remove) => !remove);
  const existing = join(workspacePath, '.codex', 'config.toml');
  await mkdir(join(workspacePath, '.codex'));
  await writeFile(existing, '[agents] # 自訂設定\r\nmax_threads = 3\r\n');
  const checked = await roleSettings(dir, { ...input, workspace: workspacePath });
  const another = { ...save, workspace: workspacePath, revision: checked.revision };
  const applied = await roleSettings(dir, another, () => true);
  const combined = await readFile(existing, 'utf8');
  assert.equal(parse(combined).agents.max_threads, 3);
  assert.equal(parse(combined).agents.chosen.config_file, '~/.codex/agents/chosen.toml');
  await writeFile(existing, combined.replace('enabled = true', 'enabled = false'));
  await assert.rejects(() => roleSettings(dir, { ...another, revision: applied.revision }), /STALE/);
  const refreshed = await roleSettings(dir, { ...input, workspace: workspacePath });
  await assert.rejects(() => roleSettings(dir, { ...another, revision: refreshed.revision }), /ROLE_BLOCK_CONFLICT/);
  // 既有專案可能已有開關。只更新 agents.enabled，保留其他表格同名鍵、註解與換行。
  const legacy = '[features]\r\nenabled = false\r\n[agents] # 手動設定\r\n  enabled  = false  # 保留\r\nmax_threads = 3\r\n[other]\r\nenabled = true\r\n';
  await writeFile(existing, legacy);
  const previous = await roleSettings(dir, { ...input, workspace: workspacePath });
  const enable = { ...another, revision: previous.revision };
  await roleSettings(dir, { ...enable, action: 'preview' });
  assert.equal(await readFile(existing, 'utf8'), legacy);
  const updated = await roleSettings(dir, enable, () => true);
  const merged = await readFile(existing, 'utf8');
  assert.ok(merged.includes('  enabled  = true  # 保留\r\n'));
  assert.equal(parse(merged).agents.chosen.config_file, '~/.codex/agents/chosen.toml');
  assert.equal(parse(merged).features.enabled, false);
  assert.equal(parse(merged).agents.enabled, true);
  await roleSettings(dir, { ...enable, revision: updated.revision });
  assert.equal(await readFile(existing, 'utf8'), merged);
  await roleSettings(dir, { ...disable, workspace: workspacePath, revision: updated.revision }, (_, remove) => remove);
  assert.equal(await readFile(existing, 'utf8'), legacy);
  const linked = join(dir, 'linked');
  await mkdir(linked);
  await symlink(join(home, '.codex'), join(linked, '.codex'), 'junction');
  await assert.rejects(() => roleSettings(dir, { ...input, workspace: linked }), /INVALID_DIRECTORY/);
  await assert.rejects(() => roleSettings(dir, { ...input, workspace: home }), /INVALID_WORKSPACE/);
  console.log('通過：固定家目錄、角色目錄、專案檔合併、啟停信任、衝突回滾與符號連結拒絕');
  for (const resumeId of [undefined, 'existing-thread']) {
    provider = createCodexProvider(null, () => [process.execPath, [join(dir, 'codex.cjs')]], workspace => roleContext(dir, workspace));
    const id = await provider.startSession({ workdir: dir, permission: 'auto', resumeId });
    const params = JSON.parse(await readFile(join(dir, 'params.json'), 'utf8'));
    assert.deepEqual(Object.keys(params.config.agents).sort(), ['chosen', 'enabled']);
    assert.doesNotMatch(JSON.stringify(params), /excluded/);
    if (!resumeId) assert.match(params.developerInstructions, /測試委派條件/);
    for (const scenario of [
      { permission: 'auto', action: 'accept', prompts: 1 },
      { permission: 'auto', action: 'accept', prompts: 1 },
      { permission: 'auto', action: 'decline', prompts: 1, serverName: 'pettools' },
      { permission: 'ask', action: 'accept', prompts: 1 },
      { permission: 'ask', action: 'decline', prompts: 1 },
      { permission: 'auto', action: 'accept', prompts: 1 },
      { permission: 'auto', action: 'decline', prompts: 1, form: true },
      { permission: 'auto', action: 'decline', prompts: 1, url: true },
      { permission: 'auto', action: 'decline', prompts: 0, orphan: true },
    ]) {
      let approvals = 0;
      let done = false;
      for await (const event of provider.sendMessage(id, JSON.stringify(scenario), { permission: scenario.permission })) {
        assert.notEqual(event.kind, 'error', JSON.stringify(event));
        if (event.kind === 'approval') {
          approvals++;
          assert.equal(event.description, '核准建立筆記');
          await provider.respondApproval(id, event.requestId, scenario.action === 'accept');
        }
        if (event.kind === 'done') done = event.ok;
      }
      if (resumeId) {
        const context = await readFile(join(dir, 'context.json'), 'utf8');
        assert.match(context, /測試委派條件/);
        assert.doesNotMatch(context, /excluded/);
      }
      assert.equal(approvals, scenario.prompts, JSON.stringify(scenario));
      assert.equal(done, true, JSON.stringify(scenario));
    }
    await provider.disconnectForTest();
    await provider.dispose();
    provider = undefined;
  }
  const pid = async () => Number(await readFile(join(dir, 'server.pid'), 'utf8'));
  async function waitFor(predicate) {
    for (let count = 0; count < 200; count++) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('等待假 CLI 狀態逾時');
  }
  const gone = id => {
    try { process.kill(id, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
  };
  provider = createCodexProvider(null, () => [process.execPath, [join(dir, 'codex.cjs')]]);
  await provider.listModels();
  assert.ok(gone(await pid()), '單獨查詢模型後應釋放 server');
  const open = resumeId => provider.startSession({ workdir: dir, permission: 'auto', resumeId });
  const events = [];
  const bridge = createAgentBridge({
    providers: { codex: provider },
    getPet: id => ({ id, workspacePath: dir, agent: { kind: 'codex', sessionId: id, permission: 'auto' } }),
    updatePet() { assert.fail('休息不應清除原本的對話 ID'); },
    send(id, event) { events.push([id, event.kind]); },
  });
  bridge.chatSend('fox', '{"permission":"auto"}');
  await waitFor(() => events.some(([, kind]) => kind === 'approval'));
  const sharedPid = await pid();
  bridge.chatSend('cat', '{"stuck":true}');
  await waitFor(() => readFile(join(dir, 'stuck')).then(() => true, () => false));
  await Promise.all([bridge.closePetSession('fox'), bridge.closePetSession('fox')]);
  assert.equal(await readFile(join(dir, 'unsubscribed'), 'utf8'), 'fox');
  assert.ok(!gone(sharedPid));
  assert.equal(bridge.canAccept('cat'), false);
  await bridge.closePetSession('cat');
  assert.deepEqual(events.filter(([, kind]) => kind === 'done' || kind === 'error'), [['fox', 'done'], ['cat', 'done']]);
  assert.deepEqual(bridge.petStates(), []);
  assert.ok(gone(sharedPid), '最後一隻休息後應結束 server');
  await open('with-child');
  const helperPid = Number(await readFile(join(dir, 'helper.pid'), 'utf8'));
  const resumedPid = await pid();
  bridge.shutdownSync();
  await waitFor(() => gone(resumedPid) && gone(helperPid));
  console.log('通過：查詢模型、共用程序、核准中取消、啟動卡住、最後一隻休息與整體退出');
  console.log('PASS: 新建／恢復、全自動模式仍逐次確認外部 MCP、需核准允許／拒絕、模式切換、表單／網址及未知對話保護');
} finally {
  clearTimeout(deadline);
  await provider?.dispose();
  await rm(dir, { recursive: true, force: true });
}
