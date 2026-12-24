import { AppError } from '../common/errors';
import type { orderStatus } from '../db/schema';

export type OrderStatus = (typeof orderStatus.enumValues)[number];

/** The only place that says which step may follow which. */
export const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  created: ['assigned', 'cancelled'],
  assigned: ['assigned', 'created', 'driver_accepted', 'cancelled'],
  driver_accepted: ['assigned', 'loading', 'cancelled'],
  loading: ['in_transit', 'cancelled'],
  in_transit: ['delivered', 'partly_delivered', 'not_delivered'],
  delivered: [], partly_delivered: [], not_delivered: [], cancelled: [],
};
export const ACTIVE: OrderStatus[] = ['driver_accepted', 'loading', 'in_transit'];
export const isFinished = (s: OrderStatus) => NEXT[s].length === 0;
export function mustStep(from: OrderStatus, to: OrderStatus) {
  if (!NEXT[from].includes(to)) throw new AppError('wrong_step', { from, to });
}
/** How an order ends. A package left at the warehouse also counts as not delivered. */
export function finalStatus(total: number, delivered: number): OrderStatus {
  return delivered === total ? 'delivered' : delivered === 0 ? 'not_delivered' : 'partly_delivered';
}
