import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { existsSync, lstatSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'smol-toml';
import type { Role } from '../src/shared/subagents';
import { codexHome, projectDirectory, projectTrust, read, replace } from './project-trust.mts';

const validName = (name: string) => /^[a-zA-Z0-9_-]{1,100}$/.test(name) &&
  !/^(default|worker|explorer|enabled|max_threads|max_concurrent_threads_per_session|interrupt_message|default_subagent_.*|__proto__|constructor|prototype)$/.test(name);

export function catalog(workspace: string) {
  const local = projectDirectory(workspace);
  const roles = new Map<string, Role & { path: string }>();
  function scan(dir: string, project: boolean) {
    if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) { scan(path, project); continue; }
      if (!item.isFile() || !item.name.endsWith('.toml')) continue;
      try {
        const { name, description, developer_instructions: instructions } = parse(read(path));
        if (typeof name === 'string' && validName(name) && typeof description === 'string'
          && typeof instructions === 'string' && description.trim() && instructions.trim()) {
          roles.set(name, { name, description, path, project });
        }
      } catch { /* 無法解析的定義不提供選擇。 */ }
    }
  }
  scan(join(codexHome(), 'agents'), false);
  scan(join(local, 'agents'), true);
  return roles;
}

// 只替換桌寵產生的區塊。遇到重複、受損或事後手改的區塊就停止，不覆蓋原檔。
function managedBlock(text: string, markdown: boolean) {
  const start = markdown ? '<!-- vrm-pet:subagents ' : '# vrm-pet:subagents ';
  const suffix = markdown ? ' -->' : '';
  const end = markdown ? '<!-- /vrm-pet:subagents -->' : '# /vrm-pet:subagents';
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const digest = (body: string) => createHash('sha256').update(body.replaceAll('\r\n', '\n')).digest('hex');
  const lines = text.split(/(?<=\n)/);
  const starts = lines.flatMap((line, i) => line.startsWith(start) ? [i] : []);
  const ends = lines.flatMap((line, i) => line.trimEnd() === end ? [i] : []);
  if (starts.length || ends.length) {
    const [first] = starts;
    const [last] = ends;
    if (starts.length !== 1 || ends.length !== 1 || last <= first ||
        lines[first].trimEnd() !== start + digest(lines.slice(first + 1, last).join('')) + suffix) {
      throw Error('ROLE_BLOCK_CONFLICT');
    }
    lines.splice(first, last - first + 1);
  }
  const rest = lines.join('');
  return {
    rest,
    insert(content: string, at = rest.length) {
      const body = content.trimEnd().replace(/\r?\n/g, newline) + newline;
      if (body.includes(start) || body.includes(end)) throw Error('INVALID_ROLE');
      const separator = at && rest[at - 1] !== '\n' ? newline : '';
      return rest.slice(0, at) + separator + start + digest(body) + suffix + newline + body + end + newline + rest.slice(at);
    },
  };
}

export function projectSnapshot(workspace: string) {
  const directory = projectDirectory(workspace);
  return [join(workspace, 'AGENTS.md'), join(directory, 'config.toml')].map(path => ({
    path, before: read(path), existed: existsSync(path),
  }));
}

export function projectChanges(snapshot: ReturnType<typeof projectSnapshot>, prompt: string, config: string) {
  const [md, toml] = snapshot;
  const rules = managedBlock(md.before, true);
  const block = managedBlock(toml.before, false);
  const before = parse(block.rest);
  const agents = parse(config).agents as Record<string, boolean | { config_file: string }>;
  // 若專案已宣告 [agents]，以該表下的點鍵寫入，避免重複宣告或接管其他鍵。
  const header = /^[ \t]*\[agents\][ \t]*(?:#[^\r\n]*)?(?:\r?\n|$)/m.exec(block.rest);
  const content = header ? Object.entries(agents).map(([name, value]) =>
    typeof value === 'boolean' ? stringify({ [name]: value }) : name + '.' + stringify(value),
  ).join('') : config;
  const after = block.insert(content, header ? header.index + header[0].length : undefined);
  const expected = { ...before, agents: { ...before.agents as object, ...agents } };
  const result = parse(after);
  if (!isDeepStrictEqual({ ...result, agents: { ...result.agents as object } }, expected)) {
    throw Error('ROLE_CONFIG_CONFLICT');
  }
  return [{ ...md, after: rules.insert(prompt) }, { ...toml, after }];
}

// 專案可由其他程式編輯。對話仍只採用桌寵內部已核准的選擇，不把專案檔提升為開發者指令。
export function commitRoles(dir: string, workspace: string, files: { config: string; prompt: string },
  changes: ReturnType<typeof projectChanges>, trust?: ReturnType<typeof projectTrust>) {
  const local = projectDirectory(workspace);
  const paths = [join(workspace, 'AGENTS.md'), join(local, 'config.toml')];
  if (changes.length !== paths.length || changes.some(({ path }, i) => path !== paths[i])) throw Error('INVALID_FILE');
  if (!existsSync(local)) mkdirSync(local, { mode: 0o700 });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const pending = [...changes];
  for (const [file, after] of [['AGENTS.md', files.prompt], ['config.toml', files.config]]) {
    const path = join(dir, file);
    pending.push({ path, before: read(path), existed: existsSync(path), after });
  }
  const written: typeof changes = [];
  try {
    for (const change of pending) {
      const { path, before, after, existed } = change;
      if (read(path) !== before || existsSync(path) !== existed) throw Error('STALE');
      if (before === after) continue;
      replace(path, after);
      written.push(change);
    }
    trust?.apply();
  } catch (error) {
    const failures = [];
    for (const { path, before, after, existed } of written.reverse()) {
      try {
        if (read(path) !== after) throw Error('STALE');
        if (existed) replace(path, before);
        else unlinkSync(path);
      } catch (failure) { failures.push(failure); }
    }
    if (failures.length) throw new AggregateError([error, ...failures], 'ROLLBACK_FAILED');
    throw error;
  }
}
