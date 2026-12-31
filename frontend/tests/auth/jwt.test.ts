import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { issue, loginCookie, logoutCookie, verify } from "@/server/auth/jwt";
import { requireAuthenticated, requireCustomer, requireProvider } from "@/server/auth/session";
import { ALEX, COURT } from "../helpers";

const secret = new TextEncoder().encode("test-only-secret-that-is-at-least-32-bytes-long");
const claims = { email: ALEX.email, name: ALEX.fullName, role: ALEX.role, providerId: null };

describe("login token", () => {
  it("round-trips the caller's identity", async () => {
    expect(await verify(await issue(ALEX))).toEqual(ALEX);
    expect(await verify(await issue(COURT))).toEqual(COURT);
  });

  it("rejects a tampered token, garbage and a token signed with another secret", async () => {
    const token = await issue(ALEX);
    expect(await verify(token.slice(0, -2) + "xx")).toBeNull();
    expect(await verify("not-a-token")).toBeNull();
    const other = await new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setSubject("3")
      .setExpirationTime("1h").sign(new TextEncoder().encode("another-secret-that-is-32-bytes-long!!"));
    expect(await verify(other)).toBeNull();
  });

  it("rejects an expired token and one without an expiry", async () => {
    const sign = (jwt: SignJWT) => jwt.setProtectedHeader({ alg: "HS256" }).setSubject("3").sign(secret);
    expect(await verify(await sign(new SignJWT(claims).setExpirationTime(Math.floor(Date.now() / 1000) - 60)))).toBeNull();
    expect(await verify(await sign(new SignJWT(claims)))).toBeNull();
  });

  it("rejects an unsigned (alg none) token", async () => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const forged = `${encode({ alg: "none" })}.${encode({ sub: "3", ...claims, exp: 9999999999 })}.`;
    expect(await verify(forged)).toBeNull();
  });

  it("builds an HttpOnly, SameSite=Lax cookie and a logout cookie that expires it", () => {
    expect(loginCookie("abc")).toBe("SF_AUTH=abc; Path=/; Max-Age=7200; HttpOnly; SameSite=Lax");
    expect(logoutCookie()).toBe("SF_AUTH=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
  });
});

describe("caller guards", () => {
  it("401 without a caller, 403 for the wrong role", () => {
    expect(() => requireAuthenticated(null)).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => requireCustomer(COURT)).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => requireProvider(ALEX)).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => requireProvider({ ...COURT, providerId: null })).toThrow(expect.objectContaining({ status: 403 }));
    expect(requireCustomer(ALEX)).toBe(ALEX);
    expect(requireProvider(COURT)).toBe(COURT);
  });
});
