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
│   ├── auth/             # account types, permission catalogue, JWT sign/verify
│   ├── http/             # response envelope, pagination, shared Zod schemas
│   ├── middleware/       # authenticate, requirePermission/patientOr, validate, error handler, security
│   ├── openapi/          # registry + response helpers
│   ├── errors.ts         # AppError + error codes
│   ├── logger.ts         # pino
│   └── shutdown.ts
├── infra/                # connections to external systems
│   ├── database.ts       # Mongoose
│   ├── redis.ts          # ioredis (optional: without REDIS_URL, jobs are skipped)
│   ├── queue.ts          # defineQueue / startWorker (BullMQ)
│   └── crud-repository.ts # list/get/create/update helpers shared by catalogue modules
└── modules/
    ├── auth/             # register, login, refresh, logout, sessions
    ├── users/            # user model and admin queries
    ├── roles/            # admin roles (name + permissions), access resolution for tokens
    ├── staff/            # admin-panel (staff) accounts: create, role, enable/disable, password
    ├── branches/         # hospital locations
    ├── departments/      # specialities (shared by branches)
    ├── doctors/          # doctor profiles, fee, slot length, weekly OPD hours (per branch)
    ├── diagnostics/      # one test catalogue: pathology, radiology, … (per branch)
    ├── memberships/      # plans, and patients' memberships (purchase, benefits)
    ├── appointments/     # availability from schedules, booking, status lifecycle
    ├── bookings/         # a doctor visit and lab tests as one booking; the lab's sample queue
    ├── front-desk/       # reception: today's arrivals of one branch, check-in, walk-ins, counter payments
    ├── visits/           # finishing a visit, prescription, follow-up, medical history for the visit's doctor
    ├── lab-orders/       # diagnostic orders, status, report files (/diagnostics/orders)
    ├── home-collection/  # home sample collection: areas, slots, bookings, technicians, samples, lab reports, refunds
    ├── home-visits/      # a doctor's visit at home: coverage, home-visit times, dispatch status, code, fees, refunds
    ├── inbox/            # in-app notifications + email/SMS/WhatsApp delivery log
    ├── payments/         # Razorpay + counter payments, receipts, refunds, revenue
    ├── files/            # signed download links for locally stored files
    ├── dashboard/        # admin overview aggregates
    └── notifications/    # email queue + processor
```

**Hospital domain rules**

- Branch-scoped: doctors, diagnostic tests (via `branchIds`), appointments. Shared across branches: patients,
  departments, membership plans. Admin lists and the dashboard filter by `branchId`.
- All dates and times are hospital time (IST, `core/time/hospital-time.ts`). Schedules are `HH:mm` per weekday;
  dates are `YYYY-MM-DD`.
- Slots are generated from the doctor's schedule and `slotMinutes`. Double booking is prevented by a unique
  partial index on `{ doctorId, startsAt }` where `holdsSlot: true`; cancelling clears `holdsSlot`.
- Records are deactivated, never deleted (`isActive`). Non-admins only ever see active records.
- Update schemas are built from field definitions _without_ `.default()`: Zod applies defaults even inside
  `.partial()`, so a PATCH of `{ isActive }` would otherwise reset other fields.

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
  → router → [authenticate] → [requirePermission(...)] → validate({ body, query, params })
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
  so a copy may have been stolen. All of that user's sessions are revoked and they must log in again. A token from
  before `sessionsEndedAt` (every session ended on purpose) is only refused, so newer sign-ins stay.
- **Two panels, one browser:** patients and staff have separate refresh cookies (`refresh_token`,
  `refresh_token_admin`). The frontend sends `X-Panel: patient | admin` (from the URL, `lib/panel.ts`) to say which
  session to refresh or end, so both can be signed in side by side.
- **Logout:** `/auth/logout` ends the current session; `/auth/logout-all` ends every session of the user.
- **Authorization (RBAC):** two account types (`user.role`): `patient`, and `admin` for every admin-panel
  (staff) account. What a staff account may do comes from its **role**: a `Role` document (`modules/roles`) with
  a name and a list of permissions from the catalogue in `core/auth/permissions.ts` (`appointments.view`,
  `payments.manage`, …). Roles are created in the admin panel (Roles & permissions); staff accounts are created
  there too (Staff accounts), each with one role. Public sign-up only creates patients.
  - **Super Admin** is a system role (`isSuperAdmin`) that always has every permission, new ones included, and
    cannot be edited or deleted. An admin account with no `roleId` (the seeded first admin) is a Super Admin.
  - **Tokens:** on sign-in and every refresh the account's permissions are resolved and put in the access token
    (`perms` claim) and in the auth payload (`access: { role, permissions }`). Changing a staff member's role or
    disabling them ends their sessions; editing a role's permissions applies at their next refresh (≤ access TTL).
  - **Routes** check permissions, never role names: `requirePermission('payments.view')` for admin-only routes,
    `patientOr('appointments.manage')` for routes both panels use (patients are limited to their own records in
    the service), `authorize('patient')` for patient-only routes.
  - **No escalation:** a role can only grant, and a staff account only be given, permissions the caller holds;
    the last active Super Admin cannot be disabled or moved to another role.
  - **Front desk** (`front_desk.use`, `modules/front-desk`): stands alone, so a role that has it has nothing
    else. The account must have a `branchId`, which is read from the database on every request; visits of
    other branches, and video visits, answer 404. Its responses never carry anything clinical.
    `tests/integration/front-desk.test.ts` calls every documented route as a receptionist and fails if one
    outside the allowed list opens up.
  - **Doctor** (`teleconsult.conduct`): works only on visits of the doctor profile linked to the account: call
    in, finish, prescribe, and read that patient's history (`GET /visits/:id/history`). Cannot cancel a visit
    or see another doctor's list. `appointments.manage` is the wider, hospital-wide right.
  - `POST /auth/admin/login` is the admin console's sign-in: it refuses patient accounts.
  - The admin panel shows only the sidebar items whose `permission` the session has (`layouts/navigation.ts`)
    and `AdminPermissionGate` shows _Access denied_ for any page under an item the role lacks.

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

### Payments

- One `Payment` collection for every channel. `purpose` + `referenceId` point at what was paid for
  (`appointment`, `membership`, `lab_order`, `home_collection`); a unique partial index on them (where `status: paid`) means
  an item can never be paid twice, whichever way the money comes in.
- Modules that sell something register a **payable** handler (`registerPayable`) with `describe()`
  (amount, owner, whether it can be paid) and an idempotent `markPaid()`. Payments never imports them.
- Online (Razorpay, `infra/razorpay.ts`, no SDK): `POST /payments/checkout` creates a Razorpay order →
  the browser opens Checkout → `POST /payments/verify` checks the HMAC signature and settles. The
  `/payments/webhook` (raw body, signature header) settles payments whose browser never came back.
  A second payment for an already paid item is kept as `refund_due` and refunded whole by itself. A payment the bank
  only authorized is captured before it counts (`razorpay.ensureCaptured`). Revenue is reported as received (`total`),
  `refunded` and `net`; modules with refunds of their own add them through `registerRefundSource`.
- Counter: `POST /payments/counter` (admin) records cash / card machine / UPI QR, with who took it.
- Razorpay is optional: without keys, `GET /payments/config` reports `onlineEnabled: false`; the app then
  can't take bookings with something to pay (see below), and the counter takes payment as always.
- Membership benefits are applied by the server at booking/ordering time: a free consultation first,
  else the plan's discount. Prices are snapshotted on the appointment / order.
- Lab reports are stored privately (`infra/storage.ts`): Cloudinary `authenticated` raw files when
  configured, else `UPLOAD_DIR`. Downloads use 5-minute signed links; patients get them only for paid
  orders. Uploads are checked by their first bytes (PDF/JPG/PNG), not the declared type.

### Doctor visit + lab tests in one booking

- `modules/bookings` joins one appointment and one lab order (`CombinedBooking`, number `BK-…`). It stores only the
  link: each part keeps its own status, so no order of events (lab first, doctor first) can block or overwrite the
  other. The booking's status is computed from the two (`booking.status.ts`) and stays open until both are finished.
- `POST /bookings` books new parts or joins ones the patient already has: same branch, same person, all or nothing.
  Appointments and lab orders booked on their own are untouched and have no `combinedBookingId`.
- **Reception**: `/front-desk/arrivals` lists one card per booking. `check-in` without `parts` does everything due
  today (doctor's queue and a lab ticket); `parts: ['visit']` or `['lab']` only that one. Repeating it is harmless.
- **Lab**: `GET /bookings/lab-queue` (`lab_orders.view`). It shows where the doctor visit stands, never why.
  **Doctor**: `GET /bookings/my-day`, how far their own patients' tests are. **Reception**: the number of tests, not
  their names, on its invoices too.
- **Cancelling a part**: a visit until it starts, a test until the sample is taken. `payments/refunds.ts` gives back
  what was paid above what the part is now worth, so running it twice never refunds twice. Online money goes back
  through the gateway; counter money is `manual` until the reception or Payments marks it as given.

### Prepaid app bookings

A doctor visit or lab tests booked by the patient in the app is confirmed by its online payment. There is no
"pay at the hospital" in the app.

- **Held, not confirmed**: with something to pay, `POST /appointments`, `/diagnostics/orders` and `/bookings`
  create the parts as `pending_payment` with `holdExpiresAt` = 15 minutes (`PREPAY_HOLD_MINUTES`, never past the
  start). The slot is held meanwhile. The reception doesn't expect them, can't check them in, and the counter
  refuses them (`onlineOnly`). `GET /payments/payable` gives `holdUntil` for the pay screen.
- **Paid**: the payable's `markPaid` confirms it (`booked` / `ordered`, `paid`). One combined bill confirms both parts.
- **Not paid in time**: `settle` (appointments, every minute and on reads) and `releaseExpiredHolds` (lab orders, on
  reads) cancel it with "Payment not completed in time" and free the slot. A payment that arrives later still
  confirms it if the time is free (lab orders: the day hasn't passed); otherwise it is worth 0 and refunded.
- **₹0** (free follow-up, membership benefit): confirmed straight away, without the gateway.
- **No gateway**: `assertOnlinePayments()` refuses app bookings with something to pay (400).
- **Not affected**: bookings by the hospital (phone bookings with `patientId`, walk-ins with "Mark paid & check in"
  or "Pay later"), and app bookings made before this rule (`booked` / `ordered` and unpaid). These are paid at the
  counter or online, and checked in, as before. Home collection has its own payment modes
  (`allowCashOnCollection`).

### Missed appointments: grace, validity, expiry

A booked time is never pushed forward for someone who isn't there, so later patients keep theirs.

- **Grace** (`missedGraceMinutes`, Settings, default 15): until then a booked hospital visit keeps its slot. The live
  queue gives the patient the time to check in by (`checkInBy`), not an estimate that slides with the clock, and a
  patient who is late and not checked in is never counted "ahead" of anyone (`appointment.queue.ts`).
- **Missed**: not checked in by then (or "Did not come" at the desk, after the time). The slot is let go
  (`holdsSlot: false`); nothing else moves and nothing is held on later days. `validUntil` = the date +
  `appointmentValidityDays`, fixed at that moment, so a later setting change or missing again never stretches it.
  Until then the patient can pick any free slot up to `validUntil` (`POST /appointments/:id/reschedule`, free, not
  counted toward the reschedule limit; the fee and payment carry over), or walk in: checking in moves the visit
  into that day's queue at the arrival time, with a new token (`missedSlotAt` keeps the slot missed).
- **Expired**: `validUntil` passed without either. Final, nothing is refunded; reports count it as "did not come".
- `settle` in `appointment.service.ts` applies these rules with conditional updates. The worker runs it every
  minute (`appointment.jobs.ts`: the queue file name is taken by the live queue), and reads run it for the visits
  they show, so the rules hold without Redis too. Video consultations keep their own rules (`no_show`).

### Lab tests at the hospital: window, validity, expiry

- **Collection window**: a lab order is booked for a date and a window, `fasting_morning` (lab opening to
  `fastingWindowEndsAt`) or `anytime` (lab hours, `labOpensAt`–`labClosesAt`). Settings → "Lab tests at the
  hospital"; the patient form recommends the fasting window when a test needs fasting.
- **Validity**: `validUntil` = the date + `labValidityDays` (default 2), fixed when the order is created. Until then
  reception can still check the patient in to the lab queue (separate from the doctor's queue); after it
  `expireOverdue` (run by `settle` on reads) marks ordered orders `expired`: final, check-in and uploads refuse it.
- **Reminders and expiry refund**: a paid booking not used yet is reminded the day after a missed date ("still
  valid until …") and on its last valid day, once each, in lab hours (`labOrderService.sweep`, every 5 minutes in
  the worker). On expiry, `labExpiryRefundPercent` (Settings, default 0) of what was paid goes back (`expiryRefund`;
  for an order moved from a home visit, the home booking refunds it), and the patient is told. Each message states
  the rule.
- **Report ready**: the first report upload moves the order to report_ready and notifies the patient (in-app, push,
  email) with a link to `/my-reports?order=<id>` (or the combined booking). The invoice is the order's payment
  receipt (`GET /payments/mine?referenceId=`).

### Doctor home visits

A third way to see a doctor, beside the clinic and video. A home visit is an `Appointment` with
`mode: 'home_visit'` (it holds the doctor's time, the consultation price and, once the doctor is in, the visit
itself) plus a `HomeVisit` record (`modules/home-visits`) with the address, symptoms, dispatch status, code and
money. So the prescription, its 24-hour edit window, the lab-test booking from it, the follow-up price and the
"visit completed" message are the clinic visit's own (`/visits/:appointmentId`), unchanged.

- **Kept apart from the clinic**: `CLINIC_ONLY` (`appointment.model.ts`) is what the front desk, the live queue,
  the grace rule and the patient's clinic list use, so home visits never appear there; clinic actions (check in,
  call, counter payment, reschedule) refuse them. They have their own queue: `GET /home-visits` (staff with
  `home_visits.view`, or a doctor's own with `teleconsult.conduct`).
- **Who offers them**: doctors the admin enables (`offersHomeVisit`), in their own `homeVisitSchedule`, which may
  never overlap their OPD hours (refused on save).
- **Where**: `GET /home-visits/serviceability`. An address is served by a branch through its PIN code (Settings →
  areas) or, when the patient shares their location, by distance (a radius around the branch's map point). The
  doctor's branch must serve it; otherwise the patient is told which branch does, or offered a hospital or video
  visit.
- **Times** (`computeHomeSlots`): one every visit + travel buffer within the home-visit hours; a time is open when
  the visit and its travel either side are clear of the clinic hours and of anything booked, after the minimum
  notice. Clinic slots likewise avoid a booked home visit and its travel (`heldRanges`). The unique slot
  index still stops double booking.
- **Money**: prepaid online only (purpose `home_visit`, held `PREPAY_HOLD_MINUTES`): the consultation (follow-up and
  membership prices apply) plus the home-visit fee: the doctor's own, else the area's, else the default. The invoice
  shows both lines. The payable's `worth` is the total, or once called off the one fee kept, so `refunds.excess`
  gives back the rest.
- **Status**: pending_payment → booked (4-digit code, patient only) → confirmed (staff, with a route note) →
  on_the_way → reached (the doctor enters the patient's code at the door; 5 tries; staff may override with a
  reason; the appointment is checked in) → completed (marked done with the prescription). Or missed / cancelled /
  expired.
- **Fair fees** (`home-visit.policy.ts`, one fee at most): the hospital's side (doctor can't come, schedule change,
  visit not recorded `autoMissAfterMinutes` after its time) is never charged: a free new time or a full refund,
  the home-visit fee included. Patient not home (or cancelling with the doctor on the way): the missed-visit fee;
  the rest stays as credit for a new time until `validityDays` after, and cancelling later keeps that same fee
  only (`missedFeeOwed`). Cancelling inside `freeCancellationHours`: the late-cancellation fee. The patient sees
  the exact refund and fee (`terms`) before confirming.
- **Validity**: a missed visit is reminded the day after and on its last valid day (daytime), then expires with the
  rest refunded. The worker runs `homeVisitService.sweep` every minute; reads apply the same rules.
- **With a home sample collection**: linked by id only (`homeCollectionBookingId`); each keeps its own status, so a
  delay or cancellation of one never touches the other.

### Live updates

`GET /live` (`api/live.ts`, `infra/live.ts`) is a Server-Sent Events stream per signed-in user. When something of
theirs changes, the server sends `invalidate` with the TanStack Query keys to refetch (never the data itself, so every
read still goes through its own permission checks). The frontend (`lib/live-updates.ts`) reads it with `fetch` (the
access token goes in the header) and reconnects with backoff; polling stays as the fallback. Publishers:
`live.publish(userIds, keys)`: home-visit status changes (patient and doctor) and new in-app notifications. With
Redis it fans out over pub/sub, so changes made by any API process or the worker reach every open stream; without
Redis only the same process's streams are told.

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
- Standard REST resources use `createResource<Item, Create, Update, Params>(path)` (`lib/resource.ts`), which
  returns typed `useList / useOne / useCreate / useUpdate` hooks. Param types come from the spec:
  `QueryOf<'/doctors'>`.
- Admin list pages keep filters and the page number in the URL (`useListParams`), so a filtered view survives a
  reload and can be shared as a link. Tables use `components/data` (`DataTable`, `Pagination`, `SearchInput`,
  `FilterSelect`, `ActiveToggle`); create/edit forms open in a `Modal` via `useEditor`.

### Loading, error and empty states

- Queries: wrap rendering in `<QueryState query={q} isEmpty={...}>{(data) => ...}</QueryState>` so every screen
  handles pending, error (with retry) and empty the same way.
- Mutations: `isPending` on the submit `Button` (`isLoading`). Errors go through `applyServerErrors()`, which puts
  422 field errors on the matching inputs and returns a form-level message for everything else.
- Render crashes and unknown routes are caught by the router's `RouteError` boundary.

### Home sample collection

The app has **two panels only: patient and admin.** No other role signs in for this feature.

- **Patient:** checks the PIN code, picks tests, who it's for, address, preparation, a time slot, and pays
  online or on collection. "My home collections" shows the progress, **who is coming** (technician name,
  phone, ID), delays, payment, refunds and released reports.
- **Admin:** approves/rejects, assigns a technician, records the visit as the technician reports it
  (on the way, reached, running late, samples collected with ID/preparation checks and cash taken, or
  unsuccessful with a reason, samples received at lab), works the sample list (receive, process, reject and
  ask for a new sample), uploads reports and releases them to the patient, reschedules, cancels, refunds,
  and manages technicians and settings.
- **Technicians** are staff records (name, phone, employee code, branch, weekly hours, leave) — no login.

Bookings, samples, reports, refunds, addresses and activity are separate collections linked by ids; every
change is written to `HomeCollectionActivity` (who, from/to status, note).

- **No overbooking:** places per window live in `HomeCollectionSlot` counters, taken with one conditional
  `$inc` (`booked < capacity`). Capacity is `min(slotCapacity, technicians on duty)`. Unique partial indexes
  stop one person booking a window twice and one technician holding two visits at once.
- **Idempotency:** bookings carry an `idempotencyKey` (a retried request returns the same booking); visit
  updates carry a `clientEventId`, so a double click is applied once.
- **Payments:** online bookings hold their place for `paymentHoldMinutes`, then expire (lazily). A payment
  arriving late revives the booking (or asks for a new time if the place went); one for a cancelled
  booking is refunded. Refunds go through `paymentService.refund` (Razorpay / test gateway / by hand); a
  failed refund is recorded and can be retried from the admin.
- **Statuses:** pending_payment → confirmed → approved → assigned → on_the_way → reached → collected /
  partially_collected / collection_failed → at_lab → processing → partial_report → completed, with
  reschedule_required (holidays, leave), recollection_required (lab rejection, partial collection),
  cancelled, rejected, expired, moved_to_lab. Transitions are conditional updates (409 on a concurrent change).
- **Collection code** (setting `collectionOtp`, off by default): each booking gets a 4-digit code, shown to the
  patient from assigned to reached; recording the collection needs it.
- **Missed collection → hospital lab**: from collection_failed the patient (or admin) can pick a day up to
  `labVisitUntil` (failure day + `labValidityDays`) — `POST /home-collection/bookings/:id/visit-lab`. It creates a
  lab order (`fromHomeCollection`, already paid if the booking was, so no extra test charge), closes the booking as
  moved_to_lab and frees the slot. Or they reschedule another home visit as before (never charged again).
- **One fee at most** (`policy.ts`): a miss on the hospital's side (sample not drawn, other) is never charged:
  cancelling refunds everything, and moving to the lab refunds the home-visit fee (`labVisitRefund`). A miss on the
  patient's side (not home, refused, not fasting) keeps only the home-visit fee on cancelling (the late-cancellation
  fee if the visit was free); otherwise only the late-cancellation fee applies, inside the cut-off. The patient sees
  the exact breakdown (`cancelFee`, `cancelFeeReason`, `cancelRefund`) before confirming.
- A doctor visit plus a home collection are two separate records, so each part keeps its own status.
- **Reports** reach the patient only after the admin releases them, and only when the booking is paid.
- **Admin settings** (`/home-collection/settings`): PIN codes → branch, charges, tax, windows, capacity,
  working days, holidays (new holidays move bookings to reschedule_required), policies, channels, templates.

### Panels and routing

| Area        | URLs                                                                          | Guard                                                    |
| ----------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| Patient app | `/`, `/book`, `/appointments`, `/tests`, `/membership`, `/login`, `/register` | `RequireAuth roles={['patient']} loginPath="/login"`     |
| Admin panel | `/admin`, `/admin/*`, `/admin/login`                                          | `RequireAuth roles={['admin']} loginPath="/admin/login"` |

After sign-in each role lands on its own panel (`homePathFor`). Nav entries are defined once in
`layouts/navigation.ts`; entries marked `comingSoon` get a placeholder route until their feature exists.
Admin pages: `/admin` (dashboard), `/admin/appointments`, `/admin/patients`, `/admin/doctors`,
`/admin/departments`, `/admin/branches`, `/admin/diagnostics`, `/admin/memberships`, `/admin/users`.
Plus `/admin/lab-orders`, `/admin/members`, `/admin/payments`; the patient app adds `/lab-orders` and
`/billing`. Settings is `comingSoon`.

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

1. `features/x/` with `api.ts` (usually `createResource`), `pages/`, `components/` as needed, and `index.ts`.
2. Add the route in `app/router.tsx` (lazy) and a nav item in `layouts/navigation.ts`.
3. Use generated types from `@/types/api`, never hand-written copies of API shapes.
