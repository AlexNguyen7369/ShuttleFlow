import { randomUUID } from "node:crypto";
import { generateText, isStepCount } from "ai";
import { requireCustomer, type Caller, type UserSession } from "../auth/session";
import { db } from "../db/client";
import { aiUnavailable, conflict, invalidRequest } from "../errors";
import * as memory from "../repository/conversations";
import { DEMO_LIMIT_REPLY, withinDemoLimit } from "../service/ai-usage";
import * as conversations from "../service/conversations";
import { dbNow, formatLocal } from "../time";
import { modelTools } from "./booking-tools";
import { chatModel } from "./models";

// Agent 1: the booking assistant. Each request builds fresh tools around the caller's identity and
// turn number, so the model acts only as that user and confirm-before-write is enforced in code.
// The turn number, the conversation (memory) id and the messages live in the database.

const MAX_MESSAGE_LENGTH = 1000;
/** How many earlier messages the model sees. */
const MEMORY_WINDOW = 20;
/** Upper bound on model calls per message, so a confused model cannot loop on tools forever. */
const MAX_STEPS = 8;
/** The model call is cut off before the route's 60 s limit; the claim outlives it by a margin. */
const MODEL_TIMEOUT_MS = 50_000;
const CLAIM_SECONDS = 90;

export const SYSTEM_PROMPT = `You are the ShuttleFlow booking assistant. ShuttleFlow books courts at partner badminton gyms; each gym has its own courts, prices and rules.
You act for the logged-in customer and can only use the provided tools.

Rules:
- Never invent slots, appointments, ids, prices or times. Get them from the tools.
- To book: call findOpenSlots, pick the slot the user asked for, and call proposeBooking for it in
  that same reply. Then show the gym, court, date, time and price and ask the user to confirm.
  Never ask the user to confirm a booking you have not just proposed with proposeBooking; if the
  user changes the time or day, call findOpenSlots and proposeBooking again for the new slot.
- When the user says yes to your proposal, call confirmBooking right away. Never propose and
  confirm in the same reply.
- To cancel: call listMyAppointments, pick the appointment the user means, and call proposeCancel
  for it in that same reply. Then show the gym, court, date and time and ask the user to
  confirm. Never ask the user to confirm a cancellation you have not just proposed with proposeCancel.
- When the user says yes to your cancellation proposal, call confirmCancel right away. Do not call
  listMyAppointments or proposeCancel again first. Never propose and confirm in the same reply.
- If a tool says "Court is already booked." or that a slot is taken, tell the user, then call
  findOpenSlots and offer the nearest open alternatives.
- Courts belong to gyms and court names repeat across gyms. If the user has not said which gym,
  call listGyms and ask. Pass the gymId to findOpenSlots, and always name the gym with the court.
- For a gym's hours, prices, reservation policy, open play, classes, lessons or contact, call gymInfo
  and answer only from what it returns.
- Only court reservations are booked here. Open play is paid at the gym's front desk; group classes
  and private lessons are arranged with the gym. For those, give the gym's phone or email from gymInfo.
- For questions about ShuttleFlow's own rules (booking, cancelling, reminders), call lookupPolicy and
  answer only from what it returns.
- If a tool returns an error, explain it plainly. Do not retry the same action silently.
- "This week" means today through the next 6 days. Use dates in YYYY-MM-DD for tools.
- Keep replies short and friendly. Show times like "Tue Nov 17, 9:00-10:00 AM".
`;

export async function chat(message: string | null, caller: Caller, visitor: string) {
  const user = requireCustomer(caller);
  if (!message?.trim()) throw invalidRequest("message must not be blank.");
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw invalidRequest(`message must be at most ${MAX_MESSAGE_LENGTH} characters.`);
  }
  // One message at a time per user: otherwise a second message could confirm a proposal made by a
  // reply the user has not seen yet. The claim is a column on the user's ai_conversations row, so
  // it holds across server instances.
  await memory.insertIfMissing(db, user.userId, randomUUID());
  if (!(await memory.tryClaimChat(db, user.userId, CLAIM_SECONDS))) {
    throw conflict("The assistant is still answering your previous message. Try again in a moment.");
  }
  try {
    if (!(await withinDemoLimit(visitor))) return { reply: DEMO_LIMIT_REPLY };
    return await answer(message, user);
  } finally {
    await memory.releaseChat(db, user.userId);
  }
}

async function answer(message: string, user: UserSession) {
  const turn = await conversations.nextTurn(user.userId);
  const now = await dbNow(db);
  const { weekday } = formatLocal(now, { weekday: "long" });
  const history = await memory.recentMessages(db, turn.conversationId, MEMORY_WINDOW);
  let reply: string;
  try {
    const result = await generateText({
      model: chatModel(),
      instructions: `${SYSTEM_PROMPT}\nCurrent local date and time: ${weekday} ${now.slice(0, 10)} ${now.slice(11, 16)}`,
      messages: [...history, { role: "user", content: message }],
      tools: modelTools(user, turn.turn),
      stopWhen: isStepCount(MAX_STEPS),
      abortSignal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    });
    reply = result.text;
  } catch (error) {
    // Name only: the message could echo the prompt or the key.
    console.warn(`AI chat failed: ${(error as Error).name}`);
    throw aiUnavailable();
  }
  // An empty reply is not kept: some models reject an empty assistant message in the history.
  await memory.appendMessages(db, user.userId, turn.conversationId, [
    { role: "user", content: message },
    ...(reply.trim() ? [{ role: "assistant" as const, content: reply }] : []),
  ]);
  return { reply };
}
