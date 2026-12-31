import { chat } from "@/server/ai/chat-agent";
import { readBody, route, stringField } from "@/server/http";

// The model may call several tools before it answers.
export const maxDuration = 60;

export const POST = route(async ({ request, caller }) => chat(stringField((await readBody(request)).message), caller));
