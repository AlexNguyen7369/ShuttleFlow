# Feature 1: Player login
Endpoint: POST /api/auth/login
Status: implemented (2026-10-07)

## Acceptance criteria
- Valid email and password for a CUSTOMER → 200, identity in the body and a signed JWT in an `HttpOnly`, `SameSite=Lax` cookie (`SF_AUTH`)
- Wrong password → 401
- Email not registered → 401 (same response as wrong password, so accounts can't be enumerated)
- Missing email or password → 400
- Passwords are compared against `password_hash`; plaintext is never stored or logged
- The server keeps no session; `GET /api/auth/session` returns the identity from a valid token, or 401 for a missing, tampered or expired one; logout expires the cookie
- A PROVIDER account logging in here → 200, with `role = PROVIDER` in the response (see Feature 6)
