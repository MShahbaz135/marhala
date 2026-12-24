import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp, World } from './helpers';
let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());
it('starts, and a trip reaches the road', async () => {
  expect((await w.guest('get', '/health')).body).toEqual({ database: true, redis: true });
  const m = await w.market();
  const { order } = await m.trip('in_transit');
  expect(order.status).toBe('in_transit');
});
