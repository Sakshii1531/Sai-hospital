/**
 * Which documented endpoints did the test run call, and how were they answered?
 *
 *   npm run test:api-coverage
 *
 * Runs the suite with API_ROUTE_LOG=1 (see tests/setup/api-contract.ts), then compares coverage/api-routes.ndjson
 * with every operation in openapi.json. Exits 1 if a test failed or a documented endpoint was
 * never called. `--report-only` skips the run and reads the last log.
 */
/* eslint-disable no-console -- a command-line report */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const logFile = path.join(root, 'coverage/api-routes.ndjson');

let testsFailed = false;
if (!process.argv.includes('--report-only')) {
  rmSync(logFile, { force: true });
  const run = spawnSync('npx', ['vitest', 'run', ...process.argv.slice(2)], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, API_ROUTE_LOG: '1' },
  });
  testsFailed = run.status !== 0;
}
const spec = JSON.parse(readFileSync(path.join(root, 'openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, unknown>>;
};
if (!existsSync(logFile)) {
  console.error(`No ${logFile}: run the tests with API_ROUTE_LOG=1 first.`);
  process.exit(2);
}

const PREFIX = '/api/v1';
const hits = readFileSync(logFile, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as { method: string; url: string; status: number });

const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const operations = Object.entries(spec.paths).flatMap(([p, ops]) =>
  Object.keys(ops).map((method) => ({
    method: method.toUpperCase(),
    path: p,
    // Static segments beat parameters, so `/appointments/queue` is not counted as `/appointments/{id}`.
    specificity: p.split('/').filter((seg) => seg && !seg.startsWith('{')).length,
    re: new RegExp(`^${escape(PREFIX + p).replace(/\{[^}]+\}/g, '[^/]+')}$`),
    statuses: new Map<number, number>(),
  })),
);
operations.sort((a, b) => b.specificity - a.specificity);

for (const hit of hits) {
  const op = operations.find((o) => o.method === hit.method && o.re.test(hit.url));
  if (op) op.statuses.set(hit.status, (op.statuses.get(hit.status) ?? 0) + 1);
}

const byPath = [...operations].sort(
  (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
);
const uncovered = byPath.filter((o) => o.statuses.size === 0);
const noSuccess = byPath.filter((o) => o.statuses.size > 0 && ![...o.statuses.keys()].some((s) => s < 400));
const noError = byPath.filter((o) => o.statuses.size > 0 && ![...o.statuses.keys()].some((s) => s >= 400));

const list = (ops: typeof byPath) => ops.map((o) => `  ${o.method.padEnd(6)} ${o.path}`).join('\n');
console.log(`Requests recorded: ${hits.length}`);
console.log(`Documented endpoints: ${operations.length}, called: ${operations.length - uncovered.length}`);
if (noSuccess.length)
  console.log(`\nCalled, but never answered with success (${noSuccess.length}):\n${list(noSuccess)}`);
if (noError.length)
  console.log(`\nCalled, but no failure case tested (${noError.length}):\n${list(noError)}`);
if (uncovered.length) {
  console.log(`\nNever called (${uncovered.length}):\n${list(uncovered)}`);
  if (testsFailed) console.error('\nSome tests failed (see above).');
  process.exit(1);
}
console.log('\nEvery documented endpoint was called.');
if (testsFailed) {
  console.error('\nSome tests failed (see above).');
  process.exit(1);
}
