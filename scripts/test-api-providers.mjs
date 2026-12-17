import { rmSync } from 'node:fs';
import { testRoot } from './scratch.mjs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as createUnixServer } from 'node:net';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { Duplex } from 'node:stream';
import { mock } from 'node:test';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 以本機假 SSE 伺服器 + 假 hub socket 驗證 openaiApiProvider / claudeApiProvider 的事件契約:
// 不連任何外部 API、不花額度。放 scripts/test-api-providers.mjs,scripts/test.mjs 會自動執行。
// 假 key 刻意很短(<8 字元),避免 check-secrets 把它當成金鑰。
const dir = await mkdtemp(join(testRoot, 'api-providers-'));
const deadline = setTimeout(() => { rmSync(dir, { recursive: true, force: true }); console.error('FAIL: api provider 測試逾時'); process.exit(1); }, 30_000);
const servers = [];
try {
  const out = {};
  for (const name of ['openaiApiProvider', 'claudeApiProvider', 'apiShared', 'bridge']) {
    await build({ entryPoints: [`src/main/agent/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile: join(dir, `${name}.mjs`) });
    out[name] = await import(pathToFileURL(join(dir, `${name}.mjs`)).href);
  }

  for (const url of ['https://example.invalid/v1', 'http://localhost/', 'http://[::1]/']) {
    assert.equal(out.apiShared.validateEndpoint(url), url);
  }
  const credentials = new URL('https://example.invalid');
  credentials.username = 'fixture';
  credentials.password = 'dummy';
  assert.throws(() => out.apiShared.validateEndpoint(credentials.href), /API_ENDPOINT/);
  // 審批回覆失敗後，供應商的遲到終態與文字都要丟棄。
  const seen = [];
  let release;
  const approvalWait = new Promise(resolve => { release = resolve; });
  const failingProvider = {
    async startSession() { return 'test'; },
    async *sendMessage() {
      yield { kind: 'approval', requestId: 'request', description: '測試' };
      await approvalWait;
      yield { kind: 'text', text: '遲到' };
      yield { kind: 'done', ok: true };
    },
    async respondApproval() { throw Error('不可外洩'); },
    async listModels() { throw Error('不可外洩'); },
    async cancel() { release(); throw Error('不可外洩'); },
    async closeSession() { throw Error('不可外洩'); },
  };
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const bridge = out.bridge.createAgentBridge({
    providers: { codex: failingProvider }, getPet: () => ({ workspacePath: dir }),
    onTurnFinished: finish,
    send(petId, event) {
      seen.push(event);
      if (event.kind === 'approval') bridge.respondApproval(petId, event.requestId, true);
    },
  });
  bridge.chatSend('pet', '測試');
  await finished;
  assert.deepEqual(seen.map(event => event.kind), ['approval', 'approvalResolved', 'error']);
  assert.doesNotMatch(JSON.stringify(seen), /不可外洩/);
  await assert.rejects(bridge.listModels('codex'), /AGENT_MODELS_FAILED/);
  await bridge.closePetSession('pet');

  // 假 hub:__manifest 與 pet_speak,記錄收到的工具呼叫
  const hubCalls = [];
  const hubSocket = process.platform === 'win32' ? '\\\\.\\pipe\\vrm-pet-' + process.pid : join(dir, 'hub.sock');
  const marker = 'dGVzdC1zY3JlZW4=';
  let onCapture;
  function handleHub(line) {
    const msg = JSON.parse(line);
    assert.equal(msg.token, 'tok');
    if (msg.tool === '__manifest') return { ok: true, motions: ['wave.vrma'], expressions: ['happy'], screenCapture: true };
    if (msg.tool === 'pet_capture_screen') {
      onCapture?.();
      return { ok: true, result: '畫面', image: { mimeType: 'image/png', data: marker } };
    }
    hubCalls.push([msg.tool, msg.args]);
    return { ok: true, result: '已顯示在泡泡' };
  }
  const hubServer = createUnixServer((socket) => {
    let buffer = '';
    socket.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk;
      if (buffer.includes('\n')) socket.end(JSON.stringify(handleHub(buffer)) + '\n');
    });
  });
  const routes = new Map();
  let isInProcess = false;
  try {
    await new Promise((ok, fail) => hubServer.once('error', fail).listen(hubSocket, ok));
    servers.push(hubServer);
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
    isInProcess = true;
    console.log('本機監聽受限，使用行程內假伺服器');
    mock.method(net, 'connect', (path) => {
      assert.equal(path, hubSocket);
      return new Duplex({
        read() {},
        write(chunk, encoding, done) {
          this.push(JSON.stringify(handleHub(String(chunk))) + '\n');
          this.push(null);
          done();
        },
      });
    });
    syncBuiltinESMExports();
    mock.method(globalThis, 'fetch', async (input, init) => {
      const url = new URL(input);
      const route = routes.get(url.origin);
      assert.ok(route, '測試只接受本機假端點');
      const body = JSON.parse(init.body);
      route.requests.push({ url: url.pathname, headers: Object.fromEntries(new Headers(init.headers)), body });
      const reply = route.script(body, route.requests.length);
      if (reply.status) return Response.json({ error: { message: 'bad key' } }, { status: reply.status });
      let index = 0;
      return new Response(new ReadableStream({
        async pull(controller) {
          if (reply.delayMs) await new Promise((ok) => setTimeout(ok, reply.delayMs));
          init.signal.throwIfAborted();
          if (index === reply.sse.length) controller.close();
          else controller.enqueue(new TextEncoder().encode(reply.sse[index++]));
        },
      }));
    });
  }
  const hub = { socketPath: hubSocket, issueToken: () => 'tok', revokeToken() {}, scriptPath: '' };

  // 假模型伺服器:script(body, n) 回傳 { status?, sse: string[], delayMs? };記錄所有請求
  async function fakeServer(script) {
    const requests = [];
    if (isInProcess) {
      const url = 'http://127.0.0.1:' + (10000 + routes.size);
      routes.set(url, { script, requests });
      return { url, requests };
    }
    const server = createServer(async (req, res) => {
      let raw = '';
      for await (const c of req) raw += c;
      const body = JSON.parse(raw || '{}');
      requests.push({ url: req.url, headers: req.headers, body });
      const r = script(body, requests.length);
      if (r.status) { res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'bad key' } })); }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const chunk of r.sse) {
        res.write(chunk);
        if (r.delayMs) await new Promise((ok) => setTimeout(ok, r.delayMs));
      }
      res.end();
    }).listen(0, '127.0.0.1');
    servers.push(server);
    await new Promise((ok) => server.once('listening', ok));
    return { url: `http://127.0.0.1:${server.address().port}`, requests };
  }

  // ── 兩種協定的 SSE 產生器 ──
  const openAi = {
    text: (s) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`,
    tool: (id, name, args) => [`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: args.slice(0, 5) } }] } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(5) } }] }, finish_reason: 'tool_calls' }] })}\n\n`],
    end: () => 'data: [DONE]\n\n',
  };
  const anthropic = {
    event: (type, o) => `event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`,
    text(s) { return [this.event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
      this.event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: s } }), this.event('content_block_stop', { index: 0 })]; },
    tool(id, name, args) { return [this.event('content_block_start', { index: 0, content_block: { type: 'tool_use', id, name, input: {} } }),
      this.event('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(0, 5) } }),
      this.event('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(5) } }),
      this.event('content_block_stop', { index: 0 }), this.event('message_delta', { delta: { stop_reason: 'tool_use' } })]; },
    end(reason = 'end_turn') { return [this.event('message_delta', { delta: { stop_reason: reason } }), this.event('message_stop', {})]; },
  };
  // 新鍵優先，舊設定仍可用，兩者皆無效時沿用預設值。
  for (const loadConfig of [out.openaiApiProvider.loadOpenAiApiConfig, out.claudeApiProvider.loadClaudeApiConfig]) {
    const legacy = { VRM_PET_API_TIMEOUT_MS: '12000' };
    assert.equal(loadConfig({}).idleTimeoutMilliseconds, 60_000);
    assert.equal(loadConfig(legacy).idleTimeoutMilliseconds, 12_000);
    assert.equal(loadConfig({ ...legacy, VRM_PET_API_TIMEOUT_MILLISECONDS: '9000' }).idleTimeoutMilliseconds, 9_000);
    assert.equal(loadConfig({ ...legacy, VRM_PET_API_TIMEOUT_MILLISECONDS: '0' }).idleTimeoutMilliseconds, 12_000);
    assert.equal(loadConfig({ VRM_PET_API_TIMEOUT_MS: '-1', VRM_PET_API_TIMEOUT_MILLISECONDS: 'invalid' }).idleTimeoutMilliseconds, 60_000);
  }

  const flavors = [
    { name: 'openai', make: (url, extra) => out.openaiApiProvider.createOpenAiApiProvider(hub, { config: { ...out.openaiApiProvider.loadOpenAiApiConfig({}), baseUrl: url, model: 'm', isPetToolAccessEnabled: true, ...extra } }),
      isToolResult: (b) => b.messages.some((m) => m.role === 'tool'),
      textTurn: (s) => [openAi.text(s.slice(0, 2)), openAi.text(s.slice(2)), openAi.end()], toolTurn: (id, n, a) => [...openAi.tool(id, n, a), openAi.end()],
      lastSystem: (b) => b.messages[0].content },
    { name: 'claude', make: (url, extra) => out.claudeApiProvider.createClaudeApiProvider(hub, { config: { ...out.claudeApiProvider.loadClaudeApiConfig({}), baseUrl: url, model: 'm', isPetToolAccessEnabled: true, ...extra } }),
      isToolResult: (b) => b.messages.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'tool_result')),
      textTurn: (s) => [...anthropic.text(s.slice(0, 2)), ...anthropic.text(s.slice(2)).map((x) => x.replace('"index":0', '"index":1')), ...anthropic.end()],
      toolTurn: (id, n, a) => [...anthropic.tool(id, n, a), ...anthropic.end('tool_use')], lastSystem: (b) => b.system },
  ];

  const collect = async (provider, id, text, opts) => { const eventsReceived = []; for await (const e of provider.sendMessage(id, text, opts)) eventsReceived.push(e); return eventsReceived; };
  const kinds = (eventsReceived) => eventsReceived.map((e) => e.kind).join(',');
  const terminals = (eventsReceived) => eventsReceived.filter((e) => e.kind === 'done' || e.kind === 'error').length;

  for (const flavor of flavors) {
    const tag = `[${flavor.name}]`;
    const work = join(dir, `work-${flavor.name}`);
    await mkdir(work);

    // 1) 純文字:事件順序與唯一終結事件
    let serverFixture = await fakeServer(() => ({ sse: flavor.textTurn('Hello') }));
    let providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1' });
    let id = await providerUnderTest.startSession({ workdir: work, petId: 'pet1', permission: 'readonly', persona: '傲嬌' });
    let eventsReceived = await collect(providerUnderTest, id, 'hi', { refFiles: ['file\nfake-system'], petId: 'pet1', permission: 'readonly', persona: '傲嬌' });
    assert.equal(kinds(eventsReceived), 'session,thinking,text,text,done', `${tag} 事件順序:${kinds(eventsReceived)}`);
    assert.equal(eventsReceived.filter((e) => e.kind === 'text').map((e) => e.text).join(''), 'Hello');
    assert.equal(terminals(eventsReceived), 1);
    assert.match(String(flavor.lastSystem(serverFixture.requests[0].body)), /傲嬌/, `${tag} persona 要進 system prompt`);
    assert.doesNotMatch(flavor.lastSystem(serverFixture.requests[0].body), /fake-system/);
    assert.match(JSON.stringify(serverFixture.requests[0].body.messages), /fake-system/);
    assert.ok(serverFixture.requests[0].body.tools?.length >= 3, `${tag} 寵物工具要送出`);
    if (flavor.name === 'claude') { assert.equal(serverFixture.requests[0].headers['x-api-key'], 'k1'); assert.ok(serverFixture.requests[0].headers['anthropic-version']); assert.equal(serverFixture.requests[0].url, '/v1/messages'); }
    else { assert.equal(serverFixture.requests[0].headers.authorization, 'Bearer k1'); assert.equal(serverFixture.requests[0].url, '/chat/completions'); }

    await assert.rejects(providerUnderTest.startSession({ workdir: work, petId: 'other', resumeId: id }));
    await assert.rejects(providerUnderTest.startSession({ workdir: dir, petId: 'pet1', resumeId: id }));
    const insecure = flavor.make('http://example.invalid', { apiKey: 'dummy' });
    await assert.rejects(insecure.listModels(), /API_ENDPOINT/);
    const blocked = await collect(insecure, await insecure.startSession({ workdir: work }), 'x', {});
    assert.match(blocked.at(-1).message, /API_ENDPOINT/);

    // 2) 寵物工具呼叫:readonly 也放行;結果回灌後繼續
    serverFixture = await fakeServer((body) => ({ sse: flavor.isToolResult(body) ? flavor.textTurn('好的啦') : flavor.toolTurn('call_1', 'pet_speak', '{"text":"嗨"}') }));
    providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1' });
    id = await providerUnderTest.startSession({ workdir: work, petId: 'pet1' });
    eventsReceived = await collect(providerUnderTest, id, 'say hi', { petId: 'pet1', permission: 'readonly' });
    assert.equal(kinds(eventsReceived), 'session,thinking,tool,text,text,done', `${tag} 工具流程:${kinds(eventsReceived)}`);
    assert.deepEqual(hubCalls.at(-1), ['pet_speak', { text: '嗨' }]);
    assert.equal(serverFixture.requests.length, 2);

    // 第一次回傳截圖，第二次請求再觸發其他工具，第三次與下一輪都不能重送圖片。
    const createProvider = flavor.name === 'openai' ? out.openaiApiProvider.createOpenAiApiProvider
      : out.claudeApiProvider.createClaudeApiProvider;
    for (const revoke of [false, true]) {
      const local = await fakeServer((_body, n) => ({ sse: n === 1 ? flavor.toolTurn('screen', 'pet_capture_screen', '{}')
        : n === 2 ? flavor.toolTurn('say', 'pet_speak', '{"text":"好"}') : flavor.textTurn('ok') }));
      const config = { ...out.apiShared.loadCommonTunables({}), baseUrl: local.url, model: 'm', isPetToolAccessEnabled: true };
      const saved = [];
      const provider = createProvider(hub, { config, store: { async save(_id, history) { saved.push(history); } } });
      const session = await provider.startSession({ workdir: work, petId: 'pet1' });
      onCapture = () => { if (revoke) config.isPetToolAccessEnabled = false; };
      const events = await collect(provider, session, '查看', {});
      onCapture = undefined;
      if (revoke) {
        assert.equal(events.at(-1).kind, 'error');
        assert.equal(local.requests.length, 1);
        assert.equal(saved.length, 0);
      } else {
        assert.equal(events.at(-1).kind, 'done');
        await collect(provider, session, '下一輪', {});
        assert.deepEqual(local.requests.map(request => JSON.stringify(request.body).includes(marker)), [false, true, false, false]);
        assert.equal(saved.length, 2);
        assert.equal(JSON.stringify(saved).includes(marker), false);
      }
    }

    // 3) ask:write_file 需審批(允許 → 寫檔;拒絕 → 不寫、拒絕理由回給模型)
    for (const isAllowed of [true, false]) {
      const target = `out-${isAllowed}.txt`;
      serverFixture = await fakeServer((body) => ({ sse: flavor.isToolResult(body) ? flavor.textTurn('ok') : flavor.toolTurn('call_w', 'write_file', JSON.stringify({ path: target, content: 'x' })) }));
      providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
      id = await providerUnderTest.startSession({ workdir: work, petId: 'pet1' });
      const events = [];
      const run = (async () => { for await (const e of providerUnderTest.sendMessage(id, 'write', { petId: 'pet1', permission: 'ask' })) {
        events.push(e);
        if (e.kind === 'approval') { assert.ok(!existsSync(join(work, target)), `${tag} 審批前不可寫檔`); await providerUnderTest.respondApproval(id, e.requestId, isAllowed, isAllowed ? undefined : '不要'); }
      } })();
      await run;
      assert.equal(terminals(events), 1);
      assert.ok(events.some((e) => e.kind === 'approval'), `${tag} 要發 approval`);
      assert.equal(existsSync(join(work, target)), isAllowed, `${tag} isAllowed=${isAllowed} 寫檔結果`);
      if (!isAllowed) assert.match(JSON.stringify(serverFixture.requests[1].body), /不要/, `${tag} 拒絕理由要回給模型`);
    }
    // 送出審批後撤權，即使使用者剛按允許也不得落檔。
    serverFixture = await fakeServer(body => ({ sse: flavor.isToolResult(body) ? flavor.textTurn('ok')
      : flavor.toolTurn('revoked', 'write_file', JSON.stringify({ path: 'revoked.txt', content: 'x' })) }));
    const config = { ...out.apiShared.loadCommonTunables({}), isWorkspaceToolAccessEnabled: true,
      baseUrl: serverFixture.url, model: 'm', apiKey: 'dummy' };
    const provider = flavor.name === 'openai' ? out.openaiApiProvider.createOpenAiApiProvider(null, { config })
      : out.claudeApiProvider.createClaudeApiProvider(null, { config });
    const session = await provider.startSession({ workdir: work, permission: 'ask' });
    for await (const event of provider.sendMessage(session, 'write')) {
      if (event.kind !== 'approval') continue;
      config.isWorkspaceToolAccessEnabled = false;
      await provider.respondApproval(session, event.requestId, true);
    }
    assert.equal(config.isWorkspaceToolAccessEnabled, false);
    assert.equal(existsSync(join(work, 'revoked.txt')), false);
    // ask 以外(plan/readonly)不給 write_file;路徑逃逸被擋
    serverFixture = await fakeServer(() => ({ sse: flavor.textTurn('ok') }));
    providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
    id = await providerUnderTest.startSession({ workdir: work });
    await collect(providerUnderTest, id, 'x', { permission: 'plan' });
    const names = (serverFixture.requests[0].body.tools ?? []).map((x) => x.name ?? x.function?.name);
    assert.ok(names.includes('read_file') && !names.includes('write_file'), `${tag} plan 只有 read_file:${names}`);
    serverFixture = await fakeServer((body) => ({ sse: flavor.isToolResult(body) ? flavor.textTurn('ok') : flavor.toolTurn('c', 'write_file', JSON.stringify({ path: '../escape.txt', content: 'x' })) }));
    providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
    id = await providerUnderTest.startSession({ workdir: work });
    eventsReceived = [];
    for await (const event of providerUnderTest.sendMessage(id, 'x', { permission: 'auto' })) {
      eventsReceived.push(event);
      if (event.kind === 'approval') await providerUnderTest.respondApproval(id, event.requestId, true);
    }
    assert.ok(eventsReceived.some(event => event.kind === 'approval'));
    assert.ok(!existsSync(join(dir, 'escape.txt')), `${tag} auto 也不可寫到工作目錄外`);
    assert.equal(terminals(eventsReceived), 1);

    // 4) 取消:done ok:false,且歷史不留半截 tool 呼叫
    serverFixture = await fakeServer(() => ({ sse: [...flavor.textTurn('slow slow slow')], delayMs: 150 }));
    providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'k1' });
    id = await providerUnderTest.startSession({ workdir: work });
    const pending = collect(providerUnderTest, id, 'go', {});
    const end = Date.now() + 3000;
    while (!serverFixture.requests.length && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(serverFixture.requests.length);
    await providerUnderTest.cancel(id);
    eventsReceived = await pending;
    assert.deepEqual(eventsReceived.at(-1), { kind: 'done', ok: false }, `${tag} 取消 → done ok:false`);

    // 串流在終止事件前中斷，下一輪必須回到前一次成功的對話。
    serverFixture = await fakeServer((body, n) => ({
      sse: n === 2 ? flavor.textTurn('未完成').slice(0, -1) : flavor.textTurn('收到'),
    }));
    providerUnderTest = flavor.make(serverFixture.url, {});
    id = await providerUnderTest.startSession({ workdir: work });
    await collect(providerUnderTest, id, '保留此輪', {});
    eventsReceived = await collect(providerUnderTest, id, '撤回此輪', {});
    assert.equal(eventsReceived.at(-1).kind, 'error');
    assert.equal(terminals(eventsReceived), 1);
    await collect(providerUnderTest, id, '重試', {});
    const retried = JSON.stringify(serverFixture.requests[2].body);
    assert.match(retried, /保留此輪/);
    assert.doesNotMatch(retried, /撤回此輪|未完成/);

    // 5) 缺 key(預設官方端點)→ error 事件指名 env,且不打網路;自訂端點不需 key
    providerUnderTest = flavor.make(flavor.name === 'openai' ? out.openaiApiProvider.OPENAI_DEFAULT_BASE_URL : out.claudeApiProvider.ANTHROPIC_DEFAULT_BASE_URL, {});
    id = await providerUnderTest.startSession({ workdir: work });
    eventsReceived = await collect(providerUnderTest, id, 'x', {});
    assert.equal(kinds(eventsReceived), 'error', `${tag} 缺 key:${kinds(eventsReceived)}`);
    assert.match(eventsReceived[0].message, flavor.name === 'openai' ? /OPENAI_API_KEY/ : /ANTHROPIC_API_KEY/);

    // 6) HTTP 401 → error(不含伺服器訊息),唯一終結事件
    serverFixture = await fakeServer(() => ({ status: 401 }));
    providerUnderTest = flavor.make(serverFixture.url, { apiKey: 'bad' });
    id = await providerUnderTest.startSession({ workdir: work });
    eventsReceived = await collect(providerUnderTest, id, 'x', {});
    assert.equal(terminals(eventsReceived), 1);
    assert.equal(eventsReceived.at(-1).kind, 'error');

    assert.doesNotMatch(eventsReceived.at(-1).message, /bad key/);
    // 7) resume 不存在的 id → 丟例外(bridge 會清 id 重開)
    await assert.rejects(providerUnderTest.startSession({ workdir: work, resumeId: 'nope' }));
    console.log(`${tag} OK`);
  }
  console.log('api providers 測試通過');
} finally {
  mock.restoreAll();
  syncBuiltinESMExports();
  clearTimeout(deadline);
  for (const s of servers) s.close();
  await rm(dir, { recursive: true, force: true });
}
process.exit(0);
