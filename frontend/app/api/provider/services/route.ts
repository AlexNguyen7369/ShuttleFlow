import { route } from "@/server/http";
import { services } from "@/server/service/providers";

export const GET = route(async ({ caller }) => services(caller));
