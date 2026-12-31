import { notFound } from "@/server/errors";
import { route } from "@/server/http";

// Any /api path without its own route lands here, so the answer is JSON like every other API error
// instead of the HTML not-found page.
const missing = route<{ path: string[] }>(async () => {
  throw notFound("Not Found");
});

export { missing as GET, missing as POST, missing as PUT, missing as PATCH, missing as DELETE };
