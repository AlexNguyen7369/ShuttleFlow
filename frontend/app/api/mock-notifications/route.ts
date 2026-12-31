import { readBody, route } from "@/server/http";
import { receive } from "@/server/service/mock-notifications";

/** The other side of the distribution boundary: 202 for a new notification, 200 for a repeat key. */
export const POST = route(async ({ request }) =>
  new Response(null, { status: receive(await readBody(request)) ? 202 : 200 }));
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
