import { eq } from "drizzle-orm";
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
