import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, boolean, date, doublePrecision, index, integer, jsonb, pgEnum, pgSchema, pgTable,
  type AnyPgColumn, primaryKey, serial, smallint, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

/* Rules for every table: money is whole halalas, time is UTC, names for people exist in English and Arabic. */
const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();
const money = (name: string) => bigint(name, { mode: 'number' });

export const userRole = pgEnum('user_role', ['staff_admin', 'staff_agent', 'shipper_admin', 'shipper_member', 'carrier_admin', 'carrier_member', 'driver']);
export const companyKind = pgEnum('company_kind', ['shipper', 'carrier']);
export const companyStatus = pgEnum('company_status', ['pending', 'approved', 'rejected']);
export const vehicleType = pgEnum('vehicle_type', ['flatbed', 'curtain', 'box', 'reefer', 'lowbed', 'pickup']);
export const bookingStatus = pgEnum('booking_status', ['needs_price', 'open', 'accepted', 'in_progress', 'completed', 'cancelled']);
export const bookingVisibility = pgEnum('booking_visibility', ['all', 'approved', 'groups', 'chosen']);
export const orderStatus = pgEnum('order_status', ['created', 'assigned', 'driver_accepted', 'loading', 'in_transit', 'delivered', 'partly_delivered', 'not_delivered', 'cancelled']);
export const stopKind = pgEnum('stop_kind', ['pickup', 'delivery']);
export const stopStatus = pgEnum('stop_status', ['pending', 'completed', 'failed', 'skipped']);
export const pickupStatus = pgEnum('pickup_status', ['pending', 'loaded', 'not_loaded']);
export const deliveryStatus = pgEnum('delivery_status', ['pending', 'delivered', 'damaged', 'refused', 'wrong_item', 'missing', 'undelivered']);
export const scanStage = pgEnum('scan_stage', ['pickup', 'delivery', 'stop']);
export const orderKind = pgEnum('order_kind', ['delivery', 'return']);
export const productUnit = pgEnum('product_unit', ['piece', 'box', 'carton', 'pallet', 'bag', 'roll', 'drum']);

// ---------- Identity ----------
export const users = pgTable('users', {
  id: id(),
  email: text('email'),
  phone: text('phone').notNull(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull(),
  companyId: uuid('company_id').references(() => companies.id),
  locale: text('locale').notNull().default('en'),
  blockedByStaff: boolean('blocked_by_staff').notNull().default(false), // the company cannot undo this
  permissions: text('permissions').array(), // staff agents only, such as `bookings:write`: see MODULES in common/access.ts. Admins may do everything.
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('users_email_key').on(sql`lower(${t.email})`), uniqueIndex('users_phone_key').on(t.phone), index('users_company_idx').on(t.companyId)]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull(),
  previousHash: text('previous_hash'),
  rotatedAt: at('rotated_at'),
  actorId: uuid('actor_id').references(() => users.id), // set when staff use "Login As"
  expiresAt: at('expires_at').notNull(),
  revokedAt: at('revoked_at'),
  createdAt: createdAt(),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const loginCodes = pgTable('login_codes', {
  id: id(),
  userId: uuid('user_id').references(() => users.id),
  purpose: text('purpose').$type<'login' | 'reset'>().notNull(),
  codeHash: text('code_hash').notNull(),
  triesLeft: smallint('tries_left').notNull().default(3),
  expiresAt: at('expires_at').notNull(),
  usedAt: at('used_at'),
  createdAt: createdAt(),
});

// ---------- Companies ----------
export const companies = pgTable('companies', {
  id: id(),
  kind: companyKind('kind').notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  crNumber: text('cr_number').notNull(),
  taxNumber: text('tax_number'),
  cityId: integer('city_id').references(() => cities.id),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  status: companyStatus('status').notNull().default('pending'),
  rejectionReason: text('rejection_reason'),
  decidedBy: uuid('decided_by'),
  decidedAt: at('decided_at'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('companies_cr_kind_key').on(t.crNumber, t.kind), index('companies_status_idx').on(t.status, t.kind)]);

export const companyDocuments = pgTable('company_documents', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  kind: text('kind').notNull(),
  fileId: uuid('file_id').notNull().references(() => files.id),
  expiresOn: date('expires_on'),
  createdAt: createdAt(),
}, (t) => [index('company_documents_company_idx').on(t.companyId)]);

export const approvedCarriers = pgTable('approved_carriers', {
  shipperId: uuid('shipper_id').notNull().references(() => companies.id),
  carrierId: uuid('carrier_id').notNull().references(() => companies.id),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.shipperId, t.carrierId] })]);

/** A shipper's own lists of carriers, such as "Cold chain" or "West coast". */
export const carrierGroups = pgTable('carrier_groups', {
  id: id(),
  shipperId: uuid('shipper_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('carrier_groups_name_key').on(t.shipperId, sql`lower(${t.name})`)]);

export const carrierGroupMembers = pgTable('carrier_group_members', {
  groupId: uuid('group_id').notNull().references(() => carrierGroups.id, { onDelete: 'cascade' }),
  carrierId: uuid('carrier_id').notNull().references(() => companies.id),
}, (t) => [primaryKey({ columns: [t.groupId, t.carrierId] }), index('carrier_group_members_carrier_idx').on(t.carrierId)]);

// ---------- Fleet ----------
export const drivers = pgTable('drivers', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  userId: uuid('user_id').notNull().unique().references(() => users.id),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  nationalId: text('national_id').notNull(),
  licenseNumber: text('license_number').notNull(),
  licenseExpiresOn: date('license_expires_on').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('drivers_national_id_key').on(t.nationalId), index('drivers_company_idx').on(t.companyId)]);

export const vehicles = pgTable('vehicles', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  plate: text('plate').notNull(),
  type: vehicleType('type').notNull(),
  capacityKg: integer('capacity_kg').notNull(),
  registrationExpiresOn: date('registration_expires_on').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('vehicles_plate_key').on(t.plate), index('vehicles_company_idx').on(t.companyId)]);

/** Papers of one driver or one vehicle: licence, registration, insurance. */
export const fleetDocuments = pgTable('fleet_documents', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  driverId: uuid('driver_id').references(() => drivers.id),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id),
  kind: text('kind').notNull(),
  fileId: uuid('file_id').notNull().references(() => files.id),
  expiresOn: date('expires_on'),
  createdAt: createdAt(),
}, (t) => [index('fleet_documents_company_idx').on(t.companyId), index('fleet_documents_driver_idx').on(t.driverId), index('fleet_documents_vehicle_idx').on(t.vehicleId)]);

// ---------- Places and products ----------
export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  nameEn: text('name_en').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
});

export type LatLng = { lat: number; lng: number };
export const locations = pgTable('locations', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  name: text('name').notNull(),
  address: text('address').notNull(),
  cityId: integer('city_id').notNull().references(() => cities.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  innerRadiusM: integer('inner_radius_m').notNull().default(1000),
  outerRadiusM: integer('outer_radius_m').notNull().default(2000),
  polygon: jsonb('polygon').$type<LatLng[]>(),
  contactName: text('contact_name'),
  contactPhone: text('contact_phone'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index('locations_company_idx').on(t.companyId)]);

export const productCategories = pgTable('product_categories', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('product_categories_name_key').on(t.companyId, sql`lower(${t.nameEn})`)]);

export const products = pgTable('products', {
  id: id(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  categoryId: uuid('category_id').references(() => productCategories.id, { onDelete: 'set null' }),
  unit: productUnit('unit').notNull().default('piece'),
  sku: text('sku').notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  barcode: text('barcode'),
  unitPriceHalalas: money('unit_price_halalas').notNull().default(0),
  weightGrams: integer('weight_grams'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('products_company_sku_key').on(t.companyId, t.sku)]);

// ---------- Pricing (rows are never edited: a change is a new row) ----------
export const deliveryRates = pgTable('delivery_rates', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  fromCityId: integer('from_city_id').notNull().references(() => cities.id),
  toCityId: integer('to_city_id').notNull().references(() => cities.id),
  amountHalalas: money('amount_halalas').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index('delivery_rates_pair_idx').on(t.fromCityId, t.toCityId, t.id)]);

export const priceSettings = pgTable('price_settings', {
  id: serial('id').primaryKey(),
  marginBps: integer('margin_bps').notNull(), // 1000 = 10%
  vatBps: integer('vat_bps').notNull(),
  extraStopHalalas: money('extra_stop_halalas').notNull().default(15000), // the carrier's pay for each stop after the first pickup and the first delivery
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: createdAt(),
});

/** Settings staff can change: see src/settings. A key that is missing uses its default. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<unknown>().notNull(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

// ---------- Bookings ----------
const stopColumns = () => ({
  seq: smallint('seq').notNull(),
  kind: stopKind('kind').notNull(),
  locationId: uuid('location_id').references(() => locations.id),
  // A copy, so a later edit of the saved location does not change old orders.
  name: text('name').notNull(),
  address: text('address').notNull(),
  cityId: integer('city_id').notNull().references(() => cities.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  innerRadiusM: integer('inner_radius_m').notNull(),
  outerRadiusM: integer('outer_radius_m').notNull(),
  polygon: jsonb('polygon').$type<LatLng[]>(),
  receiverName: text('receiver_name'),
  receiverPhone: text('receiver_phone'),
});

export const bookings = pgTable('bookings', {
  id: id(),
  number: bigserial('number', { mode: 'number' }).notNull().unique(),
  shipperId: uuid('shipper_id').notNull().references(() => companies.id),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  status: bookingStatus('status').notNull(),
  visibility: bookingVisibility('visibility').notNull().default('all'),
  vehicleType: vehicleType('vehicle_type').notNull(),
  vehicleCount: smallint('vehicle_count').notNull(),
  goodsDescription: text('goods_description').notNull(),
  weightKg: integer('weight_kg').notNull(),
  notes: text('notes'),
  isUrgent: boolean('is_urgent').notNull().default(false),
  pickupAt: at('pickup_at').notNull(),
  closesAt: at('closes_at').notNull(),
  deliverBy: at('deliver_by'),
  // The price is frozen here when the booking opens.
  carrierHalalas: money('carrier_halalas'),
  marginHalalas: money('margin_halalas'),
  vatHalalas: money('vat_halalas'),
  totalHalalas: money('total_halalas'),
  carrierId: uuid('carrier_id').references(() => companies.id),
  acceptedAt: at('accepted_at'),
  cancelledAt: at('cancelled_at'),
  cancelReason: text('cancel_reason'),
  createdAt: createdAt(),
}, (t) => [index('bookings_shipper_idx').on(t.shipperId, t.number), index('bookings_carrier_idx').on(t.carrierId, t.number), index('bookings_open_idx').on(t.status, t.closesAt)]);

export const bookingStops = pgTable('booking_stops', {
  id: id(),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  ...stopColumns(),
}, (t) => [uniqueIndex('booking_stops_seq_key').on(t.bookingId, t.seq)]);

export const bookingItems = pgTable('booking_items', {
  id: id(),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  vehicleNo: smallint('vehicle_no').notNull(),
  productId: uuid('product_id').references(() => products.id),
  sku: text('sku').notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  unitPriceHalalas: money('unit_price_halalas').notNull(),
  quantity: integer('quantity').notNull(),
  pickupSeq: smallint('pickup_seq').notNull().default(1), // the stops this item is loaded and unloaded at
  deliverySeq: smallint('delivery_seq').notNull().default(2),
}, (t) => [index('booking_items_booking_idx').on(t.bookingId)]);

export const bookingCarriers = pgTable('booking_carriers', {
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  carrierId: uuid('carrier_id').notNull().references(() => companies.id),
}, (t) => [primaryKey({ columns: [t.bookingId, t.carrierId] })]);

export const bookingGroups = pgTable('booking_groups', {
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  groupId: uuid('group_id').notNull().references(() => carrierGroups.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.bookingId, t.groupId] })]);

/** Today accepting creates one offer at the set price. Bidding later adds more offers per booking. */
export const offers = pgTable('offers', {
  id: id(),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  carrierId: uuid('carrier_id').notNull().references(() => companies.id),
  amountHalalas: money('amount_halalas').notNull(),
  status: text('status').$type<'accepted' | 'withdrawn'>().notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('offers_one_accepted_key').on(t.bookingId).where(sql`${t.status} = 'accepted'`)]);

// ---------- Orders ----------
export const orders = pgTable('orders', {
  id: id(),
  number: bigserial('number', { mode: 'number' }).notNull().unique(),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  kind: orderKind('kind').notNull().default('delivery'),
  parentId: uuid('parent_id').references((): AnyPgColumn => orders.id), // a return order points to the order it came from
  vehicleNo: smallint('vehicle_no').notNull(),
  shipperId: uuid('shipper_id').notNull().references(() => companies.id),
  carrierId: uuid('carrier_id').references(() => companies.id),
  driverId: uuid('driver_id').references(() => drivers.id),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id),
  status: orderStatus('status').notNull().default('created'),
  acceptedAt: at('accepted_at'),
  completedAt: at('completed_at'),
  // Only for a return that staff decided to charge. Normal freight is priced on the booking.
  returnCarrierHalalas: money('return_carrier_halalas'),
  returnMarginHalalas: money('return_margin_halalas'),
  returnVatHalalas: money('return_vat_halalas'),
  returnTotalHalalas: money('return_total_halalas'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('orders_booking_vehicle_key').on(t.bookingId, t.vehicleNo).where(sql`${t.kind} = 'delivery'`),
  uniqueIndex('orders_one_return_key').on(t.parentId),
  // A driver holds only one accepted, unfinished order. The database enforces it.
  uniqueIndex('orders_one_active_per_driver').on(t.driverId).where(sql`${t.status} in ('driver_accepted','loading','in_transit')`),
  uniqueIndex('orders_one_active_per_vehicle').on(t.vehicleId).where(sql`${t.status} in ('driver_accepted','loading','in_transit')`),
  index('orders_shipper_idx').on(t.shipperId, t.number), index('orders_carrier_idx').on(t.carrierId, t.number), index('orders_status_idx').on(t.status),
]);

export const orderStops = pgTable('order_stops', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  ...stopColumns(),
  status: stopStatus('status').notNull().default('pending'),
  arrivedAt: at('arrived_at'),
  completedAt: at('completed_at'),
  receivedBy: text('received_by'),
  failedAttempts: smallint('failed_attempts').notNull().default(0),
}, (t) => [uniqueIndex('order_stops_seq_key').on(t.orderId, t.seq)]);

export const packages = pgTable('packages', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  stopId: uuid('stop_id').notNull().references(() => orderStops.id), // where it is delivered
  pickupStopId: uuid('pickup_stop_id').notNull().references(() => orderStops.id),
  pieceNo: integer('piece_no').notNull(),
  code: text('code').notNull().unique(),
  printedCode: text('printed_code'), // a return keeps the label of the first order, so nothing is printed again
  sku: text('sku').notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  pickupStatus: pickupStatus('pickup_status').notNull().default('pending'),
  pickupReason: text('pickup_reason').references(() => exceptionReasons.code),
  deliveryStatus: deliveryStatus('delivery_status').notNull().default('pending'),
  deliveryReason: text('delivery_reason').references(() => exceptionReasons.code),
}, (t) => [uniqueIndex('packages_piece_key').on(t.orderId, t.pieceNo)]);

export const exceptionReasons = pgTable('exception_reasons', {
  code: text('code').primaryKey(),
  stage: scanStage('stage').notNull(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  resultStatus: text('result_status').notNull(),
  requiresPhoto: boolean('requires_photo').notNull().default(false),
  requiresNote: boolean('requires_note').notNull().default(false),
  goesBack: boolean('goes_back').notNull().default(false),
  isFinal: boolean('is_final').notNull().default(false), // stage "stop": no second attempt
});

/** The driver was at a delivery stop and could not deliver there. */
export const stopAttempts = pgTable('stop_attempts', {
  id: id(),
  clientKey: uuid('client_key').notNull().unique(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  stopId: uuid('stop_id').notNull().references(() => orderStops.id),
  attemptNo: smallint('attempt_no').notNull(),
  reasonCode: text('reason_code').notNull().references(() => exceptionReasons.code),
  note: text('note'),
  photoId: uuid('photo_id').references(() => files.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  occurredAt: at('occurred_at').notNull(),
}, (t) => [uniqueIndex('stop_attempts_no_key').on(t.stopId, t.attemptNo), index('stop_attempts_order_idx').on(t.orderId), index('stop_attempts_photo_idx').on(t.photoId)]);

/** History: a scan is never edited. A correction is a new row. `clientKey` makes a repeated send count once. */
export const packageScans = pgTable('package_scans', {
  id: id(),
  clientKey: uuid('client_key').notNull().unique(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  packageId: uuid('package_id').notNull().references(() => packages.id),
  stage: scanStage('stage').notNull(),
  reasonCode: text('reason_code').references(() => exceptionReasons.code),
  note: text('note'),
  photoId: uuid('photo_id').references(() => files.id),
  method: text('method').$type<'camera' | 'manual'>().notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  scannedBy: uuid('scanned_by').notNull().references(() => users.id),
  scannedAt: at('scanned_at').notNull(),
  receivedAt: at('received_at').notNull().defaultNow(),
}, (t) => [index('package_scans_order_idx').on(t.orderId)]);

export const proofs = pgTable('proofs', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  stopId: uuid('stop_id').notNull().references(() => orderStops.id),
  kind: text('kind').$type<'photo' | 'signature'>().notNull(),
  fileId: uuid('file_id').notNull().references(() => files.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  createdAt: createdAt(),
}, (t) => [index('proofs_order_idx').on(t.orderId), index('proofs_file_idx').on(t.fileId)]);

export const orderEvents = pgTable('order_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id),
  type: text('type').notNull(),
  actorId: uuid('actor_id').references(() => users.id),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  occurredAt: at('occurred_at').notNull().defaultNow(),
}, (t) => [index('order_events_order_idx').on(t.orderId, t.occurredAt)]);

/** One invoice per finished booking, and one per return that has a price. Never edited. */
export const invoices = pgTable('invoices', {
  id: id(),
  number: bigserial('number', { mode: 'number' }).notNull().unique(),
  kind: orderKind('kind').notNull().default('delivery'),
  bookingId: uuid('booking_id').notNull().references(() => bookings.id),
  orderId: uuid('order_id').references(() => orders.id), // set for a return
  shipperId: uuid('shipper_id').notNull().references(() => companies.id),
  carrierId: uuid('carrier_id').notNull().references(() => companies.id),
  carrierHalalas: money('carrier_halalas').notNull(),
  marginHalalas: money('margin_halalas').notNull(),
  vatHalalas: money('vat_halalas').notNull(),
  totalHalalas: money('total_halalas').notNull(),
  issuedAt: at('issued_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('invoices_booking_key').on(t.bookingId).where(sql`${t.kind} = 'delivery'`), uniqueIndex('invoices_return_key').on(t.orderId), index('invoices_shipper_idx').on(t.shipperId, t.number), index('invoices_carrier_idx').on(t.carrierId, t.number)]);

/** What a person sees behind the bell. */
export const notifications = pgTable('notifications', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  type: text('type').notNull(),
  entity: text('entity').$type<'booking' | 'order' | 'company' | 'driver' | 'vehicle'>(),
  entityId: uuid('entity_id'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  readAt: at('read_at'),
  createdAt: createdAt(),
}, (t) => [index('notifications_user_idx').on(t.userId, t.id)]);

// ---------- Files, messages, admin ----------
export const files = pgTable('files', {
  id: id(),
  uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
  companyId: uuid('company_id').references(() => companies.id),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storageKey: text('storage_key').notNull(),
  createdAt: createdAt(),
});

/** Dummy SMS and email: messages stop here and are shown on the staff test page. */
export const outbox = pgTable('outbox', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  channel: text('channel').$type<'sms' | 'email' | 'push'>().notNull(),
  recipient: text('recipient').notNull(),
  template: text('template').notNull(),
  locale: text('locale').notNull(),
  subject: text('subject'),
  body: text('body').notNull(),
  createdAt: createdAt(),
}, (t) => [index('outbox_recipient_idx').on(t.recipient, t.id)]);

export const activityLog = pgTable('activity_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  actorId: uuid('actor_id').references(() => users.id),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('activity_log_entity_idx').on(t.entity, t.entityId)]);

// ---------- Tracking: kept in its own schema so it can move to its own database later ----------
// `tracking.pings` is split by day, which Drizzle cannot describe. See drizzle/*_tracking_partitions.sql.
export const tracking = pgSchema('tracking');

export type FencePlace = 'outside' | 'outer' | 'inner';
export type TripState = { fences: Record<string, FencePlace>; suspicious: number; suspect?: { lat: number; lng: number; at: number } };
export const lastPositions = tracking.table('last_positions', {
  orderId: uuid('order_id').primaryKey(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  speedKmh: doublePrecision('speed_kmh'),
  heading: doublePrecision('heading'),
  recordedAt: at('recorded_at').notNull(),
  state: jsonb('state').$type<TripState>().notNull(),
});

export const tripEvents = tracking.table('trip_events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  orderId: uuid('order_id').notNull(),
  stopId: uuid('stop_id').notNull(),
  type: text('type').$type<'approaching' | 'arrived' | 'departing' | 'left'>().notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  occurredAt: at('occurred_at').notNull(),
}, (t) => [uniqueIndex('trip_events_once_key').on(t.orderId, t.stopId, t.type, t.occurredAt)]);

