import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { configArgument } from './storage-layout.mjs';

process.env.VRM_PET_NODE = process.execPath;
const args = process.argv.slice(2);
const config = configArgument(args);
if (config) process.env.VRM_PET_APP_CONFIG = config;
// 先解析本次實例設定再清理，避免 predev 在收到命令列參數前操作另一實例。
await import('./cleanup-dev.mjs');
// 工作樹可以沿用上層已安裝的相依套件，仍以目前工作樹載入程式與資料。
const vite = fileURLToPath(new URL('./bin/electron-vite.js', import.meta.resolve('electron-vite/package.json')));
const rest = args.filter((arg, i) => !arg.startsWith('--app-config=') && arg !== '--app-config' && args[i - 1] !== '--app-config');
const child = spawn(process.execPath, [vite, 'dev', ...rest], { stdio: 'inherit' });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', code => { process.exitCode = code ?? 1; });
