import { route } from "@/server/http";
import { check } from "@/server/service/health";

export const GET = route(async () => {
  const health = await check();
  return Response.json(health, { status: health.status === "UP" ? 200 : 503 });
});
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
