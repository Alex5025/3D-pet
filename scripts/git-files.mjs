import { execFileSync } from 'node:child_process';

export function git(...args) {
  return execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
}

export function included(path) {
  return !/^(?:codex-kit\/)?(?:install\.sh|agents\.zip|skills\.zip)$/.test(path);
}

export function files(scope, revision) {
  let args;
  if (scope === '--history') {
    args = ['log', '--raw', '--root', '--no-abbrev', '-m', '--format=', '--no-renames',
      '--diff-filter=AMT', '-z', ...(revision ? [revision] : ['--all'])];
  } else if (scope === '--staged') {
    args = ['diff', '--cached', '--raw', '--no-abbrev', '--no-renames', '--diff-filter=ACMT', '-z'];
  } else {
    args = revision ? ['ls-tree', '-r', '-z', revision] : ['ls-files', '--stage', '-z'];
  }
  const records = git(...args).toString().split('\0');
  const entries = [];
  for (let i = 0; i < records.length - 1; i++) {
    const record = records[i];
    let path, oid;
    if (record.startsWith(':')) {
      oid = record.split(' ')[3];
      path = records[++i];
    } else {
      const tab = record.indexOf('\t');
      path = record.slice(tab + 1);
      const metadata = record.slice(0, tab).split(' ');
      oid = revision ? metadata[2] : metadata[1];
    }
    if (!path || !/^[0-9a-f]{40,64}$/.test(oid)) throw Error('無法解析 Git 檔案版本');
    if (included(path)) entries.push({ path, oid });
  }
  return entries;
}
