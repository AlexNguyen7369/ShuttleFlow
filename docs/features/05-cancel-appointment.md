# Feature 5: Cancel my appointment
Endpoint: DELETE /api/appointments/{id}
Status: implemented (2026-10-08)

## Acceptance criteria
- Owner cancels their own upcoming appointment → 204, slot becomes available again
- Different user tries to cancel → 403
- Appointment doesn't exist → 404
- Appointment already in the past → 409
- Not logged in → 401
