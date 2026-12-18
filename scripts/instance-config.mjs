import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseDocument, stringify } from 'yaml';
import { projectDir, layout } from './data-dir.mjs';

import { legacyDataDir, prepareStorage } from './storage-layout.mjs';

/** 在 Vite 綁定 port 前建立可編輯的啟動設定；此處不讀角色檔。 */
export function configureInstance() {
  const paths = layout();
  prepareStorage(paths, legacyDataDir(projectDir));
  const path = paths.config;
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) {
    try {
      writeFileSync(path, stringify({ schemaVersion: 1, port: 5173, initialized: false, pets: [] }), { encoding: 'utf8', flag: 'wx' });
    } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const document = parseDocument(readFileSync(path, 'utf8'), { uniqueKeys: true });
  if (document.errors.length || document.warnings.length) throw new Error(`啟動設定格式錯誤：${path}`);
  const config = document.toJS({ maxAliasCount: 0 });
  if (!config || ![1, 2, 3].includes(config.schemaVersion) || !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) {
    throw new Error(`port 必須是 1024–65535 的整數：${path}`);
  }
  console.log(`[instance] port=${config.port}`);
  return config.port;
}
