# Feature 13: Help assistant (policy Q&A, RAG)
Endpoint: POST /api/ai/ask `{ "question": "...", "history": [{ "role": "user" | "assistant", "content": "..." }] }` → `{ "answer": "...", "sources": ["Cancellation", ...] }`
Status: implemented (2026-11-16); public help widget since 2027-01-01

The **Ask ShuttleFlow** chat in the bottom right corner of every page (`app/help-chat.js`). It
answers general questions for anyone, signed in or not, and cannot book, cancel or see bookings.

Knowledge source: `frontend/server/knowledge/shuttleflow-policies.md`, hand-written
(hours, courts and coaches, services and prices, booking, cancellation, reminders,
providers, equipment, contact). Rules the app enforces are marked as such.

## Acceptance criteria
- On first use the file is split into one document per `##` section, embedded with Gemini (`gemini-embedding-001`) and kept in memory per server instance
- If embedding fails at startup (no key), the app still starts and the next question retries the load
- A question retrieves the top 3 sections; the model answers only from them and says it does not know otherwise
- `sources` lists the titles of the sections used
- No sign-in needed; blank or more than 500 characters → `400`; model unavailable → `503`
- `history` is optional and held by the browser, not the database: the server keeps the last 6 turns with role `user` or `assistant`, cuts each to 1000 characters, drops leading assistant turns, and searches with the previous question plus the new one. Not a list → `400`
- The agent has no tools and is given no caller identity; answers are capped at 400 tokens
- Daily demo limit (shared with feature 11): 20 messages per network address and 300 in total per day, counted in `metrics_counters` under a keyed hash of the address. Past the cap the answer is a fixed friendly notice with `200` and no model call. Signing in, signing out or clearing cookies does not reset it
- Signed out, the "Assistant" links in the top bar and on the landing page open the widget; signed in, they open the booking assistant page
- The same search backs the chat agent's `lookupPolicy` tool
- `PolicyFileTest` fails if a seeded service name or price no longer matches the file
