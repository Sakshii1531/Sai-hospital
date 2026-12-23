# Sai Hospital

Two independent apps in one repository:

| App                   | Stack                                                                             | Deploys as                           |
| --------------------- | --------------------------------------------------------------------------------- | ------------------------------------ |
| [backend](backend/)   | Node.js, TypeScript, Express 5, MongoDB (Mongoose), Redis + BullMQ, Zod           | Node.js processes: API + worker      |
| [frontend](frontend/) | React 19, TypeScript, Vite, TanStack Query, Axios, React Hook Form, Zod, Tailwind | Static files (any static host / CDN) |

Each app has its own `package.json`, lockfile, config, tests and CI workflow. Neither imports code
from the other. They share one thing: the **API contract** (`backend/openapi.json`), described in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#api-contract).

- [Architecture](docs/ARCHITECTURE.md): folder structure, layers, request flow, how to add a module/feature
- [Conventions](docs/CONVENTIONS.md): coding standards, Git workflow, environments, API rules

## Prerequisites

- Node.js 24 (`.nvmrc`; 22+ works)
- MongoDB 7+ running locally (or a MongoDB Atlas connection string)
- Redis 7+ for background jobs: on Windows use [Memurai](https://www.memurai.com/) or Redis in WSL, or a hosted
  Redis (e.g. Upstash). The API runs without Redis; only the worker and `/ready` need it.

## Getting started

```bash
# 1. Repo tooling (Prettier, commit hooks)
npm install

# 2. Make sure MongoDB (and Redis, for jobs) are running; set their URLs in backend/.env

# 3. Backend: API on http://localhost:5000, docs on http://localhost:5000/api/docs
cd backend
cp .env.example .env        # then set JWT_ACCESS_SECRET
npm install
npm run dev                 # API
npm run dev:worker          # background jobs, in a second terminal

# 4. Frontend: http://localhost:5173 (proxies /api to the backend)
cd frontend
npm install
npm run dev
```

### The two panels

| URL                         | Panel       | Who                                                   |
| --------------------------- | ----------- | ----------------------------------------------------- |
| http://localhost:5173/      | Patient app | Patients. Sign up at `/register`, sign in at `/login` |
| http://localhost:5173/admin | Admin panel | All staff. Sign in at `/admin/login`                  |

Create the first admin once (uses `SEED_ADMIN_*` from `backend/.env`; needs MongoDB running):

```bash
cd backend && npm run seed:admin
```

Both panels are responsive: a sidebar on desktop, a bottom tab bar on phones (the "app" view).
Every screen works on the real API: there is no sample data. Staff (doctors, front desk, lab, admins) all sign in
to the admin panel; what each sees and may do comes from the role an admin gives them (Users → Roles).

Payments run on Razorpay when its keys are set. Without them, outside production, a built-in test gateway
(success / failure buttons) takes their place. The worker (`npm run dev:worker`, needs Redis) also re-checks
online payments with Razorpay every 5 minutes and clears payments left unpaid.

## Scripts

| Backend                      |                                    | Frontend                     |                                          |
| ---------------------------- | ---------------------------------- | ---------------------------- | ---------------------------------------- |
| `npm run dev`                | API with reload                    | `npm run dev`                | Vite dev server                          |
| `npm run dev:worker`         | Job worker with reload             | `npm run build`              | Production build                         |
| `npm run build`              | Compile to `dist/`                 | `npm run build:staging`      | Staging build                            |
| `npm start`                  | Run compiled API                   | `npm run preview`            | Serve the build locally                  |
| `npm run start:worker`       | Run compiled worker                | `npm run api:types`          | Regenerate API types from `openapi.json` |
| `npm test`                   | Unit + integration tests           | `npm test`                   | Component and unit tests                 |
| `npm run lint` / `typecheck` |                                    | `npm run lint` / `typecheck` |                                          |
| `npm run openapi:export`     | Write `openapi.json` from the code |
| `npm run seed:admin`         | Create the first admin account     |                              |                                          |

Repo root: `npm run format` / `npm run format:check` (Prettier for both apps).
