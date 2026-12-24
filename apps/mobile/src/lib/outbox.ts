import type { Local, Place, Stage } from './trip';

/** A photo first has a place on the phone (`uri`), and after sending an ID. */
export type Shot = { uri: string; id?: string };
export type Job = { key: string; tries: number; at: string } & (
  | { do: 'scan'; orderId: string; code: string; stage: Stage; method: 'camera' | 'manual'; place: Place; reasonCode?: string; note?: string; photo?: Shot }
  | { do: 'complete'; orderId: string; stopId: string; place: Place; photos: Shot[]; signature?: Shot; receivedBy?: string }
  | { do: 'fail'; orderId: string; stopId: string; place: Place; reasonCode: string; note?: string; photo?: Shot });
type Each<T> = T extends unknown ? Omit<T, 'key' | 'tries' | 'at'> : never;
export type NewJob = Each<Job>;
export type Refused = { job: Job; message: string; code: string };
export type Store = { get: <T>(key: string) => T | null; set: (key: string, value: unknown) => void };
export type Sender = {
  upload: (uri: string) => Promise<string>;
  scans: (orderId: string, jobs: Extract<Job, { do: 'scan' }>[]) => Promise<{ clientKey: string; result: string; error: { code: string; message: string } | null }[]>;
  complete: (job: Extract<Job, { do: 'complete' }>) => Promise<unknown>;
  fail: (job: Extract<Job, { do: 'fail' }>) => Promise<unknown>;
};
type Problem = { temporary?: boolean; status?: number; code?: string; message: string };

/**
 * Everything the driver does is first saved on the phone and then sent, in the same order.
 * Without a connection the work simply goes on. Each job has a key, so a job that was sent twice counts once.
 */
export class Outbox {
  private jobs: Job[]; private no: Refused[]; private busy: Promise<boolean> | null = null; private listeners = new Set<() => void>();
  /** A new object after every change, so React knows that something changed. */
  view: { waiting: Job[]; refused: Refused[] };
  constructor(private store: Store, private sender: Sender, private newKey: () => string) {
    this.jobs = store.get<Job[]>('outbox') ?? []; this.no = store.get<Refused[]>('refused') ?? []; this.view = { waiting: this.jobs, refused: this.no };
  }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  private save() { this.store.set('outbox', this.jobs); this.store.set('refused', this.no); this.view = { waiting: [...this.jobs], refused: [...this.no] }; this.listeners.forEach((f) => f()); }
  add(job: NewJob, at = new Date().toISOString()) { this.jobs = [...this.jobs, { ...job, key: this.newKey(), tries: 0, at } as Job]; this.save(); }
  forget(key: string) { this.no = this.no.filter((r) => r.job.key !== key); this.save(); }
  clear() { this.jobs = []; this.no = []; this.save(); }
  local(): Local[] { return this.jobs.map((j) => j.do === 'scan' ? { do: 'scan', orderId: j.orderId, code: j.code, stage: j.stage, reasonCode: j.reasonCode } : j.do === 'complete' ? { do: 'complete', stopId: j.stopId, receivedBy: j.receivedBy, at: j.at } : { do: 'fail', stopId: j.stopId, reasonCode: j.reasonCode, at: j.at }); }

  /** Sends what waits. True when everything is out. Two calls at the same moment do the work once. */
  flush(): Promise<boolean> { this.busy ??= this.run().finally(() => { this.busy = null; }); return this.busy; }
  private async run(): Promise<boolean> {
    while (this.jobs.length) {
      const first = this.jobs[0]!;
      try {
        if (first.do === 'scan') {
          // Scans of one order that wait behind each other go together.
          const group: Extract<Job, { do: 'scan' }>[] = [];
          for (const j of this.jobs) { if (j.do !== 'scan' || j.orderId !== first.orderId || group.length === 100) break; group.push(j); }
          for (const j of group) if (j.photo) await this.shot(j.photo);
          const results = await this.sender.scans(first.orderId, group);
          for (const j of group) { const r = results.find((x) => x.clientKey === j.key); this.finish(j, r?.result === 'refused' ? { code: r.error?.code ?? '', message: r.error?.message ?? '' } : null); }
        } else {
          for (const s of first.do === 'complete' ? [...first.photos, ...(first.signature ? [first.signature] : [])] : first.photo ? [first.photo] : []) await this.shot(s);
          await (first.do === 'complete' ? this.sender.complete(first) : this.sender.fail(first)); this.finish(first, null);
        }
      } catch (e) {
        const p = e as Problem;
        if (p.temporary || p.status === 401 || p.status === undefined) { first.tries++; this.save(); return false; } // later again, in the same order
        this.finish(first, { code: p.code ?? '', message: p.message });
      }
      this.save();
    }
    return true;
  }
  /** Each photo is sent once, also when the connection breaks between two photos. */
  private async shot(s: Shot) { if (!s.id) { s.id = await this.sender.upload(s.uri); this.save(); } }
  private finish(job: Job, no: { code: string; message: string } | null) { this.jobs = this.jobs.filter((j) => j.key !== job.key); if (no) this.no = [...this.no, { job, ...no }]; }
}
