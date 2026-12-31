# Feature 13: Policy Q&A (RAG)
Endpoint: POST /api/ai/ask `{ "question": "..." }` → `{ "answer": "...", "sources": ["Cancellation", ...] }`
Status: implemented (2026-11-16)

Knowledge source: `src/main/resources/knowledge/shuttleflow-policies.md`, hand-written
(hours, courts and coaches, services and prices, booking, cancellation, reminders,
providers, equipment, contact). Rules the app enforces are marked as such.

## Acceptance criteria
- On first use the file is split into one document per `##` section, embedded with Gemini (`gemini-embedding-001`) and kept in memory per server instance
- If embedding fails at startup (no key), the app still starts and the next question retries the load
- A question retrieves the top 3 sections; the model answers only from them and says it does not know otherwise
- `sources` lists the titles of the sections used
- Signed-in users only: logged out → `401`; blank or more than 500 characters → `400`; model unavailable → `503`
- The same search backs the chat agent's `lookupPolicy` tool
- `PolicyFileTest` fails if a seeded service name or price no longer matches the file
