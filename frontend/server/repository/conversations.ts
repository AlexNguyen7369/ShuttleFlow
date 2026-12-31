import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { aiConversations, aiMessages } from "../db/schema";

// One row of chat-agent state per user: turn counter, memory id and the pending propose/confirm
// action. The messages of the conversation (chat memory) live in ai_messages.

/** Creates the user's row if it is missing. ON CONFLICT makes two racing requests both succeed. */
export async function insertIfMissing(db: Executor, userId: number, conversationId: string) {
  await db.insert(aiConversations).values({ userId, conversationId }).onConflictDoNothing();
}

/** New memory id, turn 0, nothing pending, and the old conversation's messages deleted. */
export async function reset(db: Executor, userId: number, conversationId: string) {
  await db.update(aiConversations)
    .set({ conversationId, turn: 0, pendingKind: null, pendingTargetId: null, pendingTurn: null })
    .where(eq(aiConversations.userId, userId));
  await db.delete(aiMessages).where(eq(aiMessages.userId, userId));
}

/** Advances the turn counter and returns it with the conversation (memory) id, in one atomic statement. */
export async function incrementTurn(db: Executor, userId: number) {
  const [row] = await db.update(aiConversations).set({ turn: sql`${aiConversations.turn} + 1` })
    .where(eq(aiConversations.userId, userId))
    .returning({ turn: aiConversations.turn, conversationId: aiConversations.conversationId });
  return row ?? null;
}

export async function setPending(db: Executor, userId: number, kind: string, targetId: number, turn: number) {
  await db.update(aiConversations).set({ pendingKind: kind, pendingTargetId: targetId, pendingTurn: turn })
    .where(eq(aiConversations.userId, userId));
}

export async function findPending(db: Executor, userId: number) {
  const [row] = await db.select({
    kind: aiConversations.pendingKind, targetId: aiConversations.pendingTargetId, turn: aiConversations.pendingTurn,
  }).from(aiConversations).where(and(eq(aiConversations.userId, userId), isNotNull(aiConversations.pendingKind)));
  return row ? { kind: row.kind!, targetId: row.targetId!, turn: row.turn! } : null;
}

const noPending = { pendingKind: null, pendingTargetId: null, pendingTurn: null };

/** True for exactly one caller: the one whose UPDATE cleared this exact pending action. */
export async function claimPending(db: Executor, userId: number, kind: string, targetId: number, turn: number) {
  const result = await db.update(aiConversations).set(noPending).where(and(
    eq(aiConversations.userId, userId), eq(aiConversations.pendingKind, kind),
    eq(aiConversations.pendingTargetId, targetId), eq(aiConversations.pendingTurn, turn),
  ));
  return result.rowCount === 1;
}

export async function clearPending(db: Executor, userId: number) {
  await db.update(aiConversations).set(noPending).where(eq(aiConversations.userId, userId));
}

export type ChatMessage = { role: "user" | "assistant"; content: string };

/** The newest `limit` messages of a conversation, oldest first. */
export async function recentMessages(db: Executor, conversationId: string, limit: number): Promise<ChatMessage[]> {
  const rows = await db.select({ role: aiMessages.role, content: aiMessages.content }).from(aiMessages)
    .where(eq(aiMessages.conversationId, conversationId))
    .orderBy(desc(aiMessages.messageId))
    .limit(limit);
  return rows.reverse() as ChatMessage[];
}

export async function appendMessages(db: Executor, userId: number, conversationId: string, messages: ChatMessage[]) {
  await db.insert(aiMessages).values(messages.map((message) => ({ userId, conversationId, ...message })));
}

/** Takes a per-user lock held until the surrounding transaction ends; false when someone else holds it. */
export async function tryLockChat(tx: Executor, userId: number): Promise<boolean> {
  const { rows } = await tx.execute<{ locked: boolean }>(
    sql`SELECT pg_try_advisory_xact_lock(${CHAT_LOCK_NAMESPACE}, ${userId}::int) AS locked`);
  return rows[0].locked;
}

// Any fixed number: it only separates these advisory locks from other uses of pg_advisory_lock.
const CHAT_LOCK_NAMESPACE = 7201;
