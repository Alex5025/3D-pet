import { configureInstance } from './scripts/instance-config.mjs';
import { resolve } from 'node:path';
import { createReadStream, readFileSync } from 'node:fs';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

const defaultVrm = resolve(__dirname, 'models/AvatarSample_A.vrm');

const rendererPages = {
  index: resolve(__dirname, 'src/renderer/index.html'),
  settings: resolve(__dirname, 'src/renderer/settings.html'),
  control: resolve(__dirname, 'src/renderer/control.html'),
  prompt: resolve(__dirname, 'src/renderer/prompt.html'),
  petHouse: resolve(__dirname, 'src/renderer/petHouse.html'),
};

/** 開發時僅為 Vite 熱更新開放實際監聽的埠，建置後不保留 WebSocket 例外。 */
function rendererPolicyPlugin(): Plugin {
  return {
    name: 'renderer-content-security-policy',
    transformIndexHtml(_html, context) {
      if (!Object.values(rendererPages).includes(resolve(context.filename))) return;
      const address = context.server?.httpServer?.address();
      const hmr = address && typeof address === 'object' ? ` ws://127.0.0.1:${address.port}` : '';
      const content = [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:", `connect-src 'self' blob:${hmr}`,
        "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-src 'none'",
      ].join('; ');
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }];
    },
  };
}

/** 不依賴 src/renderer/public 的 symlink；Windows checkout 也能得到真正的 VRM。 */
function defaultVrmPlugin(): Plugin {
  return {
    name: 'default-vrm',
    configureServer(server) {
      server.middlewares.use('/AvatarSample_A.vrm', (_request, response) => {
        response.setHeader('Content-Type', 'model/gltf-binary');
        createReadStream(defaultVrm).pipe(response);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'AvatarSample_A.vrm',
        source: readFileSync(defaultVrm),
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  main: {
    build: {
      lib: { entry: resolve(__dirname, 'src/main/index.ts') },
      rollupOptions: { external: ['electron', 'better-sqlite3'] }
    }
  },
  preload: {
    build: {
      lib: { entry: resolve(__dirname, 'src/preload/index.ts') },
      rollupOptions: { external: ['electron', 'better-sqlite3'] }
    }
  },
  renderer: {
    server: command === 'serve' ? { host: '127.0.0.1', port: configureInstance(), strictPort: false } : undefined,
    root: resolve(__dirname, 'src/renderer'),
    publicDir: false,
    plugins: [rendererPolicyPlugin(), defaultVrmPlugin()],
    build: {
      rollupOptions: {
        input: rendererPages
      }
    }
  }
}));
