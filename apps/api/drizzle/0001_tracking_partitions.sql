-- GPS points, one partition per day. The key makes a repeated send count once.
CREATE TABLE tracking.pings (
  order_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  speed_kmh real,
  heading real,
  accuracy_m real,
  suspicious boolean NOT NULL DEFAULT false,
  PRIMARY KEY (order_id, recorded_at)
) PARTITION BY RANGE (recorded_at);
--> statement-breakpoint
CREATE TABLE tracking.pings_default PARTITION OF tracking.pings DEFAULT;
--> statement-breakpoint
CREATE FUNCTION tracking.ensure_ping_partitions(from_day date, to_day date) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE d date := from_day; made integer := 0; part text;
BEGIN
  WHILE d <= to_day LOOP
    part := 'pings_' || to_char(d, 'YYYYMMDD');
    IF to_regclass('tracking.' || part) IS NULL THEN
      BEGIN
        EXECUTE format('CREATE TABLE tracking.%I PARTITION OF tracking.pings FOR VALUES FROM (%L) TO (%L)',
          part, d::text || ' 00:00:00+00', (d + 1)::text || ' 00:00:00+00');
        made := made + 1;
      EXCEPTION WHEN check_violation THEN
        NULL; -- late points for that day already sit in the default partition and stay there
      END;
    END IF;
    d := d + 1;
  END LOOP;
  RETURN made;
END $$;
