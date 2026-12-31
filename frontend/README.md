# ShuttleFlow app (Next.js)

The whole application: pages under `app/`, the API under `app/api/` (Route Handlers), and the
TypeScript backend they call under `server/`. Setup, commands, endpoints and deployment are in the
[repository README](../README.md).

```bash
cp .env.example .env.local
npm install
npm run db:reset   # local PostgreSQL database "shuttleflow": migrations + demo data
npm run dev        # http://localhost:5173
npm test           # Vitest on real PostgreSQL (database "shuttleflow_ts_test")
```

- **Pages:** `/` home, `/login`, `/browse` (filter, paginate, book with a confirmation dialog), `/bookings`
  (upcoming/history, cancel), `/provider` (services, create/remove slots, booked appointments, run reminders),
  `/assistant` (booking chat on `/api/ai/chat`, policy questions on `/api/ai/ask`).
- **API calls:** every request goes to `/api/...` on the same origin, so no CORS is needed.
- **Login:** the API sets the JWT in an `HttpOnly`, `SameSite=Lax` cookie named `SF_AUTH`. Page code never reads
  or stores the token; `app/auth.js` restores who is signed in from `GET /api/auth/session` on load.
