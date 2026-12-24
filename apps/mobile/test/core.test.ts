import { describe, expect, it } from 'vitest';
import type { Order } from '../src/lib/api';
import { Outbox, Sender, Store } from '../src/lib/outbox';
import { PingBox, Point, wanted } from '../src/lib/pings';
import { isAt, nextStep, openStops, packsLeft, Reason, withLocal } from '../src/lib/trip';

const memory = (): Store & { data: Record<string, string> } => { const data: Record<string, string> = {}; return { data, get: <T>(k: string) => k in data ? JSON.parse(data[k]!) as T : null, set: (k, v) => { data[k] = JSON.stringify(v); } }; };
const RIYADH = { lat: 24.7136, lng: 46.6753 }, JEDDAH = { lat: 21.4858, lng: 39.1925 }, HAIL = { lat: 27.5114, lng: 41.7208 };
const stop = (id: string, seq: number, kind: 'pickup' | 'delivery', at: { lat: number; lng: number }) => ({ id, seq, kind, status: 'pending', name: id, address: '', cityId: 1, ...at, innerRadiusM: 1000, outerRadiusM: 2000, polygon: null, receiverName: null, receiverPhone: null, arrivedAt: null, completedAt: null, receivedBy: null, failedAttempts: 0 });
const pack = (n: number, to: string) => ({ id: `p${n}`, code: `ORD1.00${n}`, printedCode: null, pickupStopId: 'A', deliveryStopId: to, sku: 'S', nameEn: 'Pump', nameAr: 'مضخة', pickupStatus: 'pending', pickupReason: null, deliveryStatus: 'pending', deliveryReason: null });
const order = (over = {}) => ({ id: 'o1', kind: 'delivery', status: 'driver_accepted', stops: [stop('A', 1, 'pickup', RIYADH), stop('B', 2, 'delivery', JEDDAH), stop('C', 3, 'delivery', HAIL)], packages: [pack(1, 'B'), pack(2, 'B'), pack(3, 'C')], ...over }) as unknown as Order;
const reasons = [{ code: 'NO', stage: 'pickup', resultStatus: 'not_loaded' }, { code: 'REFUSED', stage: 'delivery', resultStatus: 'refused' }, { code: 'CLOSED', stage: 'stop', isFinal: false }, { code: 'WRONG', stage: 'stop', isFinal: true }] as unknown as Reason[];
const scan = (code: string, stage: 'pickup' | 'delivery', reasonCode?: string) => ({ do: 'scan' as const, orderId: 'o1', code, stage, reasonCode });
const done = (stopId: string) => ({ do: 'complete' as const, stopId, at: '2026-12-23T10:00:00.000Z' });

describe('the next step', () => {
  it('leads the driver through the whole trip', () => {
    const o = order(), all = ['ORD1.001', 'ord1.002 ', 'ORD1.003'].map((c) => scan(c, 'pickup'));
    expect(nextStep(o, JEDDAH)).toMatchObject({ do: 'drive', stop: { id: 'A' } }); // he is at B, but nothing is loaded… the first stop comes first
    expect(nextStep(o, RIYADH)).toMatchObject({ do: 'scan', stop: { id: 'A' }, left: 3, total: 3 });
    expect(nextStep(withLocal(o, all.slice(0, 1), reasons), null)).toMatchObject({ do: 'scan', left: 2 }); // no position: the work goes on
    expect(nextStep(withLocal(o, all, reasons), RIYADH)).toMatchObject({ do: 'finish', stop: { id: 'A' } });
    const away = withLocal(o, [...all, done('A')], reasons);
    expect(away.status).toBe('in_transit');
    expect(nextStep(away, RIYADH)).toMatchObject({ do: 'drive', stop: { id: 'B' } });
    expect(nextStep(away, HAIL)).toMatchObject({ do: 'scan', stop: { id: 'C' }, left: 1 }); // he went to another stop first
    expect(nextStep(withLocal(o, [...all, done('A'), scan('ORD1.001', 'delivery'), scan('ORD1.002', 'delivery', 'REFUSED'), done('B'), scan('ORD1.003', 'delivery'), done('C')], reasons), HAIL)).toEqual({ do: 'none' });
  });
  it('leaves out a stop when nothing was loaded for it', () => {
    const o = withLocal(order(), [scan('ORD1.001', 'pickup'), scan('ORD1.002', 'pickup'), scan('ORD1.003', 'pickup', 'NO'), done('A')], reasons);
    expect(o.stops.map((s) => s.status)).toEqual(['completed', 'pending', 'skipped']);
  });
  it('comes back to a failed stop last, and gives up after the last try', () => {
    const loaded = [1, 2, 3].map((n) => scan(`ORD1.00${n}`, 'pickup')), fail = (reasonCode: string) => ({ do: 'fail' as const, stopId: 'B', reasonCode, at: '2026-12-23T11:00:00.000Z' });
    expect(openStops(withLocal(order(), [...loaded, done('A'), fail('CLOSED')], reasons)).map((s) => s.id)).toEqual(['C', 'B']);
    const failed = withLocal(order(), [...loaded, done('A'), fail('CLOSED')], reasons);
    expect(nextStep(failed, JEDDAH)).toMatchObject({ do: 'drive', stop: { id: 'C' } }); // he still stands there, but the next stop is shown
    expect(nextStep(failed, JEDDAH, 'B')).toMatchObject({ do: 'scan', stop: { id: 'B' } }); // unless he wants to try again at once
    for (const list of [[fail('CLOSED'), fail('CLOSED')], [fail('WRONG')]]) {
      const o = withLocal(order(), [...loaded, done('A'), ...list], reasons);
      expect(o.stops[1]!.status).toBe('failed'); expect(o.packages[0]!.deliveryStatus).toBe('undelivered');
    }
    expect(withLocal(order({ kind: 'return' }), [...loaded, done('A'), fail('CLOSED'), fail('CLOSED'), fail('CLOSED')], reasons).stops[1]!.status).toBe('pending');
  });
  it('knows a drawn fence and finds old labels', () => {
    const s = { ...RIYADH, innerRadiusM: 1000, polygon: [{ lat: 24, lng: 46 }, { lat: 24, lng: 47 }, { lat: 25, lng: 47 }, { lat: 25, lng: 46 }] };
    expect(isAt({ lat: 24.2, lng: 46.2 }, s)).toBe(true); expect(isAt({ lat: 24.2, lng: 46.2 }, { ...s, polygon: null })).toBe(false);
    const o = order(); o.packages[0]!.printedCode = 'ORD0.009';
    expect(packsLeft(withLocal(o, [scan('ord0.009', 'pickup')], reasons), o.stops[0]!)).toHaveLength(2);
  });
});

describe('the outbox', () => {
  const place = RIYADH;
  function setup(over: Partial<Sender> = {}, store = memory()) {
    const sent: string[] = []; let n = 0;
    const sender: Sender = { upload: async (uri) => { sent.push(`photo ${uri}`); return `id-${uri}`; }, scans: async (_, jobs) => { sent.push(`scan ${jobs.map((j) => j.code).join()}`); return jobs.map((j) => ({ clientKey: j.key, result: 'saved', error: null })); }, complete: async (j) => { sent.push(`complete ${j.stopId} ${j.photos.map((p) => p.id).join()} ${j.signature?.id ?? ''}`.trim()); }, fail: async (j) => { sent.push(`fail ${j.stopId} ${j.photo?.id ?? ''}`.trim()); }, ...over };
    return { store, sent, box: new Outbox(store, sender, () => `k${++n}`) };
  }
  const offline = Object.assign(new Error('No connection'), { temporary: true, status: 0, code: 'no_connection' });
  it('keeps the order of the work and sends scans together', async () => {
    const { box, sent } = setup();
    for (const code of ['1', '2', '3']) box.add({ do: 'scan', orderId: 'o1', code, stage: 'pickup', method: 'camera', place });
    box.add({ do: 'complete', orderId: 'o1', stopId: 'A', place, photos: [{ uri: 'a' }, { uri: 'b' }], signature: { uri: 's' } });
    box.add({ do: 'scan', orderId: 'o1', code: '1', stage: 'delivery', method: 'camera', place });
    expect(await box.flush()).toBe(true);
    expect(sent).toEqual(['scan 1,2,3', 'photo a', 'photo b', 'photo s', 'complete A id-a,id-b id-s', 'scan 1']);
    expect(box.view).toEqual({ waiting: [], refused: [] });
  });
  it('survives a lost connection and a closed app, and never sends a photo twice', async () => {
    let broken = true; const store = memory(), uploads: string[] = [];
    const first = setup({ upload: async (uri) => { if (uri === 'b' && broken) throw offline; uploads.push(uri); return `id-${uri}`; } }, store);
    first.box.add({ do: 'complete', orderId: 'o1', stopId: 'A', place, photos: [{ uri: 'a' }, { uri: 'b' }] });
    expect(await first.box.flush()).toBe(false);
    broken = false;
    const again = setup({ upload: async (uri) => { uploads.push(uri); return `id-${uri}`; } }, store); // the app was closed and opened
    expect(again.box.view.waiting).toHaveLength(1);
    expect(await again.box.flush()).toBe(true);
    expect(uploads).toEqual(['a', 'b']); expect(again.sent).toEqual(['complete A id-a,id-b']);
  });
  it('shows what the server refused and goes on with the rest', async () => {
    const { box, sent } = setup({ scans: async (_, jobs) => jobs.map((j) => j.code === 'X' ? { clientKey: j.key, result: 'refused', error: { code: 'not_found', message: 'Not found.' } } : { clientKey: j.key, result: 'saved', error: null }) });
    for (const code of ['1', 'X']) box.add({ do: 'scan', orderId: 'o1', code, stage: 'pickup', method: 'camera', place });
    box.add({ do: 'fail', orderId: 'o1', stopId: 'B', place, reasonCode: 'CLOSED', photo: { uri: 'p' } });
    expect(await box.flush()).toBe(true);
    expect(box.view.refused).toMatchObject([{ code: 'not_found', job: { code: 'X' } }]);
    expect(sent).toEqual(['photo p', 'fail B id-p']);
    box.forget(box.view.refused[0]!.job.key); expect(box.view.refused).toEqual([]);
  });
  it('works once when it is called from several places at the same moment', async () => {
    const { box, sent } = setup(); box.add({ do: 'scan', orderId: 'o1', code: '1', stage: 'pickup', method: 'manual', place });
    await Promise.all([box.flush(), box.flush(), box.flush()]);
    expect(sent).toEqual(['scan 1']);
  });
  it('sends work that was added while it was sending', async () => {
    const s = setup(); let more = true;
    const box = new Outbox(memory(), { upload: async () => '', complete: async () => {}, fail: async () => {}, scans: async (_, jobs) => { s.sent.push(jobs.map((j) => j.code).join()); if (more) { more = false; box.add({ do: 'scan', orderId: 'o1', code: '2', stage: 'pickup', method: 'manual', place }); } return jobs.map((j) => ({ clientKey: j.key, result: 'saved', error: null })); } }, () => String(Math.random()));
    box.add({ do: 'scan', orderId: 'o1', code: '1', stage: 'pickup', method: 'manual', place });
    expect(await box.flush()).toBe(true); expect(s.sent).toEqual(['1', '2']);
  });
});

describe('GPS points', () => {
  const at = (s: number, metres = 0, over: Partial<Point> = {}): Point => ({ latitude: 24 + metres / 111_195, longitude: 46, speed: 20, heading: 90, accuracy: 10, timestamp: Date.parse('2026-12-23T08:00:00Z') + s * 1000, ...over });
  it('are kept every 30 seconds while driving and every 2 minutes while standing', async () => {
    const store = memory(), sent: number[] = [], box = new PingBox(store, async (_, p) => { sent.push(p.length); });
    for (let s = 0; s < 600; s += 10) box.add('o1', [at(s, s * 20)]); // ten minutes at 72 km/h
    expect(box.waiting).toBe(20);
    for (let s = 600; s < 1200; s += 10) box.add('o1', [at(s, 590 * 20 + (s % 20))]); // ten minutes at a stop, the GPS moves a little
    expect(box.waiting).toBe(25);
    await box.flush(); expect(sent).toEqual([25]); expect(box.waiting).toBe(0);
  });
  it('wait for a connection, and points of another trip are sent apart', async () => {
    let ok = false; const sent: string[] = [], box = new PingBox(memory(), async (id, p) => { if (!ok) throw Object.assign(new Error(), { temporary: true, status: 0 }); sent.push(`${id}:${p.length}`); });
    box.add('o1', [at(0), at(60, 900)]); box.add('o2', [at(120, 1900)]);
    await box.flush(); expect(box.waiting).toBe(3);
    ok = true; await box.flush(); expect(sent).toEqual(['o1:2', 'o2:1']);
  });
  it('drops an old point and leaves out values the phone does not know', () => {
    const last = { lat: 24, lng: 46, recordedAt: '2026-12-23T08:00:00.000Z' };
    expect(wanted(last, at(-5, 5000))).toBe(false); expect(wanted(last, at(40, 5000))).toBe(true); expect(wanted(last, at(40, 100, { accuracy: 300 }))).toBe(false);
  });
});
