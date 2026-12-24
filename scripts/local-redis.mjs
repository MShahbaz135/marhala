// A very small Redis for a computer without Docker. It knows only the commands this project uses, keeps everything in memory,
// and listens only on this computer. For development only: every real server uses the real Redis.
import { createServer } from 'node:net';

const port = Number(process.argv[2] ?? 6390);
const OK = { simple: 'OK' }, PONG = { simple: 'PONG' };
const fail = (text) => { throw Object.assign(new Error(text), { reply: true }); };
const databases = new Map(), channels = new Map(); // channel -> connections
let lastId = [0, 0];

/** One numbered database: values, with an optional end time. A stream is { entries: Map, groups: Map, waiting: Set }. */
const database = (n) => { if (!databases.has(n)) databases.set(n, new Map()); return databases.get(n); };
const read = (db, key) => { const v = db.get(key); if (v?.endsAt <= Date.now()) { db.delete(key); return undefined; } return v; };
const stream = (db, key, make = false) => {
  let v = read(db, key);
  if (!v && make) db.set(key, v = { entries: new Map(), groups: new Map(), waiting: new Set() });
  if (v && !v.entries) fail('WRONGTYPE Operation against a key holding the wrong kind of value');
  return v;
};
const text = (db, key) => { const v = read(db, key); if (v?.entries) fail('WRONGTYPE Operation against a key holding the wrong kind of value'); return v; };
const parts = (id) => { const m = /^(\d+)(?:-(\d+))?$/.exec(id); if (!m) fail('ERR Invalid stream ID specified as stream command argument'); return [Number(m[1]), Number(m[2] ?? 0)]; };
const after = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
const nextId = () => { const now = Date.now(); lastId = now > lastId[0] ? [now, 0] : [lastId[0], lastId[1] + 1]; return lastId.join('-'); };
const number = (v) => { if (!/^-?\d+$/.test(v)) fail('ERR value is not an integer or out of range'); return Number(v); };

const commands = {
  ping: () => PONG, echo: (_c, v) => v, client: () => OK, command: () => [], quit: (c) => { c.leaving = true; return OK; },
  info: () => 'redis_version:7.0.0\r\nredis_mode:standalone\r\nloading:0\r\nrole:master\r\n',
  select: (c, n) => { c.db = number(n); return OK; },
  shutdown: () => process.exit(0),
  flushdb: (c) => { database(c.db).clear(); return OK; },
  dbsize: (c) => [...database(c.db).keys()].filter((k) => read(database(c.db), k)).length,
  get: (c, key) => text(database(c.db), key)?.value ?? null,
  set: (c, key, value, ...rest) => {
    let endsAt;
    for (let i = 0; i < rest.length; i += 2) {
      const unit = { ex: 1000, px: 1 }[rest[i].toLowerCase()];
      if (!unit || !rest[i + 1]) fail('ERR syntax error');
      endsAt = Date.now() + number(rest[i + 1]) * unit;
    }
    database(c.db).set(key, { value, endsAt }); return OK;
  },
  del: (c, ...keys) => keys.filter((k) => read(database(c.db), k) && database(c.db).delete(k)).length,
  exists: (c, ...keys) => keys.filter((k) => read(database(c.db), k)).length,
  incr: (c, key) => { const db = database(c.db), old = text(db, key), value = number(old?.value ?? '0') + 1; db.set(key, { value: String(value), endsAt: old?.endsAt }); return value; },
  expire: (c, key, seconds) => { const v = read(database(c.db), key); if (!v) return 0; v.endsAt = Date.now() + number(seconds) * 1000; return 1; },
  ttl: (c, key) => { const v = read(database(c.db), key); return !v ? -2 : v.endsAt ? Math.ceil((v.endsAt - Date.now()) / 1000) : -1; },
  publish: (_c, channel, message) => { const to = channels.get(channel) ?? new Set(); for (const c of to) c.send(['message', channel, message]); return to.size; },

  xadd: (c, key, id, ...fields) => {
    if (id !== '*' || !fields.length || fields.length % 2) fail('ERR this small Redis only knows XADD key * field value');
    const s = stream(database(c.db), key, true), made = nextId();
    s.entries.set(made, fields);
    for (const wake of [...s.waiting]) wake();
    return made;
  },
  xlen: (c, key) => stream(database(c.db), key)?.entries.size ?? 0,
  xrange: (c, key, from, to) => { if (from !== '-' || to !== '+') fail('ERR this small Redis only knows XRANGE - +'); return [...stream(database(c.db), key)?.entries ?? []].map(([id, fields]) => [id, fields]); },
  xdel: (c, key, ...ids) => { const s = stream(database(c.db), key); return ids.filter((id) => s?.entries.delete(id)).length; },
  xgroup: (c, action, key, group, id, make) => {
    if (action.toLowerCase() !== 'create') fail('ERR this small Redis only knows XGROUP CREATE');
    const s = stream(database(c.db), key, make?.toLowerCase() === 'mkstream') ?? fail('ERR The XGROUP subcommand requires the key to exist.');
    if (s.groups.has(group)) fail('BUSYGROUP Consumer Group name already exists');
    s.groups.set(group, { last: id === '$' ? parts([...s.entries.keys()].at(-1) ?? '0') : parts(id), taken: new Map() }); return OK; // taken: id -> consumer
  },
  xack: (c, key, group, ...ids) => { const g = stream(database(c.db), key)?.groups.get(group); return ids.filter((id) => g?.taken.delete(id)).length; },
  xreadgroup: async (c, ...args) => {
    const at = args.findIndex((a) => a.toLowerCase() === 'streams'), option = (name) => { const i = args.findIndex((a) => a.toLowerCase() === name); return i > 0 && i < at ? number(args[i + 1]) : undefined; };
    if (args[0].toLowerCase() !== 'group' || at < 0 || args.length !== at + 3) fail('ERR this small Redis only knows XREADGROUP with one stream');
    const [, group, consumer] = args, [key, from] = args.slice(at + 1), count = option('count') ?? Infinity, block = option('block');
    const find = () => {
      const s = stream(database(c.db), key), g = s?.groups.get(group);
      if (!g) fail(`NOGROUP No such key '${key}' or consumer group '${group}' in XREADGROUP with GROUP option`);
      const found = [];
      if (from !== '>') { // what this reader took before and did not finish
        const start = parts(from);
        for (const [id, owner] of g.taken) { if (found.length >= count) break; if (owner === consumer && after(parts(id), start)) found.push([id, s.entries.get(id) ?? null]); }
        return [s, found];
      }
      for (const [id, fields] of s.entries) { if (found.length >= count) break; if (after(parts(id), g.last)) { g.last = parts(id); g.taken.set(id, consumer); found.push([id, fields]); } }
      return [s, found];
    };
    let [s, found] = find();
    if (from !== '>') return [[key, found]];
    if (!found.length && block !== undefined && !c.inMulti) {
      const until = block ? Date.now() + block : Infinity;
      while (!found.length && Date.now() < until && !c.closed) {
        await new Promise((done) => {
          const wake = () => { clearTimeout(timer); s.waiting.delete(wake); c.wake = null; done(); };
          const timer = setTimeout(wake, Math.min(until - Date.now(), 2 ** 31 - 1));
          s.waiting.add(wake); c.wake = wake;
        });
        if (c.closed) return null; // nobody would receive the points, so do not take them
        [s, found] = find();
      }
    }
    return found.length ? [[key, found]] : null;
  },
};

function encode(v) {
  if (v === null || v === undefined) return '$-1\r\n';
  if (v instanceof Error) return `-${v.message.replace(/[\r\n]+/g, ' ')}\r\n`;
  if (typeof v === 'number') return `:${v}\r\n`;
  if (Array.isArray(v)) return `*${v.length}\r\n${v.map(encode).join('')}`;
  if (v.simple) return `+${v.simple}\r\n`;
  return `$${Buffer.byteLength(v)}\r\n${v}\r\n`;
}
/** Reads one command. Returns null when the rest has not arrived yet. */
function decode(buffer, start) {
  const line = (from) => { const end = buffer.indexOf('\r\n', from); return end < 0 ? null : [buffer.toString('utf8', from, end), end + 2]; };
  const head = line(start);
  if (!head) return null;
  if (head[0][0] !== '*') return { args: head[0].split(' ').filter(Boolean), next: head[1] };
  const args = []; let at = head[1];
  for (let i = Number(head[0].slice(1)); i > 0; i--) {
    const size = line(at);
    if (!size) return null;
    const length = Number(size[0].slice(1)), end = size[1] + length;
    if (size[0][0] !== '$' || !(length >= 0)) throw new Error('Protocol error');
    if (buffer.length < end + 2) return null;
    args.push(buffer.toString('utf8', size[1], end)); at = end + 2;
  }
  return { args, next: at };
}

async function run(c, args) {
  const name = args[0].toLowerCase(), rest = args.slice(1);
  if (name === 'multi') { c.queue = []; return OK; }
  if (name === 'discard') { c.queue = null; return OK; }
  if (name === 'exec') {
    const queue = c.queue ?? fail('ERR EXEC without MULTI'); c.queue = null;
    c.inMulti = true;
    const answers = [];
    for (const q of queue) { try { answers.push(await commands[q[0]](c, ...q.slice(1))); } catch (e) { answers.push(e); } }
    c.inMulti = false;
    return answers;
  }
  if (name === 'subscribe' || name === 'unsubscribe') {
    for (const channel of rest.length ? rest : [...c.channels]) {
      if (name === 'subscribe') { c.channels.add(channel); channels.set(channel, (channels.get(channel) ?? new Set()).add(c)); }
      else { c.channels.delete(channel); channels.get(channel)?.delete(c); }
      c.send([name, channel, c.channels.size]);
    }
    return undefined;
  }
  if (!Object.hasOwn(commands, name)) fail(`ERR unknown command '${args[0]}'`);
  if (c.queue) { c.queue.push([name, ...rest]); return { simple: 'QUEUED' }; }
  return commands[name](c, ...rest);
}

const server = createServer((socket) => {
  const c = { db: 0, channels: new Set(), queue: null, send: (v) => { if (!socket.destroyed) socket.write(encode(v)); } };
  let buffer = Buffer.alloc(0), order = Promise.resolve(); // answers leave in the order the commands came
  socket.setNoDelay(true);
  socket.on('data', (data) => {
    buffer = buffer.length ? Buffer.concat([buffer, data]) : data;
    let at = 0;
    try {
      for (let next; at < buffer.length && (next = decode(buffer, at)); at = next.next) {
        const { args } = next;
        if (args.length) order = order.then(() => run(c, args)).catch((e) => { if (!e.reply) console.error(e); return e.reply ? e : new Error('ERR internal error'); }).then((v) => { if (v !== undefined) c.send(v); if (c.leaving) socket.end(); });
      }
    } catch (e) { c.send(new Error(`ERR ${e.message}`)); socket.destroy(); return; }
    buffer = buffer.subarray(at);
  });
  const close = () => { c.closed = true; c.wake?.(); for (const channel of c.channels) channels.get(channel)?.delete(c); };
  socket.on('close', close).on('error', () => socket.destroy());
});
server.on('error', (e) => { console.error(e.message); process.exit(1); });
server.listen(port, '127.0.0.1');
// "localhost" can also mean the IPv6 address, mostly on Windows.
createServer((s) => server.emit('connection', s)).on('error', () => {}).listen(port, '::1');
