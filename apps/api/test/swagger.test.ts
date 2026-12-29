import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RequestMethod } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { buildOpenApi } from '../src/bootstrap';
import { Access, ACCESS, BEHALF, type Behalf } from '../src/common/access';
import { startApp, World } from './helpers';

let w: World;
beforeAll(async () => { w = await startApp(); });
afterAll(() => w.stop());

/** Everything that works without a login. Adding a route here is a decision, not an accident. */
const PUBLIC = ['GET /v1/cities', 'GET /v1/dev/messages', 'GET /v1/health', 'POST /v1/auth/forgot-password', 'POST /v1/auth/login', 'POST /v1/auth/refresh', 'POST /v1/auth/reset-password', 'POST /v1/auth/sign-up', 'POST /v1/auth/verify-code'];
/** Every staff person may use these: their own account, and lists of names that carry no secrets. */
const NO_PERMISSION = ['GET /v1/auth/me', 'GET /v1/carriers', 'GET /v1/company-choices', 'GET /v1/exception-reasons', 'GET /v1/files/{id}', 'GET /v1/notifications', 'GET /v1/notifications/count', 'GET /v1/support', 'PATCH /v1/profile', 'POST /v1/auth/logout', 'POST /v1/files', 'POST /v1/notifications/read', 'POST /v1/profile/password'];
type Operation = { summary?: string; operationId: string; tags?: string[]; security?: object[]; responses: Record<string, { content?: Record<string, { schema: object }> }>; requestBody?: { content: Record<string, { schema: object }> }; parameters?: { name: string }[]; 'x-roles'?: string[]; 'x-permission'?: string[] };

async function routes() {
  const module = await Test.createTestingModule({ imports: [AppModule, DiscoveryModule] }).compile();
  const app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  await app.init();
  const doc = buildOpenApi(app);
  const access: { name: string; access?: Access; behalf?: Behalf; get: boolean }[] = [];
  const scanner = new MetadataScanner(), reflector = app.get(Reflector);
  for (const c of app.get(DiscoveryService).getControllers()) {
    const proto = Object.getPrototypeOf(c.instance);
    for (const name of scanner.getAllMethodNames(proto)) if (Reflect.hasMetadata('path', proto[name])) access.push({ name: `${c.name}.${name}`, access: reflector.get(ACCESS, proto[name]), behalf: reflector.get(BEHALF, proto[name]), get: Reflect.getMetadata('method', proto[name]) === RequestMethod.GET });
  }
  await app.close();
  const list = Object.entries(doc.paths).flatMap(([path, item]) => Object.entries(item as Record<string, Operation>).map(([method, op]) => ({ key: `${method.toUpperCase()} ${path}`, op })));
  return { doc, list, access };
}

describe('every route', () => {
  it('has a decided access rule, and only the reviewed ones are open', async () => {
    const { list, access } = await routes();
    expect(access.filter((r) => !r.access).map((r) => r.name)).toEqual([]);
    expect(list.filter((r) => !r.op.security).map((r) => r.key).sort()).toEqual(PUBLIC);
    expect(list.length).toBe(access.length); // nothing is hidden from Swagger
  });
  it('needs a permission from a staff agent, except the reviewed ones', async () => {
    const { list } = await routes();
    expect(list.filter((r) => r.op['x-roles']?.includes('staff_agent') && !r.op['x-permission']?.length).map((r) => r.key).sort()).toEqual(NO_PERMISSION);
  });
  it('lets the staff admin do everything that a shipper or carrier can do', async () => {
    const { list } = await routes();
    expect(list.filter((r) => r.op['x-roles'] && !r.op['x-roles'].includes('staff_admin') && !r.op['x-roles'].every((x) => x === 'driver')).map((r) => r.key)).toEqual([]);
  });
  it('logs every change that staff make for a company', async () => {
    const { access } = await routes();
    expect(access.filter((r) => r.behalf && !r.get && !r.behalf.log).map((r) => r.name)).toEqual([]);
    expect(access.filter((r) => r.behalf).length).toBeGreaterThan(30);
  });
  it('gives every type its own name, because Swagger mixes up two types with the same name', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')), names = files.flatMap((f) => [...readFileSync(`src/${f}`, 'utf8').matchAll(/class (\w+(?:Dto|Query)) /g)].map((m) => m[1]!));
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
  it('is fully documented in Swagger', async () => {
    const { list, doc } = await routes();
    for (const { key, op } of list) {
      expect(op.summary, `${key} has no summary`).toBeTruthy();
      expect(op.tags?.length, `${key} has no group`).toBe(1);
      const good = Object.entries(op.responses).find(([s]) => s.startsWith('2'));
      expect(Object.values(good?.[1].content ?? {})[0]?.schema, `${key} does not say what it returns`).toBeTruthy();
      for (const p of key.match(/\{(\w+)\}/g) ?? []) expect(op.parameters?.map((x) => x.name), key).toContain(p.slice(1, -1));
      if (!PUBLIC.includes(key)) expect(op['x-roles']?.length, `${key} does not say who may call it`).toBeGreaterThan(0);
    }
    expect(new Set(list.map((r) => r.op.operationId)).size).toBe(list.length);
    const text = JSON.stringify(doc);
    for (const [, name] of text.matchAll(/#\/components\/schemas\/([^"]+)/g)) expect(doc.components!.schemas, `Schema ${name} is missing`).toHaveProperty([name!]);
  });
  it('answers 401 without a login, before it looks at anything else', async () => {
    const { list } = await routes();
    const id = '00000000-0000-4000-8000-000000000000';
    for (const { key } of list.filter((r) => !PUBLIC.includes(r.key))) {
      const [method, path] = key.split(' ') as [string, string];
      const res = await w.http[method.toLowerCase() as 'get'](path.replace(/\{\w+\}/g, id));
      expect(res.status, key).toBe(401);
    }
  });
  it('answers 403 to every role that is not on its list', async () => {
    const { list } = await routes();
    const shipper = await w.company('shipper'), carrier = await w.company('carrier');
    const who = {
      staff_admin: await w.staff(), staff_agent: await w.staff('staff_agent'), shipper_admin: shipper, shipper_member: await w.signIn(await w.user('shipper_member', shipper.company.id)),
      carrier_admin: carrier, carrier_member: await w.signIn(await w.user('carrier_member', carrier.company.id)), driver: await w.driver(carrier.company.id),
    };
    const id = '00000000-0000-4000-8000-000000000000';
    let checked = 0;
    for (const { key, op } of list) for (const [role, person] of Object.entries(who)) {
      if (!op['x-roles'] || op['x-roles'].includes(role)) continue;
      const [method, path] = key.split(' ') as [string, string];
      const res = await w.http[method.toLowerCase() as 'get'](path.replace(/\{\w+\}/g, id)).set('Authorization', `Bearer ${person.token}`);
      expect(res.status, `${role} on ${key}`).toBe(403);
      checked++;
    }
    expect(checked).toBeGreaterThan(80);
  });
});

describe('the Swagger page', () => {
  it('opens in a browser and gives the file for other tools', async () => {
    expect((await w.http.get('/docs/')).text).toContain('swagger-ui');
    const doc = (await w.http.get('/docs/openapi.json')).body;
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.info.title).toBe('Marhala API');
  });
});

describe('general behaviour', () => {
  it('answers unknown routes and broken JSON in the usual shape', async () => {
    expect((await w.http.get('/v1/nothing')).body).toMatchObject({ code: 'not_found' });
    const res = await w.http.post('/v1/auth/login').set('Content-Type', 'application/json').send('{"login":');
    expect([res.status, res.body.code]).toEqual([400, 'validation']);
  });
  it('lets only the web app of this computer read answers in a browser', async () => {
    expect((await w.http.get('/v1/health').set('Origin', 'http://localhost:3000')).headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect((await w.http.get('/v1/health').set('Origin', 'https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
  });
});
