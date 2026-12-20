import { getCallSites } from 'node:util';

// 僅輸出固定分類，不轉送網頁訊息、來源 URL、例外內容或堆疊。
const overlayEvents: [RegExp, string][] = [
  [/^\[viewer\] vrm loaded/, 'VRM_LOADED'],
  [/^\[viewer\] vrma playing/, 'VRMA_PLAYING'],
  [/^\[viewer\] alphaScan: 整個畫面/, 'NO_VISIBLE_PIXELS'],
  [/^\[viewer\] alphaScan:/, 'ALPHA_SCAN'],
  [/^\[wardrobe\]/, 'WARDROBE_LOADED'],
  [/^\[hit\]/, 'HIT_TEST'],
  [/^\[overlay\] snapshot failed/, 'SNAPSHOT_FAILED'],
  [/^\[overlay\] default pose failed/, 'DEFAULT_POSE_FAILED'],
  [/^\[overlay\] .* boot load failed, falling back/, 'BOOT_LOAD_FALLBACK'],
  [/^\[overlay\] default load failed/, 'DEFAULT_LOAD_FAILED'],
  [/^\[overlay\] vrm swap failed/, 'VRM_SWAP_FAILED'],
  [/^\[overlay\] vrma failed/, 'VRMA_FAILED'],
  [/^\[overlay\] menu avatar snapshot failed/, 'MENU_SNAPSHOT_FAILED'],
  [/^\[overlay\] dropped file failed/, 'DROP_FAILED'],
  [/^VIEWER_DISPOSE_FAILED$/, 'VIEWER_DISPOSE_FAILED'],
  [/Electron Security Warning.*Content-Security-Policy/, 'ELECTRON_CSP_WARNING'],
  [/^Electron Security Warning/, 'ELECTRON_SECURITY_WARNING'],
  [/^\[vite\] connecting/, 'VITE_CONNECTING'],
  [/^\[vite\] connected/, 'VITE_CONNECTED'],
  [/^THREE.WebGLRenderer: Context Lost/, 'WEBGL_CONTEXT_LOST'],
  [/^THREE.GLTFLoader/, 'GLTF_LOADER'],
  [/^THREE\./, 'THREE_JS'],
  [/^VRM/, 'VRM'],
  [/^Failed to load resource/, 'RESOURCE_LOAD_FAILED'],
  [/^Uncaught TypeError/, 'TYPE_ERROR'],
  [/^Uncaught/, 'UNCAUGHT_EXCEPTION'],
];

class OverlayEvent {
  constructor(readonly summary: string) {}
}

export function logOverlayMessage({ message, level, sourceId, lineNumber }: Electron.WebContentsConsoleMessageEventParams): void {
  const reason = overlayEvents.find(([pattern]) => pattern.test(message))?.[1] ?? 'UNCLASSIFIED';
  const source = reason.startsWith('ELECTRON_') || sourceId.startsWith('node:electron') ? 'electron'
    : sourceId.includes('/@vite/') ? 'vite'
    : sourceId.includes('/node_modules/') ? 'dependency'
    : /\/(main|viewer)\.ts(?:\?|$)/.exec(sourceId)?.[1] ?? 'renderer';
  const line = Number.isSafeInteger(lineNumber) && lineNumber > 0 ? lineNumber : 0;
  const log = level === 'error' ? console.error : level === 'warning' ? console.warn : console.log;
  log(new OverlayEvent(`OVERLAY_MESSAGE ${reason} source=${source} line=${line}`));
}

const mainCodes = new Set([
  'POSE_SAVE_FAILED', 'OVERLAY_CRASH', 'OVERLAY_RETRY_EXHAUSTED', 'IPC_REQUEST_FAILED',
  'HISTORY_READ_FAILED', 'HISTORY_RESET_FAILED', 'DRAG_MONITOR_UNAVAILABLE',
  'CLEANUP_BACKGROUND_FAILED', 'CLEANUP_AGENTS_FAILED', 'CLEANUP_CONFIG_FAILED', 'CLEANUP_WINDOWS_FAILED',
]);

const mainEvents = new Map([
  ['[main] 狀態通知失敗', 'NOTIFY_FAILED'],
  ['[main] 關閉角色失敗', 'PET_CLOSE_FAILED'],
  ['[main] 資源清理失敗', 'CLEANUP_FAILED'],
  ['[main] 參考檔不存在,略過:', 'REFERENCE_MISSING'],
  ['[storage] 清理失敗', 'PRUNE_FAILED'],
  ['[prompt] load failed', 'LOAD_FAILED'],
  ['[history] 保留未匹配的舊專案綁定', 'UNMATCHED_BINDINGS'],
  ['[history] 解除附庫失敗', 'DETACH_FAILED'],
  ['[history] 關閉連線失敗', 'CLOSE_FAILED'],
  ['[history] 待寫回合已提交，暫存清理失敗', 'PENDING_CLEANUP_FAILED'],
  ['[history] 待寫回合無法讀取，保留原檔', 'PENDING_READ_FAILED'],
  ['[history] 待寫回合復原失敗', 'PENDING_RECOVERY_FAILED'],
  ['[history] 無法顯示儲存失敗提示', 'NOTIFY_FAILED'],
  ['[history] 待寫回合無法暫存', 'PENDING_SAVE_FAILED'],
  ['[history] 退出前仍無法暫存回合', 'EXIT_SAVE_FAILED'],
]);

export function logSummary(level: string, first: unknown, second: unknown): string {
  if (first instanceof OverlayEvent) return first.summary;
  const tag = typeof first === 'string' ? first : '';
  if (mainCodes.has(tag)) return tag;
  const tier = /^\[power\] 功率檔位 → (normal|eco|critical|suspended)\(/.exec(tag)?.[1];
  if (tier) return `[power] tier=${tier}`;
  const scope = /^\[(?:agent|claude|codex|history|main|perf|pet-house|petTools|power|prompt|storage)\]/.exec(tag)?.[0] ?? 'MAIN_EVENT';
  let reason = mainEvents.get(tag);
  if (scope === '[agent]' && typeof second === 'string' &&
    /^(?:(?:CANCEL|CLOSE|DISPOSE|RESUME|SHUTDOWN)_FAILED|AGENT_MODELS_(?:ENDPOINT|TIMEOUT|HTTP_\d{3}|FAILED))$/.test(second)) {
    reason = second;
  } else if (scope === '[history]' && typeof second === 'string' &&
    /^HISTORY_(TURN_CONFLICT|TEMPORARILY_UNAVAILABLE|WRITE_FAILED)$/.test(second)) {
    reason = second;
  } else if (scope === 'MAIN_EVENT') {
    if (/console-message/.test(tag) && /deprecat/i.test(tag)) reason = 'CONSOLE_MESSAGE_DEPRECATED';
    else if (/DeprecationWarning/.test(tag)) reason = 'DEPRECATION_WARNING';
    else if (/ExperimentalWarning/.test(tag)) reason = 'EXPERIMENTAL_WARNING';
    else if (/MaxListenersExceededWarning/.test(tag)) reason = 'MAX_LISTENERS_EXCEEDED';
  } else {
    reason ??= /^\[[a-zA-Z-]+\] (CONFIG_CLEANUP|REQUEST_DENIED|CHARACTER_STORAGE_FAILED|(?:GROUP_STOP|TREE_STOP|PERM_SOCKET|SOCKET|CONTEXT|RESUME|UNSUBSCRIBE)_FAILED)$/.exec(tag)?.[1];
  }
  const error = first instanceof Error ? first : second instanceof Error ? second : undefined;
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  const cause = typeof code === 'string' && /^(EACCES|EPERM|ENOENT|ENOSPC|EBUSY|EIO|ETIMEDOUT|SQLITE_(BUSY|LOCKED|FULL|READONLY|CORRUPT))$/.test(code)
    ? code : error instanceof TypeError ? 'TYPE_ERROR' : error ? 'ERROR' : undefined;
  const fields = [scope, reason, cause].filter(Boolean);
  if (level !== 'log' && (!reason || scope === 'MAIN_EVENT')) {
    const caller = getCallSites(3)[2];
    if (caller) fields.push(`source=${caller.scriptName.startsWith('node:') ? 'node' : 'main'} line=${caller.lineNumber}`);
  }
  return fields.join(' ');
}
