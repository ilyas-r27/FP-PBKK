# PinjamRuang — Room & Equipment Booking for a Department

Custom final project (💡, aiming for the advanced level).
Author: Muhammad Ilyas Rusdi (5025241007)

## 1. Idea

Students and lecturers of a department often need a classroom, a lab or
equipment (projector, speakers, camera) for a class, a meeting or an event.
Today this is done with chat messages and a paper form, so rooms get
double-booked and nobody knows what is still free.

**PinjamRuang** lets users search for a free room, request it together with
equipment and an official letter (PDF), and follow the approval. A
student's request is approved in two steps (first by the lecturer they
choose, then by the department admin); a lecturer's request only needs the
admin. The system rejects anything that would clash with an approved booking,
and sends emails at every step.

## 2. Roles

| Role        | Can do |
|-------------|--------|
| `STUDENT`   | Search rooms, request bookings (needs a supervising lecturer), cancel own bookings, see own history |
| `LECTURER`  | Everything a student can (but no supervisor needed) + approve/reject the requests of students who chose them |
| `ADMIN`     | Manage rooms and equipment, final approval of every request, dashboard, manage user roles |

Everyone registers as `STUDENT` or `LECTURER` (lecturer accounts must use an
`@its.ac.id`-style staff email domain, configurable). `ADMIN` is created by
the seed script or promoted by another admin.

## 3. User Stories

1. **As an admin, I want to manage rooms and equipment** (CRUD + file upload)
   - Room: code, name, building, floor, capacity, facilities (AC, projector,
     whiteboard, …), status (active / under maintenance), up to 5 photos.
   - Equipment: name, description, total quantity, photo.
2. **As a user, I want to search for a free room** (search, filter, pagination)
   - Search by name/code, filter by building, minimum capacity, facilities.
   - "Free between *start* and *end*": only rooms with no approved booking in
     that time window.
   - Paginated and sortable (code, name, capacity, building).
3. **As a user, I want to request a booking** (create + file upload)
   - Room, start/end time, purpose, number of attendees, equipment with
     quantities, official letter (PDF, ≤ 2 MB).
   - Optional **weekly repetition** (e.g. every Tuesday for 6 weeks); all
     occurrences are checked and created together, or none.
   - Rules: not in the past, within 07:00–21:00, at most 4 hours, attendees
     ≤ capacity, students must book at least 1 day ahead.
4. **As a lecturer / admin, I want to approve or reject requests** (update)
   - Two-step approval for students (lecturer → admin), one step for lecturers.
   - Approving a booking **automatically rejects every pending request that
     overlaps it** (same room, or equipment that would run out).
   - A rejection needs a reason.
5. **As a user, I want to see and manage my bookings** (read, update, delete)
   - My bookings with filters (status, text search, date range, room), sorting
     and pagination; lecturers can also list the requests of "my students",
     admins can list all bookings.
   - Cancel a booking that has not started yet; edit a booking while it is
     still pending (it then goes back to the first approval step); delete a
     rejected or cancelled booking (admins: any booking).
   - Full status history of every booking (who changed what, when).
6. **As a user, I want to see a room's schedule** (read)
   - Weekly calendar (Mon–Sun, 07:00–21:00) of a room: approved and completed
     bookings, and pending requests in a different colour.
7. **As an admin, I want a dashboard** (read, calculations)
   - Bookings per status, requests waiting for me.
   - Room utilisation (% of opening hours booked) per room, this week/month.
   - Most-used rooms and equipment, bookings per day (chart).
8. **As a user, I want email notifications** (email)
   - New request → to the lecturer/admin who must decide.
   - Lecturer approved (step 1) → to the requester and the admins.
   - Approved / rejected / auto-rejected / cancelled / edited → to the people involved;
     when an approved booking is cancelled the admins are told the room is free again.
   - Reminder 1 day before the booking starts (scheduled job).
   - Daily summary of pending requests → to admins (scheduled job).

## 4. The "advanced" parts

| Part | Why it is not trivial |
|------|-----------------------|
| **Overlap detection** | Two intervals clash when `a.start < b.end && b.start < a.end`. Used for creating, editing, approving, and the "free rooms" search (`NOT EXISTS` an overlapping approved booking). |
| **Equipment availability over time** | A projector set has e.g. 5 units. For a requested window the available amount is `total − (maximum number in use at the same moment)`, computed with a *sweep line* over the start/end events of the overlapping bookings, not just a sum. |
| **State machine** | `PENDING_LECTURER → PENDING_ADMIN → APPROVED → COMPLETED`, plus `REJECTED` and `CANCELLED`. Every transition is checked (who may do it, from which state) and written to `BookingHistory` in the same database transaction. |
| **Auto-rejection** | On approval, the conflicting pending requests are rejected in the same transaction, and their owners get an email. |
| **Recurring bookings** | A series is validated as a whole (each occurrence must be free) and created atomically. |
| **Fine-grained RBAC** | Role guard (`@Roles(...)`) + ownership checks + "only the supervisor chosen in this booking may approve step 1". |
| **Secure tokens** | Access token (15 min) kept in memory on the client; refresh token (7 days) in an `HttpOnly` cookie, rotated on every refresh and stored hashed. |
| **Scheduled jobs** | `@nestjs/schedule` cron jobs for reminders, daily summaries and marking past bookings as `COMPLETED`. |

## 5. Database Schema (Prisma, SQLite)

```
User ──< Booking >── Room ──< RoomPhoto
 │         │  │          └──<>── Facility (many-to-many)
 │         │  │
 │         │  └──< BookingEquipment >── Equipment
 │         └──< BookingHistory
 └── (supervisor of) Booking
```

| Model | Fields |
|-------|--------|
| `User` | id, email (unique), name, nrpNip (unique), passwordHash, role, refreshTokenHash?, createdAt |
| `Facility` | id, name (unique) — linked to rooms many-to-many |
| `Room` | id, code (unique), name, building, floor, capacity, facilities → Facility[], isActive, createdAt, updatedAt |
| `RoomPhoto` | id, roomId → Room, fileName, createdAt |
| `Equipment` | id, name (unique), description?, totalQuantity, photoFileName?, isActive |
| `Booking` | id, code (e.g. `BK-20261221-7EB9BD`, date + random hex), requesterId → User, supervisorId? → User, roomId → Room, startAt, endAt, purpose, attendees, status, letterFileName?, rejectionReason?, seriesId? (recurring), reminderSentAt?, createdAt, updatedAt |
| `BookingEquipment` | bookingId → Booking, equipmentId → Equipment, quantity (composite key) |
| `BookingHistory` | id, bookingId → Booking, actorId? → User, fromStatus?, toStatus, note?, createdAt |

Indexes: `Booking(roomId, startAt, endAt)`, `Booking(status)`,
`Booking(requesterId)`, `Booking(seriesId)`, `BookingHistory(bookingId)`.

## 6. Technology

- **Backend:** NestJS 11, Prisma + SQLite, Passport JWT, bcrypt,
  class-validator, Multer (local storage), Nodemailer, `@nestjs/schedule`.
- **Frontend:** Next.js 15 (pages router, React 19, TypeScript), Bootstrap 5
  with an ITS colour theme (CSS variables), Work Sans font (`@fontsource`),
  react-bootstrap-icons, Chart.js via react-chartjs-2, a hand-made CSS weekly
  calendar. Dashboard layout: fixed sidebar, header, cards.
- **Email:** Nodemailer with any SMTP server from `.env`. For development a
  local catcher such as Mailpit (`localhost:1025`) can be used. If no SMTP
  server is reachable, sending fails quietly (it is only logged) so the app
  keeps working; in tests the mails are collected in memory and checked.
- **Tests:** Jest + Supertest + `@nestjs/testing`, e2e tests against a
  separate SQLite test database (`prisma/test.db`, recreated before each run),
  `pnpm test:cov` ≥ 70 % (unit + e2e together).

## 7. Files

- Room and equipment photos: public (`GET /files/rooms/:name`), they are not
  sensitive.
- Letters: private, `GET /bookings/:id/letter` only for the requester, the
  supervisor and admins.
- Types and sizes are validated: photos JPG/PNG/WEBP ≤ 2 MB, letters PDF ≤ 2 MB.
