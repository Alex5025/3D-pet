import { agentTempDirectory } from '../runtimeStorage';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { helperScriptPath, localSocketPath } from '../platform';
import type { ScreenCaptureResult } from '../../shared/chat';

/**
 * 寵物工具中樞(v3):petToolsServer.mjs(由各 CLI 以 MCP 掛載)經本機 socket 回連這裡,
 * 把 agent 的工具呼叫(播動作/切表情/說話/看螢幕)轉成對桌寵的實際操作。
 * 一個 app 一個 hub;petId 由 MCP 腳本的 env 帶進來(每寵各自的 MCP 設定)。
 */

export interface PetToolsDeps {
  /** 播放 motions/ 裡的動作檔(呼叫端已驗白名單,這裡再驗一次)。 */
  playMotion(petId: string, file: string): Promise<boolean>;
  /** 切換情緒表情(happy/angry/sad/relaxed/surprised/neutral)。 */
  showExpression(petId: string, name: string): boolean;
  /** 文字顯示到該寵的泡泡回覆區。 */
  speak(petId: string, text: string): boolean;
  /** 可用動作檔清單(工具 enum 用)。 */
  listMotions(): string[];
  /** 當輪 AI 主動擷取螢幕，圖片直接回傳至工具結果。 */
  captureScreen?(petId: string): Promise<ScreenCaptureResult>;
}

export interface PetToolsHub {
  readonly socketPath: string;
  issueToken(petId: string, isActive?: () => boolean): string;
  revokeToken(token: string): void;
  readonly scriptPath: string;
  dispose(): void;
}

export const PET_EXPRESSIONS = ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'neutral'] as const;

export function createPetToolsHub(deps: PetToolsDeps): PetToolsHub {
  const grants = new Map<string, { petId: string; isActive: () => boolean; window: number; count: number }>();
  const sockets = new Set<import('node:net').Socket>();
  const dir = agentTempDirectory('tools-', true);
  const socketPath = localSocketPath(`tools-${randomUUID()}`, dir);
  const scriptPath = helperScriptPath('petToolsServer.mjs');

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.setTimeout(60_000, () => socket.destroy());
    socket.setEncoding('utf8');
    let buffer = '';
    socket.on('error', () => undefined); // 客戶端斷線等錯誤不可炸 main
    socket.on('data', (chunk) => {
      buffer += String(chunk);
      // 每次工具呼叫各開一條連線，不累積待執行請求。
      if (Buffer.byteLength(buffer) > 16_384) { socket.destroy(); return; }
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      socket.pause();
      void handleLine(buffer.slice(0, newline));
      async function handleLine(line: string): Promise<void> {
        if (socket.destroyed) return; // 前一行已 destroy(token 錯),殘餘行不再處理
        let reply: Record<string, unknown> = { ok: false, error: '無效請求' };
        try {
          const msg = JSON.parse(line) as Record<string, unknown>;
          const token = String(msg['token'] ?? '');
          const grant = grants.get(token);
          if (!grant || grant.petId !== msg['petId'] || (msg['tool'] !== '__manifest' && !grant.isActive())) {
            socket.destroy();
            return;
          }
          const now = Date.now();
          if (now - grant.window >= 1_000) { grant.window = now; grant.count = 0; }
          if (++grant.count > 20) {
            socket.destroy();
            return;
          }
          const petId = String(msg['petId'] ?? '');
          const args = (msg['args'] ?? {}) as Record<string, unknown>;
          switch (msg['tool']) {
            case '__manifest': // MCP 腳本開機時查:動作清單進工具 enum
              reply = { ok: true, motions: deps.listMotions(), expressions: PET_EXPRESSIONS, screenCapture: !!deps.captureScreen };
              break;
            case 'pet_capture_screen': {
              const result = await deps.captureScreen?.(petId);
              reply = grants.has(token) && grant.isActive() && result?.ok
                ? { ok: true, result: '這是剛擷取的螢幕畫面，請直接根據圖片回答。', image: result.image }
                : { ok: false, error: result && !result.ok ? result.reason : '目前不支援擷取螢幕' };
              break;
            }
            case 'pet_play_motion': {
              const ok = await deps.playMotion(petId, String(args['name'] ?? ''));
              reply = ok ? { ok: true, result: '動作播放中' } : { ok: false, error: '找不到這個動作' };
              break;
            }
            case 'pet_show_expression': {
              const ok = deps.showExpression(petId, String(args['name'] ?? ''));
              reply = ok ? { ok: true, result: '表情已切換' } : { ok: false, error: '不支援的表情' };
              break;
            }
            case 'pet_speak': {
              const ok = deps.speak(petId, String(args['text'] ?? ''));
              reply = ok ? { ok: true, result: '已顯示在泡泡' } : { ok: false, error: '泡泡不可用' };
              break;
            }
            default:
              reply = { ok: false, error: `未知工具 ${String(msg['tool'])}` };
          }
        } catch {
          /* 保底回 error reply */
        }
        if (!socket.destroyed) socket.end(JSON.stringify(reply) + '\n');
      }
    });
  });
  server.maxConnections = 64;
  server.on('error', () => console.warn('[petTools] SOCKET_FAILED'));
  server.listen(socketPath);

  return {
    socketPath,
    issueToken(petId, isActive = () => true) {
      const token = randomUUID();
      grants.set(token, { petId, isActive, window: Date.now(), count: 0 });
      return token;
    },
    revokeToken(token) { grants.delete(token); },
    scriptPath,
    dispose() {
      grants.clear();
      for (const socket of sockets) socket.destroy();
      server.close();
      try { rmSync(dir, { recursive: true, force: true }); } catch { /* tmp 檔,留著無害 */ }
    }
  };
}
