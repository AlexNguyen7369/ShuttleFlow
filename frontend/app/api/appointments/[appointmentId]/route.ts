import { intParam, route } from "@/server/http";
import { cancel } from "@/server/service/appointments";

export const DELETE = route<{ appointmentId: string }>(async ({ caller, params }) => {
  await cancel(intParam("appointmentId", params.appointmentId)!, caller);
  return new Response(null, { status: 204 });
});
export { methodNotAllowed as GET, methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH } from "@/server/http";
