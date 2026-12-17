import { cliEnvironment, resolveCli } from '../cliEnvironment';
import { agentTempDirectory } from '../runtimeStorage';
import { spawn, type ChildProcess } from 'node:child_process';
import { t } from '../../shared/i18n';
import { randomUUID } from 'node:crypto';
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { helperScriptPath, localSocketPath } from '../platform';
import type { AgentEvent, AgentProvider } from './types';
import { refFilesPrompt } from './types';
import type { PetToolsHub } from './petToolsHub';

/**
 * ClaudeProvider:每 turn spawn `claude -p`(stream-json),吃本機 Claude Code CLI 的訂閱登入。
 * 事件形狀依 v0 煙霧測試樣本(scratchpad/agent-smoke/claude-p-*.jsonl)。
 * - session id 由首 turn 的 system/init 事件產生(claude 沒有「先開 session」的概念),
 *   startSession 只回傳 resumeId 或空字串;真 id 靠 sendMessage 的 session 事件回存。
 * - cancel = SIGTERM → 1s → SIGKILL;殺行程不丟 session(v0 實證,--resume 照常)。
 * - prompt 走 stdin(v0 實證可行;避免 argv 逃逸,也解掉 claude 等 stdin 3 秒的坑)。
 */

/** 簡單的 push→async iterate 佇列(readline 推、generator 拉)。 */
class EventQueue {
  private buffer: AgentEvent[] = [];
  private wake: (() => void) | null = null;
  private ended = false;

  push(event: AgentEvent): void {
    this.buffer.push(event);
    this.wake?.();
  }

  end(): void {
    this.ended = true;
    this.wake?.();
  }

  async *drain(): AsyncIterable<AgentEvent> {
    for (;;) {
      while (this.buffer.length) yield this.buffer.shift()!;
      if (this.ended) return;
      await new Promise<void>((resolve) => (this.wake = resolve));
      this.wake = null;
    }
  }
}


function killGracefully(child: ChildProcess): void {
  child.kill('SIGTERM');
  const hardKill = setTimeout(() => {
    if (!child.killed || child.exitCode === null) child.kill('SIGKILL');
  }, 1000);
  child.once('exit', () => clearTimeout(hardKill));
}

// 只清理本程式產生、且擁有行程已不存在的設定。PID 已重用時保留檔案。
function removeOrphanedConfigs(root: string): void {
  try {
    for (const dir of readdirSync(root, { withFileTypes: true })) {
      if (!dir.isDirectory() || !/^perm-[a-zA-Z0-9]{6}$/.test(dir.name)) continue;
      const path = join(root, dir.name);
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const match = /^mcp-(\d+)-[0-9a-f-]{36}\.json$/.exec(entry.name);
        if (!entry.isFile() || !match) continue;
        try { process.kill(Number(match[1]), 0); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ESRCH') rmSync(join(path, entry.name), { force: true });
        }
      }
    }
  } catch { console.warn('[claude] CONFIG_CLEANUP'); }
}

export function createClaudeProvider(hub: PetToolsHub | null = null): AgentProvider {
  /** handle → workdir(spawn 每 turn 都要 cwd;handle 是 resume 的真 id 或新 session 的暫時代號)。 */
  const sessions = new Map<string, { workdir: string; petId?: string }>();
  /** 進行中 turn 的子行程,鍵 = handle;init 拿到真 id 後補別名(cancel 用哪個 id 都找得到)。 */
  const running = new Map<string, ChildProcess>();
  /** 使用者主動取消的行程:SIGTERM 後 claude 會優雅吐 result is_error(v0 未觀察到、e2e 實證),要轉成 done ok:false 而非紅字錯誤。 */
  const cancelRequested = new WeakSet<ChildProcess>();
  /** child → 該 turn 的事件佇列:cancel 的強制終結保險用(close 事件可能被孤兒 MCP 子行程佔住 stdio 而永不觸發)。 */
  const queueByChild = new WeakMap<ChildProcess, EventQueue>();
  let pendingSeq = 0;

  /* ── 權限審批基建(ask 與 auto 啟用;契約依 v2.0 煙霧測試)──
   * claude 的 --permission-prompt-tool 把權限詢問導向我們的 MCP 腳本(permPromptServer.mjs),
   * 腳本經本機 socket 回連這裡 → 轉成 approval 事件 → 使用者在泡泡按 允許/拒絕 → 回寫 socket。 */
  const permToken = randomUUID();
  const permDir = agentTempDirectory('perm-', true);
  removeOrphanedConfigs(dirname(permDir));
  const permSocketPath = localSocketPath(`perm-${permToken}`, permDir);
  let permServer: Server | null = null;
  /** turnKey → 該 turn 的事件佇列(審批事件路由)。 */
  const approvalQueues = new Map<string, EventQueue>();
  /** requestId → 等待回覆的 socket。 */
  const pendingPerm = new Map<string, { socket: Socket; queue: EventQueue }>();
  let permSeq = 0;
  let pastedImageSeq = 0;

  function ensurePermServer(): void {
    if (permServer) return;
    permServer = createServer((socket) => {
      let buffer = '';
      socket.setEncoding('utf8');
      socket.setTimeout(600_000, () => socket.destroy());
      socket.on('error', () => undefined); // 客戶端斷線等錯誤不可炸 main
      socket.on('data', (chunk) => {
        buffer += String(chunk);
        if (Buffer.byteLength(buffer) > 256_000) { socket.destroy(); return; }
        const newline = buffer.indexOf('\n');
        if (newline < 0) return;
        socket.pause();
        handleLine(buffer.slice(0, newline));
      });
      function handleLine(line: string): void {
        if (socket.destroyed) return; // 前一行已 destroy,殘餘行不再處理
        let payload: Record<string, unknown>;
        try { payload = JSON.parse(line) as Record<string, unknown>; } catch { socket.destroy(); return; }
        if (!payload || payload['token'] !== permToken || !approvalQueues.has(String(payload['turnKey']))) { socket.destroy(); return; }
        // 寵物工具(我們自己的 MCP)的權限詢問直接放行,不打擾使用者
        if (String(payload['toolName'] ?? '').startsWith('mcp__pettools__')) {
          socket.write(JSON.stringify({ behavior: 'allow', updatedInput: (payload['input'] ?? {}) }) + '\n');
          return;
        }
        const queue = approvalQueues.get(String(payload['turnKey']));
        if (!queue) {
          socket.write(JSON.stringify({ behavior: 'deny', message: t('agent.sessionEnded') }) + '\n');
          return;
        }
        const requestId = `perm-${++permSeq}`;
        pendingPerm.set(requestId, { socket, queue });
        socket.once('close', () => pendingPerm.delete(requestId));
        const input = (payload['input'] ?? {}) as Record<string, unknown>;
        const description = [
          typeof input['description'] === 'string' ? input['description'] : t('agent.approvalUseTool', { name: String(payload['toolName']) }),
          typeof input['command'] === 'string' ? `$ ${input['command']}` : '',
          typeof input['file_path'] === 'string' ? t('agent.approvalFile', { path: String(input['file_path']) }) : ''
        ].filter(Boolean).join('\n');
        queue.push({ kind: 'approval', requestId, description });
      }
    });
    permServer.maxConnections = 64;
    permServer.on('error', () => console.warn('[claude] PERM_SOCKET_FAILED'));
    permServer.listen(permSocketPath);
  }

  /** 每 turn 一份 mcp-config:審批 server(ask 模式)+ 寵物工具 server(hub 存在時)。 */
  function writeMcpConfig(turnKey: string | null, petId: string | undefined, token?: string): string | null {
    const servers: Record<string, unknown> = {};
    if (turnKey) {
      servers['vrmpet'] = {
        command: resolveCli('node'),
        args: [helperScriptPath('permPromptServer.mjs')],
        env: { VRM_PET_PERM_SOCKET: permSocketPath, VRM_PET_PERM_TOKEN: permToken, VRM_PET_TURN_KEY: turnKey }
      };
    }
    if (hub && petId) {
      servers['pettools'] = {
        command: resolveCli('node'),
        args: [hub.scriptPath],
        env: { VRM_PET_TOOLS_SOCKET: hub.socketPath, VRM_PET_TOOLS_TOKEN: token, VRM_PET_PET_ID: petId }
      };
    }
    if (!Object.keys(servers).length) return null;
    const json = JSON.stringify({ mcpServers: servers });
    const path = join(permDir, 'mcp-' + process.pid + '-' + randomUUID() + '.json');
    writeFileSync(path, json, { flag: 'wx', mode: 0o600 });
    return path;
  }

  return {
    kind: 'claude',
    async startSession(opts) {
      // claude 沒有「先開 session」的動作,真 id 在首 turn 的 init 事件才出現
      const handle = opts.resumeId ?? `pending-${++pendingSeq}`;
      const existing = sessions.get(handle);
      if (existing && (existing.petId !== opts.petId || existing.workdir !== opts.workdir)) throw new Error('CLI_SESSION');
      sessions.set(handle, { workdir: opts.workdir, petId: opts.petId });
      return handle;
    },
    async *sendMessage(sessionId, text, opts): AsyncIterable<AgentEvent> {
      const queue = new EventQueue();
      const session = sessions.get(sessionId);
      if (!session || (opts?.petId && session.petId !== opts.petId)) throw new Error('CLI_SESSION');
      const { workdir } = session;
      const env = cliEnvironment();
      const executable = resolveCli('claude');
      const args = [
        '-p',
        '--output-format', 'stream-json',
        '--verbose',
        '--include-partial-messages'
      ];
      const pastedImagePaths: string[] = [];
      for (const image of opts?.images ?? []) {
        const extension = image.mimeType === 'image/png' ? 'png' : image.mimeType === 'image/webp' ? 'webp' : 'jpg';
        const path = join(permDir, `pasted-${++pastedImageSeq}.${extension}`);
        writeFileSync(path, Buffer.from(image.data, 'base64'));
        pastedImagePaths.push(path);
      }
      // 權限等級 → 旗標(v2.0 實證:permission-prompt-tool 契約見 VERDICT)
      const permission = opts?.permission ?? 'readonly';
      let turnKey: string | null = null;
      if (permission === 'ask' || permission === 'auto') {
        ensurePermServer();
        turnKey = randomUUID();
        args.push('--permission-prompt-tool', 'mcp__vrmpet__approve');
      } else if (permission === 'plan') {
        // 原生計畫模式:可讀可查、產出計畫,但不動檔案(要動手得先退出 plan mode)。
        // 寵物工具仍放行,不然計畫過程中不能做表情動作。
        args.push('--permission-mode', 'plan');
        if (hub && opts?.petId) args.push('--allowedTools', 'mcp__pettools__*');
      } else if (hub && opts?.petId) {
        // 唯讀但保留寵物工具:dontAsk 靜默拒絕其他工具,白名單放行 pettools
        args.push('--permission-mode', 'dontAsk', '--allowedTools',
          pastedImagePaths.length ? 'mcp__pettools__*,Read' : 'mcp__pettools__*',
          '--disallowedTools', 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch');
      } else if (pastedImagePaths.length) {
        // 貼圖要讓 Claude 的 Read 工具取得暫存檔，但仍禁止寫入、執行與網路工具。
        args.push('--permission-mode', 'dontAsk', '--allowedTools', 'Read', '--disallowedTools', 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch');
      } else {
        args.push('--disallowedTools', '*'); // 唯讀:純問答
      }
      const token = opts?.petId ? hub?.issueToken(opts.petId) : undefined;
      let mcpConfig: string | null = null;
      try {
        mcpConfig = writeMcpConfig(turnKey, opts?.petId, token);
        if (mcpConfig) args.push('--mcp-config', mcpConfig);
        if (opts?.model) args.push('--model', opts.model);
        if (opts?.effort) args.push('--effort', opts.effort);
        // 角色個性 + 寵物工具提示:附加到 system prompt(逐 turn 注入,變動下一句就生效)
        {
          const parts: string[] = [];
          if (opts?.persona) parts.push(`${t('prompt.petPreamble')}${t('prompt.personaIntro')}\n${opts.persona}`);
          if (hub && opts?.petId) parts.push(t('prompt.performanceRules'), t('prompt.screenVision'));
          if (parts.length) args.push('--append-system-prompt', parts.join('\n'));
        }
        const isRealId = !sessionId.startsWith('pending-');
        if (isRealId) args.push('--resume', sessionId);

        const child = spawn(executable, args, { cwd: workdir, env, stdio: ['pipe', 'pipe', 'pipe'] });
        running.set(sessionId, child);
        queueByChild.set(child, queue);
        if (turnKey) approvalQueues.set(turnKey, queue);
        let realSessionId = sessionId;
        let sawResult = false;


        const imagePrompt = pastedImagePaths.length
          ? `\n\n${t('prompt.imagesPasted')}\n${pastedImagePaths.map((path) => `- ${path}`).join('\n')}`
          : '';
        child.stdin.write((text || t('prompt.readImages')) + (refFilesPrompt(opts?.refFiles) ?? '') + imagePrompt + '\n');
        child.stdin.end();
        child.stderr.resume();
        child.on('error', (error) => {
          queue.push({ kind: 'error', message: t('agent.errClaudeStart', { error: 'CLI_START' }) });
          queue.end();
        });

        const rl = createInterface({ input: child.stdout });
        rl.on('line', (line) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(line) as Record<string, unknown>;
          } catch {
            return; // 非 JSON 行忽略(v0 樣本中不存在,防衛性)
          }
          const type = msg['type'];
          if (type === 'system' && msg['subtype'] === 'init' && typeof msg['session_id'] === 'string') {
            realSessionId = msg['session_id'];
            if (sessionId !== realSessionId) sessions.delete(sessionId);
            running.set(realSessionId, child); // 補真 id 別名,讓 cancel(真 id) 找得到行程
            sessions.set(realSessionId, session); // 之後的 turn 會改用真 id 當 handle
            queue.push({ kind: 'session', sessionId: realSessionId });
            queue.push({ kind: 'thinking' });
            return;
          }
          if (type === 'stream_event') {
            const event = msg['event'] as Record<string, unknown> | undefined;
            if (event?.['type'] === 'content_block_delta') {
              const delta = event['delta'] as Record<string, unknown> | undefined;
              if (delta?.['type'] === 'text_delta' && typeof delta['text'] === 'string') {
                queue.push({ kind: 'text', text: delta['text'] });
              }
            }
            return;
          }
          if (type === 'assistant') {
            // 文字已由 stream_event delta 給過,這裡只取 tool_use(v1 禁工具,防衛性保留)
            const content = (msg['message'] as { content?: { type?: string; name?: string }[] })?.content ?? [];
            for (const block of content) {
              if (block.type === 'tool_use' && block.name) queue.push({ kind: 'tool', name: block.name });
            }
            return;
          }
          if (type === 'result') {
            sawResult = true;
            if (msg['is_error']) {
              if (cancelRequested.has(child)) {
                queue.push({ kind: 'done', ok: false }); // 使用者主動取消,不是錯誤
              } else {
                const detail = t('agent.errClaudeReported');
                queue.push({ kind: 'error', message: detail });
              }
            } else {
              queue.push({ kind: 'done', ok: true });
            }
          }
          // rate_limit_event / system post_turn_summary 等其他型別忽略(v0 樣本)
        });
        child.on('close', (code) => {
          if (!sawResult && code !== 0 && code !== null) {
            queue.push({ kind: 'error', message: t('agent.errClaudeExit', { code: String(code), detail: 'CLI_EXIT' }) });
          }
          // 被 cancel 殺掉(SIGTERM)→ 不吐終結事件,由 bridge 補 done ok:false。
          // 清理只刪「仍指向本 child」的條目——同 session 的下一 turn 已經 spawn 時,
          // 本 turn 晚到的 close 不可把新 turn 的註冊刪掉(否則 cancel 會找不到行程,e2e 實證)
          if (running.get(sessionId) === child) running.delete(sessionId);
          if (realSessionId && running.get(realSessionId) === child) running.delete(realSessionId);
          if (turnKey) approvalQueues.delete(turnKey);
          for (const path of pastedImagePaths) {
            try { rmSync(path, { force: true }); } catch { /* 暫存檔,稍後由 permDir 一併清理 */ }
          }
          queue.end();
        });

        yield* queue.drain();
      } finally {
        for (const [id, pending] of pendingPerm) {
          if (pending.queue !== queue) continue;
          pending.socket.destroy();
          pendingPerm.delete(id);
        }
        if (token) hub?.revokeToken(token);
        if (turnKey) approvalQueues.delete(turnKey);
        if (mcpConfig) {
          try { rmSync(mcpConfig, { force: true }); } catch { console.warn('[claude] CONFIG_CLEANUP'); }
        }
      }
    },
    async cancel(sessionId) {
      const child = running.get(sessionId);
      if (child) {
        cancelRequested.add(child);
        killGracefully(child);
        // 強制終結保險(e2e 實證的坑):SIGKILL 死了行程,但 claude 孤兒化的 MCP 子行程
        // 若繼承了 stdio fd,close 事件永遠不來 → queue 不終結 → turn 卡死。2.5 秒
        // (SIGTERM 1s 寬限 + 緩衝)後 close 還沒處理就直接收隊;之後 close 真來也無害。
        setTimeout(() => {
          if (running.get(sessionId) !== child) {
            return;
          }
          running.delete(sessionId);
          const queue = queueByChild.get(child);
          queue?.push({ kind: 'done', ok: false });
          queue?.end();
        }, 2_500);
      }
    },
    async respondApproval(sessionId, requestId, allow, feedback) {
      const child = running.get(sessionId);
      const pending = pendingPerm.get(requestId);
      if (!child || !pending || pending.queue !== queueByChild.get(child)) return;
      const { socket } = pending;
      pendingPerm.delete(requestId);
      socket.write(JSON.stringify(
        allow
          ? { behavior: 'allow', updatedInput: undefined }
          : { behavior: 'deny', message: feedback || t('agent.denied') }
      ) + '\n');
    },
    async closeSession(sessionId) {
      // claude 無常駐行程,關 session = 殺掉還在跑的 turn(session 檔在磁碟,resume 不受影響)
      const child = running.get(sessionId);
      if (child) killGracefully(child);
      sessions.delete(sessionId);
    },
    async dispose() {
      for (const child of new Set(running.values())) killGracefully(child);
      running.clear();
      permServer?.close();
      try { rmSync(permDir, { recursive: true, force: true }); } catch { /* tmp 檔,留著無害 */ }
    },
    shutdownSync() {
      for (const child of new Set(running.values())) child.kill('SIGTERM');
      running.clear();
      permServer?.close();
      try { rmSync(permDir, { recursive: true, force: true }); } catch { console.warn('[claude] CONFIG_CLEANUP'); }
    },
    async listModels() {
      // claude CLI 沒有機器可讀的模型清單指令;別名穩定(--help 明載),haiku 實測可用(2026-07)
      const efforts = ['low', 'medium', 'high', 'xhigh', 'max'];
      return [
        { id: 'fable', label: t('agent.modelFable'), efforts },
        { id: 'opus', label: 'Opus', efforts, isDefault: true },
        { id: 'sonnet', label: t('agent.modelSonnet'), efforts },
        { id: 'haiku', label: t('agent.modelHaiku'), efforts }
      ];
    }
  };
}
