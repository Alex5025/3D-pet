import { homedir, tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { existsSync, realpathSync, statSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, unlinkSync, constants, linkSync, mkdtempSync, rmSync, lstatSync } from 'node:fs';
import { join, resolve, win32, dirname, basename, isAbsolute, relative, sep } from 'node:path';
import { parseDocument } from 'yaml';

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export function productionDataDir(env = process.env, platform = process.platform, home = homedir()) {
  if (platform === 'win32') return win32.join(env.APPDATA || win32.join(home, 'AppData', 'Roaming'), 'VRM Pet');
  return join(platform === 'darwin' ? join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || join(home, '.config'), 'VRM Pet');
}
export function isWorktree(root) {
  try { return statSync(join(root, '.git')).isFile(); } catch { return false; }
}
// 解析尚未建立的子目錄時，仍檢查已存在的上層符號連結。
function canonical(path) {
  const absolute = resolve(path);
  if (lstatSync(absolute, { throwIfNoEntry: false })) return realpathSync.native(absolute);
  if (dirname(absolute) === absolute) throw new Error('找不到路徑根目錄');
  return join(canonical(dirname(absolute)), basename(absolute));
}

export function configArgument(argv) {
  const values = [];
  for (const [index, arg] of argv.entries()) {
    if (arg === '--app-config') values.push(argv[index + 1]);
    if (arg.startsWith('--app-config=')) values.push(arg.slice(13));
  }
  if (values.length > 1) throw new Error('--app-config 不可重複');
  if (values.length && !isAbsolute(values[0] ?? '')) throw new Error('--app-config 必須為絕對路徑');
  return values[0];
}

export function storageLayout(root, env = process.env, packaged = false, platform = process.platform, home = homedir(), argv = process.argv.slice(1)) {
  const product = productionDataDir(env, platform, home);
  const override = configArgument(argv) ?? env.VRM_PET_APP_CONFIG;
  const inherited = !packaged && isWorktree(root) && env.VRM_PET_DATA_DIR &&
    resolve(env.VRM_PET_DATA_DIR) === resolve(legacyDataDir(root, { ...env, VRM_PET_DATA_DIR: undefined }, platform));
  const local = !packaged || !!env.VRM_PET_DATA_DIR;
  let base = env.VRM_PET_DATA_DIR && !inherited ? resolve(env.VRM_PET_DATA_DIR) : local ? resolve(root) : product;
  const config = override ?? join(base, local ? 'runtime_data' : 'runtime-data', 'app.yaml');
  if (!isAbsolute(config)) throw new Error('啟動設定必須為絕對路徑');
  const check = path => {
    if (packaged) return;
    const normalize = value => platform === 'darwin' || platform === 'win32' ? canonical(value).toLowerCase() : canonical(value);
    const diff = relative(normalize(product), normalize(path));
    if (!(diff === '..' || diff.startsWith('..' + sep) || isAbsolute(diff))) throw new Error('開發版不可使用正式版資料目錄');
  };
  check(config);
  if (override && !existsSync(config)) throw new Error('指定的啟動設定不存在');
  const boot = existsSync(config) ? validateConfig(config) : undefined;
  if (boot?.dataDir !== undefined && (boot.schemaVersion !== 3 || typeof boot.dataDir !== 'string' || !isAbsolute(boot.dataDir))) {
    throw new Error('dataDir 只適用於第三版設定且須為絕對路徑');
  }
  const runtime = resolve(boot?.dataDir ?? dirname(config));
  if (override || boot?.dataDir) base = runtime;
  const instance = override || boot?.dataDir ? join(runtime, 'instances') : join(base, '3D-pet', 'instances');
  const paths = { base, runtime, instance, config, database: join(runtime, 'history.sqlite'),
    logs: join(instance, 'logs'), pid: join(instance, 'pet-system.pid'), cache: join(instance, 'Cache'), temp: join(instance, 'temp') };
  for (const path of Object.values(paths)) check(path);
  return paths;
}
export function legacyDataDir(root, env = process.env, platform = process.platform) {
  if (env.VRM_PET_DATA_DIR) return resolve(env.VRM_PET_DATA_DIR);
  if (!isWorktree(root)) return resolve(root);
  const key = createHash('sha256').update(realpathSync(root)).digest('hex');
  return platform === 'win32' ? win32.join(env.TEMP || env.TMP || tmpdir(), '3D-pet', 'instances', key) : join('/tmp/3D-pet/instances', key);
}
export function assertStopped(pidPath) {
  if (!existsSync(pidPath)) return;
  const pid = Number(readFileSync(pidPath, 'utf8').trim());
  if (!Number.isSafeInteger(pid) || pid <= 1) return;
  try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return; throw error; }
  throw new Error(`實例仍在執行（PID ${pid}），請先結束：${pidPath}`);
}
function validateConfig(path) {
  const document = parseDocument(readFileSync(path, 'utf8'), { uniqueKeys: true });
  if (document.errors.length || document.warnings.length) throw new Error(`遷移來源 YAML 無效：${path}`);
  const value = document.toJS({ maxAliasCount: 0 });
  if (![1, 2, 3].includes(value?.schemaVersion) || !Number.isInteger(value.port) || value.port < 1024 || value.port > 65535 || (value.schemaVersion !== 3 && !Array.isArray(value.pets))) throw new Error(`遷移來源設定無效：${path}`);
  return value;
}
/** 發布前先寫來源標記；重試不覆蓋新設定，對話匯入由 SQLite 記錄去重。 */
export function prepareStorage(layout, legacy, now = Date.now()) {
  mkdirSync(layout.runtime, { recursive: true });
  for (const dir of [layout.logs, layout.temp, layout.cache]) mkdirSync(dir, { recursive: true });
  const source = join(legacy, 'runtime-data');
  const oldConfig = join(source, 'app.yaml');
  const marker = join(layout.runtime, 'migration-source.json');
  if (resolve(source) !== resolve(layout.runtime) && !existsSync(layout.config) && existsSync(oldConfig)) {
    assertStopped(join(source, 'pet-system.pid'));
    assertStopped(join(legacy, '3D-pet', 'instances', 'pet-system.pid'));
    validateConfig(oldConfig);
    // 已有 marker 必須與來源一致，避免重試時混用另一實例。
    if (existsSync(marker) && JSON.parse(readFileSync(marker, 'utf8')).source !== source) throw new Error('遷移來源與既有紀錄不符');
    // 同一代來源先完整複製、比對，再以設定檔作為發布完成標記。
    const pending = 'history.sqlite.pending';
    const entries = directory => {
      const path = join(directory, pending);
      if (!existsSync(path)) return [];
      if (!lstatSync(path).isDirectory()) throw new Error('待寫目錄無效');
      return readdirSync(path, { withFileTypes: true }).filter(entry => entry.isFile() && /^[a-f0-9]{64}\.json$/.test(entry.name))
        .map(entry => join(pending, entry.name)).sort();
    };
    const files = () => ['history.sqlite', 'history.sqlite-wal', 'history.sqlite-shm', 'history.sqlite-journal', ...entries(source), 'app.yaml'];
    const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
    const snapshot = () => Object.fromEntries(files().filter(name => existsSync(join(source, name)))
      .map(name => [name, digest(join(source, name))]));
    const staging = mkdtempSync(join(layout.runtime, '.migration-'));
    try {
      const hashes = snapshot();
      const previous = existsSync(marker) ? JSON.parse(readFileSync(marker, 'utf8')).hashes : null;
      if (previous && JSON.stringify(previous) !== JSON.stringify(hashes)) throw new Error('遷移來源已變更，保留資料等待核對');
      if (entries(layout.runtime).some(name => !hashes[name])) throw new Error('遷移目標已有其他待寫資料');
      for (const name of files()) {
        const to = join(layout.runtime, name);
        if (existsSync(to) && (!previous || !hashes[name] || digest(to) !== hashes[name])) throw new Error('遷移目標已有不同資料');
        if (!hashes[name]) continue;
        const file = join(staging, name);
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        copyFileSync(join(source, name), file, constants.COPYFILE_EXCL);
        if (digest(file) !== hashes[name]) throw new Error('遷移複製驗證失敗');
      }
      validateConfig(join(staging, 'app.yaml'));
      assertStopped(join(source, 'pet-system.pid'));
      assertStopped(join(legacy, '3D-pet', 'instances', 'pet-system.pid'));
      if (JSON.stringify(snapshot()) !== JSON.stringify(hashes)) throw new Error('遷移時來源異動');
      if (!existsSync(marker)) {
        const file = join(staging, 'marker');
        writeFileSync(file, JSON.stringify({ source, hashes }));
        linkSync(file, marker);
      }
      for (const name of Object.keys(hashes)) {
        const to = join(layout.runtime, name);
        mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
        if (!existsSync(to)) linkSync(join(staging, name), to);
        if (digest(to) !== hashes[name]) throw new Error('遷移發布驗證失敗');
      }
    } finally { rmSync(staging, { recursive: true, force: true }); }
  }
  if (existsSync(marker)) {
    const savedSource = JSON.parse(readFileSync(marker, 'utf8')).source;
    if (savedSource !== source) throw new Error('遷移來源與既有紀錄不符');
    for (const file of existsSync(savedSource) ? readdirSync(savedSource) : []) {
      if (!/^pet-system(?:-restart)?\.log$/.test(file)) continue;
      const path = join(savedSource, file);
      const modified = statSync(path).mtimeMs;
      if (modified < now - RETENTION_MS) continue;
      const target = join(layout.logs, `legacy-${file.slice(0, -4)}-${new Date(modified).toISOString().slice(0, 10)}.log`);
      if (!existsSync(target)) copyFileSync(path, target, constants.COPYFILE_EXCL);
    }
  }
  pruneLogs(layout.logs, now);
}
export function pruneLogs(directory, now = Date.now()) {
  if (!existsSync(directory)) return;
  for (const file of readdirSync(directory)) {
    const match = /^(?:main|launcher|restart|legacy-pet-system(?:-restart)?)-(\d{4}-\d{2}-\d{2})\.log$/.exec(file);
    // 當日日誌以 UTC 日界判定；不碰未知檔案。
    if (match && Date.parse(`${match[1]}T00:00:00Z`) + 86400000 <= now - RETENTION_MS) unlinkSync(join(directory, file));
  }
}
