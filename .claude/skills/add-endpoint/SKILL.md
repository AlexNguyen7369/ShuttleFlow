---
name: add-endpoint
description: Step-by-step TDD checklist for adding a new ShuttleFlow API endpoint (route handler → service → repository, tests, README, reviewer loop). Use when adding or implementing a new API endpoint or any feature from docs/features/.
---

# Add an endpoint

Work through every step in order. Don't skip ahead. `CLAUDE.md` wins on any conflict. All paths are under `frontend/`.

## 1. Confirm the feature file
- [ ] Find the `docs/features/NN-*.md` this endpoint implements and read it in full.
- [ ] Confirm the spec: route, HTTP method, request (path/query/body), response shape, rules, acceptance criteria and status codes.
- [ ] No feature file, or spec ambiguous/contradicts `docs/decisions.md` / `docs/schema-notes.md`? **Stop and ask the user** before continuing.

## 2. Write failing tests first
- [ ] Delegate to the `test-writer` subagent, passing the feature file path. No production code before this.

## 3. Confirm red
- [ ] Run `npm test`.
- [ ] New tests FAIL for the right reason: missing endpoint/behavior (missing handler, wrong status/body, missing DB effect).
- [ ] Not for the wrong reason (type errors, typos, database not reachable). If any pass or fail wrongly, **don't proceed**; fix the tests (via `test-writer`) first.

## 4. Schema (only if the data model changes)
- [ ] Edit `server/db/schema.ts`, run `npm run db:generate`, review the generated SQL. Never edit an applied migration.
- [ ] Keep spec table names, roles `CUSTOMER`/`PROVIDER`, `CHECK`-guarded uppercase statuses. Update `drizzle/seed.sql` if needed.

## 5. Repository (`server/repository/`)
- [ ] Only layer that builds queries. Functions take the executor (`db` or `tx`) first.
- [ ] Drizzle builder or the `sql` tag only; never `sql.raw` with input.
- [ ] Pagination via `.limit()` + `.offset()`, 10 per page; never slice in memory.
- [ ] Select only needed columns; never `passwordHash` unless authenticating.
- [ ] Return DTO-shaped objects: camelCase, times through `toIso()`, prices as numbers.

## 6. Service (`server/service/`)
- [ ] Business rules and input validation live here; failures are thrown as `ApiError` (`server/errors.ts`).
- [ ] Start with the guard: `requireAuthenticated` / `requireCustomer` / `requireProvider`.
- [ ] Ownership: a customer may only view/cancel their own appointments; a provider may only manage their own slots/appointments.
- [ ] Multi-statement writes run in `db.transaction`; "now" comes from `dbNow()`.
- [ ] Never log or store plaintext passwords or tokens.

## 7. Double-booking guard (anything that creates appointments)
- [ ] Rely on the DB `UNIQUE (active_slot_id)` on `appointments`; keep the constraint and the `.for("update")` lock.
- [ ] Service translates `isUniqueViolation(error)` to `bookingConflict()` ("Court is already booked.", 409).
- [ ] Never a check-then-insert in TypeScript.

## 8. Route handler (`app/api/<path>/route.ts`)
- [ ] Thin: `export const METHOD = route(async ({ request, caller, params }) => ...)`. Parse with `readBody`, `intField`, `stringField`, `intParam`; call one service function; return the DTO or a `Response` with the right status.
- [ ] A route file exports only HTTP methods and route config (e.g. `maxDuration`).
- [ ] Correct HTTP status codes per the spec (200/201/204/400/401/403/404/409).

## 9. Test and verify
- [ ] `npm test` and `npm run typecheck`: ALL existing and new tests pass.
- [ ] Optional smoke check: `npm run dev`, then `curl` the new endpoint.

## 10. README
- [ ] Update `README.md`: method, path, params, response shape, error cases.

## 11. Reviewer loop
- [ ] Run the `reviewer` subagent on the changes.
- [ ] Fix everything it flags, re-run the tests, then re-run `reviewer`.
- [ ] **Keep looping until it returns PASS.** Do not stop at NEEDS CHANGES.

## 12. Definition of done
- [ ] Tests green, reviewer PASS, README updated.
- [ ] Final written summary to the user:
  - Files changed, grouped by layer (schema / repository / service / route handler / tests / docs)
  - Endpoint contract (method, path, request, response, status codes)
  - Tests added (criterion → test)
  - Reviewer verdict, plus any open questions
- [ ] Record it where it belongs (don't append implementation logs to the feature file):
  - Put the same summary in the commit message body (and PR description, if any).
  - Add or update a one-line `Status: implemented` at the top of the feature file; edit its criteria only if the requirement itself changed.
  - Log any decision made along the way as one line in `docs/decisions.md`.
