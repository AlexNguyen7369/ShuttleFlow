import { route } from "@/server/http";
import { listAppointments } from "@/server/service/providers";

export const GET = route(async ({ caller }) => listAppointments(caller));
