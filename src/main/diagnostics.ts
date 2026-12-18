import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

const trace = new AsyncLocalStorage<string>();
export function traceRequest<T>(handler: () => T): T { return trace.run(randomUUID(), handler); }
export const currentTrace = () => trace.getStore();

// 本機彙總只保存最近 512 筆的耗時及失敗旗標，不記請求內容。
const samples: { ms: number; failed: boolean }[] = [];
let count = 0;

export function recordRequest(start: number, failed: boolean): void {
  samples[count++ % 512] = { ms: Math.ceil(performance.now() - start), failed };
}

export function requestSummary(): string {
  const times = samples.map(sample => sample.ms).sort((a, b) => a - b);
  const percentile = (fraction: number) => times[Math.ceil(times.length * fraction) - 1] ?? 0;
  const errors = samples.filter(sample => sample.failed).length;
  return `IPC total=${count} recent=${times.length} errorRate=${(errors / (times.length || 1)).toFixed(4)} p95ms=${percentile(.95)} p99ms=${percentile(.99)}`;
}
