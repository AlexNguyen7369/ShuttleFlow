import { route } from "@/server/http";
import { getHomeInfo } from "@/server/service/slots";

export const GET = route(getHomeInfo);
