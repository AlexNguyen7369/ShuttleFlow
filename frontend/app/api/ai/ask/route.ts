import { ask } from "@/server/ai/knowledge";
import { readBody, route, stringField } from "@/server/http";

export const POST = route(async ({ request, caller }) => ask(stringField((await readBody(request)).question), caller));
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
