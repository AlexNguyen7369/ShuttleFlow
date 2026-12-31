import { route } from "@/server/http";
import { services } from "@/server/service/providers";

export const GET = route(async ({ caller }) => services(caller));
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
