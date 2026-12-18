import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { layout, projectDir } from './data-dir.mjs';
import { pruneLogs } from './storage-layout.mjs';
const paths = layout();
mkdirSync(paths.logs, { recursive: true });
const write = chunk => {
  try { appendFileSync(join(paths.logs, `launcher-${new Date().toISOString().slice(0, 10)}.log`), chunk); }
  catch (error) { process.stderr.write(`日誌寫入失敗\n`); }
};
pruneLogs(paths.logs);
const cleanup = setInterval(() => { try { pruneLogs(paths.logs); } catch (error) { write('LOG_PRUNE_FAILED\n'); } }, 86400000);
const child = spawn(process.execPath, [join(projectDir, 'scripts/dev.mjs')], {
  cwd: projectDir, stdio: 'ignore', windowsHide: true,
});
child.on('spawn', () => write('LAUNCH_STARTED\n'));
child.on('error', error => { write('LAUNCH_FAILED\n'); clearInterval(cleanup); process.exitCode = 1; });
child.on('exit', code => { write(`LAUNCH_EXIT ${code ?? 1}\n`); clearInterval(cleanup); process.exitCode = code ?? 1; });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
