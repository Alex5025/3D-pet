import { app } from 'electron';
import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { currentTrace, requestSummary } from './diagnostics';
import { storageLayout, pruneLogs } from '../../scripts/storage-layout.mjs';

let layout: ReturnType<typeof storageLayout> | undefined;
export const runtimeLayout = () => layout ??= storageLayout(app.getAppPath(), process.env, app.isPackaged);

export function agentTempDirectory(prefix: string, socket = false): string {
  let root = runtimeLayout().temp;
  // macOS 的 Unix socket 路徑最多約 104 bytes，長 worktree 路徑只將通訊暫存改用短目錄。
  if (socket && process.platform !== 'win32' && Buffer.byteLength(join(root, `${prefix}XXXXXX`, 's')) > 100) root = '/tmp/3D-pet/instances';
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, prefix));
}

/** 主程序日誌按 UTC 日期分檔；主控台和檔案均只留代碼，寫檔失敗不遞迴呼叫 console。 */
export function installRuntimeLogging(): () => void {
  const { logs } = runtimeLayout();
  mkdirSync(logs, { recursive: true });
  function write(level: string, message: string): void {
    try { appendFileSync(join(logs, `main-${new Date().toISOString().slice(0, 10)}.log`), `${new Date().toISOString()} [${level}] ${message}\n`, 'utf8'); }
    catch { originals.error('LOG_WRITE_FAILED'); }
  }
  const originals = { log: console.log, warn: console.warn, error: console.error };
  for (const level of ['log', 'warn', 'error'] as const) {
    console[level] = (...args: unknown[]) => {
      const tag = typeof args[0] === 'string' ? args[0] : '';
      const code = /^[A-Z][A-Z_]{2,63}$/.test(tag) ? tag : /^\[[a-zA-Z-]{1,30}\]/.exec(tag)?.[0] ?? 'MAIN_EVENT';
      originals[level](code);
      const trace = currentTrace();
      const reason = code === '[agent]' && typeof args[1] === 'string' &&
        /^(?:(?:CANCEL|CLOSE|DISPOSE|RESUME|SHUTDOWN)_FAILED|AGENT_MODELS_(?:ENDPOINT|TIMEOUT|HTTP_\d{3}|FAILED))$/.test(args[1])
        ? ' ' + args[1] : '';
      write(level, code + reason + (trace ? ' trace=' + trace : ''));
    };
  }
  pruneLogs(logs);
  const timer = setInterval(() => write('metrics', requestSummary()), 60_000);
  timer.unref();
  return () => {
    clearInterval(timer);
    write('metrics', requestSummary());
    Object.assign(console, originals);
  };
}
