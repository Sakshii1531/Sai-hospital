/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Every file under a folder, as site paths (/icons/icon-192.png). */
function listFiles(dir: string, base = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(path.join(dir, entry.name), `${base}/${entry.name}`)
      : [`${base}/${entry.name}`],
  );
}

const pushSource = () => readFileSync(path.resolve(import.meta.dirname, 'pwa/push.js'), 'utf8');

/** In development /sw.js only handles notifications: caching would fight hot reload. */
function devPushWorker(): Plugin {
  return {
    name: 'sai-dev-push-worker',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Cache-Control', 'no-store');
        res.end(pushSource());
      });
    },
  };
}

/**
 * Builds the service worker (pwa/sw.js → dist/sw.js) with the list of files to precache: every
 * file of this build (all page chunks, so the whole app opens offline) plus the public folder
 * (icons, manifest). The version id changes whenever any file does, which installs the update.
 */
function pwaServiceWorker(): Plugin {
  const publicDir = path.resolve(import.meta.dirname, 'public');
  return {
    name: 'sai-pwa-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle)
        .filter((file) => !file.endsWith('.map'))
        .map((file) => `/${file}`);
      const publicFiles = listFiles(publicDir);
      const files = [...new Set(['/index.html', ...built, ...publicFiles])].sort();
      // Built file names carry a content hash; public files don't, so hash their contents.
      const hash = createHash('sha256').update(files.join('\n'));
      for (const file of publicFiles) hash.update(readFileSync(path.join(publicDir, file)));
      const version = hash.digest('hex').slice(0, 12);
      const source = readFileSync(path.resolve(import.meta.dirname, 'pwa/sw.js'), 'utf8')
        .replace('self.__PRECACHE_MANIFEST__', JSON.stringify(files))
        .replace('__BUILD_ID__', version);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `${source}\n${pushSource()}` });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pwaServiceWorker(), devPushWorker()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  server: {
    port: 5173,
    // Same-origin in development: no CORS, and the refresh cookie just works.
    proxy: { '/api': 'http://localhost:5000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
