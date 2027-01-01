# Feature 14: Partner gyms
Endpoints: GET /api/gyms, GET /api/gyms/{gymId}, GET /api/provider/slots; `gymId` filter on GET /api/slots
Status: implemented (2027-01-01)

ShuttleFlow is a partner network, not one venue. Each gym has its own courts, prices, policies,
classes and coaches. A customer picks a gym first.

## Acceptance criteria
- Home page has **Look for available gyms** and the notice "Not all gyms in your area may be supported."
- Gym information needs sign-in: `GET /api/gyms` and `GET /api/gyms/{id}` return `401` when signed out; the pages show a sign-in prompt
- `GET /api/gyms` lists each gym with address, hours, total court count (`courtsApproximate` when it is an estimate) and the number of courts reservable online
- `GET /api/gyms/{id}` adds phone, email, website, open play text, reservation policy, lesson text, class levels, coaches and the reservable courts with their prices; unknown id → `404`, bad id → `400`
- **Court reservations** are the only thing booked online. Each court is a `providers` row with `gym_id`; booking, cancelling and the double-booking guards are unchanged
- **Open play** is information only: the price is paid at the gym's front desk
- **Group classes** and **private lessons** are information only, with the gym's phone, email and operating hours for enrollment; coaches are listed, not bookable
- One manager account per gym owns all of its courts. `GET /api/provider/services`, `/appointments` and `/slots` cover every court the account owns; a manager cannot create or remove slots on another account's courts (`403`)
- `GET /api/slots?gymId=` filters by gym; slot and appointment DTOs carry `gymName`
- The assistant has `listGyms` and `gymInfo` tools and names the gym with every court

## Demo data
Four gyms in `frontend/drizzle/seed.sql`: Bintang Badminton Fremont, Santa Clara and Burlingame,
and Bay Badminton Center Milpitas. Addresses, phones, hours, prices, policies and class levels
come from the gyms' public websites (read 2027-01-01) and may be outdated. ShuttleFlow is not
affiliated with them; every gym page says so. Coaches are invented, because the gyms publish none.
Court totals: Fremont 54 (the gym's figure), Milpitas 13 (third-party directory), Santa Clara 18
and Burlingame about 24 (supplied by the project owner).

## Not built
- Gym policies (booking deadlines, cancellation notice, extra-player fees, multi-hour discount) are shown as text, not enforced
- Class enrollment, lesson booking, online payment, memberships, location search
