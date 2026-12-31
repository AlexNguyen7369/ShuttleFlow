import { loginRoute } from "../../login-route";

export const POST = loginRoute(true);
export { methodNotAllowed as GET, methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE } from "@/server/http";
