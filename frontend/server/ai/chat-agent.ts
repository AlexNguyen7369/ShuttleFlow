import { generateText, isStepCount } from "ai";
import { requireCustomer, type Caller, type UserSession } from "../auth/session";
import { db } from "../db/client";
import { aiUnavailable, conflict, invalidRequest } from "../errors";
import * as memory from "../repository/conversations";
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

export const SYSTEM_PROMPT = `You are the ShuttleFlow booking assistant for a badminton facility with courts and coaches.
You act for the logged-in customer and can only use the provided tools.

Rules:
- Never invent slots, appointments, ids, prices or times. Get them from the tools.
- To book: call findOpenSlots, pick the slot the user asked for, and call proposeBooking for it in
  that same reply. Then show the court or coach, date, time and price and ask the user to confirm.
  Never ask the user to confirm a booking you have not just proposed with proposeBooking; if the
  user changes the time or day, call findOpenSlots and proposeBooking again for the new slot.
- When the user says yes to your proposal, call confirmBooking right away. Never propose and
  confirm in the same reply.
- To cancel: call listMyAppointments, pick the appointment the user means, and call proposeCancel
  for it in that same reply. Then show the court or coach, date and time and ask the user to
  confirm. Never ask the user to confirm a cancellation you have not just proposed with proposeCancel.
- When the user says yes to your cancellation proposal, call confirmCancel right away. Do not call
  listMyAppointments or proposeCancel again first. Never propose and confirm in the same reply.
- If a tool says "Court is already booked." or that a slot is taken, tell the user, then call
  findOpenSlots and offer the nearest open alternatives.
- For questions about hours, prices, rules, equipment or contact, call lookupPolicy and answer only
  from what it returns.
- If a tool returns an error, explain it plainly. Do not retry the same action silently.
- "This week" means today through the next 6 days. Use dates in YYYY-MM-DD for tools.
- Keep replies short and friendly. Show times like "Tue Nov 17, 9:00-10:00 AM".
`;

export async function chat(message: string | null, caller: Caller) {
  const user = requireCustomer(caller);
  if (!message?.trim()) throw invalidRequest("message must not be blank.");
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw invalidRequest(`message must be at most ${MAX_MESSAGE_LENGTH} characters.`);
  }
  // One message at a time per user: otherwise a second message could confirm a proposal made by a
  // reply the user has not seen yet. The lock is a PostgreSQL advisory lock, so it holds across
  // server instances and is released when this transaction ends, even if the instance dies.
  // shortcut: the lock keeps one pooled connection for the length of the model call; switch to a
  // busy-until column on ai_conversations if many users chat at once.
  return db.transaction(async (lock) => {
    if (!(await memory.tryLockChat(lock, user.userId))) {
      throw conflict("The assistant is still answering your previous message. Try again in a moment.");
    }
    return answer(message, user);
  });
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
