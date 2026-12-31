import { loginCookie } from "@/server/auth/jwt";
import { readBody, route, stringField } from "@/server/http";
import { login } from "@/server/service/auth";

/** Shared by POST /api/auth/login and POST /api/auth/provider/login. */
export const loginRoute = (providerLogin: boolean) =>
  route(async ({ request }) => {
    const body = await readBody(request);
    const result = await login({ email: stringField(body.email), password: stringField(body.password) }, providerLogin);
    return Response.json(result.body, { headers: { "Set-Cookie": loginCookie(result.token) } });
  });
