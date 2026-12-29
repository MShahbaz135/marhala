# Rules for every AI agent in this repository

**Read `docs/HANDOVER.md` first.** It says where the work stands, what the owner decided and what is open. Update it when you finish.

This is a new freight platform. The working name is Marhala, but the code name is `freight`.

## Never
- Never open, copy from or connect to any other project (including Dilgo or OpenPort), server or database. Everything runs on this computer.
- Never write the brand name, a colour or a font outside `packages/brand`.
- **Never break the design rule: `docs/DESIGN.md`.** It is approved and final for web, mobile and papers. `pnpm design:check` must pass. New screens need no approval when they follow it.
- Never show a status such as Late, On time or No signal. Show the current event.
- Never build SQL from request text. Use Drizzle or the `sql` tag with parameters.
- Never put a real key or password in a file. `.env` stays out of Git.

## Always
- Money is whole halalas, time is UTC, and people see names in English and Arabic.
- Every route has `@Allow(...)`, `@AllowPending(...)` or `@Public()`, and `@Doc(...)`. A route without them is refused, and a test fails.
- Somebody else's record answers 404 `not_found`, never 403, so its existence is not revealed.
- Errors use `AppError` with a code from `src/common/errors.ts`, with text in English and Arabic.
- One service owns its tables. Several writes that belong together go in one `db.tx(...)`.
- Changes by staff are written with `logActivity`, and the route has `@Needs('<module>:<read|write|delete>')`. The modules are in `src/common/access.ts`.
- A staff admin may do everything. So a route of a shipper or carrier is also open for staff, with `@OnBehalf('shipper' | 'carrier', { log })`: staff add `?companyId=`, and the service works for that company. A test fails when a route is forgotten.
- People are told with `notify` (the bell). SMS, email and push go through `Messenger`, which only saves them: nothing is really sent.
- `src/bookings` is the example to copy: service, controller, DTOs made from Zod.

## One task
1. Read the brief in `docs/briefs`. Change only the files it names.
2. Write the code and its tests. Tests use the real local PostgreSQL and Redis, not mocks.
3. `pnpm --filter @freight/api typecheck` and `pnpm --filter @freight/api test` must pass.
4. Report what you built, what you were unsure about and any rule you could not follow.
