import { randomBytes, randomUUID } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { UserSession } from "./session";

// Signs and verifies the login token (HS256 JWT) and builds the HttpOnly cookie that carries it.
// The token is stateless, so it cannot be revoked before it expires; the lifetime is kept short.
// Claims and secret handling match the Spring Boot version, so its tokens stay valid.

export const COOKIE_NAME = "SF_AUTH";
const MIN_SECRET_BYTES = 32;

let cachedSecret: Uint8Array | undefined;

function secret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const configured = process.env.JWT_SECRET ?? "";
  let bytes: Uint8Array = new TextEncoder().encode(configured);
  if (bytes.length < MIN_SECRET_BYTES) {
    // A random secret only works for one long-lived process. Serverless instances would each
    // get their own and reject each other's logins, so production must configure one.
    if (configured !== "" || process.env.NODE_ENV === "production") {
      throw new Error(`JWT_SECRET must be set and at least ${MIN_SECRET_BYTES} bytes.`);
    }
    bytes = randomBytes(MIN_SECRET_BYTES);
    console.warn("JWT_SECRET not set; using a random secret (sign-ins reset on restart)");
  }
  return (cachedSecret = bytes);
}

const ttlSeconds = () => Number(process.env.JWT_TTL_MINUTES ?? 120) * 60;

export function issue(user: UserSession): Promise<string> {
  return new SignJWT({ email: user.email, name: user.fullName, role: user.role, providerId: user.providerId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.userId))
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds())
    .setJti(randomUUID())
    .sign(secret());
}

/** The identity in a valid, unexpired HS256 token; null for anything else. */
export async function verify(token: string): Promise<UserSession | null> {
  // Outside the try: a missing or short secret is a configuration error to report, not a bad token.
  const key = secret();
  try {
    // Accept only the algorithm we sign with, so a forged "none" or other alg is rejected.
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"], requiredClaims: ["exp", "sub"] });
    const userId = Number(payload.sub);
    const { email, name, role, providerId } = payload;
    if (!Number.isSafeInteger(userId) || typeof email !== "string" || typeof name !== "string"
        || typeof role !== "string") {
      return null;
    }
    return { userId, email, fullName: name, role, providerId: typeof providerId === "number" ? providerId : null };
  } catch {
    return null;
  }
}

export const loginCookie = (token: string) => cookie(token, ttlSeconds());
export const logoutCookie = () => cookie("", 0);

function cookie(value: string, maxAge: number) {
  const secure = process.env.JWT_COOKIE_SECURE === "true" ? "; Secure" : "";
  return `${COOKIE_NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}
