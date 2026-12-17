import { appendFileSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import type { ZodType } from 'zod';
import { afterAll, expect } from 'vitest';

/**
 * Contract check for every request the tests make. Supertest serves the app through
 * `http.createServer`, so wrapping that sees every response without touching the app. Each
 * response is matched to its documented route (the same Zod schemas openapi.json is built from)
 * and must use a documented status code and a body that parses with that code's schema; a test
 * file whose requests break the contract fails in its afterAll.
 *
 * API_ROUTE_LOG=1 also appends every request to coverage/api-routes.ndjson for
 * `npm run test:api-coverage`.
 *
 * Nothing from src/ is imported until afterAll: some test files set process.env before their own
 * imports, and loading the app here first would read the environment too early.
 */

const API_V1_PREFIX = '/api/v1';

interface Route {
  method: string;
  path: string;
  re: RegExp;
  specificity: number;
  /** Signed-in only: may answer 401 (no session) and 403 (no permission) though the docs leave them out. */
  secured: boolean;
  responses: Map<number, ZodType | undefined>;
}

const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

async function loadRoutes() {
  const [{ getOpenApiDocument }, { registry }] = await Promise.all([
    import('../../src/api/openapi.js'),
    import('../../src/core/openapi/registry.js'),
  ]);
  getOpenApiDocument(); // fills the registry
  const routes: Route[] = [];
  for (const def of registry.definitions) {
    if (def.type !== 'route') continue;
    const { method, path: p, responses, security } = def.route;
    routes.push({
      method: method.toUpperCase(),
      path: p,
      re: new RegExp(`^${escape(API_V1_PREFIX + p).replace(/\{[^}]+\}/g, '[^/]+')}$`),
      // Static segments beat parameters: `/appointments/queue` is not `/appointments/{id}`.
      secured: (security?.length ?? 0) > 0,
      specificity: p.split('/').filter((seg) => seg && !seg.startsWith('{')).length,
      responses: new Map(
        Object.entries(responses).map(([code, config]) => {
          const content = 'content' in config ? config.content : undefined;
          const media = content?.['application/json'];
          const schema = media && 'schema' in media ? media.schema : undefined;
          return [Number(code), schema && 'safeParse' in schema ? (schema as ZodType) : undefined];
        }),
      ),
    });
  }
  routes.sort((a, b) => b.specificity - a.specificity);
  return routes;
}

/**
 * Statuses any route may answer with, though no route lists them: the rate limiter (429), a body
 * that is not JSON or too large (400, 413), and a request the validator rejects (422).
 */
const ALWAYS_ALLOWED = new Set([400, 413, 422, 429]);

interface Served {
  method: string;
  url: string;
  status: number;
  contentType: string;
  body: string;
}
const served: Served[] = [];

const logRoutes = process.env.API_ROUTE_LOG === '1';
const logFile = path.resolve('coverage/api-routes.ndjson');
if (logRoutes) mkdirSync(path.dirname(logFile), { recursive: true });

function check(routes: Route[], violations: string[], { method, url, status, contentType, body }: Served) {
  // Signed file downloads (/files, /media) are not part of the JSON API and not in openapi.json.
  if (!url.startsWith(API_V1_PREFIX) || /^\/api\/v1\/(files|media)\//.test(url)) return;
  const route = routes.find((r) => r.method === method && r.re.test(url));
  const where = `${method} ${url} → ${status}`;
  if (!route) {
    // The app answers unknown paths with 404; anything else served is undocumented.
    if (status !== 404) violations.push(`${where}: no documented route matches`);
    return;
  }
  if (!route.responses.has(status)) {
    if (!ALWAYS_ALLOWED.has(status) && !((status === 401 || status === 403) && route.secured)) {
      violations.push(`${where}: status not documented for ${route.method} ${route.path}`);
    }
    return;
  }
  const schema = route.responses.get(status);
  if (!schema || !contentType.includes('application/json')) return;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    violations.push(`${where}: body is not JSON`);
    return;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    violations.push(`${where}: body does not match ${route.method} ${route.path} (${issues})`);
  }
}

const original = http.createServer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(http as any).createServer = function createServer(...args: any[]) {
  const handlerIndex = args.findIndex((arg) => typeof arg === 'function');
  if (handlerIndex !== -1) {
    const handler = args[handlerIndex] as http.RequestListener;
    args[handlerIndex] = (req: http.IncomingMessage, res: http.ServerResponse) => {
      const method = req.method ?? 'GET';
      const url = (req.url ?? '').split('?')[0] ?? '';
      const chunks: Buffer[] = [];
      const keep = (chunk: unknown, encoding?: unknown) => {
        if (chunk == null || typeof chunk === 'function') return;
        const contentType = String(res.getHeader('content-type') ?? '');
        if (!contentType.includes('application/json')) return;
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(
                chunk as string,
                typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8',
              ),
        );
      };
      const write = res.write.bind(res);
      const end = res.end.bind(res);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (res as any).write = (chunk: unknown, ...rest: any[]) => {
        keep(chunk, rest[0]);
        return write(chunk as never, ...(rest as []));
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (res as any).end = (chunk?: unknown, ...rest: any[]) => {
        keep(chunk, rest[0]);
        return end(chunk as never, ...(rest as []));
      };
      res.on('finish', () => {
        const contentType = String(res.getHeader('content-type') ?? '');
        served.push({
          method,
          url,
          status: res.statusCode,
          contentType,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        if (logRoutes) {
          appendFileSync(logFile, `${JSON.stringify({ method, url, status: res.statusCode })}\n`);
        }
      });
      return handler(req, res);
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (original as any).apply(http, args);
};

afterAll(async () => {
  if (served.length === 0) return;
  const routes = await loadRoutes();
  const violations: string[] = [];
  for (const response of served) check(routes, violations, response);
  if (process.env.API_CONTRACT === 'report') {
    // eslint-disable-next-line no-console
    if (violations.length) console.warn(`API contract:\n${violations.join('\n')}`);
    return;
  }
  expect(violations, 'responses that break the documented API contract').toEqual([]);
});
