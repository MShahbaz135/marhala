import type { Db } from '../db';
import type { FenceEvent } from './geo';

export const LIVE = 'live';
/** What an open map receives. The gateway sends it only to the two companies of the order and to staff. */
export type LiveMessage = {
  orderId: string; shipperId: string; carrierId: string | null; number: string;
  position?: { lat: number; lng: number; speedKmh: number | null; heading: number | null; recordedAt: string };
  events: { stopId: string; type: FenceEvent; occurredAt: string }[];
  /** A step was taken, so the app should load this trip again. */
  changed?: boolean;
};
export const publish = (db: Db, m: LiveMessage) => db.redis.publish(LIVE, JSON.stringify(m));
