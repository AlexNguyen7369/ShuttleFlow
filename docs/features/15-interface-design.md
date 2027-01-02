# Feature 15: Interface design
Status: implemented (2027-01-01)

The interface is built from **shadcn/ui** components on **Tailwind CSS**. shadcn/ui is not an npm
component library: its CLI copies component source into `frontend/components/ui/`, and every
component takes its colours from one set of CSS variables in `frontend/app/globals.css`.

Two earlier designs were replaced: a serif text-only design (rejected), and a hand-written
stylesheet modelled on Apple's store pages whose landing page used six tints and a gradient and
no longer matched the other pages.

## Acceptance criteria
- Home page: a centred headline and a **Look for available gyms** dropdown of every partner gym. Choosing a gym shows its information on the same page. There is no "Browse open court slots" button on the home page
- Signed out, the dropdown is replaced by a sign-in button; the coverage notice ("Not all gyms in your area may be supported") is always shown
- Landing page, shown to everyone: totals (partner gyms, courts reservable online, open slots) from `GET /api`, six feature cards, the three booking steps, the next four open slots from `GET /api/slots`, three example assistant requests, and (signed out only) the demo accounts. Gym details still need sign-in
- Gym information order: name, address and a button to its open slots; then three cards (court reservations, open play, contact and hours); then group classes and private lessons as cards
- The landing page's first screen is the headline, the gym picker and the three totals, shown large; each block below is its own scroll section
- Motion: the first screen's blocks fade and lift in on load, staggered; each lower section does the same the first time it scrolls into view (`app/reveal.js`, an IntersectionObserver). Choosing a gym scrolls its details into view. With "reduce motion" on, nothing animates and everything is visible at once
- Help chat: a fixed round button with a white sparkle icon (labelled "Ask ShuttleFlow" for screen readers and on hover) in the bottom right corner of every page opens a small chat panel; the minus icon or Escape collapses it and keeps the conversation until the page reloads
- Top bar, signed out: only **Assistant** (opens the help chat) and **Sign in**. Signed in: Gyms, Court slots, Assistant, plus My bookings (players) or Manage courts (gym managers)
- One palette on every page: neutral greys and one blue. No tints, gradients or per-section colours
- Works at 320px wide without sideways scrolling; keyboard focus is always visible; the booking dialog traps focus, closes on Escape and returns focus to the button that opened it

## Theme
| Variable | Value | Used for |
|---|---|---|
| `--background`, `--card` | white | page and cards |
| `--foreground` | near-black | text |
| `--muted-foreground` | mid grey | secondary text |
| `--border`, `--input` | light grey | card outlines, dividers, field borders |
| `--primary`, `--ring` | `#0071e3` | filled buttons, links, focus ring |
| `--success` | dark green | the "Booked" badge only |
| `--destructive` | red | cancel button, cancelled badge, error alerts |

Rule: pages and components use theme classes (`bg-primary`, `text-muted-foreground`, `border`);
no colour value is written outside `globals.css`.

## Setup
- `components.json`: style `radix-nova`, base colour Neutral, `"tsx": false` (pages are plain JavaScript), Radix UI primitives, Lucide icons
- Components in use: button, card, input, label, checkbox, native-select, dialog, table, badge, alert
- Add another with `npx shadcn@latest add <name>` from `frontend/`; the copied file is project code and may be edited
- Gym and filter pickers are `native-select` (a styled real `<select>`), so phones show their own picker

## Not included
- Dark mode (the `.dark` variables were removed)
- Slot and booking lists are rows, not the `table` component: rows stack on a phone, a table does not
