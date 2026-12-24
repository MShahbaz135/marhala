CREATE TYPE "public"."order_kind" AS ENUM('delivery', 'return');--> statement-breakpoint
CREATE TYPE "public"."product_unit" AS ENUM('piece', 'box', 'carton', 'pallet', 'bag', 'roll', 'drum');--> statement-breakpoint
ALTER TYPE "public"."booking_visibility" ADD VALUE 'groups' BEFORE 'chosen';--> statement-breakpoint
ALTER TYPE "public"."delivery_status" ADD VALUE 'undelivered';--> statement-breakpoint
ALTER TYPE "public"."scan_stage" ADD VALUE 'stop';--> statement-breakpoint
ALTER TYPE "public"."stop_status" ADD VALUE 'failed';--> statement-breakpoint
ALTER TYPE "public"."stop_status" ADD VALUE 'skipped';--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_groups" (
	"booking_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	CONSTRAINT "booking_groups_booking_id_group_id_pk" PRIMARY KEY("booking_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "carrier_group_members" (
	"group_id" uuid NOT NULL,
	"carrier_id" uuid NOT NULL,
	CONSTRAINT "carrier_group_members_group_id_carrier_id_pk" PRIMARY KEY("group_id","carrier_id")
);
--> statement-breakpoint
CREATE TABLE "carrier_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipper_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fleet_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"driver_id" uuid,
	"vehicle_id" uuid,
	"kind" text NOT NULL,
	"file_id" uuid NOT NULL,
	"expires_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" bigserial NOT NULL,
	"kind" "order_kind" DEFAULT 'delivery' NOT NULL,
	"booking_id" uuid NOT NULL,
	"order_id" uuid,
	"shipper_id" uuid NOT NULL,
	"carrier_id" uuid NOT NULL,
	"carrier_halalas" bigint NOT NULL,
	"margin_halalas" bigint NOT NULL,
	"vat_halalas" bigint NOT NULL,
	"total_halalas" bigint NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"entity" text,
	"entity_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stop_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_key" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"attempt_no" smallint NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"photo_id" uuid,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "stop_attempts_client_key_unique" UNIQUE("client_key")
);
--> statement-breakpoint
DROP INDEX "orders_booking_vehicle_key";--> statement-breakpoint
ALTER TABLE "booking_items" ADD COLUMN "pickup_seq" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_items" ADD COLUMN "delivery_seq" smallint DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "exception_reasons" ADD COLUMN "is_final" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_stops" ADD COLUMN "failed_attempts" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "kind" "order_kind" DEFAULT 'delivery' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_carrier_halalas" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_margin_halalas" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_vat_halalas" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_total_halalas" bigint;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "pickup_stop_id" uuid;--> statement-breakpoint
UPDATE "packages" p SET "pickup_stop_id" = s.id FROM "order_stops" s WHERE s.order_id = p.order_id AND s.kind = 'pickup';--> statement-breakpoint
ALTER TABLE "packages" ALTER COLUMN "pickup_stop_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "printed_code" text;--> statement-breakpoint
ALTER TABLE "price_settings" ADD COLUMN "extra_stop_halalas" bigint DEFAULT 15000 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "unit" "product_unit" DEFAULT 'piece' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permissions" text[];--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_groups" ADD CONSTRAINT "booking_groups_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_groups" ADD CONSTRAINT "booking_groups_group_id_carrier_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."carrier_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_group_members" ADD CONSTRAINT "carrier_group_members_group_id_carrier_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."carrier_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_group_members" ADD CONSTRAINT "carrier_group_members_carrier_id_companies_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carrier_groups" ADD CONSTRAINT "carrier_groups_shipper_id_companies_id_fk" FOREIGN KEY ("shipper_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_documents" ADD CONSTRAINT "fleet_documents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_documents" ADD CONSTRAINT "fleet_documents_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_documents" ADD CONSTRAINT "fleet_documents_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fleet_documents" ADD CONSTRAINT "fleet_documents_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_shipper_id_companies_id_fk" FOREIGN KEY ("shipper_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_carrier_id_companies_id_fk" FOREIGN KEY ("carrier_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_attempts" ADD CONSTRAINT "stop_attempts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_attempts" ADD CONSTRAINT "stop_attempts_stop_id_order_stops_id_fk" FOREIGN KEY ("stop_id") REFERENCES "public"."order_stops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_attempts" ADD CONSTRAINT "stop_attempts_reason_code_exception_reasons_code_fk" FOREIGN KEY ("reason_code") REFERENCES "public"."exception_reasons"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stop_attempts" ADD CONSTRAINT "stop_attempts_photo_id_files_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carrier_group_members_carrier_idx" ON "carrier_group_members" USING btree ("carrier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "carrier_groups_name_key" ON "carrier_groups" USING btree ("shipper_id",lower("name"));--> statement-breakpoint
CREATE INDEX "fleet_documents_company_idx" ON "fleet_documents" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "fleet_documents_driver_idx" ON "fleet_documents" USING btree ("driver_id");--> statement-breakpoint
CREATE INDEX "fleet_documents_vehicle_idx" ON "fleet_documents" USING btree ("vehicle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_booking_key" ON "invoices" USING btree ("booking_id") WHERE "invoices"."kind" = 'delivery';--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_return_key" ON "invoices" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "invoices_shipper_idx" ON "invoices" USING btree ("shipper_id","number");--> statement-breakpoint
CREATE INDEX "invoices_carrier_idx" ON "invoices" USING btree ("carrier_id","number");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_categories_name_key" ON "product_categories" USING btree ("company_id",lower("name_en"));--> statement-breakpoint
CREATE UNIQUE INDEX "stop_attempts_no_key" ON "stop_attempts" USING btree ("stop_id","attempt_no");--> statement-breakpoint
CREATE INDEX "stop_attempts_order_idx" ON "stop_attempts" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "stop_attempts_photo_idx" ON "stop_attempts" USING btree ("photo_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_parent_id_orders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_pickup_stop_id_order_stops_id_fk" FOREIGN KEY ("pickup_stop_id") REFERENCES "public"."order_stops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_product_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."product_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one_return_key" ON "orders" USING btree ("parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_booking_vehicle_key" ON "orders" USING btree ("booking_id","vehicle_no") WHERE "orders"."kind" = 'delivery';