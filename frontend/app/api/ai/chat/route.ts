import { chat } from "@/server/ai/chat-agent";
import { clientIp, readBody, route, stringField } from "@/server/http";

// The model may call several tools before it answers.
export const maxDuration = 60;

export const POST = route(async ({ request, caller }) => chat(stringField((await readBody(request)).message), caller, clientIp(request)));
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
