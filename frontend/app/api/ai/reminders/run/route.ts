import { runAsProvider } from "@/server/ai/reminder-agent";
import { clientIp, route } from "@/server/http";

export const maxDuration = 60;

export const POST = route(async ({ request, caller }) => runAsProvider(caller, clientIp(request)));
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
