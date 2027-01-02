# ShuttleFlow

Badminton court and coach booking system (started as a CMPE 172 project in Java/Spring Boot; ported to TypeScript after the course). Design history: `docs/decisions.md` and `docs/schema-notes.md`.

## Stack

- One Next.js 16 app (App Router) in `frontend/`: pages in `app/`, the API as Route Handlers in `app/api/`, the TypeScript backend in `server/`
- PostgreSQL (Neon when hosted) through Drizzle on `node-postgres`. Migrations are SQL files in `frontend/drizzle/`
- UI: Tailwind CSS + shadcn/ui. Components are copied source in `frontend/components/ui/` (add with `npx shadcn@latest add <name>`); pages are plain `.js`. Colours come only from the theme variables in `app/globals.css`: never write a colour value in a page
- Tests: Vitest against a real PostgreSQL database. No in-memory database
- Auth: signed JWT (HS256, `jose`) in an `HttpOnly`, `SameSite=Lax` cookie `SF_AUTH`; no session. Services take the caller (`UserSession | null`), never the token
- AI: Vercel AI SDK with Gemini (`GEMINI_API_KEY`). `server/ai/models.ts` is the only file that names the provider
- This Next.js version has breaking changes: read `frontend/AGENTS.md` and the docs it points to before writing Next.js code. The AI SDK is also newer than most examples: check `frontend/node_modules/ai/docs/`

## Hard rules

- **Layering is strict:** route handler (`app/api/**/route.ts`) → `server/service` → `server/repository` → DB. Route handlers hold no logic: parse the request, call one service function, return JSON. Only repositories build queries. Handlers return plain DTO objects, never raw rows with internal columns.
- **Every route handler is wrapped in `route()`** (`server/http.ts`), which reads the caller and maps errors to `{"error": "..."}`. Business failures are thrown as `ApiError` (`server/errors.ts`).
- **Double-booking is prevented by the database:** `UNIQUE (active_slot_id)` on `appointments` stays (it equals `slot_id` while `BOOKED`, `NULL` once `CANCELLED`, so history and rebooking work). Booking also locks the slot with `SELECT ... FOR UPDATE` inside a transaction. The service translates the unique violation (SQLSTATE `23505`) to "Court is already booked." Never replace it with a check-then-insert in TypeScript.
- **Keep `node-postgres`.** Do not switch to Neon's HTTP driver: it cannot hold an interactive transaction, which silently removes the row lock.
- **Schema changes go through a migration:** edit `server/db/schema.ts`, run `npm run db:generate`, commit the SQL. Never edit a migration that has been applied. Keep the spec tables (`users`, `providers`, `services`, `availability_slots`, `appointments`) and their constraints; don't rename them.
- **Times are wall-clock strings.** `TIMESTAMP` columns use `mode: "string"`; never convert them to `Date`. Get "now" from `dbNow()` (`server/time.ts`), not `new Date()`.
- **Pagination uses SQL `LIMIT` + `OFFSET`, 10 per page.**
- Roles are `CUSTOMER` and `PROVIDER` in the DB.
- **Gyms:** a partner gym is a `gyms` row; each reservable court is a `providers` row with `gym_id`. One manager account owns all of a gym's courts, so authorise by `providers.user_id`, never by the `providerId` in the token. Open play, classes and lessons are information only.
- In raw `sql` subqueries write column names out (`gyms.gym_id`): Drizzle renders `${table.column}` without the table name there, which silently binds to the inner table.
- Queries go through Drizzle's builder or the `sql` template tag, which parameterize values. Never use `sql.raw` with user input.
- Never store or log plaintext passwords, tokens, or message bodies. Log ids only.
- State that must be correct across requests lives in PostgreSQL, not in module variables: serverless instances do not share memory. In-memory shortcuts are marked `shortcut:` in the code.
- **`POST /api/ai/ask` is public.** Every path that calls the model for a visitor must first pass `withinDemoLimit` (`server/service/ai-usage.ts`). The help agent gets no tools and no user data.
- Don't commit `data/`, `context.md`, `definitions.md`, `video_script.md`, `.env*` except `.env.example` (already gitignored).

## Layout

Run commands from `frontend/`. Start Claude Code from the repo root.

```
CLAUDE.md, current_progress.md          project rules and progress log
.claude/                                agents/ (reviewer, test-writer) and skills/add-endpoint
docs/                                   decisions.md, schema-notes.md, features/
frontend/
├── app/                                pages (home, login, gyms, browse, bookings, provider, assistant) and help-chat.js (public help widget)
├── components/ui/                      shadcn/ui components (copied source)
├── app/api/                            Route Handlers: auth, gyms, slots, appointments, provider, ai, cron, health, metrics, mock-notifications
├── server/
│   ├── http.ts, errors.ts, time.ts     route() wrapper, ApiError, wall-clock time helpers
│   ├── auth/                           jwt.ts (token + cookie), session.ts (UserSession, 401/403 guards)
│   ├── service/                        business rules, RBAC, transactions: auth, gyms, slots, appointments, providers, notifications (+ gateway, mock), conversations, metrics, ai-usage (daily demo cap), health
│   ├── repository/                     Drizzle queries: users, gyms, slots, appointments, providers, notifications, conversations
│   ├── db/                             schema.ts, client.ts (pool, Executor type), setup.ts (migrate/seed/reset)
│   ├── ai/                             booking-tools, chat-agent, reminder-agent, knowledge (RAG + public help agent), models
│   └── knowledge/shuttleflow-policies.md   RAG knowledge source
├── drizzle/                            migrations + seed.sql (demo gyms; tests load tests/fixture.sql)
├── tests/                              Vitest suites mirroring server/ and app/api/
├── scripts/db.ts                       db:migrate / db:seed / db:reset
└── vercel.json                         build command and cron schedules
```

## Build and test

From `frontend/`:

```bash
npm run dev            # http://localhost:5173 (needs local PostgreSQL db "shuttleflow")
npm test               # Vitest on real PostgreSQL (db "shuttleflow_ts_test", or TEST_DATABASE_URL)
npm run typecheck      # tsc --noEmit
npm run build          # production build
npm run db:reset       # local only: drop, migrate, seed
npm run db:generate    # new migration from schema.ts changes
```

Requires Node.js 20.9+ and PostgreSQL. Tests rebuild their database on every file, so never point `TEST_DATABASE_URL` at data you want to keep. Smoke check: `curl localhost:5173/api/health` and `curl localhost:5173/api/slots`.

Deployment: Vercel (Root Directory `frontend`) with PostgreSQL on Neon. `vercel.json` runs `db:migrate` and `db:seed` (empty database only) before each build. See README "Deploy".

## Conventions

- TypeScript, strict. Modules export functions; no classes for services or repositories.
- Repository functions take the executor first (`db` or an open transaction `tx`), so a service decides what runs in one transaction.
- DTOs are plain object types with camelCase fields (`slotId`, `providerName`, `startTime`); prices are numbers, times are `YYYY-MM-DDTHH:MM:SS` strings.
- Database naming: `snake_case` tables/columns, `<table>_id` primary keys, statuses as uppercase strings guarded by `CHECK`.
- Enforce data rules in the schema (constraints) as well as in code.
- Tests go under `frontend/tests/`, call Route Handlers through `call()` in `tests/helpers.ts`, and mock Gemini with `tests/ai/mock-models.ts`. Tests never call the real model.

## Commits (one per small feature)

- Commit after every small, self-contained addition. One checklist item is one commit. Don't batch several items into one commit.
- Each commit includes the feature's tests, and `npm test` and `npm run typecheck` must pass first.
- Standing permission: commit each finished item without asking. Pushing still needs the user's go-ahead.

## Progress tracking (required after every commit or push)
After making a commit or push in this repo, invoke the global
`progress-tracker` skill before touching `current_progress.md` — it is
the authoritative, strict spec for how that file is created (if
missing) and updated (Completed appends, What's Next replacement,
formatting, attribution). Do not improvise the update from memory or
from this summary; invoke the skill every time this rule fires.
