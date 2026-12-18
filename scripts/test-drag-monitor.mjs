import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const output = await build({ entryPoints: ['src/main/dragMonitor.ts'], platform: 'node', bundle: true, write: false,
  format: 'cjs', define: { 'process.platform': '"darwin"' } });
const require = createRequire(import.meta.url);
const module = {};
const timers = new Map();
const warnings = [];
let child;
let attempts = 0;
function spawn() {
  if (++attempts === 1) throw new Error('模擬同步失敗');
  child = Object.assign(new EventEmitter(), { kill() {}, stdout: attempts === 2 ? null : new PassThrough() });
  return child;
}
runInNewContext(output.outputFiles[0].text, {
  module, require: name => name === 'node:child_process' ? { spawn } : require(name),
  console: { error: value => warnings.push(value) },
  setTimeout(callback, ms) { timers.set(ms, callback); return ms; },
  clearTimeout(ms) { timers.delete(ms); },
});
const monitor = module.exports.createDragMonitor({ onStart() {}, onEnd() {} });
for (const delay of [1000, 2000, 4000]) {
  assert.deepEqual([...timers.keys()], [delay]);
  const callback = timers.get(delay);
  timers.delete(delay);
  callback();
  child.emit('error', new Error('模擬啟動錯誤'));
  child.emit('exit', 1);
}
assert.equal(attempts, 4);
assert.equal(timers.size, 0);
assert.deepEqual(warnings, ['DRAG_MONITOR_UNAVAILABLE']);
monitor.setActive(false);
monitor.setActive(true);
child.emit('exit', 1);
monitor.dispose();
assert.equal(timers.size, 0);
console.log('通過：監控同步失敗、無輸出、重複事件、退避、停止與清理');
