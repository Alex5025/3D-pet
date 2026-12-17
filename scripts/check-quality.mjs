import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { files, git, included } from './git-files.mjs';
import { inspect } from './static-rules.mjs';

const [, , mode = '--all', remote] = process.argv;
const start = Date.now();
const code = /\.(?:[cm]?[jt]s|tsx|jsx)$/;
const run = (...args) => execFileSync(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'] });
const secrets = (...args) => run('scripts/check-secrets.mjs', ...args);

function lint(entries) {
  let errors = 0;
  for (const { path, oid } of entries) {
    if (!code.test(path)) continue;
    const text = oid ? git('cat-file', 'blob', oid).toString() : readFileSync(path, 'utf8');
    for (const issue of inspect(path, text)) {
      console.error(path, issue);
      errors++;
    }
  }
  if (errors) throw Error('格式或靜態檢查失敗');
}

function typeAndLocale(root) {
  run('node_modules/typescript/bin/tsc', '--noEmit', '-p', join(root, 'tsconfig.json'));
  run('scripts/check-i18n.mjs', join(root, 'src/shared/i18n'));
}

// 只匯出型別與語系需要的 Git 內容，避免未暫存檔案覆蓋受檢版本。
function snapshot(entries, quickTest = false) {
  const base = join(process.platform === 'win32' ? tmpdir() : '/tmp', '3D-pet', 'cache-for-ai');
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, 'quality-'));
  try {
    for (const { path, oid } of entries) {
      if (!/^(?:src\/.*\.(?:ts|mts|json)|scripts\/.*\.d\.mts|tsconfig\.json|electron\.vite\.config\.ts|package\.json)$/.test(path)) continue;
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, git('cat-file', 'blob', oid));
    }
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction');
    typeAndLocale(root);
    if (quickTest && entries.some(entry => entry.path === 'src/main/cliEnvironment.ts')) {
      // 使用本機測試入口，輸入限於待推版本的型別快照。
      execFileSync(process.execPath, [resolve('scripts/test-cli-environment.mjs')], {
        cwd: root, stdio: ['ignore', 'inherit', 'inherit'], timeout: 30_000,
        env: Object.fromEntries(Object.entries(process.env).filter(([key]) =>
          /^(?:PATH|HOME|TMPDIR|TEMP|TMP|USERPROFILE|SystemRoot|WINDIR)$/i.test(key))),
      });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function push() {
  const refs = readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean).map(line => line.split(' '));
  if (refs.some(([, , target]) => target === 'refs/heads/main')) throw Error('請透過 PR 合併至 main');
  for (const [, head, , old] of refs) {
    if (!/^[a-f0-9]{40,64}$/.test(head) || !/^[a-f0-9]{40,64}$/.test(old)) throw Error('推送版本無效');
    if (/^0+$/.test(head)) continue;
    let base = old;
    if (/^0+$/.test(old)) {
      base = '';
      if (remote && git('remote').toString().split('\n').includes(remote)) {
        const ref = 'refs/remotes/' + remote + '/main';
        if (git('for-each-ref', '--format=%(refname)', ref).toString().trim() === ref) {
          base = git('merge-base', head, ref).toString().trim();
        }
      }
    }
    secrets('--tracked', head);
    secrets('--history', base ? base + '..' + head : head);
    const entries = files('--tracked', head);
    const changed = new Set(base
      ? git('diff', '--name-only', '-z', '--no-renames', base, head).toString().split('\0')
      : entries.map(item => item.path));
    lint(entries.filter(item => changed.has(item.path)));
    if ([...changed].some(path => code.test(path) || /^(?:tsconfig|package(?:-lock)?)\.json$/.test(path))) snapshot(entries, true);
  }
}

try {
  if (mode === '--push') {
    push();
  } else if (mode === '--staged') {
    secrets('--staged');
    lint(files('--staged'));
    // 刪除、改名及編譯設定異動也可能影響未變更檔案的型別。
    const changed = git('diff', '--cached', '--name-only', '--no-renames', '-z').toString().split('\0');
    if (changed.some(path => code.test(path) || /^(?:src\/.*|tsconfig|package(?:-lock)?)\.json$/.test(path))) {
      snapshot(files('--tracked'));
    }
  } else if (mode === '--all') {
    secrets('--worktree');
    lint(git('ls-files', '--cached', '--others', '--exclude-standard', '-z').toString()
      .split('\0').filter(path => path && included(path)).map(path => ({ path })));
    typeAndLocale('.');
  } else {
    throw Error('未知檢查範圍');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  console.log(mode, '檢查耗時', Date.now() - start, 'ms');
}
