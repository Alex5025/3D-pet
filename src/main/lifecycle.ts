import { app, type BrowserWindow, type Input } from 'electron';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { t } from '../shared/i18n';
import { appPrompt } from './appPrompt';
import { createResourceScope } from './resourceScope';
import type { PetProfile } from './runtimeTypes';

export interface LifecycleDeps {
  readonly confirmExit: (exit: () => void) => void;
  readonly stopBackground: () => void;
  readonly stopAgents: () => void;
  readonly closeWindows: () => void;
  readonly persistConfigSync: () => void;
  readonly pets: Map<string, PetProfile>;
}

/** lifecycle 的狀態與資源由此實例管理；建立時不註冊 IPC 或啟動背景工作。 */
export function createLifecycle(deps: LifecycleDeps) {
  const scope = createResourceScope();

  let shuttingDown = false;
  function shutdownSync(): void {
    if (shuttingDown) return;
    shuttingDown = true;
    // 每項各自隔離：某個外部程序或 watcher 清理失敗，不可阻止設定落盤與 app 結束／重啟。
    const cleanup = (label: string, action: () => void): void => {
      try { action(); } catch { console.error(`CLEANUP_${label.toUpperCase()}_FAILED`); }
    };
    cleanup('background', deps.stopBackground);
    cleanup('agents', deps.stopAgents);
    cleanup('config', deps.persistConfigSync);
    cleanup('windows', deps.closeWindows);
  }

  function quitApp(): void {
    deps.confirmExit(() => { shutdownSync(); app.exit(0); });
  }

  function restartApp(): void {
    deps.confirmExit(relaunch);
  }

  function relaunch(): void {
    deps.persistConfigSync();
    shutdownSync();
    if (app.isPackaged) {
      app.relaunch();
    } else {
      const scriptPath = join(app.getAppPath(), 'scripts/restart-dev.mjs');
      const child = spawn(process.env['VRM_PET_NODE'] || process.env['npm_node_execpath'] || 'node', [scriptPath, String(process.pid), app.getAppPath()], {
        cwd: app.getAppPath(), detached: true, stdio: 'ignore', windowsHide: true,
      });
      child.unref();
    }
    app.exit(0);
  }

  // 只在應用程式的前景視窗攔截 ⌘Q，保留選單與系統結束流程。
  const quitBindings = new Set<() => void>();
  scope.add(() => quitBindings.forEach(unbind => unbind()));
  function bindHoldToQuit(_event: Electron.Event, win: BrowserWindow): void {
    const contents = win.webContents;
    const holdMs = 1200;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function cancel(): void {
      if (!timer) return;
      scope.clearTimeout(timer);
      timer = undefined;
      if (!contents.isDestroyed()) {
        contents.setIgnoreMenuShortcuts(false);
        contents.send('quit-hint', '', 0);
      }
    }
    function handleKey(_event: Electron.Event, input: Input): void {
      // 注音等輸入法可能回傳非拉丁字元；其他拉丁鍵盤配置仍依實際字母判斷。
      const q = input.key.toLowerCase() === 'q' || (input.code === 'KeyQ' && !/^[a-z]$/i.test(input.key));
      const shortcut = q && input.meta && !input.alt && !input.control && !input.shift;
      if (input.type === 'keyUp') {
        if (q || input.code === 'KeyQ' || !input.meta || input.key === 'Meta') cancel();
        return;
      }
      if (!shortcut) { cancel(); return; }
      if (timer || input.isAutoRepeat || quitPromptOpen || shuttingDown || !win.isFocused()) return;
      // preventDefault 可能讓 Electron 略過配對的 keyUp，導致短按被當成長按。
      contents.setIgnoreMenuShortcuts(true);
      contents.send('quit-hint', t('quit.hold'), holdMs);
      timer = scope.timeout(() => {
        cancel();
        if (win.isFocused() && !quitPromptOpen && !shuttingDown) quitApp();
      }, holdMs);
    }
    contents.on('before-input-event', handleKey);
    win.on('blur', cancel);
    contents.on('did-start-loading', cancel);
    function unbind(): void {
      cancel();
      win.off('blur', cancel);
      contents.off('before-input-event', handleKey);
      contents.off('did-start-loading', cancel);
      contents.off('destroyed', unbind);
      quitBindings.delete(unbind);
    }
    contents.once('destroyed', unbind);
    quitBindings.add(unbind);
  }

  let quitPromptOpen = false;
  function start() {
    if (!scope.start()) return;

    if (process.platform === 'darwin') {
      scope.listen(app, 'browser-window-created', bindHoldToQuit);
    }

    if (process.platform !== 'win32') {
      // 開發啟動器要求重啟時先保存資料；Vite 結束後無法再載入離開確認視窗。
      for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) {
        scope.listen(process, signal, () => { shutdownSync(); app.exit(0); });
      }
    }

    scope.listen(app, 'window-all-closed', () => { /* 常駐 */ });

    scope.listen(app, 'before-quit', (event: Electron.Event) => {
      if (quitPromptOpen) { event.preventDefault(); return; }
      event.preventDefault();
      quitPromptOpen = true;
      app.focus({ steal: true }); // 背景 app(dock 隱藏)的 dialog 會被壓在其他視窗底下
      const awake = [...deps.pets.values()].filter((profile) => profile.enabled).length;
      void appPrompt({
        buttons: [t('quit.cancel'), t('quit.confirm')],
        cancelId: 0, // Esc / ⌘. 等同取消
        message: t('quit.message'),
        detail: t('quit.detail', { n: awake }),
      }).then(({ response }) => {
        quitPromptOpen = false;
        // 確認後走 app.exit(同 Tray 慣例):不再回到 before-quit,清理自己做
        if (response === 1) quitApp();
      }).catch(() => { quitPromptOpen = false; });
    });
  }
  return {
    quitApp,
    get restartApp() { return restartApp; },
    get shutdownSync() { return shutdownSync; },
    start,
    dispose: () => scope.dispose(),
  };
}
export type Lifecycle = ReturnType<typeof createLifecycle>;
