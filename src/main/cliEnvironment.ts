import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, posix, sep } from 'node:path';
import { accessSync, closeSync, constants, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

/** Finder 啟動不會讀取 shell 設定；補上常見 CLI 安裝位置並保留原 PATH 優先順序。 */
export function configureCliEnvironment(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home = homedir(),
): void {
  if (platform !== 'darwin') return;
  const paths = [
    ...(env.PATH ?? '').split(':').filter(Boolean),
    '/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/usr/local/sbin',
    posix.join(home, '.local', 'bin'), posix.join(home, '.npm-global', 'bin'),
    '/usr/bin', '/bin', '/usr/sbin', '/sbin',
  ];
  env.PATH = [...new Set(paths)].join(':');
}

/** 限定安裝目錄，排除工作目錄、相對 PATH 與 shell 包裝檔。 */
function installationDirectories(): string[] {
  const home = homedir();
  if (process.platform === 'win32') {
    return [join(home, '.local', 'bin'), join(home, 'AppData', 'Roaming', 'npm'),
      'C:\\Program Files\\nodejs', 'C:\\Windows\\System32'];
  }
  const nvmRoot = join(home, '.nvm', 'versions', 'node') + '/';
  const versionBins = (process.env.PATH ?? '').split(delimiter)
    .filter(path => path.startsWith(nvmRoot) && /^v[\d.]+\/bin$/.test(path.slice(nvmRoot.length)));
  return [...versionBins, join(home, '.local', 'bin'), join(home, '.npm-global', 'bin'),
    join(home, '.volta', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
}

export function cliEnvironment(source = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: installationDirectories().join(delimiter) };
  for (const key of ['HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'TMP', 'TEMP',
    'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'WINDIR', 'PATHEXT', 'CODEX_HOME']) {
    if (source[key]) env[key] = source[key];
  }
  return env;
}

// npm 啟動腳本以安裝目錄、擁有者與權限核對。macOS 原生程式另驗證簽章完整性。
function verifyExecutable(path: string): boolean {
  if (process.platform !== 'darwin') return true;
  const descriptor = openSync(path, 'r');
  const header = Buffer.alloc(2);
  try { readSync(descriptor, header); } finally { closeSync(descriptor); }
  if (header.toString() === '#!') return true;
  return spawnSync('/usr/bin/codesign', ['--verify', '--strict', path], {
    env: cliEnvironment(), stdio: 'ignore', timeout: 5_000,
  }).status === 0;
}

export function resolveCli(name: 'codex' | 'claude' | 'agy' | 'node'): string {
  for (const dir of installationDirectories()) {
    if (!isAbsolute(dir)) continue;
    try {
      const path = realpathSync(join(dir, process.platform === 'win32' ? name + '.exe' : name));
      const roots = [join(homedir(), '.local'), join(homedir(), '.npm-global'), join(homedir(), '.nvm'),
        join(homedir(), '.volta'), '/opt/homebrew', '/usr/local', '/usr/bin', '/bin'];
      if (process.platform !== 'win32' && !roots.some(root => path.startsWith(root + sep))) continue;
      const stat = statSync(path);
      if (!stat.isFile() || (process.platform !== 'win32' && (stat.mode & 0o022 || ![0, process.getuid?.()].includes(stat.uid)))) continue;
      accessSync(path, constants.X_OK);
      if (verifyExecutable(path)) return path;
    } catch { /* 繼續檢查其他安裝位置 */ }
  }
  throw new Error('CLI_NOT_FOUND');
}
