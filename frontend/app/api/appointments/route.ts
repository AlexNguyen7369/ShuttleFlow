import { intField, readBody, route } from "@/server/http";
import { book, list } from "@/server/service/appointments";

export const POST = route(async ({ request, caller }) => {
  const body = await readBody(request);
  const booked = await book({ slotId: intField(body.slotId), serviceId: intField(body.serviceId) }, caller);
  return Response.json(booked, { status: 201 });
});

export const GET = route(async ({ request, caller }) => list(request.nextUrl.searchParams.get("view"), caller));
export { methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
