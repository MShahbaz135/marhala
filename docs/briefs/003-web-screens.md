# Brief 003: the web screens

**You are the developer.** The lead builds `features/{shell,auth,tracking,orders,bookings,home}` and `src/{ui,lib}`; do not edit those (small bug in them? Say it in your report. Missing icon or word in `lib/words.ts`: you may add it). Work in `apps/web`. The API (114 routes) is ready: types are in `src/lib/api-types.ts`, and `api.get('/path/{id}', {id})`, `useGet`, `useList`, `useAction` are fully typed. Do not change the API.

**Hard rule: `docs/DESIGN.md`.** Read it first. `pnpm design:check` must pass. No approval is needed for a screen that follows it.

**Copy the style of** `features/orders/{words,list,detail}.ts(x)`: words in English and Arabic next to the feature (`both({en, ar})`, simple English, correct natural Arabic without diacritics), thin pages in `src/app/[locale]/(app)/…/page.tsx`, one `useAction` per form, `<Form error>` with `name` = the API field so server problems land on the right field, `refresh('/path')` after a change, `toast('Place saved')`. Adding and changing one thing happens in a `<Panel>` over the list. Something that cannot be undone uses `<Confirm>`. Reuse `src/ui`; build a new component only when nothing fits. Short code: no wrappers that add nothing.

Read: `docs/DESIGN.md`, `src/ui/*.tsx`, `src/lib/{app.tsx,api.ts,i18n.ts,words.ts}`, `src/features/orders/*`, `src/features/shell/shell.tsx` (the menu names every path).

## Screens (path: who)
1. **places** (shipper): list with search and city filter; panel to add/change: name, address, city, contact, and the position by a small map (`features/places/pick-map.tsx`): built-in SVG map from `features/tracking/geometry.ts` (`MAP`, `project`, `frame`), starts at the city, drag to move, buttons and wheel to zoom, a pin in the middle, the inner and outer circles drawn to scale, plus number fields for latitude, longitude and both radii that stay in step with the map. Remove with Confirm. CSV import (see 2).
2. **products** (shipper): list with search, category filter, archived tab; panel add/change with category, unit, price in SAR, weight; categories managed in a second panel; archive/restore. **CSV import** as a shared component `ui-parts/csv-import.tsx` used by places and products: choose or paste a file, a "Download an example" button that makes the header row and one example, then the result or a table of problems (row, field, problem).
3. **carriers** (shipper): tabs "My carriers" (approved list, add from a search panel over `/carriers`, remove) and "Groups" (carrier groups with their members, add, rename, change members, delete).
4. **browse** (carrier): open bookings as rows: route, pickup time, closes, vehicle type and count, goods, weight, my pay as the strongest number, urgent tag. Filters: from city, to city, vehicle type. A panel shows the booking with its stops (`StopList`) and one main button "Accept for SAR …" with Confirm. `already_taken` and `booking_closed` are shown clearly and the list loads again. After accepting: go to `/bookings/{id}`.
5. **drivers**, **vehicles** (carrier): list (search, active tab, expiry date in warning colour within 30 days, danger when expired), add/change panel, switch active, and a page `/drivers/[id]`, `/vehicles/[id]` with facts and documents (upload with `FileField`, kind, expiry, open, remove).
6. **papers** (carrier, staff): expiring documents, grouped "Expired" and "Soon", each links to its owner.
7. **company** (shipper, carrier; also when not approved yet): details, change panel (admins), documents with upload, state and the reason when rejected. **team** (admins): members, add, change role, block/unblock.
8. **profile** (all): name, email, language; change password. **notifications** (all): list with a readable sentence per type (types are in `apps/api/src/notifications/notify.ts`; `data` holds the values), link to the record, unread mark, "Mark all as read".
9. **invoices** (all): list; the whole row opens the PDF with `openFile`. **reports** (all; staff need `reports`): period, status and (staff) company filter; the summary as a few big numbers, orders per status as a simple bar list, top routes; the orders table with "Show more"; "Download for Excel" (`saveFile`).
10. **companies** (staff): tabs waiting/approved/rejected, kind filter, search; page `/companies/[id]` with facts, documents (open), approve, reject with a reason (`Confirm reason`), members are not shown. **users** (staff): search, block/unblock (`can(me,'users')`), "Sign in as" with a reason (`auth.loginAs`, then `mutate(() => true, undefined, {revalidate:true})` and go to `/home`; needs `can(me,'login_as')`).
11. **pricing** (staff): rates as a table (from, to, amount, changed) with a filter by city and a panel to set the rate of a pair; price settings: margin %, VAT %, pay per extra stop in SAR, with a worked example that updates while typing. Percent ↔ hundredths and SAR ↔ halalas without floating point errors (`Math.round`). Editing only with `can(me,'pricing')`.
12. **staff** (staff admin): list, add, role, permissions as checks with one plain sentence each, block. **activity** (needs `activity_log`): list with readable sentences, filter by kind of record. **messages** (staff admin): dummy SMS, email and push messages, search by recipient, with a notice that nothing is really sent. **settings**: the form of `/settings`, only editable with `can(me,'settings')`.

Hide what a person may not do; never show a button that always fails. Money inputs are SAR in the form and halalas in the API.

## Tests
`apps/web/e2e/screens.spec.ts` (Playwright; see `playwright.config.ts`; helper `e2e/helpers.ts` for signing in through the API: write it, the lead will use it too). For every screen: it opens in English and Arabic without a console error, has one `h1`, no horizontal page scroll at 1440 and 390 px, and axe finds no serious problem. Plus the main actions, once each: add a place, import products with one wrong row then a right file, add a carrier group, accept a booking, add a driver with a document, approve a company, set a rate, add a staff agent with one permission and see that he cannot do the rest, sign in as a shipper and come back.
Run with `CHROME_PATH=/opt/pw-browsers/chromium-1243/chrome-linux/chrome`(find the real path) and other databases: `TEST_DATABASE_URL=postgres://freight:freight@localhost:5440/agent_test TEST_REDIS_URL=redis://localhost:6390/8 pnpm test:browser e2e/screens.spec.ts`. If ports 3100 and 4100 are taken, the lead or QA is testing: wait a minute.
Look at your screens: take a screenshot of each new screen once (1440 and 390 wide, one of them in Arabic) and fix what looks wrong.

Before you finish: `npx tsc --noEmit`, `pnpm design:check`, your browser tests. Commit after each numbered point (`git -c user.name=freight -c user.email=dev@example.com commit`).

## Report (at most 25 lines)
What is done, what is left out and why, problems you saw in the API or the shared parts.
