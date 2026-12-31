import { eq, sql } from "drizzle-orm";
import type { Executor } from "../db/client";
import { providers, users } from "../db/schema";

/** SQL access for authentication identity only. */
export async function findByEmail(db: Executor, email: string) {
  const [account] = await db
    .select({
      userId: users.userId,
      email: users.email,
      passwordHash: users.passwordHash,
      fullName: users.fullName,
      role: users.role,
      providerId: providers.providerId,
    })
    .from(users)
    .leftJoin(providers, eq(providers.userId, users.userId))
    .where(sql`LOWER(${users.email}) = LOWER(${email})`);
  return account ?? null;
}
