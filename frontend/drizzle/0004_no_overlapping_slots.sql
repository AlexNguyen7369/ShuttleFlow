-- One provider (a court or a coach) cannot offer two slots for the same time. An exclusion
-- constraint checks this in the database, so two simultaneous requests cannot both get through.
-- Ranges are start-inclusive, end-exclusive: back-to-back slots do not overlap. Removed slots kept
-- as CANCELLED history are ignored. Written by hand: Drizzle's schema cannot express EXCLUDE.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "availability_slots" ADD CONSTRAINT "availability_slots_no_overlap"
  EXCLUDE USING gist ("provider_id" WITH =, tsrange("start_time", "end_time") WITH &&)
  WHERE ("status" <> 'CANCELLED');
