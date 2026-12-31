// The API is part of this app (app/api/*, backed by server/), so the browser, the pages and the
// login cookie (HttpOnly JWT) all share one origin and no CORS is involved.

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Read at runtime with fs, so it is not picked up by import tracing on its own.
  outputFileTracingIncludes: { "/api/ai/**": ["./server/knowledge/**"] },
  // node-postgres loads optional native bindings dynamically; keep it out of the bundle.
  serverExternalPackages: ["pg"],
};

export default nextConfig;
