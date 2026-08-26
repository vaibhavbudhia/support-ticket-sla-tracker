# Support Ticket & SLA Tracker

A support ticket tracker where every ticket's SLA deadline is calculated using
**business hours only** — nights, weekends, and configured holidays never count
against an SLA.

## Tech stack

| Layer      | Choice                                                        |
|------------|-----------------------------------------------------------------|
| Runtime    | Node.js + TypeScript (strict mode, no `any`)                    |
| API        | [GraphQL Yoga](https://the-guild.dev/graphql/yoga-server), schema-first (`.graphql` SDL files, resolvers in TS) |
| Database   | PostgreSQL + Prisma ORM, migrations via `prisma migrate`         |
| Auth       | JWT (`jsonwebtoken`) + Argon2 password hashing                   |
| Frontend   | Next.js (App Router) + React + TypeScript, no CSS framework      |
| Tests      | Vitest — unit tests (mocked repos) + one real-Postgres integration suite |

## Architecture overview

```
src/
  graphql/
    schema/          .graphql SDL files (Query/Mutation + each domain type)
    resolvers/        thin resolvers — no business logic lives here
    context.ts         builds per-request context: current user (from JWT), services, repos
    errorMapping.ts    converts AppError -> GraphQLError with a `code` extension
    schema.ts           loads + merges the .graphql files into an executable schema
  services/
    sla/                 the SLA engine (see below) — pure, framework-agnostic
    ticket/               ticket business logic, status-transition rules, dashboard
    auth/                 register/login, password hashing, JWT signing/verification
    errors.ts             typed AppError + machine-readable error codes
  repositories/          thin Prisma data-access layer (one per model)
  validation/             reusable input validators
  db/client.ts             Prisma client singleton
  server.ts                 GraphQL Yoga HTTP server entrypoint
prisma/
  schema.prisma            data model
  migrations/                 committed SQL migrations
  seed.ts                       seed script
tests/
  unit/                       SLA engine, status transitions, auth, ticket service (mocked)
  integration/                real-Postgres ticket lifecycle test
frontend/
  src/app/                    Next.js pages (ticket list, ticket detail, login)
  src/components/             Badges, dashboard stats, create-ticket modal, header
  src/lib/                    GraphQL client, typed API calls, auth context
```

**Separation of concerns is the main architectural decision.** GraphQL resolvers
never contain business logic — they call into `services/`, which call into
`repositories/`. This means the SLA engine, status-transition rules, and
authorization logic are all independently unit-testable without spinning up a
GraphQL server or a database.

## Database schema overview

- **User** — `id, name, email (unique), passwordHash, role (REPORTER|AGENT)`
- **Ticket** — `id, title, description, priority, status, reporterId, assigneeId?, createdAt, firstResponseAt?, resolvedAt?, updatedAt`
- **Comment** — belongs to a `Ticket` and an `User` (author)
- **Holiday** — `id, date (unique), name`

Indexes are on every field the API filters/sorts by: `Ticket.status`,
`Ticket.priority`, `Ticket.assigneeId`, `Ticket.reporterId`, `Ticket.createdAt`,
`Comment.ticketId`, `User.role`, `Holiday.date`.

`firstResponseAt` and `resolvedAt` are the two timestamps that **freeze** each
SLA clock once the corresponding event happens (see below).

## SLA calculation approach

The engine lives entirely in `src/services/sla/` and knows nothing about
GraphQL, Prisma, or HTTP — it's pure functions over [Luxon](https://moment.github.io/luxon/) `DateTime` values, which makes it trivial to unit test.

### Business hours (`businessHours.ts`)

Business hours are Monday–Friday, 09:00–18:00 (9 hours/day), evaluated in the
configured `BUSINESS_TIMEZONE`. Two primitives do all the work:

- **`addBusinessMinutes(start, minutes, holidays)`** — walks forward from
  `start`, skipping nights/weekends/holidays, and returns the timestamp N
  business minutes later. Used to compute due dates.
- **`businessMinutesBetween(start, end, holidays)`** — the inverse: counts how
  many business minutes elapsed between two timestamps. Used to compute how
  much of an SLA budget has been consumed, and how much time remains.

Both share a `nextBusinessMoment()` normalizer that "fast-forwards" any
instant that falls outside business hours to the next moment the clock is
actually running, without consuming any budget in the process. This correctly
handles every edge case in the spec:

| Case | Behavior |
|---|---|
| Created before 09:00 | Clock starts at 09:00 the same day |
| Created after 18:00 | Clock starts at 09:00 the next business day |
| Created Fri 17:59 | Only 1 minute counts before the weekend |
| Created on a weekend | Clock starts the following Monday (or later if Monday is a holiday) |
| A day is a configured holiday | Contributes exactly 0 business minutes |
| SLA spans multiple business days | Each day contributes at most 9h; carries over correctly |

### SLA policies (`policies.ts`)

Default policies, expressed in business minutes:

| Priority | First response | Resolution |
|---|---|---|
| URGENT | 1h (60m) | 4h (240m) |
| HIGH | 4h (240m) | 24h (1440m) |
| MEDIUM | 8h (480m) | 48h (2880m) |
| LOW | 24h (1440m) | 72h (4320m) |

### SLA state (`slaEngine.ts`)

For each of the two clocks (first response, resolution):

- **`dueAt`** = `addBusinessMinutes(createdAt, targetMinutes, holidays)`
- **State**:
  - `ON_TRACK` — 0%–75% of the SLA budget consumed
  - `AT_RISK` — **strictly more than 75%** consumed (75.0% exactly is still
    `ON_TRACK` — this boundary is intentional and covered by a test)
  - `BREACHED` — the due time has passed
- **`remainingMinutes`** — business minutes left until `dueAt` (0 once
  breached or completed)

### Clock freezing

Once the real-world event happens — `firstResponseAt` is set (first
non-reporter comment) or `resolvedAt` is set (ticket resolved) — that clock is
**frozen forever**: its state is computed once, from `createdAt` to the
completion timestamp, and it can never later flip to `BREACHED` just because
time keeps passing while the ticket sits closed. This is enforced by
`calculateClock()` branching on whether a `completedAt` timestamp is present
*before* comparing against "now" at all.

### First response

The first response is the earliest **comment authored by someone other than
the reporter**. Subsequent comments (from anyone) never move the timestamp.
To avoid a race between two near-simultaneous "first" comments, the timestamp
is written with a conditional `UPDATE ... WHERE firstResponseAt IS NULL`
(`TicketRepository.setFirstResponseIfUnset`), so only one write can ever win.

### Reopening

If an agent moves a `RESOLVED` ticket back to `IN_PROGRESS`, `resolvedAt` is
cleared, which un-freezes the resolution clock so it resumes counting against
the (still-running) due date computed from the original `createdAt`.

## Status transition rules

```
OPEN         -> IN_PROGRESS
IN_PROGRESS  -> RESOLVED, OPEN
RESOLVED     -> CLOSED, IN_PROGRESS   (reopen while still fresh)
CLOSED       -> OPEN                  (explicit reopen only)
```

`CLOSED` can **not** jump directly back to `IN_PROGRESS` or `RESOLVED` — it
must be explicitly reopened to `OPEN` first, per the assignment's requirement.
Anything not in the table above is rejected with
`INVALID_STATUS_TRANSITION`. Rules live in a single isolated module
(`services/ticket/statusTransitions.ts`) so they're enforced identically by
`changeTicketStatus` and `resolveTicket`.

## Authentication & authorization approach

- Passwords are hashed with **Argon2id** (`argon2` package) — never stored in
  plain text.
- `login`/`register` return a signed **JWT** containing the user id and role.
- The frontend sends it as `Authorization: Bearer <token>`; the GraphQL
  context (`context.ts`) verifies it per-request and resolves the current
  user before any resolver runs.
- Authorization is role-based and enforced **server-side only** — the
  frontend never decides what's allowed:
  - Any authenticated user can create tickets and comment.
  - Only `AGENT`s can assign tickets, change status, or resolve tickets
    (`requireAgent()` guard in `services/auth/currentUser.ts`).
  - Tickets can only be assigned to users with the `AGENT` role.

## Error handling

All expected business errors are typed `AppError`s with a machine-readable
`code` (`VALIDATION_ERROR`, `TICKET_NOT_FOUND`, `USER_NOT_FOUND`,
`UNAUTHORIZED`, `FORBIDDEN`, `INVALID_STATUS_TRANSITION`, etc. — see
`src/services/errors.ts`). `guarded()` in `graphql/errorMapping.ts` wraps every
resolver and converts these into proper `GraphQLError`s with
`extensions.code` set, so the frontend can branch on the code rather than
parsing message strings. Anything unexpected (a genuine bug) is left alone and
picked up by Yoga's default error masking rather than leaking a stack trace.

## Environment variables

See `.env.example` (backend) and `frontend/.env.example` (frontend).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (dev DB) |
| `TEST_DATABASE_URL` | Postgres connection string used only by the integration test |
| `JWT_SECRET` | JWT signing secret |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `BUSINESS_TIMEZONE` | IANA timezone for all SLA business-hour math (default `Asia/Kolkata`) |
| `PORT` | GraphQL server port (default `4000`) |
| `NEXT_PUBLIC_GRAPHQL_URL` (frontend) | Where the frontend sends GraphQL requests |

## Setup instructions

```bash
# 1. Start Postgres (dev + test databases)
docker compose up -d

# 2. Backend
cp .env.example .env
npm install
npm run gendb     # prisma generate && prisma migrate dev
npm run seed       # seeds 2 agents, 1 reporter, 4 tickets, 2 holidays
npm run dev         # http://localhost:4000/graphql (GraphiQL enabled)

# 3. Frontend (separate terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev          # http://localhost:3000
```

Seed logins (password `password123` for all):
- `reporter@example.com` — REPORTER
- `agent@example.com` / `agent2@example.com` — AGENT

## Running tests

```bash
npm run test              # unit tests only (no database needed)
docker compose up -d postgres_test
npm run test:integration  # real-Postgres integration test
npm run test:all          # everything
```

The integration suite (`tests/integration/ticketLifecycle.integration.test.ts`)
skips itself gracefully if `TEST_DATABASE_URL` isn't set, so `npm run test`
never fails in an environment without Docker. It runs `prisma migrate deploy`
against the test database before each run and exercises the real
repository → Prisma → Postgres path (create ticket → reporter comment → agent
comment → assert `firstResponseAt` and SLA info persisted correctly).

## Example GraphQL queries/mutations

```graphql
mutation Register {
  register(name: "Jane Agent", email: "jane@example.com", password: "hunter22", role: AGENT) {
    token
    user { id name role }
  }
}

query MyTickets {
  tickets(status: OPEN, priority: HIGH, take: 10) {
    nodes {
      id
      title
      status
      sla {
        firstResponseState
        firstResponseRemainingMinutes
        resolutionState
        resolutionRemainingMinutes
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}

mutation Triage {
  assignTicket(ticketId: "abc123", assigneeId: "def456") { id assignee { name } }
  changeTicketStatus(ticketId: "abc123", status: IN_PROGRESS) { id status }
}

query Dashboard {
  dashboard { openTickets inProgressTickets atRiskTickets breachedTickets }
}
```

Send `Authorization: Bearer <token>` for any mutation that requires auth.

## Tradeoffs & known limitations

- **SLA-state filtering is computed in memory**, not pushed down to SQL
  (`slaState` isn't a stored column). Fine at this dataset size; at real scale
  I'd either persist a denormalized state column refreshed by a scheduled job,
  or accept an approximate/eventually-consistent filter.
- **No rate limiting, audit log, or notifications** — out of scope for the
  time box, listed below.
- **Holiday set is re-queried per GraphQL request** (memoized once per
  request via `context.getHolidaySet()` to avoid N+1 across a ticket list,
  but not cached across requests). The table is tiny, so this is a
  non-issue in practice.
- **Single business calendar** — one global `BUSINESS_TIMEZONE`, not
  per-team or per-agent.

## How I'd extend this

- SLA pause while `WAITING_ON_CUSTOMER` (stop both clocks until the reporter
  responds)
- Escalation rules + notifications (email/Slack) as SLAs approach breach
- Per-team business-hour calendars and multiple timezones
- Audit trail for status/assignee changes
- Agent performance metrics (average first-response time, resolution time)
- Recurring holidays (e.g. "every Dec 25") instead of one-off dates
- Live-updating SLA countdowns on the frontend (poll or subscribe)
- CI pipeline running lint + typecheck + unit tests + integration tests
  against a Postgres service container
