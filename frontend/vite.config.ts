import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';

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

/**
 * robots.txt: crawl the public website, not the patient and admin panels, and find the sitemap
 * (served by the API, with the published blog articles). The sitemap address needs a full URL:
 * VITE_API_URL when it is one, or else VITE_SITE_URL in front of it (the API on the same host).
 */
function robotsTxt(apiUrl = '/api/v1', siteUrl?: string) {
  const api = /^https?:\/\//.test(apiUrl) ? apiUrl : siteUrl && `${siteUrl.replace(/\/$/, '')}${apiUrl}`;
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /my-',
    // Only /me itself: "/me" alone would also hide /membership.
    'Disallow: /me$',
    'Disallow: /me?',
    'Disallow: /pay/',
    'Disallow: /reset-password',
    'Disallow: /verify/',
    ...(api ? ['', `Sitemap: ${api.replace(/\/$/, '')}/seo/sitemap.xml`] : []),
    '',
  ].join('\n');
}

function robots(): Plugin {
  let source = '';
  return {
    name: 'sai-robots-txt',
    configResolved(config) {
      source = robotsTxt(config.env.VITE_API_URL, config.env.VITE_SITE_URL);
    },
    configureServer(server) {
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source });
    },
  };
}

/**
 * Stops a staging or production build that still points at the example address: it would build fine,
 * then fail on every request. Set the real one in .env.staging / .env.production, or as VITE_API_URL
 * where the site is built. ALLOW_PLACEHOLDER_API=1 builds anyway (CI, which only checks the build).
 */
function realApiUrl(): Plugin {
  return {
    name: 'sai-real-api-url',
    apply: 'build',
    configResolved(config) {
      const url = String(config.env.VITE_API_URL ?? '');
      if (/(^|[/.])example\.(com|org|net)([:/]|$)/.test(url) && process.env.ALLOW_PLACEHOLDER_API !== '1')
        throw new Error(
          `VITE_API_URL is still the example address (${url}). Set the API's real address in .env.${config.mode}.`,
        );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), realApiUrl(), robots(), pwaServiceWorker(), devPushWorker()],
  // The end-to-end tests' dev server keeps its own cache, beside a developer's running one.
  cacheDir: process.env.VITE_CACHE_DIR ?? 'node_modules/.vite',
  build: {
    rolldownOptions: {
      output: {
        // Libraries change far less often than the app: in files of their own, returning visitors keep
        // them cached across releases, and browsers fetch them side by side.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              priority: 2,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/](@tanstack[\\/](react-query|query-core)|axios|zod|react-hook-form|@hookform|tailwind-merge|zustand)[\\/]/,
              priority: 1,
            },
          ],
        },
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  server: {
    port: 5173,
    // Same-origin in development: no CORS, and the refresh cookie just works. The end-to-end tests
    // point it at their own throwaway API (VITE_API_PROXY).
    proxy: { '/api': process.env.VITE_API_PROXY ?? 'http://localhost:5000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // e2e/ is Playwright's (npm run e2e), in a real browser.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    css: false,
  },
});
