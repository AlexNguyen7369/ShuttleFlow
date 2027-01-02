# Decisions — Milestone 1

Source: `docs/CMPE 172 Milestone 1.pdf`, plus what is currently implemented in `src/`. Where the two disagree it is flagged under **Open items**.

## Product

- **Name:** ShuttleFlow — badminton court and coaching booking system.
- **Users:** browse court availability/times and coaching sessions; manage their own bookings.
- **Providers (coaches / court managers):** post and remove availability.

## Roles

| Role | Who | Can do |
|---|---|---|
| `CUSTOMER` | Player | Browse open court times; book or cancel court bookings |
| `PROVIDER` (Admin) | Court manager / coach | Manage court availability; view bookings; create/remove time slots |

## Stack

- Java, Spring Boot, SQL via **JDBC — no ORM**.
- PostgreSQL is the runtime target named in the spec. H2 is test-only infrastructure configured under `src/test/resources/application.properties`.
- Framing from the spec: Spring Boot in place of J2EE, REST in place of CORBA/distributed objects.

## Core features (full project scope)

1. Email + password login for players.
2. Filter by coach openings and session type (open play / coaching); **paginated search, 10 per page, via SQL `LIMIT` + `OFFSET`**.
3. Book a slot for open play.
4. View upcoming confirmed bookings and history.
5. Cancel own bookings.
6. Coach / court manager login.
7. Court managers set or remove availability.
8. Coaches view appointments booked with them (including who booked).
9. Automated email/SMS confirming a reservation and its time.
10. Logging/metrics showing booking activity and overall active history.
11. AI: conversational booking assistant (courts for play or coaching, available times) and Q&A over a small internal knowledge base (RAG).

Milestone 1 itself is only the design + a read-only skeleton (`GET /`, `GET /slots`). Features 1, 3–10 and pagination/filtering are not built yet.

## Architecture decisions

| Decision | Choice | Why |
|---|---|---|
| Data access | Raw SQL through `JdbcTemplate` | Spec forbids an ORM |
| Layering | `@RestController` → `@Service` → `@Repository` → DTO | Front-controller pattern via Spring's `DispatcherServlet`; keeps HTTP, rules and SQL separate |
| Double-booking prevention | Pessimistic slot lock plus a unique active-slot database key | The service locks the slot inside the booking transaction; `active_slot_id` remains a database backstop and permits cancelled history/rebooking. |
| Pagination | SQL `LIMIT`/`OFFSET`, page size 10 | Spec requirement |
| Provider modelling | A provider is a user with at most one provider row (`providers.user_id`) | Spec: "each user is at most one provider" |
| Weak entities | None | Every entity has its own ID, so all are strong even when existence depends on another entity |

## Open items / discrepancies to resolve

1. **PostgreSQL vs H2.** **Resolved 2026-10-07:** PostgreSQL is the runtime/project target; H2 is test-only infrastructure.
2. **Spec typo in constraints.** The PDF's Justification says `CHECK start_time > end_time`; the relational schema table and `schema.sql` correctly use `end_time > start_time`. Treat the latter as correct.
3. **Spec typo in the double-booking paragraph.** "enforced now through java, but through the database" almost certainly means *not* through Java, but through the database. The implementation follows that reading.
4. **Role naming.** The roles table says "Admin" for coach/court manager, but the schema stores `PROVIDER`. Keep `PROVIDER` in the DB.
5. **Diagrams not captured.** The block diagram (page 2) and ER diagram (page 3) are images in the PDF; their content was not extracted here. Check them against `schema-notes.md`.
6. **Session type filter.** The spec filters by "open play / coaching" but the schema has no explicit session-type column; it is implied by `providers.type` (`COURT`/`COACH`) and `services.name`. **Resolved 2026-09-29:** filter on `providers.type` — `OPEN_PLAY` = `COURT`, `COACHING` = `COACH`; no schema change.

## Resolved decisions — 2026-10-07

1. **Milestone 1 relational schema contract:** Treat the relational-schema table and the implemented `schema.sql` as authoritative. The PDF's `CHECK start_time > end_time` is a typo; the valid rule is `end_time > start_time`. Keep `PROVIDER` as the stored role name even though the narrative calls providers "Admin".
2. **Database target:** Use PostgreSQL for the project target and eventual deployment. H2 remains the current local skeleton database only until the PostgreSQL driver, configuration, and test profile are added.
3. **Appointment terminology:** Use `BOOKED` for an active appointment and `CANCELLED` for a cancelled appointment. Do not use `CONFIRMED` in the M2 schema or API.
4. **Concurrency mechanism:** Use PostgreSQL pessimistic row locking with `SELECT ... FOR UPDATE` inside the booking transaction. Keep the database uniqueness backstop as an additional safety net.

## Resolved M2 decisions — 2026-10-07

1. **Isolation level: `READ COMMITTED`.** This is PostgreSQL's default and is
   sufficient when booking first locks the slot row, then validates its open
   state, inserts the appointment, and updates the slot before committing. A
   competing booking waits for the row lock, then observes the winner's
   committed state and returns `409`. `SERIALIZABLE` would add unnecessary
   serialization failures and retry complexity for this single-row reservation
   flow.
2. **Cancellation and rebooking: preserve history and allow rebooking.** Mark
   the appointment `CANCELLED`, clear its `active_slot_id`, return the slot to
   `OPEN`, and enforce one active booking with `UNIQUE (active_slot_id)`.
   *(Updated 2026-10-08: the PostgreSQL-only partial index was replaced by this
   portable key so runtime and tests share one `schema.sql`; a `CHECK` ties
   `active_slot_id = slot_id` to `BOOKED` and `NULL` to `CANCELLED`.)* This
   preserves customer history while preventing two active bookings.
3. **Completed appointments: derive `COMPLETED`.** Keep the stored status as
   `BOOKED` or `CANCELLED`; present a booked appointment whose start time is in
   the past as `COMPLETED` in history queries. This avoids a scheduler and
   prevents status drift.

## Resolved M2 decisions — 2026-10-08

1. **No booking retry.** With `READ COMMITTED` plus `SELECT ... FOR UPDATE`,
   a losing request blocks, then reads the winner's committed `BOOKED` state —
   its `409` is final, so a retry could never succeed. PostgreSQL raises no
   serialization failures at this level. A lock timeout or deadlock victim
   (`PessimisticLockingFailureException`) is mapped to a safe `409 "The slot is
   busy right now. Please try again."` so the client can retry by hand.
2. **Browsing lists only future slots.** `GET /slots` and the home count filter
   `start_time > CURRENT_TIMESTAMP`; a past `OPEN` slot can never be booked
   anyway (`409`), so listing it would only produce failures.
3. **Slot removal with history.** A provider's `DELETE /provider/slots/{id}`
   hard-deletes an open slot that no appointment ever referenced. If cancelled
   appointments still reference it, the slot is set to `CANCELLED` instead
   (foreign keys would reject a delete, and the customer's history must
   survive). Either way it disappears from browsing. Re-adding the same start
   time afterwards returns `409` because `UNIQUE (provider_id, start_time)` still
   holds.
4. **Customer-only appointment views.** `GET /appointments` requires a
   `CUSTOMER` session (`403` for providers, who use `GET /provider/appointments`).
5. **Session fixation.** Login invalidates any existing session and issues a
   new one before storing the identity. `GET /auth/session` returns the
   current identity so the UI can restore itself after a reload.
6. **Frontend origin.** The static client runs on its own port (5173), so
   `CorsConfig` allows that explicit origin with credentials (never `*`);
   override with `SHUTTLEFLOW_CORS_ORIGINS`.
7. **Seed data.** Seed slots use `CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL ...`
   so they are always in the future on boot; the expression is portable across
   PostgreSQL and H2.

## M3 decisions — 2026-10-27

1. **Transactional outbox.** `book()` and `cancel()` insert a `notifications`
   row (`PENDING`) in the same transaction as the booking change. A rollback
   leaves no row; a crash right after commit leaves the row for the poller.
2. **Commit-then-notify fast path.** The service publishes an event; an
   `@Async @TransactionalEventListener(AFTER_COMMIT)` sends it. The HTTP call
   never runs inside the transaction (no `FOR UPDATE` lock held during network
   I/O) and never delays the booking response.
3. **Poller backstop.** A `@Scheduled` job (every 30s) resends `PENDING` rows
   older than 60s, so it does not race the fast path. No crash detection is needed.
4. **Coarse-grained gateway + DTO.** One `NotificationGateway.send` call per
   event carries an immutable `NotificationRequest` (`recipient`, `type`,
   `message`, `idempotencyKey`, `appointmentId`). The receiver never sees DB rows.
   The base URL comes from `shuttleflow.notification.base-url`.
5. **Timeouts and bounded retry.** Connect 1s, read 2s. Up to 3 attempts per
   round with 200ms/400ms backoff, only on timeout, refused connection or 5xx.
   A 4xx is never retried.
6. **Dead-letter state.** A 4xx, or 5 failed rounds, marks the row `FAILED`;
   the poller skips it. Failures never throw into the booking path.
7. **Idempotency key.** `BOOKED:<appointmentId>` / `CANCELLED:<appointmentId>`,
   built from the event, not payload details (a cancel-and-rebook has the same
   details but a new appointment id). The receiver stores each key once and
   answers success for repeats; `UNIQUE (idempotency_key)` guards the outbox.
8. **Health.** `GET /health` runs `SELECT 1` through controller → service →
   repository: `200 {"status":"UP","database":"UP"}` or `503` with `DOWN`.
9. **Metrics.** Plain `AtomicLong` counters (bookings created, booking
   conflicts, notifications sent, notification failures) plus the pending
   outbox count at `GET /metrics`. No Actuator/Micrometer: small and explainable.
10. **Logging.** SLF4J at INFO/WARN/ERROR with ids only. Never passwords,
    hashes, session IDs, recipients, message bodies or request bodies.

## M4 decisions — 2026-11-16

1. **Model.** Gemini API free tier with a Google AI Studio key. Chat model
   `gemini-3.5-flash-lite` (the newest free Flash-Lite model; the PDF asks
   for a current model). Embeddings use `gemini-embedding-001` (free tier).
   The model name comes from `GEMINI_MODEL`, so it can change without code.
2. **Library versions.** Spring AI `1.1.8` with Spring Boot `3.3.4` →
   `3.5.16`. Spring AI 2.x needs Boot 4 (Spring Framework 7, Jackson 3),
   which would mean refactoring the M1-M3 code; the 1.1.x line runs on
   Boot 3.5.
3. **Secrets.** The key is read only from `GEMINI_API_KEY`. Only
   `spring.ai.google.genai.api-key` is set: no `project-id` or `location`,
   which switch Spring AI to Vertex AI and reject the free key. Tests use a
   dummy key and a mocked model, so CI never calls Gemini.
4. **Package.** AI code lives in `com.shuttleflow.ai` and is reached through
   one `AiController`. Tools call the existing services, never repositories
   or SQL, so every write keeps the `FOR UPDATE` lock, the
   `UNIQUE (active_slot_id)` backstop and the `SessionAuth` RBAC guards.
5. **Per-request tools carry the session.** The chat endpoint builds a
   `BookingTools` object holding the caller's `HttpSession`. The session is
   never a tool argument, so the model cannot act as another user.
6. **Confirm-before-write in code.** Writes are split into `proposeX` and
   `confirmX` tools. `propose` stores a pending action tagged with the chat
   turn number; `confirm` runs only for a pending action from the
   immediately previous turn, so the user's latest message is the reply to
   that proposal; older proposals expire.
7. **Reminder agent (autonomous task).** A `@Scheduled` job finds `BOOKED`
   appointments starting within 24h, has the LLM write a reminder and queues
   it through `NotificationService` as `APPOINTMENT_REMINDER` with key
   `REMINDER:<appointmentId>`. The M3 outbox sends it with the same retry and
   idempotency rules.
8. **RAG.** A hand-written policy file is embedded into the in-memory
   `SimpleVectorStore` at startup. No extra container.
9. **Bonus: self-check.** Before a reminder is queued, code checks that the
   text names the right court/coach and start time. On a mismatch, an LLM
   error or a 429, the agent uses the template message instead.

## Post-M4 decisions — 2026-11-17: Next.js frontend and JWT login

Work happens on `feature/nextjs-jwt`; `main` stays the submitted Milestone 4.

1. **JWT in an HttpOnly cookie.** `POST /auth/login` and `/auth/provider/login`
   set a signed JWT (HS256) in a `Secure`-configurable, `HttpOnly`,
   `SameSite=Lax` cookie. Page JavaScript can never read it, so an injected
   script cannot steal it. `POST /auth/logout` clears the cookie. The token
   carries the user id, email, name, role and provider id, and expires after
   a few hours; being stateless, it cannot be revoked early, so the expiry is
   kept short.
2. **No HTTP session.** A request filter verifies the cookie and hands the
   identity to controllers; services receive the identity instead of the
   `HttpSession`. `SessionAuth` keeps its `401`/`403` guards.
3. **Agent state in the database.** The chat agent's turn number, pending
   propose/confirm action and chat-memory id move from the session to an
   `ai_conversations` table keyed by user id. Confirm-before-write keeps the
   same rule (only a proposal from the immediately previous turn), and
   claiming a pending action is one conditional `UPDATE`, so it can be used
   once. Login starts a fresh conversation.
4. **Next.js replaces `frontend/`.** The Next.js app calls the API through its
   own `/api/*` rewrite to the Spring Boot server, so the browser sees one
   origin and the auth cookie is first-party.

## Deployment decisions — 2026-11-17

1. **Split hosting.** Vercel cannot run Java, so the Next.js frontend is on Vercel and the Spring
   Boot API runs from the existing `Dockerfile` on a Render free web service (`render.yaml`).
   PostgreSQL is a Neon free database. The frontend's `/api` rewrite points at the Render URL, so
   the browser sees one origin and the HttpOnly JWT cookie stays first-party.
2. **Free tier accepted.** The API sleeps after 15 minutes idle and needs about a minute to wake;
   the 15-minute reminder timer only runs while it is awake, and the manual trigger still works.
3. **Keep hosted data.** The hosted API sets `SQL_INIT_MODE=never` and `DB_INIT_IF_EMPTY=true`:
   `DatabaseInitializer` loads `schema.sql` and `seed.sql` only into an empty database. Locally the
   database still resets on every start.
4. **Secrets live in the hosts.** Neon credentials and the Gemini key are entered in Render;
   Render generates `JWT_SECRET`. Nothing secret is committed.

## Honors caching decisions — 2026-11-22

1. **Spring Cache on `GET /slots` only.** `@Cacheable("openSlots")` on `SlotService.getAvailableSlots`
   (key = all filters + page); `@CacheEvict(allEntries = true)` on `AppointmentService.book`/`cancel`
   and `ProviderService.create`/`remove`. The AI agent books through `AppointmentService`, so it evicts too.
2. **Redis through `spring-boot-starter-data-redis` as a cache client only.** Redis repositories are
   disabled; no ORM or Spring Data repository is used. Values use the default JDK serializer, so
   `SlotDto` is `Serializable` and stays immutable.
3. **Evict after commit.** The Redis cache manager is `transactionAware()`, so eviction runs after the
   booking commits; evicting before commit would let a concurrent browse re-cache the slot as open.
   A browse that read the database just before the commit can still store its result after the
   eviction; the TTL bounds that, and booking never reads the cache, so it cannot cause a double-booking.
4. **60-second TTL.** Bounds staleness from anything that changes slots outside the service layer,
   including slots whose start time passes and the local schema reset on restart.
5. **Redis failure is not an outage.** A `CacheErrorHandler` logs and falls through to PostgreSQL,
   which stays the only source of truth for double-booking.
6. **Off by default.** `CACHE_TYPE` defaults to `none`; docker-compose and Render set `redis`. Tests run
   uncached (they change slots with raw SQL), except `SlotCacheTest`, which uses the in-memory cache.

## TypeScript migration decisions — 2026-12-31

After the course, the Spring Boot service was ported to TypeScript. Endpoints, JSON shapes, status
codes, error messages and the schema are unchanged; these decisions replace the hosting, caching
and "no ORM" decisions above.

1. **Backend inside the Next.js app.** Route Handlers under `frontend/app/api` are the controllers;
   `frontend/server` holds services and repositories. One codebase and one deploy on Vercel: the
   `/api` rewrite, CORS configuration, Dockerfile and the Render service are gone.
2. **Drizzle replaces `JdbcTemplate`; the "no ORM" course rule is retired.** Drizzle is a typed
   query builder: queries still read like SQL, and only repositories build them. The layering
   rule (controller → service → repository) stays.
3. **PostgreSQL stays, schema unchanged.** `server/db/schema.ts` uses the constraint names of the
   original `schema.sql`; a `pg_dump` diff showed the two produce the same tables. The baseline
   migration is the original DDL with `IF NOT EXISTS`, so it also runs on the existing hosted
   database. PostgreSQL-only improvements (partial unique index instead of `active_slot_id`,
   an exclusion constraint against overlapping slots, `TIMESTAMPTZ`) are deferred to later migrations.
4. **`node-postgres`, not Neon's HTTP driver.** Booking needs an interactive transaction to hold
   `SELECT ... FOR UPDATE`.
5. **Double-booking is still prevented by the database.** `UNIQUE (active_slot_id)` plus the row
   lock; the service translates SQLSTATE `23505` to "Court is already booked."
6. **Versioned migrations instead of drop-and-recreate.** Data survives restarts; `db:seed` loads
   demo data only into an empty database; `db:reset` is local only.
7. **H2 is gone; tests run on real PostgreSQL.** One engine in tests and production, so
   PostgreSQL-only SQL is allowed from now on.
8. **Redis cache dropped.** `GET /api/slots` reads PostgreSQL directly. Re-add a cache only if
   the query measures slow.
9. **Timers became cron routes.** The outbox poller and the reminder agent are
   `/api/cron/*` routes protected by `CRON_SECRET`. The immediate send uses Next.js `after()`.
10. **State that was in JVM memory moved to PostgreSQL where correctness needs it.** Chat memory is
    the new `ai_messages` table; the one-message-at-a-time chat lock is a `busy_until` column on `ai_conversations`
    (migration 0001), claimed with one `UPDATE` and expiring by itself. An advisory lock was tried
    first and rejected: it held a pooled connection during the model call and could exhaust the pool.
    Metrics counters moved to the `metrics_counters` table (migration 0003), incremented with one
    atomic upsert. The mock receiver's seen keys and the policy embeddings stay in memory per
    instance (marked `shortcut:` in the code).
11. **Wall-clock times stay strings.** `TIMESTAMP` values are never turned into `Date` objects, and
    "now" is read from the database clock, so server and database cannot disagree about the time.
12. **Vercel AI SDK replaces Spring AI**, still calling Gemini directly with `GEMINI_API_KEY`.
13. **JSON bodies only.** `readBody` answers `415` unless the request is `application/json`, so a
    cross-site form cannot post to login (login CSRF).
14. **Notification target on Vercel.** Production posts to the production domain, not the
    per-deployment URL (which Deployment Protection can block). `401`/`403`/`429` and redirects are
    retryable, so an access problem never dead-letters a notification or counts as sent.
15. **Login tokens are compatible.** Same HS256 claims and secret handling, so a token issued by
    the Spring Boot version verifies in the TypeScript version when `JWT_SECRET` is the same.
16. **`BOOKED` requires `active_slot_id` (migration 0002).** The original CHECK compared
    `active_slot_id = slot_id`; with a NULL that is "unknown", which a CHECK accepts, so a `BOOKED`
    row with NULL bypassed the UNIQUE backstop. The CHECK now adds `IS NOT NULL`. The application
    never wrote such a row; the migration fails if one exists, which is the right moment to find out.
17. **No overlapping slots per provider (migration 0004).** `availability_slots_no_overlap` is an
    `EXCLUDE` constraint on `(provider_id, tsrange(start_time, end_time))`, ignoring `CANCELLED`
    slots; back-to-back slots are allowed. Like the booking guard it is enforced by the database,
    not by a check-then-insert. The service translates SQLSTATE `23P01` to `409`. It needs the
    `btree_gist` extension. Drizzle cannot express `EXCLUDE`, so the migration is hand-written.
18. **Built for a daily cron.** Vercel's Hobby plan allows a cron job once a day (hourly or faster
    needs Pro). So the outbox poller also runs after every booking or cancellation send, and the
    reminder agent looks 26 hours ahead instead of 24, because a daily run can fire up to an hour late.

## Partner gyms — 2027-01-01

19. **A gym is a new table; a court stays a provider.** `gyms` holds the venue and its information;
    each reservable court is a `providers` row with `gym_id`. Slots and appointments are untouched,
    so the booking guards (`UNIQUE (active_slot_id)`, `FOR UPDATE`, the overlap `EXCLUDE`) still
    apply per court without change. The alternative, courts as a column on slots, would have
    rewritten the booking path.
20. **One manager account owns many courts (migration 0005 drops `providers_one_user`).** Ownership
    checks compare `providers.user_id` with the caller instead of the single `providerId` in the
    login token. The token still carries one `providerId` (the lowest) so older clients keep working;
    nothing authorises with it.
21. **Open play, classes and lessons are information, not bookings.** Open play is paid at the front
    desk, and classes and lessons are arranged with the gym, so they are text on the gym page
    (`gyms` columns, `gym_classes`, `gym_coaches`) with the gym's contact details. Only court
    reservations are transactional.
22. **Gym policies are shown, not enforced.** Booking deadlines, cancellation notice and extra-player
    fees differ per gym and are stored as text. ShuttleFlow still lets a customer cancel any time
    before the start. Enforcing them needs structured policy columns; not built.
23. **Tests have their own fixture.** `tests/fixture.sql` (one test gym, fixed ids) is loaded through
    `SEED_FILE`, so the demo seed can change without breaking assertions. One test still loads the
    real `drizzle/seed.sql` to prove it runs.
24. **Demo data names real gyms.** The four gyms are real businesses that have not partnered with
    ShuttleFlow. Every gym page and the seed file say the data is a demo and not affiliated. Coach
    names are invented because the gyms publish none.
25. **shadcn/ui for the interface.** A hand-written stylesheet drifted: the landing page gained
    tints and a gradient the other pages did not have. shadcn/ui copies component source into the
    repo and drives every colour from one set of theme variables, so pages cannot diverge by
    accident. Cost: Tailwind CSS, Radix UI and a few helpers as dependencies. Pages stay plain
    JavaScript (`"tsx": false`).

## Two assistants — 2027-01-01

26. **A public help assistant and a signed-in booking assistant.** The help chat on every page
    answers general questions from the policy file (RAG) for anyone. The booking assistant stays on
    `/assistant` behind sign-in because it acts on one user's bookings. They share the Gemini model
    but nothing else: the help agent has no tools and is given no identity, so a prompt injection
    there can reach only public text.
27. **The help chat's memory lives in the browser.** A signed-out visitor has no user row to hang a
    conversation on. The browser sends back the last six lines; the server treats them as untrusted
    text (role filter, length caps). Cost: the conversation is gone after a reload.
28. **A daily demo limit counted in PostgreSQL, keyed by network address.** The public endpoint
    spends a free model quota that the booking assistant also needs. A cookie counter was rejected:
    clearing cookies resets it. A per-account counter was rejected: the demo accounts are shared and
    published on the landing page, and signing in as another one would reset it. The count is per
    address (a keyed hash, never the raw address) for signed-in and signed-out callers alike, plus
    one total for all visitors, which bounds someone who changes address. Past the cap the reply is
    a fixed notice, not an error. Known limits: visitors behind one shared address share a cap, and
    the address comes from `X-Forwarded-For`, which is trustworthy on Vercel but not on every host.
