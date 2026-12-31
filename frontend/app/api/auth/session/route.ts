import { route } from "@/server/http";
import { currentUser } from "@/server/service/auth";

export const GET = route(async ({ caller }) => currentUser(caller));
