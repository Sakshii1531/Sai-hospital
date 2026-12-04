# Architecture

## Principles

- **Independent apps.** `frontend/` and `backend/` build, test and deploy separately. No shared runtime package.
- **One contract.** The backend's Zod schemas are the single source of truth for request/response shapes. They
  validate requests, generate the OpenAPI spec, and that spec generates the frontend's TypeScript types.
- **Organise by business capability**: backend modules and frontend features. Technical layers live inside them.
- **No speculative abstractions.** Add a layer, package or pattern when a second real use appears, not before.

---

## Backend: modular monolith

```
backend/src/
├── server.ts             # HTTP entry: connect DB, listen, graceful shutdown
├── worker.ts             # Job entry: BullMQ workers (separate process / deployment)
├── app.ts                # createApp(): middleware + routes, no I/O (used by tests)
├── config/
│   ├── env.ts            # Zod-validated environment; the app refuses to start if invalid
│   └── constants.ts
├── api/
│   ├── v1.ts             # mounts module routers under /api/v1
│   ├── health.ts         # /health (liveness), /ready (MongoDB + Redis)
│   └── openapi.ts        # builds the spec, serves Swagger UI at /api/docs
├── core/                 # cross-cutting, business-agnostic
│   ├── auth/             # roles, JWT sign/verify
│   ├── http/             # response envelope, pagination, shared Zod schemas
│   ├── middleware/       # authenticate/authorize, validate, error handler, security
│   ├── openapi/          # registry + response helpers
│   ├── errors.ts         # AppError + error codes
│   ├── logger.ts         # pino
│   └── shutdown.ts
├── infra/                # connections to external systems
│   ├── database.ts       # Mongoose
│   ├── redis.ts          # ioredis (producer + worker connections)
│   └── queue.ts          # defineQueue / startWorker (BullMQ)
└── modules/
    ├── auth/             # register, login, refresh, logout, sessions
    ├── users/            # user model and admin queries
    └── notifications/    # email queue + processor
```

### Inside a module

| File              | Responsibility                                                     | May import                         |
| ----------------- | ------------------------------------------------------------------ | ---------------------------------- |
| `x.routes.ts`     | URL → middleware chain → controller                                | controller, validators, core       |
| `x.controller.ts` | Read validated input, call the service, send the response          | service, core/http                 |
| `x.service.ts`    | Business rules. Throws `AppError`. Knows nothing about HTTP.       | repository, other modules' `index` |
| `x.repository.ts` | Mongoose queries only. Returns plain objects (`.lean()`).          | model                              |
| `x.model.ts`      | Mongoose schema + TypeScript interface                             | core                               |
| `x.validators.ts` | Zod schemas for input **and** response DTOs, plus inferred types   | core                               |
| `x.docs.ts`       | Registers the module's endpoints in OpenAPI using the same schemas | validators, core/openapi           |
| `index.ts`        | **Public API** of the module                                       |                                    |

**Module boundaries:** a module imports another module only through its `index.ts`
(`import { userService } from '../users/index.js'`). Never reach into another module's repository or model.
This keeps a module extractable into its own service later.

**Start small:** a module only gets the files it needs. Not every module needs a queue, docs or a repository
with ten methods.

### Request lifecycle

```
request
  → pino-http (request id, access log)
  → helmet, cors, json body (1 MB), cookies
  → rate limiter (/api/v1)
  → router → [authenticate] → [authorize(roles)] → validate({ body, query, params })
  → controller → service → repository → MongoDB
  → sendSuccess()                        →  { success: true, data, meta? }
  ↘ any thrown error → errorHandler      →  { success: false, error: { code, message, details?, requestId } }
```

Express 5 forwards rejected promises to the error handler, so handlers are plain `async` functions: no
`try/catch` and no `asyncHandler` wrapper.

### Errors

Throw `AppError` (`AppError.notFound('Patient not found')`, `AppError.conflict(...)`, ...). The error handler also
maps `ZodError` → 422, Mongo duplicate key → 409, cast errors / malformed JSON → 400. Anything else becomes a
500: logged with the stack, but the client only sees a generic message (plus the cause outside production).

### Authentication and authorization

- **Access token:** HS256 JWT signed with `JWT_ACCESS_SECRET`, lifetime `JWT_ACCESS_TTL` (default 15 min), returned
  in the response body. The client keeps it **in memory** and sends it as `Authorization: Bearer`.
- **Refresh token:** HS256 JWT signed with a **separate** `JWT_REFRESH_SECRET`, lifetime `JWT_REFRESH_TTL_DAYS`,
  sent only as an **httpOnly cookie** scoped to `/api/v1/auth`. Its `jti` claim points to a `Session` document (one
  per device); expired sessions are removed by a TTL index. Both token types carry `iss`, `aud` and a `typ` claim, so
  one can never be used as the other.
- **Rotation:** every `/auth/refresh` atomically deletes the session and issues a new refresh token and session.
- **Reuse detection:** a refresh token with a valid signature whose session is already gone has been used before,
  so a copy may have been stolen. All of that user's sessions are revoked and they must log in again.
- **Logout:** `/auth/logout` ends the current session; `/auth/logout-all` ends every session of the user.
- **Authorization:** `authenticate` then `authorize('admin', 'doctor')` on the route. Roles are in
  `core/auth/roles.ts`. Resource-level checks (e.g. "a patient sees only their own records") belong in the service.

### Background jobs

```ts
// modules/<x>/<x>.queue.ts
export const reportQueue = defineQueue<{ reportId: string }>('reports');
// in a service
await reportQueue.add('generate', { reportId });
// modules/<x>/<x>.processor.ts → registered in src/worker.ts
startWorker(reportQueue, processReportJob);
```

Jobs retry 3 times with exponential backoff. The API never runs processors. `worker.ts` runs as its own process
(`node dist/worker.js`), so it scales independently.

### API versioning

All routes live under `/api/v1`. A breaking change gets a new router (`api/v2.ts`) that reuses the same services.
Additive changes (new optional fields, new endpoints) stay in v1.

---

## Frontend: feature-based

```
frontend/src/
├── main.tsx
├── app/               # composition root: providers, router
├── config/env.ts      # validated VITE_* variables
├── components/
│   ├── ui/            # design-system primitives: Button, TextField, Card, Alert, Spinner
│   └── feedback/      # QueryState, ErrorState, EmptyState, PageLoader, RouteError
├── layouts/           # PanelLayout (shared shell) → PatientLayout, AdminLayout; AuthLayout; navigation.ts
├── features/
│   ├── auth/          # api/, components/, hooks/, pages/, schemas.ts, index.ts
│   ├── patient/       # patient app: dashboard, booking
│   ├── admin/         # admin panel: hospital overview
│   └── users/         # user accounts (admin)
├── lib/               # app-agnostic plumbing: api-client, api-error, query-client, form, cn
├── stores/            # global client state (Zustand): auth session only
├── types/             # api.generated.ts (generated, do not edit) + api.ts (named aliases)
├── styles/
└── test/              # test setup + renderWithProviders
```

### Dependency direction

```
app → layouts → features → components / lib / stores / types
```

- A feature never imports another feature's internals, only its `index.ts` (`@/features/users`). ESLint enforces
  this. Route pages are the exception: the router lazy-loads `features/*/pages/*` directly for code-splitting.
- `components/`, `lib/` and `stores/` never import from `features/`.
- Code moves "up" into `components/`, `hooks/` or `lib/` only once a **second** feature needs it.

### Inside a feature

| Folder / file | Contents                                                                  |
| ------------- | ------------------------------------------------------------------------- |
| `api/`        | `x.api.ts`: typed calls via `http.get/post/...`; `query-keys.ts`          |
| `hooks/`      | TanStack Query hooks (`useUsers`, `useLogin`, ...) wrapping the API calls |
| `components/` | Components used only by this feature                                      |
| `pages/`      | Route components (lazy-loaded)                                            |
| `schemas.ts`  | Zod form schemas, checked against the API contract with `satisfies`       |
| `index.ts`    | What other parts of the app may use                                       |

### State: what goes where

| Kind of state                          | Tool                                       |
| -------------------------------------- | ------------------------------------------ |
| Data from the API (lists, records)     | TanStack Query: never copy it into a store |
| Session (access token, signed-in user) | Zustand `stores/auth-store.ts`             |
| Form state                             | React Hook Form + Zod                      |
| UI-local state (open/closed, tab)      | `useState` in the component                |
| Shareable UI state (filters, page)     | URL search params                          |

### API layer

- `lib/api-client.ts`: the one Axios instance. It attaches the access token, refreshes once on a 401 (refreshes
  are de-duplicated because refresh tokens are single-use), and converts every failure into an `ApiError`.
- `http.get<T>()` and friends unwrap the `{ success, data }` envelope; `http.getPage<T>()` returns `{ items, meta }`.
- Query keys are hierarchical (`usersKeys.list(params)`), so `invalidateQueries({ queryKey: usersKeys.all })`
  refreshes a whole feature.

### Loading, error and empty states

- Queries: wrap rendering in `<QueryState query={q} isEmpty={...}>{(data) => ...}</QueryState>` so every screen
  handles pending, error (with retry) and empty the same way.
- Mutations: `isPending` on the submit `Button` (`isLoading`). Errors go through `applyServerErrors()`, which puts
  422 field errors on the matching inputs and returns a form-level message for everything else.
- Render crashes and unknown routes are caught by the router's `RouteError` boundary.

### Panels and routing

| Area        | URLs                                 | Guard                                                    |
| ----------- | ------------------------------------ | -------------------------------------------------------- |
| Patient app | `/`, `/book`, `/login`, `/register`  | `RequireAuth roles={['patient']} loginPath="/login"`     |
| Admin panel | `/admin`, `/admin/*`, `/admin/login` | `RequireAuth roles={['admin']} loginPath="/admin/login"` |

After sign-in each role lands on its own panel (`homePathFor`). Nav entries are defined once in
`layouts/navigation.ts`; entries marked `comingSoon` get a placeholder route until their feature exists.
Features without a backend module yet (`patient`, `admin`) read from `api/*.mock.ts` behind the same
`xxxApi` functions the real endpoints will use, so swapping to real data changes only the `api/` file.

### Session lifecycle

On load, `useRestoreSession` calls `/auth/refresh` (the cookie travels automatically) and the guards show a loader
until it settles. `RequireAuth` redirects to `/login` (remembering the target), `RequireAuth roles={['admin']}`
gates by role, and `GuestOnly` keeps signed-in users off the auth pages.

---

## API contract

```
backend Zod schemas ──► backend/openapi.json ──► frontend/src/types/api.generated.ts ──► typed API calls & forms
     (validators.ts)    npm run openapi:export        npm run api:types
```

Response envelope, for every endpoint:

```jsonc
// success
{ "success": true, "data": { ... }, "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
// failure
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "path": "email", "message": "..." }], "requestId": "..." } }
```

When you change an endpoint: update the validators/docs in the backend module, run `npm run openapi:export`, then
`npm run api:types` in the frontend, and commit both generated files. CI fails if either is stale, and the frontend
won't compile if a form schema no longer matches.

---

## Adding things

**A backend module** (e.g. `appointments`):

1. `modules/appointments/` with model, repository, service, validators, controller, routes, docs and `index.ts`.
2. Mount the router in `api/v1.ts`; call its `registerXDocs()` in `api/openapi.ts`.
3. Integration tests in `tests/integration/appointments.test.ts` with `useTestDatabase()`.
4. If it has jobs: `x.queue.ts` + `x.processor.ts`, registered in `worker.ts`.

**A frontend feature:**

1. `features/appointments/` with `api/`, `hooks/` and `pages/` (plus `components/` and `schemas.ts` as needed) and `index.ts`.
2. Add the route in `app/router.tsx` (lazy) and, if needed, a nav item in `AppLayout`.
3. Use generated types from `@/types/api`, never hand-written copies of API shapes.
