// 全域檔案只透過固定入口操作。status 只列數量與狀態，不輸出其他專案或角色內容。
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { globalConfig, projectDirectory, projectTrust, read } from './project-trust.mts';
import { catalog } from './project-roles.mts';

const [action, workspace, option, ...extra] = process.argv.slice(2);
if (!['add', 'remove', 'status'].includes(action) || !workspace || extra.length ||
    (option !== undefined && (option !== '--preview' || action === 'status'))) {
  throw Error('用法：node scripts/codex-trust.mjs add|remove|status <專案絕對路徑> [--preview]');
}
try {
  if (action === 'status') {
    const local = projectDirectory(workspace);
    const roles = [...catalog(workspace).values()];
    console.log(JSON.stringify({
      globalAgents: roles.filter(role => !role.project).length,
      projectAgents: roles.filter(role => role.project).length,
      trusted: parse(read(globalConfig())).projects?.[workspace]?.trust_level === 'trusted',
      projectRules: existsSync(join(workspace, 'AGENTS.md')),
      projectConfig: existsSync(join(local, 'config.toml')),
    }));
  } else {
    const change = projectTrust(action, workspace);
    if (change && !option) change.apply();
    console.log(change?.preview ?? '無需變更');
  }
} catch (error) {
  console.error('操作失敗', /^[A-Z_]+$/.test(error.message) ? error.message : '請檢查目錄、權限與 TOML 格式');
  process.exitCode = 1;
}
