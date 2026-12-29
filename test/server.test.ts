import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'rezepte-'));
let proc: ChildProcess;
let url = '';
let cookie = '';

async function start() {
  proc = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: '0', DATA_DIR: join(dir, 'daten'), APP_DIR: join(dir, 'app') } });
  url = await new Promise((ok, fail) => {
    proc.stdout!.on('data', (d) => { const m = /Port (\d+)/.exec(String(d)); if (m) ok(`http://127.0.0.1:${m[1]}`); });
    proc.on('exit', (c) => fail(new Error(`beendet: ${c}`)));
  });
}
const stop = () => new Promise((ok) => { proc.once('exit', ok); proc.kill('SIGTERM'); });
async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, cookie: r.headers.get('set-cookie') ?? '', json: await r.json().catch(() => null) };
}

beforeAll(async () => {
  const { mkdirSync } = await import('node:fs');
  mkdirSync(join(dir, 'app'));
  writeFileSync(join(dir, 'app', 'index.html'), 'hallo');
  await start();
});
afterAll(async () => { await stop(); rmSync(dir, { recursive: true }); });

describe('Server', () => {
  it('verlangt eine Anmeldung', async () => {
    expect((await call('/api/status')).json).toMatchObject({ setup: true, name: null });
    expect((await call('/api/sync', { since: 0, changes: [] })).status).toBe(401);
  });
  it('legt genau ein Konto an', async () => {
    expect((await call('/api/setup', { name: 'Koch', password: 'kurz' })).status).toBe(400);
    const r = await call('/api/setup', { name: 'Koch', password: 'sehr geheim 1' }, { 'x-forwarded-proto': 'https' });
    expect(r.status).toBe(200);
    expect(r.cookie).toMatch(/HttpOnly; SameSite=Strict.*Secure/);
    cookie = r.cookie.split(';')[0];
    expect((await call('/api/setup', { name: 'Zweiter', password: 'sehr geheim 2' })).status).toBe(409);
    expect((await call('/api/status')).json).toMatchObject({ setup: false, name: 'Koch' });
  });
  it('gleicht ab: Neueres gewinnt, Gelöschtes bleibt gelöscht', async () => {
    const t = Date.now() - 10_000;
    const a = await call('/api/sync', { since: 0, changes: [{ key: 'recipe:1', value: { name: 'A' }, updated: t }] });
    expect(a.json.entries).toEqual([]);
    const b = await call('/api/sync', { since: 0, changes: [{ key: 'recipe:1', value: { name: 'alt' }, updated: t - 5 }] });
    expect(b.json.entries).toEqual([{ key: 'recipe:1', value: { name: 'A' }, updated: t }]);
    await call('/api/sync', { since: b.json.since, changes: [{ key: 'recipe:1', value: null, updated: t + 5 }] });
    const c = await call('/api/sync', { since: a.json.since, changes: [] });
    expect(c.json.entries).toEqual([{ key: 'recipe:1', value: null, updated: t + 5 }]);
    expect((await call('/api/sync', { since: c.json.since, changes: [] })).json.entries).toEqual([]);
  });
  it('lässt eine vorgehende Uhr nicht für immer gewinnen', async () => {
    const r = await call('/api/sync', { since: 0, changes: [{ key: 'list:x', value: 1, updated: Date.now() + 1e9 }] });
    expect(r.json.entries.find((e: { key: string }) => e.key === 'list:x').updated).toBeLessThanOrEqual(Date.now());
  });
  it('liefert große Mengen in Teilen vollständig', async () => {
    const big = 'x'.repeat(1_500_000);
    for (let i = 0; i < 5; i++) await call('/api/sync', { since: 0, changes: [{ key: `recipe:g${i}`, value: big, updated: Date.now() }] });
    const keys = new Set<string>();
    let since = 0, more = true, pages = 0;
    while (more) { const r = (await call('/api/sync', { since, changes: [] })).json; r.entries.forEach((e: { key: string }) => keys.add(e.key)); since = r.since; more = r.more; pages++; }
    expect(pages).toBeGreaterThan(1);
    expect([0, 1, 2, 3, 4].every((i) => keys.has(`recipe:g${i}`))).toBe(true);
  });
  it('gibt nichts außerhalb der App heraus und nimmt keine Formulare an', async () => {
    expect((await fetch(`${url}/`)).status).toBe(200);
    for (const p of ['/..%2fdaten%2frezepte.db', '/%2e%2e/daten/rezepte.db', '/fehlt']) expect((await fetch(url + p)).status).toBe(404);
    expect((await call('/api/sync', {}, { 'content-type': 'text/plain' })).status).toBe(415);
  });
  it('behält alles nach einem Neustart und sichert täglich', async () => {
    await stop();
    expect(existsSync(join(dir, 'daten', 'sicherung'))).toBe(true);
    await start();
    expect((await call('/api/status')).json.name).toBe('Koch');
  });
  it('meldet andere Geräte nach einem neuen Passwort ab', async () => {
    const other = (await call('/api/login', { name: 'koch', password: 'sehr geheim 1' }, { cookie: '' })).cookie.split(';')[0];
    expect((await call('/api/password', { current: 'falsch', password: 'ganz neu 123' })).status).toBe(403);
    expect((await call('/api/password', { current: 'sehr geheim 1', password: 'ganz neu 123' })).status).toBe(200);
    expect((await call('/api/sync', { since: 0 }, { cookie: other })).status).toBe(401);
    expect((await call('/api/status')).json.name).toBe('Koch');
  });
  it('bremst nach zehn falschen Passwörtern', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.9' };
    const codes = await Promise.all(Array.from({ length: 14 }, () => call('/api/login', { name: 'Koch', password: 'falsch' }, ip).then((r) => r.status)));
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(1);
    expect((await call('/api/login', { name: 'Koch', password: 'ganz neu 123' }, ip)).status).toBe(429);
    expect((await call('/api/login', { name: 'Koch', password: 'ganz neu 123' }, { 'x-forwarded-for': '203.0.113.10' })).status).toBe(200);
  });
});
