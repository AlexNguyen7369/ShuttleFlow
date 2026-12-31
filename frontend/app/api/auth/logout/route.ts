import { logoutCookie } from "@/server/auth/jwt";
import { route } from "@/server/http";

/** Stateless tokens cannot be revoked; logout tells the browser to delete the cookie. */
export const POST = route(async () => new Response(null, { status: 204, headers: { "Set-Cookie": logoutCookie() } }));
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
