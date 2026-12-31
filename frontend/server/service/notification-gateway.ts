// Client side of the distribution boundary: one coarse-grained call per business event.
//
// Fault handling: a timeout stops a hung service from hanging the sender; a bounded retry with
// doubling backoff absorbs brief blips (timeout, refused connection, 5xx). A 4xx is never retried
// because the same request fails the same way every time. Never throws; the caller turns the
// result into an outbox status, and the same idempotency key on every attempt makes a resend
// harmless when a timeout hid a success.

export type NotificationRequest = {
  recipient: string;
  type: string;
  message: string;
  idempotencyKey: string;
  appointmentId: number | null;
};

/** SENT; RETRYABLE (timeout, refused connection, 5xx, redirect, 401/403/408/429: may succeed later); PERMANENT (other 4xx). */
export type SendResult = "SENT" | "RETRYABLE" | "PERMANENT";

const MAX_ATTEMPTS = 3;
const TIMEOUT_MS = 3000;
const backoffMs = () => Number(process.env.NOTIFICATION_BACKOFF_MS ?? 200);

function baseUrl() {
  if (process.env.NOTIFICATION_BASE_URL) return process.env.NOTIFICATION_BASE_URL;
  // On Vercel the mock receiver is this same app. Production uses the public production domain:
  // the per-deployment URL can sit behind Deployment Protection, which would reject the call.
  const host = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
    : process.env.VERCEL_URL;
  return host ? `https://${host}` : "http://localhost:5173";
}

export async function send(request: NotificationRequest): Promise<SendResult> {
  const key = request.idempotencyKey;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // Lets the call through Vercel Deployment Protection on preview deployments, when configured.
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
    headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(`${baseUrl()}/api/mock-notifications`, {
        method: "POST", headers, body: JSON.stringify(request), signal: AbortSignal.timeout(TIMEOUT_MS),
        // A redirect means something other than the receiver answered (e.g. a login page): never count it as sent.
        redirect: "manual",
      });
      if (response.ok) {
        console.info(`Notification sent key=${key} attempt=${attempt}`);
        return "SENT";
      }
      // 401/403/429 and redirects are about access or load, not about this request: worth another round.
      if (response.status >= 400 && response.status < 500 && ![401, 403, 408, 429].includes(response.status)) {
        console.error(`Notification rejected key=${key} status=${response.status}`);
        return "PERMANENT";
      }
      console.warn(`Notification attempt ${attempt}/${MAX_ATTEMPTS} failed key=${key}: status ${response.status}`);
    } catch (error) {
      console.warn(`Notification attempt ${attempt}/${MAX_ATTEMPTS} failed key=${key}: ${(error as Error).name}`);
    }
    if (attempt < MAX_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, backoffMs() << (attempt - 1)));
  }
  console.error(`Notification gave up after ${MAX_ATTEMPTS} attempts key=${key}`);
  return "RETRYABLE";
}
