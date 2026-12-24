# Conventions

## Code style

- **TypeScript strict everywhere**, including `noUncheckedIndexedAccess`. No `any`. Prefer `unknown` + narrowing.
- **Formatting is not reviewed:** run `npm run format` at the repo root (Prettier) before pushing; CI checks it. ESLint runs per app.
- `import type` for type-only imports (lint-enforced).
- Validate at the edges: request input (backend `validate()`), env vars (both apps), forms (frontend). Inside the
  app, trust the types.
- Comments explain **why**, not what.
- No `console.*` in the backend: use `logger` (or `req.log` inside a request, which carries the request id).

### Naming

| Thing             | Backend                                                           | Frontend                                            |
| ----------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| Files             | `kebab.role.ts` (`user.service.ts`)                               | Components `PascalCase.tsx`, others `kebab-case.ts` |
| Components        | n/a                                                               | `PascalCase`, named exports (no default)            |
| Hooks             | n/a                                                               | `useThing`, file `use-thing.ts`                     |
| Zod schemas       | `camelCaseSchema` for input, `PascalCaseSchema` for response DTOs | `camelCaseSchema`                                   |
| Mongo collections | Model name singular (`User` → `users`)                            |                                                     |
| Env vars          | `SCREAMING_SNAKE_CASE`                                            | `VITE_SCREAMING_SNAKE_CASE`                         |

Backend imports use relative paths with `.js` extensions (Node ESM). Frontend uses the `@/` alias for anything
outside the current feature.

## API design

- Resource-oriented, plural nouns: `GET /api/v1/patients`, `GET /api/v1/patients/:id`, `POST /api/v1/patients`,
  `PATCH /api/v1/patients/:id`, `DELETE /api/v1/patients/:id`. Actions that aren't CRUD: `POST /patients/:id/discharge`.
- JSON fields `camelCase`. Ids are strings. Dates are ISO-8601 strings in UTC.
- Lists are paginated with `?page=&limit=` (max 100) and return `meta`.
- Status codes: 200 read/update, 201 create, 204 no body, 400 malformed, 401 not authenticated, 403 not allowed,
  404 missing, 409 conflict, 422 validation, 429 rate limited, 500 bug.
- Responses never contain `_id`, `__v`, `passwordHash` or other internals. Map documents to DTOs in the service.
- Never log or return passwords, tokens or medical data. The logger already redacts auth headers, cookies and
  password fields.

## Testing

| Where                          | What                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `backend/tests/unit`           | Pure logic (helpers, token handling, calculations)                                                       |
| `backend/tests/integration`    | HTTP through `createApp()` + supertest against in-memory MongoDB. Mock queues, not the database.         |
| `frontend/src/**/*.test.ts(x)` | Next to the code. Components through user behaviour (Testing Library); mock the feature's `api/` module. |

Each bug fix comes with a test that would have caught it.

## Git workflow

**Branches**

| Branch                       | Purpose                                  | Deploys to |
| ---------------------------- | ---------------------------------------- | ---------- |
| `main`                       | Released code, protected                 | production |
| `develop`                    | Integration branch, protected            | staging    |
| `feat/…`, `fix/…`, `chore/…` | Short-lived work branches from `develop` | n/a        |
| `hotfix/…`                   | From `main`, merged back to both         | production |

**Commits:** [Conventional Commits](https://www.conventionalcommits.org) are the convention (not enforced):

```
feat(backend): add appointment booking endpoint
fix(frontend): keep table page when filters change
chore(deps): bump mongoose to 9.14
```

Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `build`. Scopes: `frontend`, `backend`,
`ci`, `deps`, `docs`, `repo`.

**Pull requests:** small and focused, green CI, one approval, squash-merged with a conventional title. Use the PR
template checklist.

**Before pushing:** `npm run format` at the repo root, and `npm run lint` in the app you changed. There are no git
hooks; CI runs the same checks.

## Environments and configuration

| Environment | Backend                                                        | Frontend                                |
| ----------- | -------------------------------------------------------------- | --------------------------------------- |
| development | `.env` (from `.env.example`), `APP_ENV=development`            | `.env.development`, `npm run dev`       |
| staging     | Platform env vars, `NODE_ENV=production`, `APP_ENV=staging`    | `.env.staging`, `npm run build:staging` |
| production  | Platform env vars, `NODE_ENV=production`, `APP_ENV=production` | `.env.production`, `npm run build`      |

- `NODE_ENV` controls library optimisations; `APP_ENV` controls app behaviour (which environment you are in).
  Staging runs with `NODE_ENV=production` so it behaves like production.
- Backend config is validated at startup (`config/env.ts`). A missing or invalid variable stops the process with
  a clear message. Add every new variable to the schema **and** `.env.example`.
- Frontend `VITE_*` values are compiled into public JavaScript. **Never put secrets in them.** The committed
  `.env.<mode>` files hold only public URLs. Personal overrides go in git-ignored `.env.local`.
- Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, database credentials) live only in the hosting platform's secret store.
- Use different, random JWT secrets (48+ bytes) per environment. Rotating `JWT_REFRESH_SECRET` signs everyone out;
  rotating `JWT_ACCESS_SECRET` forces a silent refresh.

## Deployment checklist

- **Backend:** `npm ci && npm run build`, then run two processes from `backend/`: `npm start` (API) and
  `npm run start:worker` (jobs), with a process manager such as PM2 or systemd, or a Node.js host
  (Render, Railway, Azure App Service, ...). Point liveness checks at `/health` and readiness at `/ready`.
- Production must set `TRUST_PROXY` (the API won't start without it): the number of proxies in front, usually `1`,
  so rate limiting and logs see the client IP; `0` if there are none.
- Patient sign-in codes: `SMS_PROVIDER=msg91` with `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` (a DLT-approved
  template) and `MSG91_OTP_VARIABLE` (the template's variable for the code). With `log`, no patient can sign in on
  production.
- Frontend: put the API's real address in `.env.production` / `.env.staging`, or `VITE_API_URL` where it is built.
  A build that still has the example address fails.
- Frontend on a different site from the API: set `COOKIE_SAME_SITE=none` (requires HTTPS) and add the frontend
  origin to `CORS_ORIGINS`.
- Several API instances: move the rate-limit store to Redis (`rate-limit-redis`).
- Set `API_DOCS_ENABLED=false` in production unless the docs should be public.
- **Frontend:** `npm ci && npm run build` (or `build:staging`) and upload `dist/` to any static host or CDN
  (Netlify, Vercel, S3 + CloudFront, IIS, nginx, ...). Configure an SPA fallback so unknown paths such as
  `/admin/users` serve `index.html`, and cache `/assets/*` long-term (file names are content-hashed).
