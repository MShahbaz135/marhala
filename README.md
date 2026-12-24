# Freight platform (working name: Marhala)

A new freight platform for Saudi Arabia. Shippers book trucks, carriers accept, drivers deliver, and everyone follows the truck on a live map. English and Arabic.

Everything runs on your computer. There is no real SMS, email or map service, and the program refuses to start with a database that is not on this computer.

## Start on Windows

You need these once:

1. **Node.js 22 or newer**: https://nodejs.org
2. **pnpm**: in PowerShell run `npm install -g pnpm@10.28.0`

You do not need Docker. `pnpm install` also brings PostgreSQL. It runs with its own data folder (`.local`) and port (5440), so another PostgreSQL on your computer is not touched. Redis has no normal Windows version, so a small replacement in `scripts/local-redis.mjs` does its work. It is only for development: a real server uses the real Redis.

If Docker is running, the project uses Docker for both.

**You had the first version in this folder?** Run `pnpm remove:old` once, then `pnpm install` and `pnpm db:reset`. It removes 17 replaced files. They stay in Git on `main`.

Put this folder in a new place, for example `D:\Project\marhala`. Do not put it inside another project. Then, in that folder:

```powershell
pnpm install
pnpm dev            # starts everything. The first time it also makes the database and adds demo data
```

In a second window:

```powershell
pnpm simulate       # drives the demo trucks, so you can see them move
```

| Open | Address |
|---|---|
| Web app | http://localhost:3000 |
| Mobile app in the browser, after `pnpm mobile:web` | http://localhost:8090 |
| Swagger, every API | http://localhost:4000/docs |
| The API as one file (for Postman) | `docs/openapi.json` |

### Demo accounts

The password is `demo-password-1` for everyone. The sign-in code is not sent by SMS. You see it on the sign-in page.

| Who | Phone |
|---|---|
| Staff | +966500000001 |
| Shipper | +966500000002 |
| Carrier | +966500000003 |
| Drivers | +966510000001 to +966510000008 |

### The mobile app

The app is for drivers and for carriers. It is made with React Native (Expo).

**Look at it first in the browser.** Keep `pnpm dev` open and run in a second window:

```powershell
pnpm mobile:web     # then open http://localhost:8090 and make the window as narrow as a phone
```

Sign in as a driver, for example `+966510000007`. You are not in Saudi Arabia at the warehouse, so use the **test mode**: open the menu (top corner) and choose a stop. The phone then says that it stands there, and you can scan (type the code) and finish the stop. The test mode does not exist in a release build.

**On a real phone** you need a development build once, because the GPS in the background does not work inside the "Expo Go" app:

1. Install [Android Studio](https://developer.android.com/studio), connect the phone with a cable and switch on USB debugging.
2. Run `pnpm --filter @freight/mobile android`. The first time takes 10 to 20 minutes.
3. Phone and computer must be in the same Wi-Fi. Windows may ask about the firewall: allow ports 4000 and 8081 for private networks.

An iPhone build needs a Mac or Expo's cloud service. Before the first release in a store, change the two IDs `com.example.freight` in `apps/mobile/app.config.ts` and set `EXPO_PUBLIC_API_URL` to the real server.

### Try an API in Swagger

1. `POST /v1/auth/login` with a phone and the password. Copy the `challengeId`.
2. `GET /v1/dev/messages` shows the code.
3. `POST /v1/auth/verify-code` with both. Copy the `accessToken`.
4. Press **Authorize** at the top and paste the token.

### If something goes wrong

- **A line that starts with `[X]`** says what is missing and what to do. Then run `pnpm dev` again.
- **You want to use your own PostgreSQL programs**: add `POSTGRES_BIN=<the folder with pg_ctl.exe>` to `.env`.
- **A port is in use**: this project uses 3000, 4000, 5440 and 6390 (and 8081 or 8090 for the mobile app). The tests also use 3100, 4100 and 4200.
- **Start again with fresh demo data**: `pnpm db:reset`. This deletes all data in this project's local database. Add `--history` (`pnpm db:reset --history`) for an invented year before today, so that the graphs are full.
- **Stop PostgreSQL and Redis**: `pnpm services:stop`. They keep running after you close `pnpm dev`, and your data stays.
- **You start using Docker later**: the project stays with `.local` as long as that folder exists. Stop the services and delete the folder to move to Docker with new demo data.

## Tests

| Command | What it checks |
|---|---|
| `pnpm test` | All API rules with a real local database, the web logic, and the offline and trip logic of the mobile app |
| `pnpm design:check` | No colour, font or size outside the approved design |
| `pnpm test:browser` | Every screen in a real browser: English and Arabic, desk and phone, contrast and keyboard, and the main work from booking to driver. First time only: `pnpm --filter @freight/web exec playwright install chromium` |
| `pnpm test:load` | 1,000 trucks send GPS while people book |
| `pnpm test:all` | Everything above, and the types |

Tests use their own databases (`freight_test`, `freight_e2e_test`, `freight_load_test`). Your own data is never touched.

## Where things are

| Folder | What |
|---|---|
| `apps/api` | The API and the GPS worker (NestJS). One folder per subject: `bookings`, `orders`, `tracking`… |
| `apps/web` | The web app (Next.js). `src/features` has one folder per subject, `src/ui` the shared parts |
| `apps/mobile` | The mobile app (Expo). `src/driver`, `src/carrier`, and `src/lib` with the offline work and the GPS |
| `packages/brand` | **Name, order prefixes, colours and fonts. Change the brand only here** |
| `packages/map-data` | The built-in map |
| `packages/api-types` | Types of every API, made by `pnpm openapi` |
| `docs/DESIGN.md` | **The approved design rule** for web, mobile and papers |
| `docs` | The API file and the task briefs |
| `docs/HANDOVER.md` | **Where the work stands, decisions, known traps and open points** |
| `AGENTS.md` | Rules for every AI agent that works on this code. `CLAUDE.md` loads it in Claude Code |

### Change the brand

Edit `packages/brand/src/identity.ts` (name, prefixes) and `theme.ts` (colours, font, sizes, corners, motion). Web, mobile, labels and invoices follow. The browser tests run with a second, invented brand, so a name typed by hand somewhere else makes them fail.

### How a GPS point travels

Phone → API (checks and queues it in Redis, about 2 ms) → GPS worker (saves it, checks arrivals) → open maps through a WebSocket. Booking never waits for GPS.
