# PinjamRuang — Room & Equipment Booking

Final project for *Pemrograman Berbasis Kerangka Kerja* (custom project).
Students and lecturers search for a free room, request it together with
equipment and an official letter, and follow a two-step approval
(lecturer → admin). Admins manage rooms, equipment and users and see usage
analytics. The design is described in [`docs/PROJECT.md`](docs/PROJECT.md).

```
FP/
├── backend/    NestJS 11 + Prisma (SQLite) REST API      → http://localhost:3000
├── frontend/   Next.js 15 + React 19 + Bootstrap 5 UI     → http://localhost:3001
└── docs/       PROJECT.md (idea, user stories, schema)
```

## Requirements

- Node.js 20+ and pnpm
- (optional) an SMTP server for e-mails, e.g. [Mailpit](https://mailpit.axllent.org/)
  on `localhost:1025` for development

## Setup

### Backend

```bash
cd backend
pnpm install
cp .env.example .env          # then change the JWT secrets
pnpm prisma db push           # creates prisma/dev.db from schema.prisma
pnpm seed                     # demo users, rooms, equipment and bookings
pnpm start:dev                # http://localhost:3000
```

### Frontend

```bash
cd frontend
pnpm install
cp .env.example .env.local    # NEXT_PUBLIC_API_URL=http://localhost:3000
pnpm dev                      # http://localhost:3001
```

### E-mail (Mailpit)

The backend sends e-mails to the SMTP server in `backend/.env`
(`localhost:1025` by default). For development use
[Mailpit](https://github.com/axllent/mailpit/releases): download
`mailpit-windows-amd64.zip` (or the build for your OS), unzip it and run

```bash
./mailpit          # SMTP on localhost:1025, inbox at http://localhost:8025
```

Every e-mail the app sends (new request, approved, rejected, reminders, …)
then appears in the web inbox at http://localhost:8025. Nothing is delivered
to real addresses. Without Mailpit the app still works; failed e-mails are
only logged. To send real e-mails, put your own SMTP server and credentials
in `backend/.env`.

## Demo accounts (from `pnpm seed`)

All seed accounts use the password **`Password123`** (or the value of
`SEED_PASSWORD` when it is set while seeding).

| Role     | E-mail                     | Notes |
|----------|----------------------------|-------|
| Admin    | `admin@its.ac.id`          | final approval, rooms/equipment/users, dashboard |
| Lecturer | `budi@its.ac.id`           | supervisor of some seeded student requests |
| Lecturer | `sari@its.ac.id`           | |
| Student  | `andi@student.its.ac.id`   | |
| Student  | `citra@student.its.ac.id`  | |

## Scripts

| Where    | Command          | What it does |
|----------|------------------|--------------|
| backend  | `pnpm start:dev` | API with watch mode |
| backend  | `pnpm build` / `pnpm start:prod` | compile to `dist/` and run it |
| backend  | `pnpm seed`      | reset the dev database to the demo data |
| backend  | `pnpm test`      | unit tests (`src/**/*.spec.ts`) |
| backend  | `pnpm test:e2e`  | e2e tests (`test/*.e2e-spec.ts`) on a separate `prisma/test.db` |
| backend  | `pnpm test:cov`  | unit + e2e with a coverage report (`coverage/`), threshold 70 % |
| frontend | `pnpm dev`       | Next.js dev server on port 3001 |
| frontend | `pnpm build` / `pnpm start` | production build (includes lint + type check) |

## Features

- **Auth:** register (students, lecturers with an `@its.ac.id` address), login,
  JWT access token (15 min, kept in memory by the frontend) + refresh token
  (7 days, `HttpOnly` cookie, rotated and stored hashed), logout. Roles
  `STUDENT`, `LECTURER`, `ADMIN` with a global guard.
- **Rooms:** CRUD, facilities, maintenance switch, up to 5 photos (JPG/PNG/WEBP
  ≤ 2 MB, checked by extension, MIME type and file signature). Search by
  code/name, building, minimum capacity, facilities, and **"free between"**
  a start and end time; sorting and pagination; weekly schedule.
- **Equipment:** CRUD with a photo; **live availability** for a time window,
  computed with a sweep line (peak concurrent use, not a plain sum).
- **Bookings:** rules (07:00–21:00, ≤ 4 h, same day, not in the past, students
  ≥ 24 h ahead, attendees ≤ capacity), PDF letter (≤ 2 MB, private download),
  equipment, **weekly repetition** (1–12 weeks, all or nothing), conflict
  checks (409) inside a database transaction.
- **Approval workflow:** `PENDING_LECTURER → PENDING_ADMIN → APPROVED →
  COMPLETED`, plus `REJECTED` / `CANCELLED`; only the chosen lecturer can do
  step 1; approving **auto-rejects** the pending requests that clash with it;
  full history of every change.
- **E-mails** (Nodemailer, HTML, user text escaped): new request, step 1
  approved, approved, rejected, cancelled, edited, reminder one day before,
  daily summary for admins and lecturers.
- **Scheduled jobs** (`@nestjs/schedule`): mark past bookings as completed
  (every 10 min), reminders (every 15 min), daily summary (07:00 WIB).
- **Admin dashboard:** bookings by status, approval rate, bookings per day
  (chart), room utilisation (% of opening hours), top rooms and equipment,
  pending queue; last 7 or 30 days.
- **Frontend:** dashboard-style UI in ITS colours — sidebar navigation with a
  pending-approval badge, role-based dashboards, room search with filters in
  the URL, room page with photo gallery and weekly calendar, booking form with
  lecturer picker and live equipment availability, booking page with timeline
  and approve/reject/cancel, admin pages for rooms, equipment, users and all
  bookings. Responsive (the sidebar becomes a drawer on small screens).

## API overview

All routes need `Authorization: Bearer <access_token>` unless marked public.
Lists return `{ data, meta: { page, limit, total, totalPages } }`.

| Method | Path | Who | Notes |
|--------|------|-----|-------|
| POST | `/auth/register` | public | sets the refresh cookie, returns `access_token` + `user` |
| POST | `/auth/login` | public | same as register |
| POST | `/auth/refresh` | cookie | rotates the refresh cookie |
| POST | `/auth/logout` | cookie | revokes and clears the cookie |
| GET | `/auth/me` | any | current user |
| GET | `/users/lecturers?q=` | any | for the supervisor picker |
| GET | `/users?q=&role=&page=` | admin | |
| PATCH | `/users/:id/role` | admin | `{ role }` |
| GET | `/rooms?q=&building=&minCapacity=&facilities=&availableFrom=&availableTo=&sort=&order=&page=&limit=` | any | |
| GET | `/rooms/buildings`, `/facilities` | any | values for the filters |
| GET | `/rooms/:id`, `/rooms/:id/schedule?from=&to=` | any | schedule window ≤ 42 days |
| POST / PATCH / DELETE | `/rooms`, `/rooms/:id` | admin | delete refused (409) with upcoming bookings |
| POST | `/rooms/:id/photos` | admin | multipart field `photos` (max 5 per room) |
| DELETE | `/rooms/:id/photos/:photoId` | admin | |
| GET | `/equipment?q=&page=` , `/equipment/:id` | any | |
| GET | `/equipment/availability?start=&end=&excludeBookingId=` | any | |
| POST / PATCH / DELETE | `/equipment`, `/equipment/:id` | admin | |
| PUT | `/equipment/:id/photo` | admin | multipart field `photo` |
| POST | `/bookings` | any | JSON or multipart (`letter` PDF, `equipment` as JSON string); returns an array (one per week) |
| GET | `/bookings?scope=mine\|supervising\|all&status=&q=&roomId=&from=&to=&sort=&order=&page=` | any | `all` for admins |
| GET | `/bookings/approvals` | lecturer, admin | requests waiting for me |
| GET | `/bookings/:id`, `/bookings/:id/letter` | requester, supervisor, admin | |
| PATCH | `/bookings/:id` | requester | only while pending; goes back to step 1 |
| POST | `/bookings/:id/approve` · `/reject` · `/cancel` | see workflow | reject needs `{ reason }` |
| DELETE | `/bookings/:id` | requester (rejected/cancelled), admin | |
| GET | `/dashboard?period=week\|month` | admin | analytics |
| GET | `/files/rooms/:name`, `/files/equipment/:name` | public | photos |

Errors use Nest's format `{ statusCode, message, error }`: 400 validation,
401 not logged in, 403 not allowed, 404 not found, 409 conflict, 413 file
too large.

## Tests

`pnpm test:cov` in `backend/` runs 131 tests (19 unit + 112 e2e) and
reaches about 97 % line coverage. The e2e tests use their own SQLite file
(`prisma/test.db`, deleted and recreated by `test/global-setup.ts`) and an
in-memory mail transport, so they never touch the dev database or send
real e-mails.
