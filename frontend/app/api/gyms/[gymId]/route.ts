import { intParam, route } from "@/server/http";
import { get } from "@/server/service/gyms";

export const GET = route<{ gymId: string }>(async ({ caller, params }) => get(intParam("gymId", params.gymId), caller));
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
