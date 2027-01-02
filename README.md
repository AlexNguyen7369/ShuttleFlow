# ShuttleFlow (Head2Head)

[![CI](https://github.com/AlexNguyen7369/ShuttleFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexNguyen7369/ShuttleFlow/actions/workflows/ci.yml)

**ShuttleFlow** is a badminton platform that starts as a court and coach booking system and grows into full head-to-head match tracking — live scores, shot data, and player stats — with an AI layer on top.

**Live demo:** [shuttleflow-ecru.vercel.app](https://shuttleflow-ecru.vercel.app) (Next.js on Vercel, Neon PostgreSQL).
The hosted database is seeded with the demo accounts listed under [Run](#run).

**Demo video:** [youtu.be/ovM9a5MK8Qo](https://youtu.be/ovM9a5MK8Qo) (final demo).

## Vision

Badminton players and coaches currently juggle group chats and spreadsheets to book courts and lessons, and have no structured record of games played against each other. ShuttleFlow closes both gaps in stages:

1. **Book** — players browse and reserve court time or coaching sessions; providers (courts, coaches) publish availability.
2. **Track** — bookings extend into logged matches: scores, sets, and head-to-head records between players.
3. **Analyze** — shot-level data and computer vision turn logged matches into real stats (shot placement, rally length, win patterns).
4. **Assist** — a conversational agent books slots for you ("book me singles Saturday afternoon"), an autonomous agent fills cancelled slots from a waitlist, and a grounded Q&A assistant answers rules/facility questions from a small knowledge base.

This repo implements stage 1 plus the Milestone 4 AI layer (the built part of stage 4: a booking chat agent, a scheduled reminder agent and policy Q&A; the waitlist agent is not built), built as the required project for CMPE 172 (Enterprise Software Platforms). The course version was a Java 17 / Spring Boot service; it was ported to TypeScript afterwards (see `docs/decisions.md`), keeping the same endpoints, schema and rules.

## Roadmap

| Milestone | Scope |
|---|---|
| **M1** | Read-only skeleton: layered Spring Boot app, schema, seed data, `GET /` and `GET /slots` |
| **M2** | Full booking flow: login, browse/filter/paginate slots, book/cancel appointments, provider slot management |
| **M3** | Mock booking-confirmation service, logging, health check, one operational metric |
| **M4** | Conversational + autonomous booking agents, RAG Q&A over facility/rules knowledge base |
| **Final** | Docker and Compose, CI, hosted deploy (Vercel + Render + Neon), Next.js client with JWT login, Redis cache for `GET /slots` |
| **Post-course (done)** | Backend moved from Spring Boot to TypeScript inside the Next.js app (Drizzle, Vercel AI SDK); one deploy instead of two |
| **Post-course** | Match tracking (`games`, `scores`, `shots` tables), head-to-head stats, ML/CV shot analysis |

## Tech stack

- **App:** Next.js 16 (React 19, App Router) under `frontend/`. Pages and the API live in one app: the API is Route Handlers under `app/api/`, backed by `server/` (TypeScript). The interface uses Tailwind CSS and shadcn/ui components (`frontend/components/ui/`)
- **Database:** PostgreSQL (Neon when hosted), accessed with Drizzle over `node-postgres`. Migrations are versioned SQL in `frontend/drizzle/`
- **AI:** Vercel AI SDK with the Gemini API free tier (`gemini-3.5-flash-lite` chat, `gemini-embedding-001` embeddings); policy embeddings are kept in memory
- **Auth:** signed JWT (HS256, `jose`) in an `HttpOnly`, `SameSite=Lax` cookie; no server session; BCrypt password hashes
- **Architecture:** route handler (controller) → service → repository → database. Only repositories build queries; services own rules and transactions
- **Tests:** Vitest against a real PostgreSQL database (no in-memory substitute)

## Prerequisites

- Node.js 20.9+
- PostgreSQL 14+ running locally
- Optional: a free Gemini API key from https://aistudio.google.com/apikey for the AI features (tests never need it)

## Run

One-time setup:

```bash
createdb shuttleflow
cd frontend
npm install
cp .env.example .env.local    # set DATABASE_URL if yours differs; add GEMINI_API_KEY for the AI features
npm run db:reset              # applies the migrations and loads the demo data
```

Then:

```bash
npm run dev                   # http://localhost:5173 (pages and /api)
curl localhost:5173/api/health   # {"status":"UP","database":"UP"}
```

| Command | Does |
|---|---|
| `npm run db:migrate` | Applies migrations that have not run yet. Safe to repeat |
| `npm run db:seed` | Loads the demo data, only into an empty database |
| `npm run db:reset` | Drops everything, then migrates and seeds. Refuses any non-local database |
| `npm run db:generate` | Writes a new migration after `server/db/schema.ts` changes |

Data now survives restarts (the Spring Boot version reset it on every boot). Seed slots are dated
relative to the day you seed, so run `npm run db:reset` again when they have all passed.

Set `JWT_SECRET` (32+ characters) to keep sign-ins valid across restarts; without it local dev
uses a random secret. Production refuses to start logins without one.

The seeded local test accounts use BCrypt hashes:

| Account | Role | Test password |
|---|---|---|
| `manager.fremont@shuttleflow.com` | PROVIDER (gym manager) | `court-manager-test` |
| `manager.santaclara@shuttleflow.com` | PROVIDER (gym manager) | `court-manager-test` |
| `manager.burlingame@shuttleflow.com` | PROVIDER (gym manager) | `court-manager-test` |
| `manager.milpitas@shuttleflow.com` | PROVIDER (gym manager) | `court-manager-test` |
| `alex@shuttleflow.com` | CUSTOMER | `alex-test` |
| `jamie@shuttleflow.com` | CUSTOMER | `jamie-test` |

These passwords are for local/test fixtures only, not deployment credentials.

The demo data is four real Bay Area gyms shown as example partners (Bintang Badminton Fremont,
Santa Clara and Burlingame; Bay Badminton Center Milpitas). ShuttleFlow is not affiliated with
them. Their details come from their public websites and may be outdated, and the coaches are
invented. The tests use their own small fixture, `frontend/tests/fixture.sql`. See
`docs/features/14-partner-gyms.md`.

### Deploy (Vercel + Neon)

```
Browser ──► Vercel (Next.js pages + /api Route Handlers) ──► Neon (PostgreSQL)
```

1. **Neon:** create a project (or add Neon from the Vercel Marketplace) and copy the **pooled**
   connection string.
2. **Vercel:** import this repository, set **Root Directory** to `frontend`, and set:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the Neon pooled connection string |
   | `JWT_SECRET` | 32+ random characters |
   | `JWT_COOKIE_SECURE` | `true` |
   | `GEMINI_API_KEY` | your Google AI Studio key |
   | `CRON_SECRET` | random string; Vercel Cron sends it to `/api/cron/*` |

   `frontend/vercel.json` runs `db:migrate` and `db:seed` before each build. The baseline
   migration is idempotent, so it also works on a database the Spring Boot version created.
3. **Schedules.** `vercel.json` runs the outbox poller and the reminder agent once a day, which every
   Vercel plan allows. On a plan with frequent cron jobs, change the schedules (for example
   `* * * * *` and `*/15 * * * *`) to match the old 30-second and 15-minute timers. The provider's
   **Run reminders now** button works on any plan.

   Vercel's Hobby plan runs a cron job at most once a day; more often needs Pro. The app is built
   to work with that: every booking or cancellation also retries notifications that are still
   waiting, and the reminder run looks 26 hours ahead so a late daily run leaves no gap. What a
   daily schedule still cannot do: remind about a booking made after today's run that starts
   before tomorrow's (the customer does get the booking confirmation). Each run handles at most 50 rows.
4. **Preview deployments.** The build migrates whatever `DATABASE_URL` it sees. Scope the production
   `DATABASE_URL` to the Production environment and give Preview its own database (a Neon branch),
   or a branch push will migrate production.

**Serverless caveat.** The mock notification receiver remembers the keys it has seen in memory per
server instance, so that list resets and is not shared between instances. The `GET /api/metrics`
counters are stored in PostgreSQL (`metrics_counters`) and are shared.

## Endpoints

All API routes are under `/api`.

| Method & path | Who | Success | Error statuses |
|---|---|---|---|
| `GET /api` | anyone | `200` app name, open-slot count, partner gym count, reservable court count | — |
| `GET /api/slots` | anyone | `200` page of open future slots | `400` |
| `GET /api/gyms` | signed in | `200` partner gyms with hours and court counts | `401` |
| `GET /api/gyms/{id}` | signed in | `200` one gym: contact, policies, classes, coaches, reservable courts | `400`, `401`, `404` |
| `POST /api/auth/login` | anyone | `200` identity; sets the `SF_AUTH` JWT cookie | `400`, `401` |
| `POST /api/auth/provider/login` | provider | `200` identity + `providerId` | `400`, `401`, `403` |
| `GET /api/auth/session` | signed in | `200` identity from the JWT cookie | `401` |
| `POST /api/auth/logout` | anyone | `204` cookie expired | — |
| `POST /api/appointments` | customer | `201` `BOOKED` appointment | `400`, `401`, `403`, `404`, `409` |
| `GET /api/appointments?view=upcoming\|history` | customer | `200` caller's appointments | `400`, `401`, `403` |
| `DELETE /api/appointments/{id}` | owning customer | `204` cancelled, slot reopened | `401`, `403`, `404`, `409` |
| `GET /api/provider/services` | provider | `200` services of every court the account owns | `401`, `403` |
| `GET /api/provider/slots?page=` | provider | `200` page of the account's open future slots | `400`, `401`, `403` |
| `POST /api/provider/slots` | provider | `201` new open slot | `400`, `401`, `403`, `404`, `409` |
| `DELETE /api/provider/slots/{id}` | owning provider | `204` slot removed | `401`, `403`, `404`, `409` |
| `GET /api/provider/appointments` | provider | `200` bookings on own slots + customer name/email | `401`, `403` |
| `GET /api/health` | anyone | `200` `{"status":"UP","database":"UP"}` | `503` DOWN when the DB is unreachable |
| `GET /api/metrics` | anyone | `200` booking/notification counters + pending outbox count | — |
| `POST /api/mock-notifications` | notification boundary | `202` new key, `200` repeat key | `400` |
| `POST /api/ai/chat` `{message}` | customer | `200` `{reply}` from the booking agent, or the demo-limit notice | `400`, `401`, `403`, `409`, `503` |
| `POST /api/ai/ask` `{question, history?}` | anyone | `200` `{answer, sources}` grounded in the policy file, or the demo-limit notice | `400`, `503` |
| `POST /api/ai/reminders/run` | provider | `200` `{scanned, queued, fallbacks}` | `401`, `403` |
| `GET /api/cron/notifications`, `/api/cron/reminders` | Vercel Cron (`CRON_SECRET`) | `200` run summary | `401` |

Every error from a handler is `{"error": "..."}` with no stack trace, SQL, or credential detail
(`server/http.ts`). Request bodies must be `Content-Type: application/json` (`415` otherwise), which
also stops another site's HTML form from submitting them. An unknown `/api` path
returns `404 {"error":"Not Found"}` and an unserved method `405 {"error":"Method Not Allowed"}`.

```bash
curl http://localhost:5173/api
# {"appName":"ShuttleFlow","openSlotCount":920,"gymCount":4,"courtCount":17}

curl -c jar.txt -H 'Content-Type: application/json' \
     -d '{"email":"alex@shuttleflow.com","password":"alex-test"}' http://localhost:5173/api/auth/login
curl -b jar.txt -H 'Content-Type: application/json' -d '{"slotId":1}' http://localhost:5173/api/appointments
# 201 {"appointmentId":2,"slotId":1,...,"status":"BOOKED"}
```

### `GET /api/slots`

Open slots that have not started yet, ordered by `startTime` then `slotId`, 10
per page via SQL `LIMIT` / `OFFSET`.

| Param | Default | Meaning |
|---|---|---|
| `page` | `1` | 1-based page number |
| `gymId` | — | Only slots at this partner gym |
| `providerId` | — | Only slots for this provider (one court) |
| `sessionType` | — | `OPEN_PLAY` (court providers) or `COACHING` (coach providers) |
| `serviceId` | — | Only slots for this service |
| `date` | — | `yyyy-MM-dd`; only slots starting that day (today or later) |

Filters combine with each other and with `page`. A page past the last returns
`200` with `[]`. A bad `page`, non-positive ID, unknown `sessionType`, or a
malformed/past `date` returns `400`.

Times are wall-clock values without a zone (`TIMESTAMP` columns). The server keeps them as strings
and compares them against the database clock, so no `Date` conversion can shift them.

### Authentication and RBAC

Login checks the password against the stored BCrypt hash; unknown email and
wrong password return the identical `401 "Invalid email or password."` so
accounts cannot be enumerated. A successful login signs a JWT (HS256, user ID,
role, provider ID, name, email; never a password) and returns it in an
`HttpOnly`, `SameSite=Lax` cookie, so page JavaScript can never read it. The
server keeps no session: the `route()` wrapper in `server/http.ts` verifies the
cookie on each request (HS256 only, signature and expiry checked) and passes
the caller to the service. `requireCustomer` / `requireProvider`
(`server/auth/session.ts`) turn a missing or invalid token into `401` and the
wrong role into `403`; ownership checks (`appointment.user_id`,
`slot.provider_id`) add `403` for other people's records. Tokens expire after
2 hours (`JWT_TTL_MINUTES`); being stateless, a token cannot be revoked
earlier, so logout tells the browser to delete the cookie.

### Booking transaction and concurrency

`book` in `server/service/appointments.ts` is one `READ COMMITTED` transaction:

1. `SELECT ... FOR UPDATE` locks the slot row (pessimistic lock).
2. Validate it exists (`404`), has not started (`409`) and is `OPEN` (`409`).
3. Insert the appointment with `active_slot_id = slot_id`.
4. Flip the slot `OPEN → BOOKED` (compare-and-set update).
5. Insert the outbox row, then commit — or roll back everything on any failure.

A competing booking for the same slot blocks on the row lock, then reads the
committed `BOOKED` status and gets `409 {"error":"Court is already booked."}`.
The `UNIQUE (active_slot_id)` key on `appointments` is the database backstop:
if any path ever skipped the lock, the second insert violates it and the
service translates that to the same `409`. Cancelling sets the appointment to
`CANCELLED` and `active_slot_id` to `NULL` (NULLs are distinct under `UNIQUE`),
so history is kept and the slot can be booked again. There is no retry: the
losing request's outcome is final because the slot is taken.

The database connection is `node-postgres` over TCP, not Neon's HTTP driver: a one-shot HTTP
query cannot hold the lock between the `SELECT` and the `INSERT`.

### Notifications, health and metrics

- **Commit-then-notify through an outbox.** Booking and cancelling insert a
  `notifications` row (`PENDING`, key `BOOKED:<id>` / `CANCELLED:<id>`) in the
  same transaction. After commit and after the response is sent (Next.js
  `after()`), one notification request goes to the notification service
  (`NOTIFICATION_BASE_URL`; by default this app's own mock receiver).
- **Fault handling.** Each attempt times out after 3s. The gateway makes
  up to 3 attempts with backoff on timeout, refused connection or 5xx, and
  never retries a 4xx. The poller resends `PENDING` rows older than 60s; it runs on the
  cron schedule and after every booking or cancellation.
  A 4xx, or 5 failed rounds, moves the row to `FAILED`. The booking
  response never depends on the notification.
- **Observability.**
  - `GET /api/health` runs `SELECT 1`.
  - `GET /api/metrics` exposes the counters.
  - Logs carry ids only, never passwords, tokens or message bodies.

See `docs/features/09-booking-notifications.md` (with the failure scenario).

### AI features

- **Booking chat agent** (`POST /api/ai/chat`). Gemini calls tools that wrap the
  existing services: `findOpenSlots`, `listMyAppointments`, `proposeBooking` /
  `confirmBooking`, `proposeCancel` / `confirmCancel` and `lookupPolicy`. The
  tools are built per request with the caller's identity, so the agent acts as
  the logged-in customer and keeps every RBAC, `FOR UPDATE` and
  `UNIQUE (active_slot_id)` rule. Writes are confirm-before-write in code: a
  confirm only runs for a proposal made just before the user's latest message,
  and an older proposal expires. The turn counter and pending action live in
  `ai_conversations`, the conversation's messages in `ai_messages`; a
  `busy_until` claim on the user's row allows one message at a time per user (`409` otherwise).
- **Reminder agent** (autonomous). On a schedule it finds booked appointments
  starting within about a day (26 hours) without a reminder, has Gemini write one, and queues
  it in the outbox (`REMINDER:<id>`), which sends it to the notification
  service. A self-check rejects text that names the wrong court/coach or
  time and uses a template instead, as does any LLM error or rate limit.
- **Help assistant** (`POST /api/ai/ask`, no sign-in). The **Ask ShuttleFlow** chat in the bottom
  right corner of every page. `frontend/server/knowledge/shuttleflow-policies.md`
  is split by section and embedded on first use; answers use only the top 3
  sections, which are returned as `sources`. It has no tools and sees no user data; for bookings
  it sends the visitor to sign in. The browser sends back the last six lines so follow-up
  questions work; nothing about the conversation is stored.
- **Daily demo limit.** Both assistants, and each reminder a manager writes with **Run reminders
  now** (past the cap it uses the template; the cron run is not capped), count per day in PostgreSQL
  (`server/service/ai-usage.ts`): 20 per network address (an IPv6 /64 counts as one) and 300 for all visitors
  (`AI_DAILY_LIMIT_PER_VISITOR`, `AI_DAILY_LIMIT_TOTAL`). Past the cap the reply is a fixed notice
  and the model is not called. Signing out, switching accounts or clearing cookies does not reset
  the count.
- **No key?** The app still runs; the AI endpoints return `503` and reminders
  use the template.

Demo: sign in as `alex@shuttleflow.com`, open **Assistant**, send "Book the
earliest open court at Bay Badminton this week", then "yes" to confirm. Signed out or in, press the round sparkle button in the corner and ask "Can I
cancel a booking?". Sign in as a gym manager and press **Run
reminders now**; `GET /api/metrics` shows `remindersQueued`. Details:
`docs/features/11-ai-chat-agent.md`, `12-reminder-agent.md`, `13-policy-qa.md`.

### Browser client

Pages under `frontend/app/`: home (a "Look for available gyms" dropdown; choosing a gym shows its
court reservations, open play, group classes, private lessons and contact on the same page;
sign-in required; below it, for everyone: live totals, what the app does, how booking works, the
next open slots, example assistant requests and, when signed out, the demo accounts), a page per gym, login, open court slots by gym and date with a booking
confirmation dialog,
my bookings (upcoming/history) with cancellation, the gym manager workspace (court and service
picker, create/remove availability, booked appointments, run reminders), and the booking
assistant (signed-in only). The help chat (`app/help-chat.js`) sits in the bottom right corner of every
page and can be minimized; signed out, every "Assistant" link opens it instead of the assistant page. The interface is shadcn/ui on Tailwind CSS with one
neutral-plus-blue theme; see `docs/features/15-interface-design.md`. They call `/api/...` on the same
origin, so the JWT cookie is first-party and no CORS is needed.

## Testing

```bash
createdb shuttleflow_ts_test   # once; or point TEST_DATABASE_URL at another empty database
cd frontend
npm test                       # 110 tests on real PostgreSQL; no Gemini key needed
npm run typecheck
npm run build                  # Next.js production build
```

Each test file rebuilds the test database from the migrations and seed, so never point
`TEST_DATABASE_URL` at a database you want to keep.

| Test file | Covers |
|---|---|
| `tests/db/schema.test.ts` | Migrations and seed apply and are repeatable; the `UNIQUE (active_slot_id)` and `CHECK` constraints reject bad rows |
| `tests/auth/jwt.test.ts` | Token round trip; tampered, expired, foreign-secret and `alg: none` tokens rejected; cookie flags; role guards |
| `tests/api/auth.test.ts` | Login equivalence for unknown email / wrong password, HttpOnly JWT cookie, provider login, session, logout, `400`s |
| `tests/api/slots.test.ts` | Filters, ordering, `LIMIT/OFFSET` paging, future-only, `400`s, home and health |
| `tests/api/appointments.test.ts` | Book/list/cancel with every status code and DB effect; rollback; **12 simultaneous bookings of one slot: exactly one wins**; the UNIQUE backstop |
| `tests/api/provider.test.ts` | Publish/remove slots, ownership, duplicate start time and overlapping slot `409`, history kept, provider lists |
| `tests/service/notifications.test.ts` | Gateway retry rules, send after commit, nothing sent on rollback, dead-letter, poller, cron secret, mock receiver, metrics |
| `tests/ai/chat.test.ts` | Agent tools without a model (same-turn confirm refused, stale proposal expires, one confirm per proposal, other user's appointment refused); `/api/ai/chat` with a scripted model: two-message booking, memory, step limit, per-user lock, `503` |
| `tests/ai/knowledge.test.ts` | Policy sections, retrieval ranking with offline embeddings, grounded public `/api/ai/ask` with capped history, `503` without leaking details, the daily demo limit across both assistants |
| `tests/ai/reminders.test.ts` | Self-check, one reminder per due appointment even with overlapping runs, template fallbacks, provider-only trigger, cron route |

GitHub Actions (`.github/workflows/ci.yml`) runs the type check, the tests (with a `postgres:16`
service) and the production build on every push and pull request.

## Project structure

```
frontend/
  app/                     pages (home, login, gyms, browse, bookings, provider, assistant)
  components/ui/           shadcn/ui components (copied source)
  app/api/                 Route Handlers = controllers: parse the request, call a service, return JSON
  server/
    http.ts                route() wrapper: caller from the JWT cookie, errors to {"error"} responses
    errors.ts, time.ts     business errors with their HTTP status; wall-clock time helpers
    auth/                  jwt.ts (login token + cookie), session.ts (caller identity, 401/403 guards)
    service/               validation, RBAC/ownership, booking rules, transactions, outbox + gateway, metrics
    repository/            the only layer that builds queries (Drizzle): users, slots, appointments, providers, notifications, conversations
    db/                    schema.ts (Drizzle tables and constraints), client.ts (pool), setup.ts (migrate/seed/reset)
    ai/                    booking-tools.ts, chat-agent.ts, reminder-agent.ts, knowledge.ts (RAG), models.ts (Gemini)
    knowledge/             shuttleflow-policies.md, the RAG knowledge source
  drizzle/                 SQL migrations + seed.sql (4 users, 2 providers, 3 services, 7 open slots, 1 booked appointment)
  tests/                   Vitest suites on real PostgreSQL
  scripts/db.ts            db:migrate / db:seed / db:reset
  vercel.json              build command and cron schedules
docs/                      decisions, schema notes, feature specs 01-13
.github/workflows/ci.yml   CI: typecheck, tests with a PostgreSQL service, build
tools/dashboard/           local project dashboard (python3 tools/dashboard/server.py)
```

`games`, `scores`, and `shots` — the tables behind head-to-head tracking — are intentionally left out of the schema; they are post-course work.

Design decisions and schema notes are in `docs/decisions.md` and `docs/schema-notes.md`. The milestone reports (ER diagram, wireframes, architecture writeup) are course submissions and are not kept in this repository.
