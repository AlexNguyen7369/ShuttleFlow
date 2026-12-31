# ShuttleFlow Agent Instructions

ShuttleFlow is a badminton court and coach booking system: one Next.js app in `frontend/` with a
TypeScript backend (Drizzle on PostgreSQL). It was ported from Java/Spring Boot; the Java rules that
used to be listed here no longer apply.

`CLAUDE.md` in this directory is the single source of truth for the stack, hard rules, layout,
commands and conventions. Read it before any repository work and follow it. `frontend/AGENTS.md`
adds the Next.js-specific warning about this version's breaking changes.

The rules most often broken:

- Layering: route handler → service → repository → database. Only repositories build queries.
- Double-booking is prevented by `UNIQUE (active_slot_id)` plus `SELECT ... FOR UPDATE`; never a check-then-insert in code.
- Keep `node-postgres`; Neon's HTTP driver cannot hold the booking transaction.
- Schema changes go through a new Drizzle migration; never edit an applied one.
- Verify with `npm test` and `npm run typecheck` from `frontend/` (tests need a local PostgreSQL database `shuttleflow_ts_test`).
