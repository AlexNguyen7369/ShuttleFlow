import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, foreignKey, index, integer, numeric, pgTable, text, timestamp, unique, varchar,
} from "drizzle-orm/pg-core";

// Constraint names match the ones PostgreSQL gave the original schema.sql, so this file describes
// the existing database exactly and drizzle-kit sees no difference to migrate.

const id = (name: string) => bigint(name, { mode: "number" }).primaryKey().generatedByDefaultAsIdentity();
const ref = (name: string) => bigint(name, { mode: "number" }).notNull();
// Wall-clock times without a zone, kept as "YYYY-MM-DD HH:MM:SS" strings: no Date, so no silent zone shift.
const time = (name: string) => timestamp(name, { mode: "string" });

export const users = pgTable("users", {
  userId: id("user_id"),
  email: varchar("email", { length: 255 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  fullName: varchar("full_name", { length: 255 }).notNull(),
  role: varchar("role", { length: 20 }).notNull(),
  createdAt: time("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  unique("users_email_key").on(t.email),
  check("users_role_check", sql`${t.role} IN ('CUSTOMER', 'PROVIDER')`),
]);

// A partner gym. Courts (providers) belong to a gym; one manager account controls all of them.
// The text columns are information shown on the gym page, not rules the code enforces.
export const gyms = pgTable("gyms", {
  gymId: id("gym_id"),
  name: varchar("name", { length: 255 }).notNull(),
  area: varchar("area", { length: 100 }).notNull(),
  address: varchar("address", { length: 255 }).notNull(),
  city: varchar("city", { length: 100 }).notNull(),
  zip: varchar("zip", { length: 10 }).notNull(),
  phone: varchar("phone", { length: 30 }).notNull(),
  email: varchar("email", { length: 255 }),
  website: varchar("website", { length: 255 }),
  totalCourts: integer("total_courts"),
  courtsApproximate: boolean("courts_approximate").notNull().default(false),
  openPlayInfo: text("open_play_info").notNull(),
  reservationPolicy: text("reservation_policy").notNull(),
  lessonInfo: text("lesson_info").notNull(),
  managerUserId: bigint("manager_user_id", { mode: "number" }).references(() => users.userId),
}, (t) => [
  unique("gyms_name_key").on(t.name),
  check("gyms_total_courts_check", sql`${t.totalCourts} IS NULL OR ${t.totalCourts} > 0`),
]);

const gymRef = () => bigint("gym_id", { mode: "number" }).notNull().references(() => gyms.gymId, { onDelete: "cascade" });
const sortOrder = () => integer("sort_order").notNull().default(0);

export const gymHours = pgTable("gym_hours", {
  gymHoursId: id("gym_hours_id"),
  gymId: gymRef(),
  days: varchar("days", { length: 50 }).notNull(),
  hours: varchar("hours", { length: 100 }).notNull(),
  sortOrder: sortOrder(),
}, (t) => [index("gym_hours_gym_idx").on(t.gymId)]);

export const gymClasses = pgTable("gym_classes", {
  gymClassId: id("gym_class_id"),
  gymId: gymRef(),
  level: varchar("level", { length: 100 }).notNull(),
  ages: varchar("ages", { length: 100 }),
  schedule: text("schedule"),
  price: varchar("price", { length: 255 }),
  description: text("description"),
  sortOrder: sortOrder(),
}, (t) => [index("gym_classes_gym_idx").on(t.gymId)]);

// Coaches are listed for information only; lessons are arranged with the gym, not booked here.
export const gymCoaches = pgTable("gym_coaches", {
  gymCoachId: id("gym_coach_id"),
  gymId: gymRef(),
  name: varchar("name", { length: 255 }).notNull(),
  focus: varchar("focus", { length: 255 }),
  /** True for invented demo coaches (the gyms publish no coach names). */
  isDemo: boolean("is_demo").notNull().default(true),
  sortOrder: sortOrder(),
}, (t) => [index("gym_coaches_gym_idx").on(t.gymId)]);

export const providers = pgTable("providers", {
  providerId: id("provider_id"),
  userId: ref("user_id"),
  name: varchar("name", { length: 255 }).notNull(),
  type: varchar("type", { length: 20 }).notNull(),
  location: varchar("location", { length: 255 }),
  gymId: bigint("gym_id", { mode: "number" }).references(() => gyms.gymId),
}, (t) => [
  foreignKey({ name: "providers_user_id_fkey", columns: [t.userId], foreignColumns: [users.userId] }),
  // Not unique: a gym manager's account owns every court of the gym.
  index("providers_user_idx").on(t.userId),
  index("providers_gym_idx").on(t.gymId),
  check("providers_type_check", sql`${t.type} IN ('COURT', 'COACH')`),
]);

export const services = pgTable("services", {
  serviceId: id("service_id"),
  providerId: ref("provider_id"),
  name: varchar("name", { length: 255 }).notNull(),
  durationMin: integer("duration_min").notNull(),
  maxPlayers: integer("max_players").notNull().default(1),
  price: numeric("price", { precision: 8, scale: 2 }).notNull().default("0"),
}, (t) => [
  foreignKey({ name: "services_provider_id_fkey", columns: [t.providerId], foreignColumns: [providers.providerId] }),
  check("services_duration_min_check", sql`${t.durationMin} > 0`),
]);

// A court/coach cannot be listed twice for the same start time.
export const availabilitySlots = pgTable("availability_slots", {
  slotId: id("slot_id"),
  providerId: ref("provider_id"),
  serviceId: ref("service_id"),
  startTime: time("start_time").notNull(),
  endTime: time("end_time").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("OPEN"),
}, (t) => [
  foreignKey({
    name: "availability_slots_provider_id_fkey", columns: [t.providerId], foreignColumns: [providers.providerId],
  }),
  foreignKey({
    name: "availability_slots_service_id_fkey", columns: [t.serviceId], foreignColumns: [services.serviceId],
  }),
  unique("availability_slots_provider_id_start_time_key").on(t.providerId, t.startTime),
  // Also in the database but not expressible here: EXCLUDE constraint availability_slots_no_overlap
  // (migration 0004), which rejects overlapping slots for one provider.
  check("availability_slots_status_check", sql`${t.status} IN ('OPEN', 'BOOKED', 'CANCELLED')`),
  check("availability_slots_check", sql`${t.endTime} > ${t.startTime}`),
]);

// Appointment rows preserve cancellation history. active_slot_id mirrors slot_id while the
// appointment is BOOKED and is NULL once CANCELLED, so the UNIQUE key allows exactly one active
// booking per slot (UNIQUE treats NULLs as distinct) while still permitting a rebooking.
export const appointments = pgTable("appointments", {
  appointmentId: id("appointment_id"),
  slotId: ref("slot_id"),
  userId: ref("user_id"),
  status: varchar("status", { length: 20 }).notNull().default("BOOKED"),
  activeSlotId: bigint("active_slot_id", { mode: "number" }),
  bookedAt: time("booked_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (t) => [
  foreignKey({
    name: "appointments_slot_id_fkey", columns: [t.slotId], foreignColumns: [availabilitySlots.slotId],
  }),
  foreignKey({ name: "appointments_user_id_fkey", columns: [t.userId], foreignColumns: [users.userId] }),
  unique("appointments_one_active_booking").on(t.activeSlotId),
  check("appointments_status_check", sql`${t.status} IN ('BOOKED', 'CANCELLED')`),
  // IS NOT NULL is spelled out: a NULL comparison is "unknown", and a CHECK accepts unknown, which
  // would let a BOOKED row with no active_slot_id slip past the UNIQUE key.
  check("appointments_active_slot_matches", sql`(${t.status} = 'BOOKED' AND ${t.activeSlotId} IS NOT NULL AND ${t.activeSlotId} = ${t.slotId})
        OR (${t.status} = 'CANCELLED' AND ${t.activeSlotId} IS NULL)`),
]);

// Transactional outbox: one row per notification owed, written in the same transaction as the
// booking/cancel. The poller resends PENDING rows; FAILED is the dead-letter state.
// idempotency_key is BOOKED:<id> / CANCELLED:<id> / REMINDER:<id>.
export const notifications = pgTable("notifications", {
  notificationId: id("notification_id"),
  appointmentId: ref("appointment_id"),
  idempotencyKey: varchar("idempotency_key", { length: 64 }).notNull(),
  type: varchar("type", { length: 30 }).notNull(),
  recipient: varchar("recipient", { length: 255 }).notNull(),
  message: varchar("message", { length: 500 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("PENDING"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: time("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastAttemptAt: time("last_attempt_at"),
}, (t) => [
  foreignKey({
    name: "notifications_appointment_id_fkey", columns: [t.appointmentId],
    foreignColumns: [appointments.appointmentId],
  }),
  unique("notifications_idempotency_key_key").on(t.idempotencyKey),
  check("notifications_type_check",
    sql`${t.type} IN ('BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'APPOINTMENT_REMINDER')`),
  check("notifications_status_check", sql`${t.status} IN ('PENDING', 'SENT', 'FAILED')`),
  check("notifications_attempts_check", sql`${t.attempts} >= 0`),
]);

// Chat agent state per user. The pending columns are all set (a proposed write waiting for the
// user's yes) or all NULL.
export const aiConversations = pgTable("ai_conversations", {
  userId: bigint("user_id", { mode: "number" }).primaryKey(),
  conversationId: varchar("conversation_id", { length: 36 }).notNull(),
  turn: integer("turn").notNull().default(0),
  pendingKind: varchar("pending_kind", { length: 10 }),
  pendingTargetId: bigint("pending_target_id", { mode: "number" }),
  pendingTurn: integer("pending_turn"),
  // Set while a chat message is being answered; a crashed request frees itself when it passes.
  busyUntil: time("busy_until"),
}, (t) => [
  foreignKey({ name: "ai_conversations_user_id_fkey", columns: [t.userId], foreignColumns: [users.userId] }),
  check("ai_conversations_turn_check", sql`${t.turn} >= 0`),
  check("ai_conversations_pending_kind_check", sql`${t.pendingKind} IN ('BOOK', 'CANCEL')`),
  check("ai_conversations_pending_complete", sql`
        (${t.pendingKind} IS NULL AND ${t.pendingTargetId} IS NULL AND ${t.pendingTurn} IS NULL)
        OR (${t.pendingKind} IS NOT NULL AND ${t.pendingTargetId} IS NOT NULL AND ${t.pendingTurn} IS NOT NULL)`),
]);

// Chat memory: the text of each user and assistant message, so a conversation survives across
// serverless instances. Cleared when the user's conversation is reset (login).
export const aiMessages = pgTable("ai_messages", {
  messageId: id("message_id"),
  userId: ref("user_id"),
  conversationId: varchar("conversation_id", { length: 36 }).notNull(),
  role: varchar("role", { length: 10 }).notNull(),
  content: text("content").notNull(),
}, (t) => [
  foreignKey({ name: "ai_messages_user_id_fkey", columns: [t.userId], foreignColumns: [users.userId] }),
  check("ai_messages_role_check", sql`${t.role} IN ('user', 'assistant')`),
]);

// Running totals shown by GET /api/metrics. In the database so every server instance adds to the same numbers.
export const metricsCounters = pgTable("metrics_counters", {
  name: varchar("name", { length: 50 }).primaryKey(),
  value: bigint("value", { mode: "number" }).notNull().default(0),
});
