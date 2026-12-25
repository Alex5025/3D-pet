import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse, stringify } from 'smol-toml';

export function read(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return '';
  if (!stat.isFile() || stat.nlink !== 1) throw Error('INVALID_FILE');
  return readFileSync(path, 'utf8');
}

export function replace(path: string, value: string) {
  const tmp = path + '.' + randomUUID();
  const mode = lstatSync(path, { throwIfNoEntry: false })?.mode ?? 0o600;
  writeFileSync(tmp, value, { flag: 'wx', mode: mode & 0o777 });
  try { renameSync(tmp, path); } finally { if (existsSync(tmp)) unlinkSync(tmp); }
}

// 全域位置固定為 ~/.codex，不接受 renderer、CODEX_HOME 或專案檔指定的替代路徑。
export function checkedDirectory(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error('INVALID_DIRECTORY');
  return path;
}

export const codexHome = () => checkedDirectory(join(homedir(), '.codex'));
export const globalConfig = () => join(codexHome(), 'config.toml');

export function projectDirectory(workspace: string) {
  if (!isAbsolute(workspace) || resolve(workspace) !== workspace || dirname(workspace) === workspace ||
    !lstatSync(workspace).isDirectory() || relative(workspace, realpathSync.native(workspace))) throw Error('INVALID_WORKSPACE');
  const fromHome = relative(homedir(), workspace);
  if (!fromHome || fromHome.split(sep)[0].toLowerCase() === '.codex') throw Error('INVALID_WORKSPACE');
  return checkedDirectory(join(workspace, '.codex'));
}

export function projectTrust(action: 'add' | 'remove', workspace: string) {
  if (action !== 'add' && action !== 'remove') throw Error('INVALID_ACTION');
  projectDirectory(workspace);
  const path = globalConfig();
  const before = read(path);
  const expected = parse(before);
  const project = (expected.projects as Record<string, { trust_level?: string }> | undefined)?.[workspace];
  const remove = action === 'remove';
  if (remove ? project?.trust_level !== 'trusted' : project?.trust_level === 'trusted') return;
  if (!remove && project?.trust_level !== undefined) throw Error('UNTRUSTED');

  const entry = stringify({ projects: { [workspace]: { trust_level: 'trusted' } } });
  const preview = '~/.codex/config.toml\n\n' + (remove ? '- ' : '+ ') + entry.replace('\n', remove ? '\n- ' : '\n+ ') + '\n\n';
  function change(after: string) {
    return {
      preview, remove,
      apply() {
        projectDirectory(workspace);
        mkdirSync(codexHome(), { recursive: true, mode: 0o700 });
        if (read(path) !== before) throw Error('STALE');
        replace(path, after);
      },
    };
  }
  if (!project) {
    const after = before + '\n' + entry + '\n';
    const projects = parse(after).projects as Record<string, { trust_level: string }>;
    if (projects[workspace]?.trust_level !== 'trusted') throw Error('INVALID_TRUST');
    return change(after);
  }

  // 只接受解析後恰好修改指定欄位的候選內容，保留其他專案、註解與格式。
  if (remove) delete project.trust_level;
  else project.trust_level = 'trusted';
  const lines = before.split(/(?<=\n)/);
  const newline = before.includes('\r\n') ? '\r\n' : '\n';
  for (const [i, line] of lines.entries()) {
    if (remove ? !/^\s*["']?trust_level["']?\s*=/.test(line) : !/^\s*\[.*projects/.test(line)) continue;
    const candidate = lines.slice();
    candidate[i] = remove ? '' : line.trimEnd() + newline + 'trust_level = "trusted"' + newline;
    if (remove && i > 0 && !Object.keys(project).length && /^\s*\[.*projects.*\]\s*$/.test(lines[i - 1])) {
      const withoutTable = candidate.slice();
      withoutTable[i - 1] = '';
      const target = parse(before);
      const projects = target.projects as Record<string, unknown>;
      delete projects[workspace];
      if (!Object.keys(projects).length) delete target.projects;
      try {
        const after = withoutTable.join('');
        if (isDeepStrictEqual(parse(after), target)) return change(after);
      } catch { /* 保留表頭再驗證。 */ }
    }
    const after = candidate.join('');
    try {
      if (isDeepStrictEqual(parse(after), expected)) return change(after);
    } catch { /* 略過其他表格或多行字串內的同名文字。 */ }
  }
  throw Error('INVALID_TRUST');
}
