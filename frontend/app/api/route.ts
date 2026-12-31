import { route } from "@/server/http";
import { getHomeInfo } from "@/server/service/slots";

export const GET = route(getHomeInfo);
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
