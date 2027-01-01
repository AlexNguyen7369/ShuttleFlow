# Feature 15: Interface design
Status: implemented (2027-01-01)

The interface follows the conventions of large consumer products. Apple's store pages are the
main model; Microsoft Fluent 2, Google Material 3 and Airbnb were read to find what they share.
An earlier serif, text-only design was rejected by the project owner and is not used.

## Acceptance criteria
- Home page: a centred headline and a **Look for available gyms** dropdown of every partner gym. Choosing a gym shows its information on the same page. There is no "Browse open court slots" button on the home page
- Signed out, the dropdown is replaced by a sign-in button; the coverage notice ("Not all gyms in your area may be supported") is always shown
- Gym information order: name, address and a button to its open slots; then three tiles (court reservations, open play, contact and hours); then group classes and private lessons as tiles
- One action colour (blue). Green and red appear only on status and error text. The landing page also uses six light tints, one per kind of offering, each with a dark heading of the same hue
- Landing page, shown to everyone: totals (partner gyms, courts reservable online, open slots) from `GET /api`, six feature tiles, the three booking steps, the next four open slots from `GET /api/slots`, three example assistant requests, and (signed out only) the demo accounts. Gym details still need sign-in
- Works at 320px wide without sideways scrolling; keyboard focus is always visible

## Design values and where they come from
Values were read from live CSS or design-token files on 2027-01-01.

| Decision | Value | Source |
|---|---|---|
| Font | system sans-serif stack, 17px / 1.47, weights 400 and 600 | apple.com home CSS. Apple's SF Pro files are not licensed for other sites, so the system stack is used |
| Headings | 48 / 40 / 32px by width, weight 600; section heading 21px | apple.com/retail store page CSS |
| Colours | text `#1d1d1f`, secondary `#6e6e73`, surface `#f5f5f7`, hairline `#d2d2d7`, action `#0071e3`, link `#0066cc` | apple.com CSS |
| Content width | 980px, 692px at 1068px and below, 87.5% at 734px and below | apple.com/retail CSS |
| Buttons | filled pill; outlined pill for the secondary action; plain blue text for the rest | apple.com CSS |
| Fields | 56px high, 12px radius, 1px `#86868b` border, blue border on focus | apple.com/retail CSS |
| Tiles | `#f5f5f7`, 18px radius, no shadow | apple.com CSS |
| Store block | centred name, then address, hours as day and time rows | apple.com/retail/unionsquare |
| Errors | dark red text on a tinted bar | Apple field error (`#fff2f4`), Fluent 2 MessageBar |
| Focus | 2px blue outline | apple.com CSS; Fluent 2 and Material 3 also require a 2-3px ring |

Common ground across Apple, Fluent 2, Material 3 and Airbnb, all followed here: a system
sans-serif, near-black text with grey secondary text, white or near-white layers, 1px light
dividers, one saturated action colour, status shown as tinted background with dark text.

## Deliberately not copied
- Apple's fonts and icon glyphs (licence), 64-80px headlines, full-bleed imagery, scroll animations and the frosted navigation bar: they depend on Apple's photography and brand
- Fluent's 4px control radius and 32px controls: the Apple values were chosen for one consistent look

## Not checked
- No Apple time-slot picker or sign-in page could be read, so the slot list and sign-in form apply the same values by analogy
