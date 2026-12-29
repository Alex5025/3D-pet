import { app } from 'electron';
import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { logSummary } from './logEvents';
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

/** 主程序日誌按 UTC 日期分檔；主控台和檔案共用去識別化摘要，寫檔失敗不遞迴呼叫 console。 */
export function installRuntimeLogging(): () => void {
  const { logs } = runtimeLayout();
  mkdirSync(logs, { recursive: true });
  // 終端機或啟動器先關閉時，管線的 EPIPE 會非同步送達。只停用斷線的輸出。
  const disconnected = new Set<NodeJS.WriteStream>();
  function onStreamError(this: NodeJS.WriteStream, error: NodeJS.ErrnoException): void {
    if (error.code === 'EPIPE') disconnected.add(this);
    else if (this.listenerCount('error') === 1) throw error;
  }
  const streams = [process.stdout, process.stderr];
  for (const stream of streams) stream.on('error', onStreamError);
  function write(level: string, message: string): void {
    try { appendFileSync(join(logs, `main-${new Date().toISOString().slice(0, 10)}.log`), `${new Date().toISOString()} [${level}] ${message}\n`, 'utf8'); }
    catch { if (!disconnected.has(process.stderr)) originals.error('LOG_WRITE_FAILED'); }
  }
  const originals = { log: console.log, warn: console.warn, error: console.error };
  for (const level of ['log', 'warn', 'error'] as const) {
    console[level] = (...args: unknown[]) => {
      const summary = logSummary(level, args[0], args[1]);
      const trace = currentTrace();
      const message = summary + (trace ? ' trace=' + trace : '');
      const stream = level === 'log' ? process.stdout : process.stderr;
      if (!disconnected.has(stream)) originals[level](`[${level}] ${message}`);
      write(level, message);
    };
  }
  pruneLogs(logs);
  const timer = setInterval(() => write('metrics', requestSummary()), 60_000);
  timer.unref();
  return () => {
    clearInterval(timer);
    write('metrics', requestSummary());
    Object.assign(console, originals);
    for (const stream of streams) stream.off('error', onStreamError);
  };
}
