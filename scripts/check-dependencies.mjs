import { existsSync, readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const packages = read('package-lock.json').packages;
const licenses = new Map();
const installed = process.argv.includes('--installed');
for (const [path, entry] of Object.entries(packages)) {
  if (!path) continue;
  const name = entry.name ?? path.split('node_modules/').at(-1);
  const registry = 'https://registry.npmjs.org/';
  const tarball = name.split('/').at(-1) + '-' + entry.version + '.tgz';
  if (!path.startsWith('node_modules/') || path.split('/').some(part => !/^@?[\w.-]+$/.test(part) || part === '..')
    || !/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)
    || entry.resolved !== registry + name + '/-/' + tarball
    || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity)) {
    throw Error(path + ' 來源、版本或 SHA-512 完整性資料不符');
  }
  if (typeof entry.license !== 'string' || !entry.license.trim()) throw Error(path + ' 未宣告授權');
  licenses.set(entry.license, (licenses.get(entry.license) ?? 0) + 1);
  if (!installed) continue;
  const manifest = path + '/package.json';
  if (entry.optional && !existsSync(manifest)) continue;
  const actual = read(manifest);
  if (actual.name !== name || actual.version !== entry.version || actual.license !== entry.license) {
    throw Error(path + ' 安裝套件名稱、版本或授權與鎖檔不符');
  }
}
if (!licenses.size) throw Error('鎖檔缺少依賴資料');
console.log('套件來源與授權統計', Object.fromEntries(licenses));
