import { ask } from "@/server/ai/knowledge";
import { clientIp, readBody, route, stringField } from "@/server/http";

// Public: the help widget on every page calls this without a sign-in.
export const POST = route(async ({ request }) => {
  const body = await readBody(request);
  return ask(stringField(body.question), body.history, clientIp(request));
});
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
