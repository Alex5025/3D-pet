import { app, BrowserWindow, ipcMain } from 'electron';
import { join } from 'node:path';
import type { AppDialogOptions } from '../renderer/appDialog';

const activePrompts = new Set<BrowserWindow>();

/** 主程序提示框使用同一套 HTML 元件,回覆僅接受該提示視窗。 */
export function appPrompt(options: AppDialogOptions, preview?: import('../shared/chat').ChatImage): Promise<{ response: number }> {
  return new Promise((resolve) => {
    const prompt = new BrowserWindow({
      width: preview ? 640 : 480, height: preview ? 560 : 320, frame: false, resizable: false,
      minimizable: false, maximizable: false, fullscreenable: false,
      alwaysOnTop: true, show: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
      },
    });
    activePrompts.add(prompt);
    let response = options.cancelId;
    const onResponse = (event: Electron.IpcMainEvent, value: unknown): void => {
      if (!event.senderFrame || event.senderFrame !== prompt.webContents.mainFrame || event.sender !== prompt.webContents || typeof value !== 'number'
        || !Number.isInteger(value) || value < 0 || value >= options.buttons.length) return;
      response = value;
      prompt.close();
    };
    ipcMain.on('app-prompt-response', onResponse);
    const timeout = preview ? setTimeout(() => {
      if (!prompt.isDestroyed()) prompt.close();
    }, 25_000) : undefined;
    prompt.once('closed', () => {
      clearTimeout(timeout);
      activePrompts.delete(prompt);
      ipcMain.removeListener('app-prompt-response', onResponse);
      resolve({ response });
    });
    prompt.once('ready-to-show', () => { app.focus({ steal: true }); prompt.show(); prompt.focus(); });
    // 縮圖只透過該視窗的 IPC 傳送，避免寫入 URL 或瀏覽紀錄。
    if (preview) prompt.webContents.once('did-finish-load', () => {
      if (!prompt.isDestroyed()) prompt.webContents.send('app-prompt-image', preview);
    });
    const query: Record<string, string> = { options: JSON.stringify(options) };
    if (preview) query.preview = '1';
    const dev = !app.isPackaged && process.env['ELECTRON_RENDERER_URL'];
    const loading = dev
      ? prompt.loadURL(`${dev}/prompt.html?${new URLSearchParams(query)}`)
      : prompt.loadFile(join(__dirname, '../renderer/prompt.html'), { query });
    void loading.catch((error) => {
      console.error('[prompt] load failed', error);
      if (!prompt.isDestroyed()) prompt.close();
    });
  });
}
