import { requireCron } from "@/server/cron";
import { route } from "@/server/http";
import { sendDue } from "@/server/service/notifications";

/** Outbox poller: resends PENDING notifications the after-response send did not finish. */
export const GET = route(async ({ request }) => {
  requireCron(request);
  return { dispatched: await sendDue() };
});
