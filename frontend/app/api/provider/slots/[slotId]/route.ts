import { intParam, route } from "@/server/http";
import { remove } from "@/server/service/providers";

export const DELETE = route<{ slotId: string }>(async ({ caller, params }) => {
  await remove(intParam("slotId", params.slotId)!, caller);
  return new Response(null, { status: 204 });
});
export { methodNotAllowed as GET, methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH } from "@/server/http";
