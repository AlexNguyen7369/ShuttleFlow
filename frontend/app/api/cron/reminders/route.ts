import { run } from "@/server/ai/reminder-agent";
import { requireCron } from "@/server/cron";
import { route } from "@/server/http";

export const maxDuration = 60;

/** Scheduled reminder run (replaces the Spring @Scheduled timer). */
export const GET = route(async ({ request }) => {
  requireCron(request);
  return run();
});
