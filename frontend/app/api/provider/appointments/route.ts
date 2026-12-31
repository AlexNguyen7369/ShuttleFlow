import { route } from "@/server/http";
import { listAppointments } from "@/server/service/providers";

export const GET = route(async ({ caller }) => listAppointments(caller));
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
