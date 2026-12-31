import { runAsProvider } from "@/server/ai/reminder-agent";
import { route } from "@/server/http";

export const maxDuration = 60;

export const POST = route(async ({ caller }) => runAsProvider(caller));
