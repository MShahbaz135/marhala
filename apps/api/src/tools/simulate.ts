import { call, signIn } from './client';
import { cities, DEMO_PASSWORD, road, TRIPS } from './demo';

/** Drives the demo trucks: every driver signs in and sends GPS points through the real API. Stop with Ctrl+C. */
const EVERY = Number(process.env.EVERY_SECONDS ?? 3);
const SPEED = Number(process.env.SPEED_KMH ?? 150); // a little faster than real, so you can see it move
async function main() {
  const trucks = [];
  let problem = ''; // one line for all trucks
  for (const [i, trip] of TRIPS.entries()) {
    if (trip.silentMinutes || !trip.progress) continue; // one truck sends no points and one stays at the warehouse
    const phone = `+9665100000${String(i + 1).padStart(2, '0')}`;
    const signInAgain = () => signIn(phone, DEMO_PASSWORD);
    let token = await signInAgain();
    const { active } = await call('GET', '/driver/trip', token);
    if (!active) continue;
    const way = road(cities(trip));
    let distance = way.length * trip.progress;
    trucks.push(async () => {
      // A truck waits at its next open stop. It drives on when the driver app has closed that stop.
      const next = (await call('GET', '/driver/trip', token).catch(() => ({ active }))).active ?? active;
      const wall = way.stopAt[next.stops.findIndex((s: { status: string }) => s.status === 'pending')] ?? way.length;
      distance = Math.min(Math.max(wall, distance), distance + (SPEED * EVERY) / 3600);
      const { lat, lng, heading } = way.point(distance);
      const body = { orderId: active.id, pings: [{ lat, lng, heading: Math.round(heading) % 360, speedKmh: distance < wall ? 80 + Math.round(Math.random() * 12) : 0, accuracyM: 8, recordedAt: new Date().toISOString() }] };
      await call('POST', '/driver/locations', token, body).catch(async (e: Error) => { if (e.message.includes(': 401')) { token = await signInAgain(); await call('POST', '/driver/locations', token, body); } else problem = e.message; });
    });
  }
  console.log(`${trucks.length} trucks are driving, one GPS point every ${EVERY} seconds each. Open the live map. Ctrl+C stops them.`);
  for (;;) {
    problem = ''; await Promise.all(trucks.map((send) => send()));
    if (problem) console.error(`${problem} Trying again.`);
    await new Promise((r) => setTimeout(r, EVERY * 1000));
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
