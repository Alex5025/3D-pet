import { rmSync } from 'node:fs';
import { testRoot } from './scratch.mjs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 以假 app-server 驗證實際 provider 的 RPC 與核准事件,不存取使用者筆記。
const dir = await mkdtemp(join(testRoot, 'codex-approvals-'));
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
  process.env.CODEX_HOME = join(dir, 'home');
  const roles = join(process.env.CODEX_HOME, 'agents');
  await mkdir(roles, { recursive: true });
  for (const name of ['chosen', 'excluded']) {
    await writeFile(join(roles, name + '.toml'), `name = "${name}"
description = "Test"
developer_instructions = "Test"`);
  }
  initializeRoles(dir, dir);
  assert.equal(roleContext(dir, dir).agents.enabled, false);
  const input = { action: 'read', workspace: dir };
  const { revision } = roleSettings(dir, input);
  const selection = { enabled: true, rules: { chosen: '測試委派條件' } };
  const save = { ...input, revision, selection, action: 'save' };
  roleSettings(dir, save);
  assert.throws(() => roleSettings(dir, save), /STALE/);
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
