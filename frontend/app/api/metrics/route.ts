import { route } from "@/server/http";
import { snapshot } from "@/server/service/metrics";

export const GET = route(snapshot);
export { methodNotAllowed as POST, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
