import { brand } from '@freight/brand';
export const bookingNo = (n: number) => `${brand.prefix.booking}-${n}`;
export const orderNo = (n: number) => `${brand.prefix.order}${String(n).padStart(7, '0')}`;
export const packageCode = (order: number, piece: number) => `${orderNo(order)}.${String(piece).padStart(3, '0')}`;
/** Licences end at midnight in Saudi Arabia, not in UTC. */
export const todayInRiyadh = (now = new Date()) => new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
