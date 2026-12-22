import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parse, stringify } from 'smol-toml';
import type { Role, RoleRequest, RoleResult, Selection } from '../shared/subagents';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const empty = (): Selection => ({ enabled: false, rules: {} });
const validName = (name: string) => /^[a-zA-Z0-9_-]{1,100}$/.test(name) &&
  !/^(default|worker|explorer|enabled|max_threads|max_concurrent_threads_per_session|interrupt_message|default_subagent_.*|__proto__|constructor|prototype)$/.test(name);

function directory(root: string, workspace: string) {
  const base = join(root, 'pet-workspaces');
  const dir = join(base, hash(workspace));
  for (const path of [base, dir]) {
    if (existsSync(path) && !lstatSync(path).isDirectory()) throw Error('INVALID_DIRECTORY');
  }
  return dir;
}

function catalog(workspace: string) {
  const roles = new Map<string, Role & { path: string }>();
  function scan(dir: string, project: boolean) {
    if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) { scan(path, project); continue; }
      if (!item.isFile() || !item.name.endsWith('.toml')) continue;
      try {
        const { name, description, developer_instructions: instructions } = parse(readFileSync(path, 'utf8'));
        if (typeof name === 'string' && validName(name) && typeof description === 'string'
          && typeof instructions === 'string' && description.trim() && instructions.trim()) {
          roles.set(name, { name, description, path, project });
        }
      } catch { /* 無法解析的定義不提供選擇。 */ }
    }
  }
  scan(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'agents'), false);
  const local = join(workspace, '.codex');
  if (existsSync(local) && lstatSync(local).isDirectory()) scan(join(local, 'agents'), true);
  return roles;
}

function render(selection: Selection, available: ReturnType<typeof catalog>) {
  if (typeof selection.enabled !== 'boolean' || !selection.rules || Array.isArray(selection.rules)
    || typeof selection.rules !== 'object') throw Error('INVALID_SELECTION');
  const agents: Record<string, boolean | { config_file: string }> = { enabled: selection.enabled };
  const lines = ['# 桌寵子代理委派規則', ''];
  let index = 1;
  if (selection.enabled) {
    for (const [name, condition] of Object.entries(selection.rules)) {
      const role = available.get(name);
      if (!role || typeof condition !== 'string' || !condition.trim() || condition.length > 4000) throw Error('INVALID_ROLE');
      agents[name] = { config_file: role.path };
      lines.push(index++ + '. ' + condition.trim().replace(/[。.]$/, '') + '。符合此條件的任務一律交由 `' + name + '` 處理。');
    }
    for (const rule of ['主代理負責回應需求、轉交必要資料、補問及彙整結果。', '主代理不得自行執行已指定由子代理負責的操作。',
      '自訂子代理僅限使用上述清單內的角色。', '子代理執行失敗時如實回報，避免重複操作。']) lines.push(index++ + '. ' + rule);
  } else lines.push('1. 禁止使用任何子代理。');
  const rules = selection.enabled ? selection.rules : {};
  return { config: '# vrm-pet ' + JSON.stringify(rules) + '\n' + stringify({ agents }), prompt: lines.join('\n') + '\n' };
}

function read(path: string) {
  if (!existsSync(path)) return '';
  if (!lstatSync(path).isFile()) throw Error('INVALID_FILE');
  return readFileSync(path, 'utf8');
}

function replace(path: string, value: string) {
  const tmp = path + '.' + randomUUID();
  writeFileSync(tmp, value, { flag: 'wx', mode: 0o600 });
  try { renameSync(tmp, path); } finally { if (existsSync(tmp)) unlinkSync(tmp); }
}

// 設定為主檔，最後提交。對話從主檔重新產生指示，不執行外部 Markdown。
function commit(dir: string, files: ReturnType<typeof render>) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const md = join(dir, 'AGENTS.md');
  const previous = read(md);
  replace(md, files.prompt);
  try { replace(join(dir, 'config.toml'), files.config); }
  catch (error) {
    if (previous) replace(md, previous);
    else unlinkSync(md);
    throw error;
  }
}

function decode(config: string): Selection {
  if (!config) return empty();
  const enabled = (parse(config).agents as { enabled: boolean }).enabled;
  if (!config.startsWith('# vrm-pet ') || typeof enabled !== 'boolean') throw Error('INVALID_CONFIG');
  return { enabled, rules: JSON.parse(config.split('\n')[0].slice(10)) };
}

export function initializeRoles(root: string, workspace: string) {
  const dir = directory(root, workspace);
  if (existsSync(dir)) throw Error('WORKSPACE_EXISTS');
  commit(dir, render(empty(), new Map()));
}

export function roleSettings(root: string, request: RoleRequest): RoleResult {
  const dir = directory(root, request.workspace);
  const available = catalog(request.workspace);
  const roles = [...available.values()].map(({ name, description, project }) => ({ name, description, project }));
  const version = (config: string) => hash(config + JSON.stringify([...available.values()]));
  const current = read(join(dir, 'config.toml'));
  const revision = version(current);
  if (request.action === 'read') return { roles, selection: decode(current), revision, preview: '', managed: !!current };
  if (revision !== request.revision || !request.selection) throw Error('STALE');
  const files = render(request.selection, available);
  const save = request.action === 'save';
  if (save) commit(dir, files);
  return { roles, selection: decode(files.config), revision: save ? version(files.config) : revision,
    preview: 'config.toml\n\n' + files.config + '\nAGENTS.md\n\n' + files.prompt, managed: save || !!current };
}

export function roleContext(root: string, workspace: string) {
  const config = read(join(directory(root, workspace), 'config.toml'));
  if (!config) return undefined;
  const selection = decode(config);
  const files = render(selection, selection.enabled ? catalog(workspace) : new Map());
  const agents = parse(config).agents;
  if (JSON.stringify(agents) !== JSON.stringify(parse(files.config).agents)) throw Error('ROLE_SOURCE_CHANGED');
  return { agents, prompt: files.prompt };
}
