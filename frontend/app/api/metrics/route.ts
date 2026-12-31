import { route } from "@/server/http";
import { snapshot } from "@/server/service/metrics";

export const GET = route(snapshot);
