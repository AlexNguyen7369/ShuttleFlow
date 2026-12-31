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

/** SENT; RETRYABLE (timeout, refused connection or 5xx: may succeed later); PERMANENT (4xx). */
export type SendResult = "SENT" | "RETRYABLE" | "PERMANENT";

const MAX_ATTEMPTS = 3;
const TIMEOUT_MS = 3000;
const backoffMs = () => Number(process.env.NOTIFICATION_BACKOFF_MS ?? 200);

function baseUrl() {
  if (process.env.NOTIFICATION_BASE_URL) return process.env.NOTIFICATION_BASE_URL;
  // On Vercel the mock receiver is this same deployment.
  return process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:5173";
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
      });
      if (response.ok) {
        console.info(`Notification sent key=${key} attempt=${attempt}`);
        return "SENT";
      }
      if (response.status < 500) {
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
