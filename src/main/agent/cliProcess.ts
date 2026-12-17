import { spawnSync, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

// 僅供本程式啟動的 CLI 使用。POSIX 另建行程群組，避免影響同終端機的其他工作。
export const cliProcessOptions = { detached: process.platform !== 'win32', windowsHide: true };

function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid || child.pid <= 1) return;
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') console.warn('[agent] GROUP_STOP_FAILED');
  }
}

export function stopCliSync(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== 'win32') {
    signalGroup(child, 'SIGKILL');
    return;
  }
  const taskkill = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'taskkill.exe');
  const result = spawnSync(taskkill, ['/PID', String(child.pid), '/T', '/F'], {
    windowsHide: true, timeout: 2000, stdio: 'ignore',
  });
  if (result.status !== 0) {
    console.warn('[agent] TREE_STOP_FAILED');
    child.kill('SIGKILL');
  }
}

export function stopCli(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(() => stopCliSync(child), 1000);
    child.once('exit', () => {
      clearTimeout(timer);
      // CLI 先退出時，仍可能有繼承管線的 MCP 子程序。
      if (process.platform !== 'win32') signalGroup(child, 'SIGKILL');
      resolve();
    });
    if (process.platform === 'win32') stopCliSync(child);
    else signalGroup(child, 'SIGTERM');
  });
}
