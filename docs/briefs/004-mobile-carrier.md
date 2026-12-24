# Brief 004: carrier mode in the mobile app

**Goal:** a carrier's dispatcher does his whole day on the phone: find work, accept it, choose driver and truck, see where the trucks are. Work only in `apps/mobile/src/carrier`, `apps/mobile/src/app` (new route files) and `apps/mobile/test`. The lead owns the rest; a small fix there is fine when you report it.

**Hard rule: `docs/DESIGN.md`.** Read `src/ui/index.tsx`, `src/driver/{home,words,trip}.tsx`, `src/lib/{app.tsx,api.ts,i18n.ts}` and copy their style: words in English and natural Arabic next to the feature, `useLoad`, `useAction`, `Screen` with one main action at the bottom. No new library.

## Screens (role `carrier_admin` and `carrier_member`)
A bottom bar (`src/carrier/bar.tsx`) with four places: Today, Find work, Orders, Map. The active one is an ink pill. The menu is the same button as in the driver app.
1. **Today** (`/`): what needs you (counts from `GET /dashboard`: orders without a driver, bookings to accept, free drivers, papers that expire) and the trucks on the road (`GET /tracking/live`) as rows with the current event (`EventLine`) and the arrival time. A company that is not approved sees only the state and the reason, and the text that documents are added on the web.
2. **Find work** (`/browse`): open bookings as cards: route (`StopRail` in the detail), pickup time, vehicles, weight, your pay as the biggest number. Detail page `/browse/[id]` with "Accept for SAR …" and a confirm drawer. `already_taken` and `booking_closed` clearly shown.
3. **Orders** (`/orders`): filter Need a driver / On the road / All, search, "Show more" on scroll. Page `/orders/[id]`: current event, stops, driver with call button, packages summary (`{a} of {b} delivered`), what happened. "Choose driver and vehicle" opens a drawer with free drivers (`/drivers/available`) and vehicles that fit (type and capacity, like `apps/web/src/features/orders/detail.tsx`).
4. **Map** (`/map`): the built-in map with `react-native-svg`: land, roads, trucks in the colour of their event, dashed when the last point is older than 10 minutes. Pinch and drag with `react-native-gesture-handler` + `react-native-reanimated`; two buttons for zoom and one for the whole country. Tap a truck: a card at the bottom with order number, current event, place, arrival time, "Updated …", call driver, open order. The pure map maths (`MAP`, `project`, `frame`) is in `apps/web/src/features/tracking/geometry.ts`: move those three and their helpers to `packages/map-data/src/draw.ts` and import them from there in both apps. It refreshes every 10 seconds (no WebSocket needed).
5. **Menu** (`/menu`): name, company, language, notifications page (`/notifications`, readable sentences per type for the types a carrier gets), sign out.
A shipper or staff user who signs in here sees one page: "Please use the website" with sign out.

## Check
`npx tsc --noEmit`, `node ../../scripts/design-check.mjs apps/mobile/src`, `npx vitest run`, `EXPO_OFFLINE=1 npx expo export --platform android --output-dir /tmp/exp-dev`. Look at every screen once in a browser at 390×844 in English and Arabic (start Expo web on port 8091 with `EXPO_PUBLIC_API_URL=http://localhost:4001`; the developer API allows only port 3001, so set `WEB_ORIGIN` to both when you start it) and accept a booking and assign a driver for real.
Commit after each point. **Report** (at most 20 lines).
