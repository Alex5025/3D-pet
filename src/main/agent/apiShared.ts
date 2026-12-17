import { randomUUID } from 'node:crypto';
import { closeSync, constants, existsSync, fstatSync, ftruncateSync, openSync, readSync, realpathSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { t } from '../../shared/i18n';
import type { ChatImage } from '../../shared/chat';
import type { AgentEvent, AgentKind, AgentModelInfo, AgentPermission, AgentProvider, TurnOptions } from './types';
import { refFilesPrompt } from './types';
import type { PetToolsHub } from './petToolsHub';

/**
 * apiShared.ts:openaiApiProvider.ts / claudeApiProvider.ts 共用的「HTTP API 後端」骨架。
 * 兩家只需提供一個 ApiWire<M>(請求/串流解析/訊息格式轉換),其餘——session、turn 迴圈、
 * 工具執行、審批等待、取消、逾時、歷史回滾、事件發送——都在 createApiProvider 一處維護,
 * 因此兩個 provider 對 bridge 的行為(事件順序、終結事件、approval 契約)必然一致。
 *
 * 對照 CLI provider:
 *  - 事件契約同 types.ts:session → thinking → (text|tool|approval)* → 恰好一個 done/error。
 *  - 工具審批同 claudeProvider 的 permission=ask:發 {kind:'approval'} 後掛起,等 respondApproval。
 *  - 寵物工具永遠放行(同 claude readonly 仍放行 mcp__pettools__*,不打擾使用者)。
 *  - 這裡沒有 CLI 沙盒:檔案工具預設關,開了也只在 workdir 內(見 confine)。
 */

/* ───────────── 共用設定(各 provider 另有自己的 key/baseUrl/model env)───────────── */

export interface ApiCommonConfig {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  idleTimeoutMilliseconds: number;        // 串流閒置逾時(沒收到任何位元組)
  maxTokens?: number;
  maxToolRounds: number;        // 單 turn 內「模型→工具→模型」上限
  maxHistoryMessages: number;
  isWorkspaceToolAccessEnabled: boolean;      // read_file / write_file(預設關)
  isPetToolAccessEnabled: boolean;            // 關掉 = 不送 tools 參數(模型不支援 function calling 時用)
}

/** 共用調校 env(皆選填;key/baseUrl/model 由各 provider 用自己的 env 名稱讀)。 */
export function loadCommonTunables(env: NodeJS.ProcessEnv = process.env): Omit<ApiCommonConfig, 'baseUrl' | 'apiKey' | 'model'> {
  const num = (v: string | undefined): number | undefined => (v && Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
  return {
    idleTimeoutMilliseconds: num(env['VRM_PET_API_TIMEOUT_MILLISECONDS']) ?? num(env['VRM_PET_API_TIMEOUT_MS']) ?? 60_000,
    maxTokens: num(env['VRM_PET_API_MAX_TOKENS']),
    maxToolRounds: num(env['VRM_PET_API_MAX_TOOL_ROUNDS']) ?? 12,
    maxHistoryMessages: num(env['VRM_PET_API_MAX_HISTORY']) ?? 60,
    isWorkspaceToolAccessEnabled: false,
    isPetToolAccessEnabled: false,
  };
}

/* ───────────── HTTP / SSE ───────────── */

export class HttpError extends Error {
  constructor(readonly status: number) { super('API_HTTP'); }
}
export class ApiStreamError extends Error {}

export async function createHttpError(response: Response): Promise<HttpError> {
  await response.body?.cancel().catch(() => undefined);
  return new HttpError(response.status);
}

export function validateEndpoint(value: string): string {
  try {
    const url = new URL(value);
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!url.username && !url.password && !url.search && !url.hash &&
        (url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback))) return url.href;
  } catch { /* 不轉傳含原始網址的解析錯誤 */ }
  throw new Error('API_ENDPOINT');
}

/** 通用 SSE 解析:每個事件區塊 → {event?, data}。`onChunk` 每收到位元組就呼叫(重置閒置計時)。 */
export async function* readSse(body: ReadableStream<Uint8Array>, onChunk: () => void): AsyncGenerator<{ event?: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      onChunk();
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      for (let i = buffer.indexOf('\n\n'); i >= 0; i = buffer.indexOf('\n\n')) {
        const block = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        const lines = block.split('\n');
        const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
        const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
        if (data) yield { event, data };
      }
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

/* ───────────── 工具:中立定義 + 寵物工具(經 hub socket)+ 檔案工具 ───────────── */

export interface ToolDef { name: string; description: string; parameters: Record<string, unknown> }
export interface ToolCallReq { id: string; name: string; args: Record<string, unknown>; argsError?: string }
export interface ToolResult { call: ToolCallReq; text: string; image?: ChatImage; isError?: boolean }

interface HubReply { ok: boolean; result?: string; error?: string; image?: ChatImage; motions?: string[]; expressions?: string[]; screenCapture?: boolean }

/** 協定同 petToolsServer.mjs(一行 JSON 去、一行 JSON 回),hub 不必改。 */
function askHub(hub: { socketPath: string; token: string }, petId: string, tool: string, args: Record<string, unknown>): Promise<HubReply | null> {
  // TODO(iOS/跨平台):unix socket 在 iOS 不存在 → hub 改暴露 in-process 的 call(petId, tool, args),此函式換成直接呼叫。
  return new Promise((done) => {
    const socket = connect(hub.socketPath);
    socket.setEncoding('utf8');
    const timer = setTimeout(() => { socket.destroy(); done(null); }, tool === 'pet_capture_screen' ? 30_000 : 10_000);
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += String(chunk);
      const nl = buffer.indexOf('\n');
      if (nl < 0) return;
      clearTimeout(timer);
      socket.end();
      try { done(JSON.parse(buffer.slice(0, nl)) as HubReply); } catch { done(null); }
    });
    socket.on('error', () => { clearTimeout(timer); done(null); });
    socket.on('close', () => { clearTimeout(timer); done(null); });
    socket.write(JSON.stringify({ token: hub.token, petId, tool, args }) + '\n');
  });
}

// TODO: 這三段描述與 petToolsServer.mjs 的 TOOLS 重複 → 抽成 buildPetTools.ts,MCP 腳本與本檔共用,避免雙份漂移。
function buildPetTools(manifest: HubReply): ToolDef[] {
  const motions = manifest.motions ?? [];
  const expressions = manifest.expressions ?? ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'neutral'];
  const defs: ToolDef[] = [
    { name: 'pet_play_motion', description: '讓桌寵播放一個全身動作(VRMA)。配合對話情境使用,例如打招呼、完成任務時。',
      parameters: { type: 'object', properties: { name: { type: 'string', enum: motions, description: '動作檔名' } }, required: ['name'] } },
    { name: 'pet_show_expression', description: '切換桌寵的臉部表情。',
      parameters: { type: 'object', properties: { name: { type: 'string', enum: expressions, description: '表情名' } }, required: ['name'] } },
    { name: 'pet_speak', description: '把一句話直接顯示在桌寵的對話泡泡上(80 字內)。',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  ];
  if (manifest.screenCapture) {
    defs.push({ name: 'pet_capture_screen', description: '查看使用者目前游標所在螢幕(單次擷取)。',
      parameters: { type: 'object', properties: {}, additionalProperties: false } });
  }
  return defs;
}

// TODO(decision): API 模式最大的安全決定。目前只給 read_file / write_file,限制在 workdir(+ 使用者指定 refFiles 唯讀)。
// run_command 刻意不實作——要做必須先有沙盒(sandbox-exec / 容器),否則 auto 等於讓遠端模型在使用者機器任意執行。
function buildWorkspaceTools(canWrite: boolean): ToolDef[] {
  return [
    { name: 'read_file', description: '讀取工作目錄內的文字檔(最多 200 KB)。',
      parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
    ...(canWrite ? [{ name: 'write_file', description: '寫入(覆蓋)工作目錄內的文字檔。',
      parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } }] : []),
  ];
}

/** 解 symlink 後再比對,路徑必須落在某個 root 之內。 */
function confine(roots: string[], requested: string, shouldRequireExistingFile: boolean): string {
  const abs = resolve(roots[0]!, requested);
  const real = existsSync(abs) ? realpathSync(abs) : join(realpathSync(dirname(abs)), basename(abs));
  if (shouldRequireExistingFile && !existsSync(real)) throw new Error('檔案不存在');
  if (!roots.some((r) => real === r || real.startsWith(r + sep))) throw new Error('路徑超出工作目錄');
  return real;
}

/** 'allow' 直接執行;'ask' 先審批(所有 write_file);'deny' = 本權限不該有這工具。 */
function resolveToolPolicy(name: string, permission: AgentPermission, isWorkspaceToolAccessEnabled: boolean): 'allow' | 'ask' | 'deny' {
  if (name.startsWith('pet_')) return 'allow';
  if (!isWorkspaceToolAccessEnabled) return 'deny';
  if (name === 'read_file') return permission === 'readonly' ? 'deny' : 'allow';
  if (name === 'write_file') return permission === 'ask' || permission === 'auto' ? 'ask' : 'deny';
  return 'deny';
}

async function runTool(call: ToolCallReq, workdir: string, petId: string | undefined, hub: { socketPath: string; token: string } | null, refFiles: string[] | undefined): Promise<ToolResult> {
  const fail = (text: string): ToolResult => ({ call, text, isError: true });
  try {
    if (call.name.startsWith('pet_')) {
      if (!hub || !petId) return fail(t('agent.toolDisabled', { name: call.name }));
      const reply = await askHub(hub, petId, call.name, call.args);
      if (!reply?.ok) return fail(`失敗:${reply?.error ?? '無法連上桌寵'}`);
      return { call, text: String(reply.result ?? 'ok'), image: reply.image };   // 螢幕預覽事件由 hub 的 captureScreen 自己發(chat.ts:223)
    }
    const root = realpathSync(workdir);
    if (call.name === 'read_file') {
      const extra = (refFiles ?? []).filter((p) => existsSync(p)).map((p) => realpathSync(p)); // 使用者明確指定的參考檔:唯讀可讀
      const path = confine([root, ...extra], String(call.args['path'] ?? ''), true);
      const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.nlink !== 1) return fail('僅能讀取未連結的一般檔案');
        const buffer = Buffer.alloc(200_000);
        return { call, text: buffer.toString('utf8', 0, readSync(fd, buffer)) };
      } finally {
        closeSync(fd);
      }
    }
    if (call.name === 'write_file') {
      const file = confine([root], String(call.args['path'] ?? ''), false);
      const fd = openSync(file, constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.nlink !== 1) return fail('僅能寫入未連結的一般檔案');
        ftruncateSync(fd);
        writeFileSync(fd, String(call.args['content'] ?? ''), 'utf8');
      } finally {
        closeSync(fd);
      }
      // TODO(decision): 寫入前備份(git stash / .bak)?拒絕 .git/、.env、node_modules?目前只擋工作目錄外。
      return { call, text: 'ok' };
    }
    return fail(t('agent.toolDisabled', { name: call.name }));
  } catch {
    return fail('API_TOOL_FAILED');
  }
}

/* ───────────── 審批等待 ───────────── */

export interface ApprovalReply { allow: boolean; feedback?: string }
export class ApprovalGate {
  private pending = new Map<string, (r: ApprovalReply) => void>();
  open(requestId: string): Promise<ApprovalReply> { return new Promise((res) => this.pending.set(requestId, res)); }
  respond(requestId: string, isAllowed: boolean, feedback?: string): void {
    const res = this.pending.get(requestId);
    if (!res) return;
    this.pending.delete(requestId);
    res({ allow: isAllowed, feedback });
  }
  cancelAll(): void { for (const res of this.pending.values()) res({ allow: false }); this.pending.clear(); }
}

/* ───────────── 持久化掛鉤(歷史由我們保管;CLI 的 session 檔在磁碟,這裡沒有)───────────── */

export interface SessionStore<M> {
  load(sessionId: string): Promise<M[] | null>;
  save(sessionId: string, history: M[]): Promise<void>;
}
// TODO(decision): 預設只放記憶體 → app 重啟後 resume 失敗,bridge 清 sessionId 開新對話(設計 §8,對使用者=失憶)。
//   建議實作:chatStorage 同一個 SQLite 新表 api_sessions(id, kind, json);存檔前把 base64 圖片換成「[image]」占位。
export function createMemoryStore<M>(): SessionStore<M> { return { load: async () => null, save: async () => undefined }; }

/* ───────────── 協定轉接介面:每家 API 一份 ───────────── */

export interface WireRequest<M> {
  model: string;
  system: string;
  history: M[];
  tools: ToolDef[];
  effort?: string;
  maxTokens?: number;
}
export type StreamPiece<M> =
  | { type: 'text'; text: string }
  | { type: 'thinking' }
  | { type: 'end'; assistant: M; calls: ToolCallReq[]; isTruncated?: boolean };

export interface ApiWire<M> {
  /** 缺什麼設定就回 env 名稱(顯示給使用者);齊全回 null。 */
  missingConfig(model: string | undefined): string | null;
  stream(req: WireRequest<M>, signal: AbortSignal, touch: () => void): AsyncGenerator<StreamPiece<M>>;
  userMessage(text: string, images: ChatImage[]): M;
  assistantText(text: string): M;
  /** 工具結果 → 要追加進歷史的訊息(OpenAI:多個 tool 訊息 + 截圖補 user 訊息;Anthropic:單一 user 訊息含 tool_result 區塊)。 */
  toolResults(results: ToolResult[]): M[];
  /** 截斷歷史時可當作新起點的訊息(不可從 tool 結果中間切開)。 */
  isCutPoint(message: M): boolean;
  listModels(): Promise<AgentModelInfo[]>;
}

/* ───────────── provider 骨架 ───────────── */

interface Session<M> {
  id: string; workdir: string; persona?: string; permission: AgentPermission; petId?: string;
  history: M[]; abort: AbortController | null; isCancelled: boolean; approvals: ApprovalGate;
}
class RolledBack extends Error {}

export interface ApiProviderOptions<M> {
  kind: AgentKind;
  wire: ApiWire<M>;
  config: ApiCommonConfig;
  hub?: PetToolsHub | null;
  store?: SessionStore<M>;
}

export function createApiProvider<M>(options: ApiProviderOptions<M>): AgentProvider {
  const { kind, wire, config } = options;
  const hub = options.hub ?? null;
  const store = options.store ?? createMemoryStore<M>();
  const sessions = new Map<string, Session<M>>();
  let approvalSeq = 0;

  function trimHistory(history: M[]): M[] {
    if (history.length <= config.maxHistoryMessages) return history;
    let start = history.length - config.maxHistoryMessages;
    while (start < history.length && !wire.isCutPoint(history[start]!)) start++;
    return start === history.length ? history : history.slice(start);   // TODO: 改用 token 估算,或讓模型自己摘要壓縮
  }

  function composeSystem(session: Session<M>, opts: TurnOptions | undefined, permission: AgentPermission, hasScreen: boolean, hasPetTools: boolean, hasWorkspaceTools: boolean): string {
    const parts: string[] = [];
    const persona = (opts ? opts.persona : session.persona)?.trim();   // 同 claude:以本 turn 傳入為準(undefined = 已清空)
    parts.push(persona ? `${t('prompt.petPreamble')}${t('prompt.personaIntro')}\n${persona}` : t('prompt.petPreamble'));
    if (permission === 'plan') parts.push(t('prompt.planMode'));
    if (hasPetTools) parts.push(t('prompt.performanceRules'));
    if (hasScreen) parts.push(t('prompt.screenVision'));
    if (hasWorkspaceTools) parts.push(t('prompt.apiWorkspaceTools', { dir: session.workdir }));
    return parts.join('\n\n');
  }

  return {
    kind,

    async startSession(opts) {
      const id = opts.resumeId ?? `${kind}-${randomUUID()}`;
      const existing = sessions.get(id);
      if (existing && (existing.petId !== opts.petId || existing.workdir !== opts.workdir || existing.abort)) {
        throw new Error(t('agent.errApiResume'));
      }
      if (!existing) {
        let history: M[] = [];
        if (opts.resumeId) {
          const saved = await store.load(JSON.stringify([kind, opts.petId, opts.workdir, id]));
          if (!saved) throw new Error(t('agent.errApiResume'));   // bridge:清 id、開新 session
          history = saved;
        }
        sessions.set(id, { id, workdir: opts.workdir, persona: opts.persona, permission: opts.permission ?? 'readonly',
          petId: opts.petId, history, abort: null, isCancelled: false, approvals: new ApprovalGate() });
      }
      return id;   // handle 即真 id(同 codex):會被 bridge 存進 profile.agent.sessionId
    },

    async *sendMessage(sessionId, text, opts): AsyncIterable<AgentEvent> {
      const session = sessions.get(sessionId);
      if (!session || session.abort || (opts?.petId !== undefined && session.petId !== opts.petId)) { yield { kind: 'error', message: t('agent.sessionEnded') }; return; }
      const model = opts?.model || config.model;
      const missing = wire.missingConfig(model);
      if (missing) { yield { kind: 'error', message: t('agent.errApiConfig', { name: missing }) }; return; }   // 不打網路、不動歷史

      const permission = opts?.permission ?? session.permission;
      session.permission = permission;
      session.isCancelled = false;
      const ac = (session.abort = new AbortController());
      let idle: ReturnType<typeof setTimeout> | undefined;
      let hasTimedOut = false;
      const touch = (): void => { clearTimeout(idle); idle = setTimeout(() => { hasTimedOut = true; ac.abort(); }, config.idleTimeoutMilliseconds); };

      const petId = session.petId;
      const grant = config.isPetToolAccessEnabled && hub && petId
        ? { socketPath: hub.socketPath, token: hub.issueToken(petId) } : null;
      if (grant) ac.signal.addEventListener('abort', () => hub?.revokeToken(grant.token), { once: true });
      let partial = '';
      const user = wire.userMessage((text || t('prompt.readImages')) + (refFilesPrompt(opts?.refFiles) ?? ''), opts?.images ?? []);
      try {
        yield { kind: 'session', sessionId };
        yield { kind: 'thinking' };
        ac.signal.throwIfAborted();
        const manifest = grant && petId ? await askHub(grant, petId, '__manifest', {}) : null;
        const hasWorkspaceTools = config.isWorkspaceToolAccessEnabled && permission !== 'readonly';
        const tools = [...(manifest?.ok ? buildPetTools(manifest) : []), ...(hasWorkspaceTools ? buildWorkspaceTools(permission !== 'plan') : [])];
        const system = composeSystem(session, opts, permission, !!manifest?.screenCapture, !!manifest?.ok, hasWorkspaceTools);
        const history = trimHistory([...session.history, user]);
        // 截圖僅供緊接的一次請求。工作階段歷史與儲存層僅保留工具的文字回覆。
        let nextRequest: M[] | undefined;
        for (let round = 0; ; round++) {
          if (round >= config.maxToolRounds) throw new RolledBack();
          ac.signal.throwIfAborted();
          if (nextRequest && !config.isPetToolAccessEnabled) throw new Error('TOOL_REVOKED');
          const requestHistory = nextRequest ?? history;
          nextRequest = undefined;
          touch();
          let end: Extract<StreamPiece<M>, { type: 'end' }> | null = null;
          let hasSentThinking = false;
          for await (const piece of wire.stream({ model: model!, system, history: requestHistory, tools, effort: opts?.effort, maxTokens: config.maxTokens }, ac.signal, touch)) {
            if (piece.type === 'text') { partial += piece.text; yield { kind: 'text', text: piece.text }; }
            else if (piece.type === 'thinking') { if (!hasSentThinking) { hasSentThinking = true; yield { kind: 'thinking' }; } }   // 只為重置 bridge 看門狗
            else end = piece;
          }
          clearTimeout(idle);
          ac.signal.throwIfAborted();
          if (!end) throw new ApiStreamError('stream ended before the final message');
          history.push(end.assistant);
          if (end.isTruncated) yield { kind: 'text', text: `\n${t('agent.apiTruncated')}` };
          if (!end.calls.length) break;                                  // 沒有工具呼叫 = 答完

          const results: ToolResult[] = [];
          for (const call of end.calls) {
            yield { kind: 'tool', name: call.name };
            if (call.argsError) { results.push({ call, text: call.argsError, isError: true }); continue; }
            ac.signal.throwIfAborted();
            const policy = tools.some((tool) => tool.name === call.name) ? resolveToolPolicy(call.name, permission, hasWorkspaceTools) : 'deny';
            if (policy === 'deny') { results.push({ call, text: t('agent.toolDisabled', { name: call.name }), isError: true }); continue; }
            if (policy === 'ask') {
              const requestId = `${kind}-appr-${++approvalSeq}`;
              const reply = session.approvals.open(requestId);                 // 先登記再發事件:UI 秒按也不會漏
              yield { kind: 'approval', requestId, description: t('agent.approvalWriteFile', { path: String(call.args['path'] ?? ''), bytes: String(call.args['content'] ?? '').length }) };
              const { allow: isAllowedToWrite, feedback } = await reply;                   // bridge 此時 awaitingApproval=true,看門狗暫停
              if (session.isCancelled) throw new DOMException('cancelled', 'AbortError');
              if (!isAllowedToWrite) { results.push({ call, text: feedback || t('agent.denied'), isError: true }); continue; }
            }
            ac.signal.throwIfAborted();
            const isAllowed = call.name.startsWith('pet_') ? config.isPetToolAccessEnabled : config.isWorkspaceToolAccessEnabled;
            if (!isAllowed) { results.push({ call, text: t('agent.denied'), isError: true }); continue; }
            const result = await runTool(call, session.workdir, petId, grant, opts?.refFiles);
            ac.signal.throwIfAborted();
            if (result.image && !config.isPetToolAccessEnabled) throw new Error('TOOL_REVOKED');
            results.push(result);
          }
          if (results.some(result => result.image)) {
            nextRequest = [...history, ...wire.toolResults(results)];
            for (const result of results) delete result.image;
          }
          history.push(...wire.toolResults(results));
        }
        clearTimeout(idle);
        ac.signal.throwIfAborted();
        await store.save(JSON.stringify([kind, session.petId, session.workdir, sessionId]), history);
        session.history = history;
        yield { kind: 'done', ok: true };
      } catch (error) {
        clearTimeout(idle);
        if (error instanceof RolledBack) { yield { kind: 'error', message: t('agent.errApiToolRounds', { n: config.maxToolRounds }) }; return; }   // 錯誤事件已發
        if (session.isCancelled && !hasTimedOut) {            // 使用者取消:不是錯誤;保留已說出的部分
          if (partial) session.history.push(user, wire.assistantText(partial));
          yield { kind: 'done', ok: false };
        } else if (hasTimedOut) yield { kind: 'error', message: t('agent.errApiTimeout', { s: Math.round(config.idleTimeoutMilliseconds / 1000) }) };
        else if (error instanceof HttpError) yield { kind: 'error', message: t('agent.errApiHttp', { status: error.status, detail: 'API_HTTP' }) };
        else yield { kind: 'error', message: t('agent.errApiNetwork', { error: error instanceof ApiStreamError ? 'API_STREAM' : error instanceof Error && error.message === 'API_ENDPOINT' ? 'API_ENDPOINT' : 'API_NETWORK' }) };
      } finally {
        clearTimeout(idle);
        ac.abort();
        session.abort = null;
        session.approvals.cancelAll();
      }
    },

    async cancel(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) return;
      session.isCancelled = true;
      session.abort?.abort();
      session.approvals.cancelAll();   // 解開正在等審批的 generator
    },

    async respondApproval(sessionId, requestId, allow, feedback) {
      sessions.get(sessionId)?.approvals.respond(requestId, allow, feedback);
    },

    async closeSession(sessionId) {
      await this.cancel(sessionId);
      sessions.delete(sessionId);   // 只釋放記憶體;store 內歷史保留,resume 照常
    },
    async dispose() { for (const id of [...sessions.keys()]) await this.closeSession(id); },
    shutdownSync() { for (const session of sessions.values()) { session.isCancelled = true; session.abort?.abort(); session.approvals.cancelAll(); } sessions.clear(); },
    listModels: () => wire.listModels(),
  };
}
