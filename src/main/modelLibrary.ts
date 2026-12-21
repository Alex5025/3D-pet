import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative } from 'node:path';
import { readModelFile } from './modelFile';

interface Entry { path: string; key: string }

async function identify(path: string): Promise<Entry> {
  const s = await lstat(path, { bigint: true });
  if (!s.isFile() || await realpath(path) !== path) throw Error('MODEL_CHANGED');
  const key = createHash('sha256').update(JSON.stringify([path, ...[s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String)])).digest('hex');
  return { path, key };
}

// 只取 GLB 內的圖片，忽略外部網址與其他緩衝區。
function embedded(bytes: Buffer): string | undefined {
  const end = 20 + bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2
    || bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a
    || end + 8 > bytes.length || bytes.readUInt32LE(end + 4) !== 0x004e4942) throw Error('MODEL_FORMAT');
  const doc = JSON.parse(bytes.toString('utf8', 20, end));
  const ext = doc.extensions;
  if (!ext?.VRMC_vrm && !ext?.VRM) throw Error('MODEL_FORMAT');
  const index = ext.VRMC_vrm?.meta?.thumbnailImage ?? doc.textures?.[ext.VRM?.meta?.texture]?.source;
  if (!Number.isInteger(index)) return;
  const image = doc.images?.[index];
  const view = doc.bufferViews?.[image?.bufferView];
  if (!view || view.buffer !== 0 || !['image/png', 'image/jpeg'].includes(image.mimeType)) return;
  const offset = view.byteOffset ?? 0;
  const length = view.byteLength;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1
    || length > 8 * 1024 * 1024 || offset + length > bytes.readUInt32LE(end)
    || end + 8 + offset + length > bytes.length) return;
  return 'data:' + image.mimeType + ';base64,' + bytes.toString('base64', end + 8 + offset, end + 8 + offset + length);
}

const prefix = 'data:image/png;base64,';
function validPng(data: Buffer): boolean {
  return data.length >= 24 && data.length <= 256 * 1024 && data.readBigUInt64BE() === 0x89504e470d0a1a0an
    && data.readUInt32BE(16) <= 512 && data.readUInt32BE(20) <= 512;
}

export function createModelLibrary(modelsDir: () => string, cacheDir: () => string) {
  const entries = new Map<string, Entry>();
  const cacheFile = (key: string) => join(cacheDir(), 'model-thumbnails-v2', key + '.png');
  async function list() {
    const root = await realpath(modelsDir());
    const rows: { id: string; name: string; folder: string }[] = [];
    const next = new Map<string, Entry>();
    async function walk(dir: string) {
      if (await realpath(dir) !== dir) return;
      for (const item of await readdir(dir, { withFileTypes: true })) {
        const path = join(dir, item.name);
        if (item.isDirectory()) {
          await walk(path).catch(() => undefined);
        } else if (item.isFile() && extname(path).toLowerCase() === '.vrm') {
          const entry = await identify(path).catch(() => null);
          if (!entry) continue;
          const id = randomUUID();
          next.set(id, entry);
          rows.push({ id, name: item.name, folder: relative(root, dir) });
        }
      }
    }
    await walk(root);
    entries.clear();
    next.forEach((value, key) => entries.set(key, value));
    return rows.sort((a, b) => a.name.localeCompare(b.name) || a.folder.localeCompare(b.folder));
  }
  async function resolve(id: string) {
    const entry = entries.get(id);
    if (!entry || (await identify(entry.path)).key !== entry.key) throw Error('MODEL_CHANGED');
    return entry;
  }
  async function thumbnail(id: string, render: boolean) {
    const { key, path } = await resolve(id);
    if (!render) {
      const file = cacheFile(key);
      const info = await lstat(file).catch(() => null);
      if (info?.isFile() && info.size <= 256 * 1024) {
        const png = await readFile(file).catch(() => null);
        if (png && validPng(png)) return prefix + png.toString('base64');
      }
    }
    const bytes = await readModelFile(path);
    await resolve(id);
    return render ? bytes : embedded(bytes) ?? bytes;
  }
  async function save(id: string, url: string) {
    if (typeof url !== 'string' || url.length > 360000 || !url.startsWith(prefix)) return false;
    const png = Buffer.from(url.slice(prefix.length), 'base64');
    if (!validPng(png)) return false;
    const file = cacheFile((await resolve(id)).key);
    await mkdir(dirname(file), { recursive: true });
    const temp = file + '.' + randomUUID();
    try {
      await writeFile(temp, png, { flag: 'wx' });
      await rename(temp, file);
      return true;
    } finally { await rm(temp, { force: true }); }
  }
  return { list, resolve, thumbnail, save };
}
