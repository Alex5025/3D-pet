import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { catalog, commitRoles, projectChanges, projectSnapshot } from '../../scripts/project-roles.mjs';
import { checkedDirectory, codexHome, projectTrust, read } from '../../scripts/project-trust.mjs';
import { parse, stringify } from 'smol-toml';
import type { RoleRequest, RoleResult, Selection } from '../shared/subagents';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const empty = (): Selection => ({ enabled: false, rules: {} });

function directory(root: string, workspace: string) {
  const base = join(root, 'pet-workspaces');
  const dir = join(base, hash(workspace));
  checkedDirectory(base);
  return checkedDirectory(dir);
}

function render(selection: Selection, available: ReturnType<typeof catalog>, workspace: string) {
  if (typeof selection.enabled !== 'boolean' || !selection.rules || Array.isArray(selection.rules)
    || typeof selection.rules !== 'object') throw Error('INVALID_SELECTION');
  const agents: Record<string, boolean | { config_file: string }> = { enabled: selection.enabled };
  const projectAgents: typeof agents = { enabled: selection.enabled };
  const lines = ['# 桌寵子代理委派規則', ''];
  let index = 1;
  if (selection.enabled) {
    for (const [name, condition] of Object.entries(selection.rules)) {
      const role = available.get(name);
      if (!role || typeof condition !== 'string' || !condition.trim() || condition.length > 4000) throw Error('INVALID_ROLE');
      agents[name] = { config_file: role.path };
      const base = role.project ? join(workspace, '.codex') : codexHome();
      const path = relative(base, role.path).split(sep).join('/');
      projectAgents[name] = { config_file: role.project ? path : '~/.codex/' + path };
      lines.push(index++ + '. ' + condition.trim().replace(/[。.]$/, '') + '。符合此條件的任務一律交由 `' + name + '` 處理。');
    }
    for (const rule of ['主代理負責回應需求、轉交必要資料、補問及彙整結果。', '主代理不得自行執行已指定由子代理負責的操作。',
      '自訂子代理僅限使用上述清單內的角色。', '子代理執行失敗時如實回報，避免重複操作。']) lines.push(index++ + '. ' + rule);
  } else lines.push('1. 禁止使用任何子代理。');
  const rules = selection.enabled ? selection.rules : {};
  return {
    config: '# vrm-pet ' + JSON.stringify(rules) + '\n' + stringify({ agents }),
    projectConfig: stringify({ agents: projectAgents }), prompt: lines.join('\n') + '\n',
  };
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
  const files = render(empty(), new Map(), workspace);
  commitRoles(dir, workspace, files, projectChanges(projectSnapshot(workspace), files.prompt, files.projectConfig));
}

export async function roleSettings(
  root: string, request: RoleRequest, approve?: (change: string, remove: boolean) => Promise<boolean> | boolean,
): Promise<RoleResult> {
  const dir = directory(root, request.workspace);
  const available = catalog(request.workspace);
  const roles = [...available.values()].map(({ name, description, project }) => ({ name, description, project }));
  const snapshot = projectSnapshot(request.workspace);
  const version = (config: string, state: typeof snapshot) => hash(JSON.stringify([config, [...available.values()], state]));
  const current = read(join(dir, 'config.toml'));
  const revision = version(current, snapshot);
  if (request.action === 'read') return { roles, selection: decode(current), revision, preview: '', managed: !!current };
  if (revision !== request.revision || !request.selection) throw Error('STALE');
  const files = render(request.selection, available, request.workspace);
  const changes = projectChanges(snapshot, files.prompt, files.projectConfig);
  const save = request.action === 'save';
  const trust = projectTrust(request.selection.enabled ? 'add' : 'remove', request.workspace);
  if (save) {
    if (trust && await approve?.(trust.preview, trust.remove) !== true) throw Error('CANCELLED');
    if (read(join(directory(root, request.workspace), 'config.toml')) !== current ||
      !isDeepStrictEqual(projectSnapshot(request.workspace), snapshot) ||
      (trust && !isDeepStrictEqual(catalog(request.workspace), available))) throw Error('STALE');
    commitRoles(dir, request.workspace, files, changes, trust);
  }
  return { roles, selection: decode(files.config), revision: save ? version(files.config, projectSnapshot(request.workspace)) : revision,
    preview: (trust?.preview ?? '') + '.codex/config.toml\n\n' + files.projectConfig + '\nAGENTS.md\n\n' + files.prompt, managed: save || !!current };
}

export function roleContext(root: string, workspace: string) {
  const config = read(join(directory(root, workspace), 'config.toml'));
  if (!config) return undefined;
  const selection = decode(config);
  const files = render(selection, selection.enabled ? catalog(workspace) : new Map(), workspace);
  const agents = parse(config).agents;
  if (JSON.stringify(agents) !== JSON.stringify(parse(files.config).agents)) throw Error('ROLE_SOURCE_CHANGED');
  return { agents, prompt: files.prompt };
}
