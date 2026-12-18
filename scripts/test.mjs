import { readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 可自動跑的測試一律放 scripts/test-*.mjs；本檔依檔名執行，新增測試只要加同名前綴即可。 */
const scriptsDir = dirname(fileURLToPath(import.meta.url));
const root = join(scriptsDir, '..');
const tests = readdirSync(scriptsDir).filter((name) => /^test-.*\.mjs$/.test(name)).sort();

if (tests.length === 0) {
  console.error('scripts/ 沒有 test-*.mjs');
  process.exit(1);
}

if (process.argv.includes('--startup')) tests.push('verify-storage-startup.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:VRM_PET_|OPENAI_|ANTHROPIC_|ELECTRON_|CODEX_|CLAUDE_|GIT_|GH_|GITHUB_|CSC_|NODE_OPTIONS$|TEST_REPORT_PATH$)/i.test(key)));
const results = [];
for (const file of tests) {
  const start = Date.now();
  console.log(`執行 ${file}...`);
  const result = spawnSync(process.execPath, [join(scriptsDir, file)], {
    cwd: root, stdio: 'inherit', env,
    timeout: file === 'verify-storage-startup.mjs' ? 240_000 : 120_000,
    killSignal: 'SIGKILL',
  });
  const passed = result.status === 0;
  const skipped = result.status === 77;
  results.push({ file, passed, skipped, status: result.status, signal: result.signal, errorCode: result.error?.code ?? null, durationMs: Date.now() - start });
  if (!passed && !skipped) console.error(file, '失敗', result.error?.message ?? result.signal ?? result.status);
}
const skipped = results.filter(item => item.skipped);
const failed = results.filter(item => !item.passed && !item.skipped);
console.table(results);
console.log('共', tests.length, '項，通過', tests.length - failed.length - skipped.length, '項，失敗', failed.length, '項，跳過', skipped.length, '項');
if (process.env.TEST_REPORT_PATH) writeFileSync(process.env.TEST_REPORT_PATH, JSON.stringify(results, null, 2));
if (failed.length || (process.argv.includes('--startup') && skipped.length)) process.exitCode = 1;
