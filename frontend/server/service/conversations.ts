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

export const BOOK = "BOOK";
export const CANCEL = "CANCEL";

/** Advances the user's turn counter and returns it with the conversation (memory) id. */
export async function nextTurn(userId: number) {
  await repository.insertIfMissing(db, userId, randomUUID());
  const turn = await repository.incrementTurn(db, userId);
  if (!turn) throw new Error("Conversation row missing.");
  return turn;
}

/**
 * Records a pending action. Returns true if this exact action was already proposed on the previous
 * turn: it is then kept as is, so the user's reply to it can still confirm it.
 */
export async function propose(userId: number, kind: string, targetId: number, turn: number) {
  await repository.insertIfMissing(db, userId, randomUUID());
  const current = await repository.findPending(db, userId);
  if (current && current.kind === kind && current.targetId === targetId && current.turn === turn - 1) {
    return true;
  }
  await repository.setPending(db, userId, kind, targetId, turn);
  return false;
}

/**
 * Confirm-before-write: returns the pending action's target id if it has this kind and was
 * proposed on the turn just before `turn`, claiming it so it can never be used again. An older
 * proposal expires. Null means there is nothing the user could be saying yes to.
 */
export async function takeConfirmable(userId: number, kind: string, turn: number): Promise<number | null> {
  const pending = await repository.findPending(db, userId);
  if (!pending || pending.kind !== kind || pending.turn >= turn) return null;
  if (pending.turn !== turn - 1) {
    // Stale: the user moved on after the proposal, so this message is not the answer to it.
    await repository.clearPending(db, userId);
    return null;
  }
  return (await repository.claimPending(db, userId, kind, pending.targetId, pending.turn)) ? pending.targetId : null;
}
