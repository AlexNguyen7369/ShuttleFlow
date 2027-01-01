import { route } from "@/server/http";
import { list } from "@/server/service/gyms";

export const GET = route(({ caller }) => list(caller));
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
