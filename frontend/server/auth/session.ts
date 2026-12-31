import { forbidden, unauthorized } from "../errors";

/** Identity of the signed-in caller, carried in the login token (JWT). */
export type UserSession = {
  readonly userId: number;
  readonly email: string;
  readonly fullName: string;
  readonly role: string;
  readonly providerId: number | null;
};

/** The caller is the identity from a verified login token, or null when the request carries none. */
export type Caller = UserSession | null;

export function requireAuthenticated(caller: Caller): UserSession {
  if (!caller) throw unauthorized();
  return caller;
}

export function requireCustomer(caller: Caller): UserSession {
  const user = requireAuthenticated(caller);
  if (user.role !== "CUSTOMER") throw forbidden();
  return user;
}

export function requireProvider(caller: Caller): UserSession & { providerId: number } {
  const user = requireAuthenticated(caller);
  if (user.role !== "PROVIDER" || user.providerId == null) throw forbidden();
  return user as UserSession & { providerId: number };
}
