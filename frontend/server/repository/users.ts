import { sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { users } from "../db/schema";

/** SQL access for authentication identity only. */
export async function findByEmail(db: Executor, email: string) {
  const [account] = await db
    .select({
      userId: users.userId,
      email: users.email,
      passwordHash: users.passwordHash,
      fullName: users.fullName,
      role: users.role,
      // A gym manager owns several providers; the token carries the first. Ownership checks use the user id.
      providerId: sql<number | null>`(SELECT MIN(p.provider_id)::int FROM providers p WHERE p.user_id = users.user_id)`,
    })
    .from(users)
    .where(sql`LOWER(${users.email}) = LOWER(${email})`);
  return account ?? null;
}
