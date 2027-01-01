import { invalidValue } from "@/server/errors";
import { intParam, route } from "@/server/http";
import { getAvailableSlots } from "@/server/service/slots";
import { parseLocalDate } from "@/server/time";

export const GET = route(async ({ request }) => {
  const query = request.nextUrl.searchParams;
  const date = query.get("date");
  if (date && !parseLocalDate(date)) throw invalidValue("date");
  return getAvailableSlots({
    gymId: intParam("gymId", query.get("gymId")),
    providerId: intParam("providerId", query.get("providerId")),
    sessionType: query.get("sessionType"),
    serviceId: intParam("serviceId", query.get("serviceId")),
    date: date || null,
    page: intParam("page", query.get("page")) ?? 1,
  });
});
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
