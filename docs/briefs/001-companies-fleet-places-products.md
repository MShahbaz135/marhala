# Brief 001: companies, fleet, places, products

**Goal:** the master data APIs. All tables already exist in `apps/api/src/db/schema.ts`. Do not change the schema.

**Work in** `apps/api`. Read first: `AGENTS.md`, `src/db/schema.ts`, `src/common/*.ts`, `src/bookings/*`, `src/pricing/*`, `src/files/files.ts`, `test/helpers.ts`, `test/smoke.test.ts`.

**Create** `src/companies/companies.ts`, `src/fleet/fleet.ts`, `src/places/places.ts`, `src/products/products.ts` (service + DTOs + controller in one file each, or split if over 250 lines), and `test/companies.test.ts`, `test/fleet.test.ts`, `test/places.test.ts`, `test/products.test.ts`.
**Edit** only `src/app.module.ts` (add controllers and providers) and, if a new error code is truly needed, `src/common/errors.ts`. Do not touch other files. Another person is adding other test files at the same time.

**Run tests on your own database**, so runs do not disturb each other:
`TEST_DATABASE_URL=postgres://freight:freight@localhost:5440/agent_test TEST_REDIS_URL=redis://localhost:6390/8 npx vitest run test/companies.test.ts test/fleet.test.ts test/places.test.ts test/products.test.ts`

## Routes

### Companies (tag `Companies`)
| Route | Who | Rule |
|---|---|---|
| `GET /companies?kind&status&search&cursor&limit` | staff | newest first, search in both names and CR number |
| `GET /companies/:id` | staff; a member of that company (AllowPending) | others 404. Includes documents |
| `PATCH /companies/:id` | company admin of that company (AllowPending) | nameEn, nameAr, phone, email, taxNumber, cityId. `crNumber` and `kind` can never change. A **rejected** company that edits its data goes back to `pending` |
| `POST /companies/:id/approve` | staff | only from `pending` or `rejected`, else `wrong_step`. Email the company with template `company_approved`. `logActivity`. Clears rejectionReason |
| `POST /companies/:id/reject` | staff | body `reason` 5-300. From `pending` or `approved`. Email with `company_rejected` and the reason. `logActivity`. A rejected company cannot book at once: this already works through the access guard, so prove it with a test |
| `POST /companies/:id/documents` | company admin of that company (AllowPending) | `kind` one of commercial_registration, tax_certificate, transport_licence, other; `fileId` must be uploaded by the same user (`FilesService.mustOwn(db, actor, ids, false)`); `expiresOn` optional date |
| `GET /companies/:id/members`, `POST /companies/:id/members` | company admin of that company | POST creates a user with role `shipper_member` or `carrier_member` (matching the kind) or the matching `_admin`; body fullName, phone, email, password (min 10), role `admin` or `member`, locale. Status 201. Never return the password hash |
| `PATCH /companies/:id/members/:userId` | company admin of that company | `isActive`, `role`. Cannot change yourself (`forbidden`). Blocking a user stops their open session at once: prove it with a test |
| `GET /approved-carriers`, `PUT /approved-carriers/:id`, `DELETE /approved-carriers/:id` | shipper | the shipper's approved carriers; PUT is repeatable; the carrier must exist, be kind carrier and approved, else 404 |
| `GET /carriers?search&cursor&limit` | shipper, staff | approved carriers only: id, nameEn, nameAr, cityId. Used to choose carriers |

### Fleet (tag `Fleet`)
| Route | Who | Rule |
|---|---|---|
| `GET /drivers?search&active&cursor&limit`, `GET /drivers/:id` | carrier, staff | carriers see only their own |
| `POST /drivers` | carrier | creates the user (role `driver`, same company) and the driver in one transaction. fullName, phone, nationalId (10 digits, starts with 1 or 2), licenseNumber, licenseExpiresOn (not in the past in Riyadh: `todayInRiyadh()`), password (min 10), locale. 201 |
| `PATCH /drivers/:id` | carrier | fullName, licenseNumber, licenseExpiresOn, isActive. A driver with an active order (statuses in `ACTIVE` from `src/orders/steps.ts`) cannot be made inactive: `driver_busy` |
| `GET /drivers/available?orderId` | carrier | active, licence valid today, no active order. Each row also has `assignedCount` (orders in status `assigned`) |
| `GET /vehicles`, `GET /vehicles/:id`, `POST /vehicles`, `PATCH /vehicles/:id` | carrier (staff may read) | plate: upper case, single spaces, unique; type; capacityKg 100-100000; registrationExpiresOn not in the past; isActive. A vehicle on an active order cannot be made inactive: `not_available` |

`/drivers/available` must be declared before `/drivers/:id`. The `orderId` parameter is optional: leave it out if it adds nothing.

### Places (tag `Places`)
| Route | Who | Rule |
|---|---|---|
| `GET /cities` | everybody signed in, also pending companies and drivers | sorted by English name |
| `GET /locations?search&cityId&cursor&limit`, `GET /locations/:id`, `POST /locations`, `PATCH /locations/:id`, `DELETE /locations/:id` | shipper, own only | name, address, cityId (must exist, else 404), lat, lng, innerRadiusM 50-10000 (default 1000), outerRadiusM (default 2000, must be larger than inner, also after a PATCH that sends only one of them), polygon optional 3-100 points, contactName, contactPhone. DELETE sets `isActive = false`; it then disappears from lists and cannot be booked, and old orders keep their copy |

### Products (tag `Products`)
| Route | Who | Rule |
|---|---|---|
| `GET /products?search&archived&cursor&limit`, `GET /products/:id`, `POST /products`, `PATCH /products/:id` | shipper, own only | sku (trimmed, upper case, unique per company: 409 `already_exists`), nameEn, nameAr, barcode, unitPriceHalalas, weightGrams, isActive (archive and restore). A duplicate SKU in another company is fine |
| `POST /products/import` | shipper | body `{ csv: string }` up to 1 MB and 2000 rows, header `sku,nameEn,nameAr,barcode,unitPriceSar,weightKg`. Quoted fields with commas, quotes and new lines must work. Price `12.55` becomes 1255 without floating point error. Upserts by SKU. **All or nothing**: if any row is wrong, save nothing and answer 400 `validation` with `details: [{ row, field, problem }]`. Returns `{ created, updated }` |

## Tests must prove, for each area
- the normal path, every rule in the tables above, each error code
- another company gets 404 for read, change and delete
- the wrong role gets 403, no login gets 401
- pages: `cursor` returns every row exactly once
- text with quotes, `%`, `_` and Arabic works in search, and `%` does not match everything

Search must escape `%`, `_` and `\` (see `AdminController.users`).
