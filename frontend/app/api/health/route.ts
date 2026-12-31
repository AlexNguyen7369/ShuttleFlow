import { route } from "@/server/http";
import { check } from "@/server/service/health";

export const GET = route(async () => {
  const health = await check();
  return Response.json(health, { status: health.status === "UP" ? 200 : 503 });
});
