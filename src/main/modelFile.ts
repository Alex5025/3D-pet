import { open } from 'node:fs/promises';
import { extname } from 'node:path';

/** 以同一描述符查大小並限量讀取，檔案中途增長也不超額分配。 */
export async function readModelFile(path: string, pose = false): Promise<Buffer> {
  if (extname(path).toLowerCase() !== (pose ? '.vrma' : '.vrm')) throw Error('MODEL_FORMAT');
  const file = await open(path, 'r');
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size > (pose ? 32 : 256) * 1024 * 1024) throw Error('MODEL_SIZE');
    const bytes = Buffer.alloc(stats.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw Error('MODEL_CHANGED');
      offset += bytesRead;
    }
    return bytes;
  } finally { await file.close(); }
}
