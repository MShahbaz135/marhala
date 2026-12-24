import { sql, SQL } from 'drizzle-orm';
import { bookings } from '../db/schema';

/** The only place that says which open bookings a carrier may see. */
export const canSee = (carrierId: string): SQL => sql`(${bookings.visibility} = 'all'
  or (${bookings.visibility} = 'approved' and exists (select 1 from approved_carriers a where a.shipper_id = ${bookings.shipperId} and a.carrier_id = ${carrierId}))
  or (${bookings.visibility} = 'groups' and exists (select 1 from booking_groups g join carrier_group_members m on m.group_id = g.group_id where g.booking_id = ${bookings.id} and m.carrier_id = ${carrierId}))
  or (${bookings.visibility} = 'chosen' and exists (select 1 from booking_carriers c where c.booking_id = ${bookings.id} and c.carrier_id = ${carrierId})))`;
/** Open now, and visible to this carrier. */
export const canAccept = (carrierId: string): SQL => sql`(${bookings.status} = 'open' and ${bookings.closesAt} > now() and ${canSee(carrierId)})`;
