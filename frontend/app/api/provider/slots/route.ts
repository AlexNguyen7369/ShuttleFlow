import { malformedRequest } from "@/server/errors";
import { intField, intParam, readBody, route } from "@/server/http";
import { create, openSlots } from "@/server/service/providers";
import { parseLocalDateTime } from "@/server/time";

/** null when absent; 400 when present but not a local date-time. */
function timeField(value: unknown) {
  if (value === undefined || value === null) return null;
  const parsed = parseLocalDateTime(value);
  if (!parsed) throw malformedRequest();
  return parsed;
}

export const POST = route(async ({ request, caller }) => {
  const body = await readBody(request);
  const created = await create({
    serviceId: intField(body.serviceId), startTime: timeField(body.startTime), endTime: timeField(body.endTime),
  }, caller);
  return Response.json(created, { status: 201 });
});
export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";

export const GET = route(async ({ request, caller }) =>
  openSlots(intParam("page", request.nextUrl.searchParams.get("page")) ?? 1, caller));
