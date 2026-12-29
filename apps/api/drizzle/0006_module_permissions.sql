-- The eight yes/no permissions of staff agents become read, write and delete for each module.
-- Until now every agent could read all staff screens except the reports and the activity log, so that stays.
UPDATE "users" SET "permissions" = (
  SELECT array_agg(DISTINCT x.p ORDER BY x.p) FROM (
    SELECT unnest(ARRAY['dashboard:read','tracking:read','bookings:read','orders:read','companies:read','users:read','fleet:read','pricing:read','invoices:read','settings:read']) AS p
    UNION ALL
    SELECT m.new FROM (VALUES
      ('companies','companies:write'), ('companies','companies:delete'), ('pricing','pricing:write'), ('bookings','bookings:delete'),
      ('users','users:delete'), ('login_as','login_as:write'), ('reports','reports:read'), ('settings','settings:write'), ('activity_log','activity_log:read')
    ) AS m(old, new) WHERE m.old = ANY("users"."permissions")
  ) AS x
) WHERE "role" = 'staff_agent';
