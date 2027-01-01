# Schema notes — Milestone 1

> **2026-12-31:** the backend is now TypeScript with Drizzle. The schema below is unchanged and is defined in `frontend/server/db/schema.ts` (migrations in `frontend/drizzle/`). H2 is no longer used, so the portability notes are history. One addition: `ai_messages` holds the assistant's chat memory.

Source: relational schema and justification pages of `docs/CMPE 172 Milestone 1.pdf`, compared with `src/main/resources/schema.sql`.

## Contract decision — 2026-10-07

The relational-schema table and `schema.sql` are the authoritative Milestone 1
contract. The PDF's reversed time check is treated as a typo: a slot must have
`end_time > start_time`. Double-booking protection is a database concern,
implemented by a database uniqueness guard; application code should translate
the resulting conflict rather than replace the constraint with a check-then-
insert race.

For Milestone 2, one `schema.sql` serves both PostgreSQL (runtime) and H2
(tests). The double-booking guard is `UNIQUE (active_slot_id)` on
`appointments`: `active_slot_id` equals `slot_id` while an appointment is
`BOOKED` and is `NULL` once `CANCELLED` (enforced by the
`appointments_active_slot_matches` CHECK). UNIQUE treats NULLs as distinct, so
cancelled history is kept and the released slot can be booked again.

## Tables

| Table | Columns | Keys & constraints |
|---|---|---|
| `users` | `user_id`, `email`, `password_hash`, `full_name`, `role`, `created_at` | PK `user_id`; `email` UNIQUE; `role` IN (`CUSTOMER`, `PROVIDER`) |
| `providers` | `provider_id`, `user_id`, `name`, `type`, `location` | PK `provider_id`; FK `user_id` → `users`; `type` IN (`COURT`, `COACH`) |
| `services` | `service_id`, `provider_id`, `name`, `duration_min`, `price` | PK `service_id`; FK `provider_id` → `providers`; `duration_min > 0` |
| `availability_slots` | `slot_id`, `provider_id`, `service_id`, `start_time`, `end_time`, `status` | PK `slot_id`; FKs → `providers`, `services`; `end_time > start_time` |
| `appointments` | `appointment_id`, `user_id`, `slot_id`, `active_slot_id`, `status`, `booked_at` | PK `appointment_id`; FKs → `availability_slots`, `users`; one unique active-slot key |

Note: the PDF lists the slots table as `Available_Slots`; the actual table name is `availability_slots` (matches the Main Entities list).

## Relationships

| Relationship | FK | Cardinality | Meaning |
|---|---|---|---|
| Provider → Service | `services.provider_id` | 1:N | A coach can offer many sessions |
| Provider → Slot | `availability_slots.provider_id` | 1:N | A coach can have many time blocks |
| Service → Slot | `availability_slots.service_id` | 1:N | A session type can be offered in many slots |
| User → Appointment | `appointments.user_id` | 1:N | A player can book many slots |
| Slot → Appointment | `appointments.slot_id` | 1:0..1 | A slot is booked at most once |
| User → Provider | `providers.user_id` | 1:0..1 | Each user is at most one provider |

## Double-booking guard

The `UNIQUE (active_slot_id)` constraint on `appointments` is enforced by the
database, not application code, so two simultaneous "Book" presses cannot
both succeed. The service also locks the slot row with `SELECT ... FOR UPDATE`;
the losing request returns **"Court is already booked."**

## Justification points (from the PDF)

- **Cardinality:** as in the relationships table.
- **Weak entities:** none. Each entity has its own ID; some depend on other entities existing but are still strong.
- **Constraints:** `end_time > start_time` on slots (the PDF writes it backwards — typo); `NOT NULL` on FKs.

## Implementation vs spec

`schema.sql` matches the spec and adds a few things the PDF does not list:

| Addition in `schema.sql` | Where |
|---|---|
| `services.max_players INT NOT NULL DEFAULT 1` | `services` |
| `providers.location`, `services.price` defaults | `providers`, `services` |
| `UNIQUE (provider_id, start_time)` — a provider cannot list two slots at the same start | `availability_slots` |
| `status` CHECK: slots `OPEN`/`BOOKED`/`CANCELLED`; appointments `BOOKED`/`CANCELLED` (default `OPEN` / `BOOKED`) | `availability_slots`, `appointments` |
| `active_slot_id` + `UNIQUE (active_slot_id)` + CHECK tying it to `BOOKED` — one active booking per slot | `appointments` |
| `DROP TABLE IF EXISTS ... CASCADE` in FK-safe order at top of file (reset on every boot) | file header |

Consequences to keep in mind:

- Slot status and appointment existence can disagree (a `BOOKED` slot with no appointment). Booking must set both in one transaction.
- Cancelling an appointment preserves the row as history (`status = 'CANCELLED'`), clears `active_slot_id`, and releases the slot; the unique active-slot index permits one new `BOOKED` appointment.
- `password_hash` values in `seed.sql` are BCrypt hashes. The local-only test
  accounts and passwords are documented in the README; real credentials must
  be provided through environment variables and must never be committed.

## Seed data

**Since 2027-01-01** `drizzle/seed.sql` holds the partner-gym demo data (4 gyms, 4 managers, 2 customers, 17 courts, 14 days of slots, 1 booked appointment); see "Partner gyms" below. The original data described in the rest of this paragraph is now the test fixture, `tests/fixture.sql`, plus one test gym.

4 users (2 providers, 2 customers), 2 providers (Court 3, Coach Kim), 3 services (singles rental, doubles rental, private coaching), 7 open slots dated 1–5 days after the boot day (`CAST(CURRENT_DATE AS TIMESTAMP) + INTERVAL ...`), so demo data never goes stale.

## Not modelled yet

`games`, `scores`, `shots` (head-to-head tracking) are intentionally out of the M1 schema. No table for metrics/logs (counters live in memory), or the RAG knowledge base yet.

## Notifications outbox (M3, 2026-10-27)

`notifications` is a sixth table added for Milestone 3; the five spec tables are unchanged.
One row per notification owed, inserted in the same transaction as the booking or cancel.

- `idempotency_key` `UNIQUE`: `BOOKED:<appointmentId>` / `CANCELLED:<appointmentId>` / `REMINDER:<appointmentId>` (M4).
- `type` `CHECK IN ('BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'APPOINTMENT_REMINDER')`; the reminder type was added in M4 for the reminder agent.
- `status` `CHECK IN ('PENDING', 'SENT', 'FAILED')`; `FAILED` is the dead-letter state.
- `attempts` counts poller rounds; `last_attempt_at` records the latest one.
- FK `appointment_id` → `appointments`.

## Assistant conversations (post-M4, 2026-11-17)

`ai_conversations` holds the chat agent's state per user, so login can be stateless (JWT).

- PK `user_id` (FK → `users`): one conversation per user; login resets it.
- `conversation_id`: random UUID keying the chat memory (never a session or user id).
- `turn`: incremented once per chat message; the `UPDATE` row lock makes it atomic.
- `pending_kind` `CHECK IN ('BOOK', 'CANCEL')`, `pending_target_id`, `pending_turn`: the proposed write
  waiting for the user's yes. A `CHECK` keeps all three set or all `NULL`. Confirming claims it with one
  conditional `UPDATE`, so it can be used once.

## Partner gyms (migration 0005, 2027-01-01)

Four tables added; the five spec tables keep their names and constraints.

- `gyms`: `gym_id`, `name` (unique), `area`, `address`, `city`, `zip`, `phone`, `email`, `website`,
  `total_courts` (nullable, `CHECK > 0`), `courts_approximate`, `open_play_info`,
  `reservation_policy`, `lesson_info`, `manager_user_id` → `users`. The three text columns are
  shown to users; no code reads rules from them.
- `gym_hours`, `gym_classes`, `gym_coaches`: display rows per gym, ordered by `sort_order`, deleted
  with the gym (`ON DELETE CASCADE`). `gym_coaches.is_demo` marks invented coaches.
- `providers.gym_id` → `gyms` (nullable). A court is a provider of type `COURT` inside a gym.
- `providers_one_user` (unique index on `providers.user_id`) is dropped and replaced by a plain
  index: one manager account owns every court of its gym.

## Diagrams

The ER diagram (PDF page 3) is an image and was not transcribed. Verify it agrees with the tables above.
