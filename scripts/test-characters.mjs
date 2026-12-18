import { testRoot, testEnvironment } from './scratch.mjs';
import { build } from 'esbuild';
import { rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const scratch = mkdtempSync(join(testRoot, 'character-tests-'));
const output = join(scratch, 'tests.cjs');
try {
  await build({ entryPoints: ['src/main/characterStore.test.ts'], outfile: output, bundle: true, platform: 'node', logLevel: 'silent', plugins: [{ name: 'sqlite', setup(b) { b.onResolve({ filter: /^better-sqlite3$/ }, () => ({ path: require.resolve('better-sqlite3'), external: true })); } }] });
  execFileSync(require('electron'), [output], { stdio: 'inherit', env: { ...testEnvironment(), ELECTRON_RUN_AS_NODE: '1' } });
} finally { rmSync(scratch, { recursive: true, force: true }); }
