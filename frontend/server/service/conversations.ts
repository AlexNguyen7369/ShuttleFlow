import { randomUUID } from "node:crypto";
import { db } from "../db/client";
import * as repository from "../repository/conversations";

// The chat agent's per-user state, kept in the database so login can be stateless (JWT).

/** Starts a new conversation: new memory id, turn 0, nothing pending. Called on login. */
export async function reset(userId: number) {
  const conversationId = randomUUID();
  await db.transaction(async (tx) => {
    await repository.insertIfMissing(tx, userId, conversationId);
    await repository.reset(tx, userId, conversationId);
  });
}
