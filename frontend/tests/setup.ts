import { afterEach, beforeEach, vi } from "vitest";
import { settled } from "@/server/service/notifications";

// No test talks to a real notification service: by default every send is accepted at once.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 202 })));
});

// Let after-commit sends finish so they cannot write into the next test's database.
afterEach(settled);
