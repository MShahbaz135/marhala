# Handover

Last change: 29 December 2026. **Start here, then read `AGENTS.md` (rules) and `docs/DESIGN.md` (design rule).** `README.md` says how to start the project and which commands exist.

## Where we are

Marhala (temporary name) is a freight platform for Saudi Arabia: shippers book trucks, carriers accept, drivers deliver, everyone follows the truck on a live map. Web, mobile app, API and database are built and work on one computer. Nothing is online yet.

| Phase of the plan | State |
|---|---|
| 0 to 6: accounts, companies, fleet, places, products, prices, bookings, driver trip, live tracking, several stops, returns, invoices, reports, staff tools, carrier mode on the phone | Built and tested on a computer |
| Real phone: camera, GPS in the background for 8 hours, install on Android | **Not tested. This is the next step** |
| 7: security test, backup test, pilot customers, app stores, real server | Not started |

Tests on 29 December: 325 API, 40 logic (web and mobile) and 96 browser tests pass, on the owner's Windows PC. The load test with 1,000 trucks passed on Linux and has not been run on Windows. The mobile app has not been started on Windows.

## The owner

- One developer who is learning. English is his second language: **use short, simple sentences**, give exact commands for PowerShell, one per line, and say honestly what is not tested.
- His PC: Windows, folder `D:\Project\My Projects\marhala`, no Docker (virtualization is off), little free disk space.
- He wants the cheapest way to use agents: a strong model leads and reviews, a cheaper model writes most code, one agent tests as QA. The briefs of that work are in `docs/briefs`.

## Decisions of the owner (do not change them without asking)

- An entirely new project. Never touch, connect to or copy from his other project "Dilgo". No old users or data are imported.
- The design "Open sky" is final for web and mobile. New screens need no approval if they follow `docs/DESIGN.md`.
- The pages before sign-in show trucks on roads from above, with the form on a white card (24 December, chosen from four designs). It replaces the desert picture. It is the only picture in the product, and the only thing that moves for decoration: see "Picture" in `docs/DESIGN.md`.
- Every order card shows the order number and the **current event**. No Late, On time or No signal.
- **Rights of our own team (24 December):** the super admin (`staff_admin`) may see and do everything, also for every shipper and carrier: add companies, bookings, places, products, drivers and vehicles. He gives each team member (`staff_agent`) read, write and delete for each part. "Delete" is taking away: cancel, reject, block, switch off, archive or remove. History always stays. Only a super admin manages the team.
- **New booking (29 December):** the first stop is always the pickup and the last one the delivery; people add stops only between them. The address fields are open: any text, with its point on the map. Saved places are not offered there, only addresses that were used in an earlier booking.
- **Design of the new booking page (29 December):** design 3, "Route on top". The addresses stand in one row, a wide map with the route is under them, and the bar with the price and the Book button is always in sight. **No pictures of vehicles**, only their names. Pickup and delivery take any date and time.
- Name, logo, colours and font must stay easy to change (`packages/brand`).
- Fixed price now. Leave room for bidding later.
- English and Arabic, left to right and right to left.
- GPS: a point every 30 seconds while driving, kept for 90 days. The web map moves without a refresh.
- SMS, email and push are dummies. Do not connect a real service, and never use the one from Dilgo.
- Maps: the built-in map for now. Google Maps is allowed later, only with daily limits so that there is no bill.
- Payment, insurance and ratings come after the first release.
- Everything runs locally. No real server until he asks.

## How it is built

`README.md` has the folder list. The important ideas:

- **API** (`apps/api`): NestJS, Drizzle, PostgreSQL. A second process, the worker, saves GPS points from a Redis stream and finds arrivals. Live changes go to browsers through Socket.IO (`/live`).
- **Web** (`apps/web`): Next.js and Tailwind. `src/ui` has all shared parts, `src/lib/app.tsx` has reading, lists, saving and `refresh()`.
- **Rights** (`apps/api/src/common/access.ts`): `MODULES` is the full list, `@Needs` protects a route, `@OnBehalf` lets staff work for one company (`?companyId=`) under their own name, and the activity log is written by itself. On the web: `can`, `may` and `useRights` in `src/lib/app.tsx`, the menu and closed pages (`SEES`) in `features/shell/shell.tsx`, and `ForCompany` and `useWork` in `src/ui-parts/for-company.tsx`. A new part needs a line in `MODULES`, its words in `features/staff/team.tsx`, and a line in `SEES`.
- **Mobile** (`apps/mobile`): Expo. The driver's work is saved in `src/lib/outbox.ts` first and sent later, so it works without internet. `src/lib/trip.ts` decides the next step. Files that end in `.web.ts` are only for the browser version.
- **Types**: `pnpm openapi` writes `docs/openapi.json` and `packages/api-types`. Run it after every API change.
- **Database change**: edit `apps/api/src/db/schema.ts`, run `pnpm --filter @freight/api db:generate`, and never edit an old file in `drizzle/`.
- **Texts**: beside each feature in `words.ts`, always English and Arabic. Field messages of the server also need Arabic in `src/common/problems.ts`; a test finds missing ones. Counted words use `{n|package|packages}`.

## Traps we already met

1. **`Cannot find module '../lightningcss.win32-x64-msvc.node'` on Windows.** `pnpm install` skipped three Windows packages without a message. On this PC they were put into `node_modules` by hand (`lightningcss-win32-x64-msvc`, `@expo/modules-macros-win32-x64`, `@noxcturnal/noxcturnal-win32-x64-msvc`). `scripts/missing-packages.mjs` now names them if it happens again. If `node_modules` is deleted, run `pnpm install` again and watch for that message.
2. **Redis on Windows** is `scripts/local-redis.mjs`, a small replacement for development. A new Redis command must be added there too. A real server needs real Redis.
3. **The project folder was lost once** (24 December) with its Git history. There is no online copy unless the owner made one. Remind him to push to a private repository.
4. `refresh('/orders')` must also reach endless lists. SWR hides their keys, so `refresh` reads them itself.
5. After "Sign in as", a reload returns staff to their own account on purpose. The token is never stored.
6. Never put a React hook after an early `return` in `features/shell/shell.tsx`. The production build shows only an empty error page.
7. Tests that send GPS points need times later than the demo points, and no jump faster than a truck can drive.
8. Run the load test alone. Other work on the same computer makes it fail.
9. PostgreSQL refuses to start for the Linux user `root`.
10. The demo data starts today, so graphs are almost empty. `pnpm db:reset --history` **deletes the local data** and makes demo data with an invented year before today.
11. All demo drivers and most demo vehicles are on a trip. A test that chooses or switches one off must add its own.
12. The browser tests use a second, invented brand and their own database. A brand name typed by hand makes them fail.

## Open points

**Now: small fixes and a nicer look, screen by screen (the owner asked for this before the phone test)**
- Done: the sign-in, sign-up and forgot pages (moving roads, card, a button that shows the password, six boxes for the code).
- Done: the dashboard (`apps/web/src/features/home`), design "Widgets": number cards, graphs and rings for 7 days, 8 weeks or 12 months, without a map. Its numbers come from `GET /dashboard/graphs` (`apps/api/src/reports/graphs.ts`). The phone app still uses the old `/dashboard`.
- Done: the booking list (`apps/web/src/features/bookings/list.tsx`). No price and no vehicle type. Pickup and delivery are two columns, each with the place and its address, two lines at most. It shows the plate, the driver, the pickup date with the time, and pages of 10. The order list has the same pages. `usePages` and `useListAddress` do the work on the web; `GET /orders` gives pages by `page` for the web and by `cursor` for the phone app (`eitherPageOf`). The other lists still have "Show more".
- Done: rights for the team, and staff can do all the work of a shipper or carrier (24 December). The old yes/no rights are changed by `drizzle/0006_module_permissions.sql`; `pnpm dev` runs it. An agent who had "Companies" can now also add and change companies.
- Done: the addresses of the new booking (29 December). `address-field.tsx` and `address.ts` in `apps/web/src/features/bookings`, `GET /bookings/addresses`, and `packages/map-data/src/address.ts` (one line of text becomes a name and an address; the nearest city decides the price). `POST /bookings` takes `address`, `lat` and `lng`, or a `locationId`, which only the CSV import still uses.
- Done: the new booking page in design 3 (29 December). `form.tsx` and `route-map.tsx` in `apps/web/src/features/bookings`, and `Pills` in `src/ui/form.tsx`. A press on the wide map opens the exact map at that place. "Carriers can accept until" follows the pickup time until the person types it. The server refuses a pickup in the past, at the pickup field.
- **Waiting for the owner:** suggestions of real streets, and a map with streets, need an online map service (Google Maps with daily limits, or OpenStreetMap). Today the field knows only used addresses and our cities, and the built-in map shows only the coast, borders, highways and cities.

**Next**
1. Start the mobile app on a real Android phone (`README.md`, "On a real phone") and do one full trip: scan with the camera, photo, signature, no internet for a while, screen off while driving.
2. Run the load test on the Windows PC. The browser tests there need `$env:CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe"` first.

**Fixed, but not checked again by QA**
- The Finish button of the driver says what is missing; a closed or taken booking is told once; short Arabic tab name; the waiting page of a new company looks again by itself; a wrong file in CSV import is named.
- The sign-in page no longer repeats an internal key (24 December).

**Never tested**
- Pinch zoom on the phone map, English at 360 px on the carrier screens, saving a changed role of a colleague, an iPhone.

**Known and accepted for now**
- Leaving the new booking form loses what was typed.
- A pickup or delivery far from every city still gets the price of the nearest one.
- Uploaded files are in a local folder (`apps/api/storage`). A real server needs file storage.
- `com.example.freight` in `apps/mobile/app.config.ts` must change before a store release.
- Legal name, support email and support phone in `packages/brand/src/identity.ts` are examples.

**Before a real server**
- Real SMS, email and push in `apps/api/src/notifications/messenger.ts`, security test, backup and restore test, Arabic review by a native speaker, and a check of the invoice against the Saudi e-invoicing rules (not done).

## Before you say that something is finished

```powershell
pnpm typecheck
pnpm design:check
pnpm test
pnpm test:browser
```

Then update this file: the date, the state, new traps, and open points. Keep it short.

## Documents of the owner (only he can open them)

- New booking designs: https://claude.ai/artifact/CsvsFHNoEAWxpFLFo3cQG5
- Plan: https://claude.ai/artifact/Nc35ZYLDFHXN5pjwE3zaV7
- Design: https://claude.ai/artifact/18FxrHYNErsvykYNWJ1ccX
