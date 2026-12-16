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
const scratch = '/tmp/3D-pet';
await mkdir(scratch, { recursive: true });
const dir = await mkdtemp(join(scratch, 'api-providers-'));
const deadline = setTimeout(() => { console.error('FAIL: api provider 測試逾時'); process.exit(1); }, 30_000);
const servers = [];
try {
  const out = {};
  for (const name of ['openaiApiProvider', 'claudeApiProvider']) {
    await build({ entryPoints: [`src/main/agent/${name}.ts`], bundle: true, platform: 'node', format: 'esm', outfile: join(dir, `${name}.mjs`) });
    out[name] = await import(pathToFileURL(join(dir, `${name}.mjs`)).href);
  }

  // 假 hub:__manifest 與 pet_speak,記錄收到的工具呼叫
  const hubCalls = [];
  const hubSocket = join(dir, 'hub.sock');
  function handleHub(line) {
    const msg = JSON.parse(line);
    assert.equal(msg.token, 'tok');
    if (msg.tool === '__manifest') return { ok: true, motions: ['wave.vrma'], expressions: ['happy'], screenCapture: false };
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
  let inProcess = false;
  try {
    await new Promise((ok, fail) => hubServer.once('error', fail).listen(hubSocket, ok));
    servers.push(hubServer);
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
    inProcess = true;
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
  const hub = { socketPath: hubSocket, token: 'tok', scriptPath: '' };

  // 假模型伺服器:script(body, n) 回傳 { status?, sse: string[], delayMs? };記錄所有請求
  async function fakeServer(script) {
    const requests = [];
    if (inProcess) {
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
  const oa = {
    text: (s) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`,
    tool: (id, name, args) => [`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: args.slice(0, 5) } }] } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(5) } }] }, finish_reason: 'tool_calls' }] })}\n\n`],
    end: () => 'data: [DONE]\n\n',
  };
  const an = {
    ev: (type, o) => `event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`,
    text(s) { return [this.ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
      this.ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: s } }), this.ev('content_block_stop', { index: 0 })]; },
    tool(id, name, args) { return [this.ev('content_block_start', { index: 0, content_block: { type: 'tool_use', id, name, input: {} } }),
      this.ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(0, 5) } }),
      this.ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(5) } }),
      this.ev('content_block_stop', { index: 0 }), this.ev('message_delta', { delta: { stop_reason: 'tool_use' } })]; },
    end(reason = 'end_turn') { return [this.ev('message_delta', { delta: { stop_reason: reason } }), this.ev('message_stop', {})]; },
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
      textTurn: (s) => [oa.text(s.slice(0, 2)), oa.text(s.slice(2)), oa.end()], toolTurn: (id, n, a) => [...oa.tool(id, n, a), oa.end()],
      lastSystem: (b) => b.messages[0].content },
    { name: 'claude', make: (url, extra) => out.claudeApiProvider.createClaudeApiProvider(hub, { config: { ...out.claudeApiProvider.loadClaudeApiConfig({}), baseUrl: url, model: 'm', isPetToolAccessEnabled: true, ...extra } }),
      isToolResult: (b) => b.messages.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'tool_result')),
      textTurn: (s) => [...an.text(s.slice(0, 2)), ...an.text(s.slice(2)).map((x) => x.replace('"index":0', '"index":1')), ...an.end()],
      toolTurn: (id, n, a) => [...an.tool(id, n, a), ...an.end('tool_use')], lastSystem: (b) => b.system },
  ];

  const collect = async (provider, id, text, opts) => { const ev = []; for await (const e of provider.sendMessage(id, text, opts)) ev.push(e); return ev; };
  const kinds = (ev) => ev.map((e) => e.kind).join(',');
  const terminals = (ev) => ev.filter((e) => e.kind === 'done' || e.kind === 'error').length;

  for (const f of flavors) {
    const tag = `[${f.name}]`;
    const work = join(dir, `work-${f.name}`);
    await mkdir(work);

    // 1) 純文字:事件順序與唯一終結事件
    let srv = await fakeServer(() => ({ sse: f.textTurn('Hello') }));
    let p = f.make(srv.url, { apiKey: 'k1' });
    let id = await p.startSession({ workdir: work, petId: 'pet1', permission: 'readonly', persona: '傲嬌' });
    let ev = await collect(p, id, 'hi', { petId: 'pet1', permission: 'readonly', persona: '傲嬌' });
    assert.equal(kinds(ev), 'session,thinking,text,text,done', `${tag} 事件順序:${kinds(ev)}`);
    assert.equal(ev.filter((e) => e.kind === 'text').map((e) => e.text).join(''), 'Hello');
    assert.equal(terminals(ev), 1);
    assert.match(String(f.lastSystem(srv.requests[0].body)), /傲嬌/, `${tag} persona 要進 system prompt`);
    assert.ok(srv.requests[0].body.tools?.length >= 3, `${tag} 寵物工具要送出`);
    if (f.name === 'claude') { assert.equal(srv.requests[0].headers['x-api-key'], 'k1'); assert.ok(srv.requests[0].headers['anthropic-version']); assert.equal(srv.requests[0].url, '/v1/messages'); }
    else { assert.equal(srv.requests[0].headers.authorization, 'Bearer k1'); assert.equal(srv.requests[0].url, '/chat/completions'); }

    // 2) 寵物工具呼叫:readonly 也放行;結果回灌後繼續
    srv = await fakeServer((body) => ({ sse: f.isToolResult(body) ? f.textTurn('好的啦') : f.toolTurn('call_1', 'pet_speak', '{"text":"嗨"}') }));
    p = f.make(srv.url, { apiKey: 'k1' });
    id = await p.startSession({ workdir: work, petId: 'pet1' });
    ev = await collect(p, id, 'say hi', { petId: 'pet1', permission: 'readonly' });
    assert.equal(kinds(ev), 'session,thinking,tool,text,text,done', `${tag} 工具流程:${kinds(ev)}`);
    assert.deepEqual(hubCalls.at(-1), ['pet_speak', { text: '嗨' }]);
    assert.equal(srv.requests.length, 2);

    // 3) ask:write_file 需審批(允許 → 寫檔;拒絕 → 不寫、拒絕理由回給模型)
    for (const allow of [true, false]) {
      const target = `out-${allow}.txt`;
      srv = await fakeServer((body) => ({ sse: f.isToolResult(body) ? f.textTurn('ok') : f.toolTurn('call_w', 'write_file', JSON.stringify({ path: target, content: 'x' })) }));
      p = f.make(srv.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
      id = await p.startSession({ workdir: work, petId: 'pet1' });
      const events = [];
      const run = (async () => { for await (const e of p.sendMessage(id, 'write', { petId: 'pet1', permission: 'ask' })) {
        events.push(e);
        if (e.kind === 'approval') { assert.ok(!existsSync(join(work, target)), `${tag} 審批前不可寫檔`); await p.respondApproval(id, e.requestId, allow, allow ? undefined : '不要'); }
      } })();
      await run;
      assert.equal(terminals(events), 1);
      assert.ok(events.some((e) => e.kind === 'approval'), `${tag} 要發 approval`);
      assert.equal(existsSync(join(work, target)), allow, `${tag} allow=${allow} 寫檔結果`);
      if (!allow) assert.match(JSON.stringify(srv.requests[1].body), /不要/, `${tag} 拒絕理由要回給模型`);
    }
    // ask 以外(plan/readonly)不給 write_file;路徑逃逸被擋
    srv = await fakeServer(() => ({ sse: f.textTurn('ok') }));
    p = f.make(srv.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
    id = await p.startSession({ workdir: work });
    await collect(p, id, 'x', { permission: 'plan' });
    const names = (srv.requests[0].body.tools ?? []).map((x) => x.name ?? x.function?.name);
    assert.ok(names.includes('read_file') && !names.includes('write_file'), `${tag} plan 只有 read_file:${names}`);
    srv = await fakeServer((body) => ({ sse: f.isToolResult(body) ? f.textTurn('ok') : f.toolTurn('c', 'write_file', JSON.stringify({ path: '../escape.txt', content: 'x' })) }));
    p = f.make(srv.url, { apiKey: 'k1', isWorkspaceToolAccessEnabled: true });
    id = await p.startSession({ workdir: work });
    ev = await collect(p, id, 'x', { permission: 'auto' });
    assert.ok(!existsSync(join(dir, 'escape.txt')), `${tag} auto 也不可寫到工作目錄外`);
    assert.equal(terminals(ev), 1);

    // 4) 取消:done ok:false,且歷史不留半截 tool 呼叫
    srv = await fakeServer(() => ({ sse: [...f.textTurn('slow slow slow')], delayMs: 150 }));
    p = f.make(srv.url, { apiKey: 'k1' });
    id = await p.startSession({ workdir: work });
    const pending = collect(p, id, 'go', {});
    await new Promise((ok) => setTimeout(ok, 120));
    await p.cancel(id);
    ev = await pending;
    assert.deepEqual(ev.at(-1), { kind: 'done', ok: false }, `${tag} 取消 → done ok:false`);

    // 串流在終止事件前中斷，下一輪必須回到前一次成功的對話。
    srv = await fakeServer((body, n) => ({
      sse: n === 2 ? f.textTurn('未完成').slice(0, -1) : f.textTurn('收到'),
    }));
    p = f.make(srv.url, {});
    id = await p.startSession({ workdir: work });
    await collect(p, id, '保留此輪', {});
    ev = await collect(p, id, '撤回此輪', {});
    assert.equal(ev.at(-1).kind, 'error');
    assert.equal(terminals(ev), 1);
    await collect(p, id, '重試', {});
    const retried = JSON.stringify(srv.requests[2].body);
    assert.match(retried, /保留此輪/);
    assert.doesNotMatch(retried, /撤回此輪|未完成/);

    // 5) 缺 key(預設官方端點)→ error 事件指名 env,且不打網路;自訂端點不需 key
    p = f.make(f.name === 'openai' ? out.openaiApiProvider.OPENAI_DEFAULT_BASE_URL : out.claudeApiProvider.ANTHROPIC_DEFAULT_BASE_URL, {});
    id = await p.startSession({ workdir: work });
    ev = await collect(p, id, 'x', {});
    assert.equal(kinds(ev), 'error', `${tag} 缺 key:${kinds(ev)}`);
    assert.match(ev[0].message, f.name === 'openai' ? /OPENAI_API_KEY/ : /ANTHROPIC_API_KEY/);

    // 6) HTTP 401 → error(含伺服器訊息),唯一終結事件
    srv = await fakeServer(() => ({ status: 401 }));
    p = f.make(srv.url, { apiKey: 'bad' });
    id = await p.startSession({ workdir: work });
    ev = await collect(p, id, 'x', {});
    assert.equal(terminals(ev), 1);
    assert.equal(ev.at(-1).kind, 'error');

    // 7) resume 不存在的 id → 丟例外(bridge 會清 id 重開)
    await assert.rejects(p.startSession({ workdir: work, resumeId: 'nope' }));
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
