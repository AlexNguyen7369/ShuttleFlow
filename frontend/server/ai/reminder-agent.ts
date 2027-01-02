import { generateText } from "ai";
import { requireProvider, type Caller } from "../auth/session";
import { db, isUniqueViolation } from "../db/client";
import { findDueForReminder, type DueReminder } from "../repository/appointments";
import { withinDemoLimit } from "../service/ai-usage";
import { count } from "../service/metrics";
import { enqueueReminder, place, reminderTemplate } from "../service/notifications";
import { addHours, dbNow, formatLocal } from "../time";
import { chatModel } from "./models";

// Agent 2: runs on a schedule, not a prompt. Finds booked appointments starting within about a day
// that have no reminder yet, has the LLM write a personal reminder, and queues it in the outbox,
// which sends it to the notification service. LLM problems fall back to a template message.
// Two overlapping runs are safe: the UNIQUE idempotency key lets only one of them queue each reminder.

// 26, not 24: the schedule may be daily and a daily Vercel cron can fire up to an hour late, so two
// runs can be more than 24 hours apart. The extra two hours keep appointments in that gap covered.
const WINDOW_HOURS = 26;
const BATCH_LIMIT = 50;
const MAX_MESSAGE_LENGTH = 500;
/** Per reminder; a slow or rate-limited model falls back to the template instead of stalling the run. */
const MODEL_TIMEOUT_MS = 8_000;
/** Stop starting new reminders before the route's 60 s limit; the next run picks up the rest. */
const RUN_BUDGET_MS = 40_000;

const REMINDER_PROMPT = `Write a short, friendly reminder (at most 2 sentences, under 300 characters) for a badminton
appointment. Use the customer's first name, and include the provider name and the start time
exactly as given. Plain text only, no placeholders.`;

/** "Tuesday Nov 17 at 9:00 AM" */
function when(iso: string) {
  const p = formatLocal(iso, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  return `${p.weekday} ${p.month} ${p.day} at ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** POST /api/ai/reminders/run: lets a provider trigger a run for the demo. */
export async function runAsProvider(caller: Caller, visitor: string) {
  requireProvider(caller);
  // The manager login is a published demo account, so each model call counts against the demo limit.
  return run(() => withinDemoLimit(visitor));
}

/** `mayUseModel` is asked before each model call; when it says no, that reminder uses the template. */
export async function run(mayUseModel: () => Promise<boolean> = async () => true) {
  const now = await dbNow(db);
  const due = await findDueForReminder(db, now.replace("T", " "), addHours(now, WINDOW_HOURS).replace("T", " "), BATCH_LIMIT);
  let queued = 0;
  let fallbacks = 0;
  const startedAt = performance.now();
  for (const reminder of due) {
    if (performance.now() - startedAt > RUN_BUDGET_MS) {
      console.warn("Reminder run stopped at its time budget; the next run continues");
      break;
    }
    const written = (await mayUseModel()) ? await write(reminder) : null;
    const message = written ?? reminderTemplate(reminder.serviceName, place(reminder), reminder.startTime);
    try {
      await enqueueReminder(reminder.appointmentId, reminder.customerEmail, message);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      console.info(`Reminder already queued appointmentId=${reminder.appointmentId}`);
      continue;
    }
    queued++;
    await count("remindersQueued");
    if (written === null) {
      fallbacks++;
      await count("reminderFallbacks");
    }
  }
  console.info(`Reminder run scanned=${due.length} queued=${queued} fallbacks=${fallbacks}`);
  return { scanned: due.length, queued, fallbacks };
}

/**
 * Reflection: an LLM can name the wrong court or time, so the text is checked against the
 * database record before it is sent. It must name the provider and state the start time; an
 * unfilled placeholder like "[name]" or a link also fails.
 */
export function passesSelfCheck(text: string, reminder: Pick<DueReminder, "providerName" | "startTime">) {
  const normalized = text.toLowerCase().replaceAll(".", "").replaceAll(" ", "");
  if (!text.trim() || text.includes("[") || text.includes("{") || normalized.includes("http")
      || !normalized.includes(reminder.providerName.toLowerCase().replaceAll(" ", ""))) {
    return false;
  }
  const hour = Number(reminder.startTime.slice(11, 13));
  const minute = reminder.startTime.slice(14, 16);
  const ampm = hour < 12 ? "am" : "pm";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const accepted = [
    `${hour12}:${minute}${ampm}`,                  // 9:00am
    `${String(hour).padStart(2, "0")}:${minute}`,  // 09:00 or 21:00
  ];
  if (minute === "00") accepted.push(`${hour12}${ampm}`); // 9am
  // Digit boundaries, so "1:00pm" is not found inside "11:00pm" nor "1am" inside "11am".
  return accepted.some((time) => new RegExp(`(?<![0-9])${time}(?![0-9])`).test(normalized));
}

/** The LLM's reminder, or null when it fails or returns something unusable. */
async function write(reminder: DueReminder): Promise<string | null> {
  try {
    const { text } = await generateText({
      model: chatModel(),
      instructions: REMINDER_PROMPT,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      prompt: `Customer first name: ${reminder.customerName.split(" ")[0]}\nService: ${reminder.serviceName}`
        + `\nProvider: ${reminder.providerName}\nGym: ${reminder.gymName ?? "-"}\nStart time: ${when(reminder.startTime)}`,
    });
    if (text.length > MAX_MESSAGE_LENGTH || !passesSelfCheck(text, reminder)) {
      console.warn(`Reminder text failed the self-check appointmentId=${reminder.appointmentId}`);
      return null;
    }
    return text.trim();
  } catch (error) {
    // Rate limit (429), timeout, bad key: use the template and keep going.
    console.warn(`Reminder LLM failed appointmentId=${reminder.appointmentId}: ${(error as Error).name}`);
    return null;
  }
}
