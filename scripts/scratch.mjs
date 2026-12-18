import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const testRoot = join(process.platform === 'win32' ? tmpdir() : '/tmp', '3D-pet', 'cache-for-ai');
mkdirSync(testRoot, { recursive: true });

export function testEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(VRM_PET_|OPENAI_|ANTHROPIC_|ELECTRON_|NODE_OPTIONS|CLAUDE_|CODEX_)/i.test(key)));
}
