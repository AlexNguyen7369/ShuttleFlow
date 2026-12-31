import { route } from "@/server/http";
import { currentUser } from "@/server/service/auth";

export const GET = route(async ({ caller }) => currentUser(caller));
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
