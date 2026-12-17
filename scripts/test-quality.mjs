import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { inspect } from './static-rules.mjs';

for (const sample of ['db.transaction(async () => {}).immediate()', "db.pragma('journal_mode = W" + "AL')",
  "db.pragma('shared.synchronous = O" + "FF')", 'eval(input)', 'const a = ;', 'a(); ']) {
  assert.ok(inspect('sample.ts', sample).length, sample);
}
assert.deepEqual(inspect('sample.ts', "db.transaction(() => db.pragma('journal_mode = DELETE')).immediate();"), []);

assert.match(inspect('sample.ts', 'db.transaction(() => update())()').join(), /寫鎖/);
assert.match(inspect('sample.ts', 'db.transaction(() => { try { update(); } catch { return false; } }).immediate()').join(), /回滾/);
assert.deepEqual(inspect('sample.ts', 'db.transaction(() => { try { update(); } catch (e) { throw e; } }).immediate()'), []);

const base = join(process.platform === 'win32' ? tmpdir() : '/tmp', '3D-pet', 'cache-for-ai');
mkdirSync(base, { recursive: true });
const cwd = mkdtempSync(join(base, 'quality-test-'));
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(cwd, 'empty'), LC_ALL: 'C' };
const options = { cwd, env, encoding: 'utf8' };
const git = (...args) => execFileSync('git', args, options).trim();
const write = (file, content) => writeFileSync(join(cwd, file), content);
const reject = (args, expected) => {
  const result = spawnSync('git', args, options);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, expected);
};
try {
  for (const name of ['scripts', 'node_modules', '.githooks']) symlinkSync(resolve(name), join(cwd, name), 'junction');
  git('init', '-b', 'topic');
  git('init', '--bare', '-b', 'topic-base', 'target.git');
  git('config', 'user.name', 'Quality');
  git('config', 'user.email', 'quality@example.invalid');
  git('config', 'core.hooksPath', '.githooks');
  const valid = ["Merge branch 'topic'", 'Revert "fix: example"'];
  for (const prefix of '功能 feat 修正 fix 重構 refactor 效能 perf 介面 ui 文件 docs 測試 test 維護 chore 發行 release 還原 revert 更新 update'.split(' ')) {
    for (const colon of ['：', ':']) valid.push(prefix + colon + ' ' + '字'.repeat(50));
  }
  const invalid = ['fix: ' + '字'.repeat(51), 'fix:', 'Merge nope', 'Revert nope', 'amend! hello', 'squash! hello',
    'fixup! hello', 'other: test', 'fix:  ', '', 'fix: bad.', 'feat: bad。'];
  assert.equal(valid.length, 46);
  assert.equal(invalid.length, 12);
  // 只安裝受測的 commit-msg，逐例走 Git 真實提交路徑，再恢復完整掛鉤。
  mkdirSync(join(cwd, 'title-hooks'));
  copyFileSync(resolve('.githooks/commit-msg'), join(cwd, 'title-hooks/commit-msg'));
  const titleArgs = ['-c', 'core.hooksPath=title-hooks', 'commit', '--allow-empty', '--cleanup=verbatim', '-m'];
  for (const title of valid) git(...titleArgs, title);
  for (const title of [...invalid, 'fix: bad. ', '更新：測試。  ']) reject([...titleArgs, title], /提交摘要/);
  assert.equal(git('rev-list', '--count', 'HEAD'), '46');
  console.log('隔離 Git 摘要規則通過 46 個有效、12 個無效及 2 個句號尾隨空白案例。');
  mkdirSync(join(cwd, 'src/shared/i18n'), { recursive: true });
  for (const locale of ['en', 'ja', 'ko', 'zh-Hant']) write('src/shared/i18n/' + locale + '.ts', "export default {\n  'x': 'y',\n};\n");
  mkdirSync(join(cwd, 'src/main'));
  copyFileSync(resolve('src/main/cliEnvironment.ts'), join(cwd, 'src/main/cliEnvironment.ts'));
  write('tsconfig.json', '{"include":["src"],"compilerOptions":{"target":"ES2022","types":["node"],"skipLibCheck":true}}');
  git('add', 'src', 'tsconfig.json');
  write('src/shared/i18n/en.ts', 'invalid !!!');
  reject(['commit', '-m', 'fix: bad. '], /提交摘要/);
  git('commit', '-m', '測試：隔離暫存內容');
  reject(['push', './target.git', 'HEAD:main'], /main/);
  assert.match(git('push', './target.git', 'HEAD:topic'), /Finder PATH/);
  write('fields.txt', JSON.stringify({ password: 'placeholder', token: 'ab' + 'cdefghij' }));
  git('add', 'fields.txt');
  reject(['commit', '-m', '測試：檢查同行第二個欄位'], /硬編碼的密碼或金鑰欄位/);
  git('rm', '--cached', 'fields.txt');
  write('.env', 'test');
  git('add', '.env');
  reject(['commit', '-m', '測試：拒絕敏感檔案'], /敏感檔名/);
  git('rm', '--cached', '.env');
  write('sample.txt', 'ghp_' + 'X'.repeat(40));
  git('add', 'sample.txt');
  git('-c', 'core.hooksPath=disabled', 'commit', '-m', '測試：模擬未經檢查的提交');
  write('sample.txt', 'ok');
  git('add', 'sample.txt');
  reject(['push', './target.git', 'HEAD:topic'], /sample\.txt/);
  git('commit', '-m', '測試：移除測試字串');
  reject(['push', './target.git', 'HEAD:topic'], /sample\.txt/);
  const oid = git('rev-parse', ':sample.txt');
  rmSync(join(cwd, '.git/objects', oid.slice(0, 2), oid.slice(2)));
  const missing = spawnSync(process.execPath, ['scripts/check-secrets.mjs', '--tracked'], options);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /sample\.txt.*無法讀取/);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
console.log('品質規則與隔離 Git 掛鉤測試通過。');
