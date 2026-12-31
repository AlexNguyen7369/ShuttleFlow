import bcrypt from "bcryptjs";
import { issue } from "../auth/jwt";
import { requireAuthenticated, type Caller, type UserSession } from "../auth/session";
import { db } from "../db/client";
import { forbidden, invalidRequest, unauthorized } from "../errors";
import { findByEmail } from "../repository/users";
import * as conversations from "./conversations";

// Owns credential verification and issuing the signed login token (JWT).

export type LoginRequest = { email: string | null; password: string | null };

/** The login response body plus the signed token the controller puts in the HttpOnly cookie. */
export async function login(request: LoginRequest, providerLogin: boolean) {
  const { email, password } = validate(request);
  const account = await findByEmail(db, email.trim());

  // Keep lookup and password failures indistinguishable to callers.
  if (!account || !(await bcrypt.compare(password, account.passwordHash))) {
    throw unauthorized("Invalid email or password.");
  }
  if (providerLogin && (account.role !== "PROVIDER" || account.providerId == null)) {
    throw forbidden();
  }

  const user: UserSession = {
    userId: account.userId,
    email: account.email,
    fullName: account.fullName,
    role: account.role,
    providerId: account.providerId,
  };
  // A fresh login starts a fresh assistant conversation: nothing pending carries over.
  await conversations.reset(user.userId);
  return { body: user, token: await issue(user) };
}

/** Returns the signed-in identity so the UI can restore its state after a reload; 401 if none. */
export const currentUser = (caller: Caller): UserSession => requireAuthenticated(caller);

function validate({ email, password }: LoginRequest) {
  if (!email?.trim() || !password?.trim()) {
    throw invalidRequest("email and password are required.");
  }
  if (email.length > 255 || password.length > 255) {
    throw invalidRequest("email and password are invalid.");
  }
  return { email, password };
}
