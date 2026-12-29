import { openDB, type IDBPDatabase } from 'idb';
import { useSyncExternalStore } from 'react';
import { acceptRemote, shoppingChanges, toRecipes, toShopping, type Entry, type LocalEntry } from './entries';
import type { Recipe, Shopping } from './types';

/** ok = abgeglichen, busy = läuft, offline = Server nicht erreichbar, signedout = Anmeldung abgelaufen */
export type SyncState = 'ok' | 'busy' | 'offline' | 'signedout';
export interface State {
  ready: boolean;
  /** Name des Kontos auf diesem Gerät, leer = noch nie angemeldet */
  account: string;
  recipes: Recipe[];
  shopping: Shopping;
  apiKey: string;
  sync: SyncState;
  lastSync: number;
  pending: number;
}

const db: Promise<IDBPDatabase> = openDB('rezepte-konto', 1, {
  upgrade(d) {
    d.createObjectStore('entries', { keyPath: 'key' });
    d.createObjectStore('settings');
  },
});

const entries = new Map<string, LocalEntry>();
const empty = { recipes: [], shopping: { recipes: {}, extra: [], done: {} }, pending: 0 } satisfies Partial<State>;
let state: State = { ready: false, account: '', apiKey: '', sync: 'busy', lastSync: 0, ...empty };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
function refresh(more: Partial<State> = {}) {
  let pending = 0;
  for (const e of entries.values()) pending += e.dirty;
  set({ recipes: toRecipes(entries.values()), shopping: toShopping(entries.values()), pending, ...more });
}

export const getState = () => state;
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getState);

export async function load() {
  const d = await db;
  const [all, account, apiKey, lastSync] = await Promise.all([
    d.getAll('entries') as Promise<LocalEntry[]>, d.get('settings', 'account'), d.get('settings', 'apiKey'), d.get('settings', 'lastSync'),
  ]);
  all.forEach((e) => entries.set(e.key, e));
  refresh({ ready: true, account: account ?? '', apiKey: apiKey ?? '', lastSync: lastSync ?? 0 });
  addEventListener('online', () => void sync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sync(); });
  setInterval(() => { if (document.visibilityState === 'visible') void sync(); }, 15_000);
  void sync();
}

// ---------- Änderungen am Gerät ----------
let timer: ReturnType<typeof setTimeout> | undefined;
async function write(changes: [string, unknown][]) {
  if (!changes.length) return;
  const now = Date.now();
  const list = changes.map(([key, value]): LocalEntry => ({ key, value, updated: Math.max(now, (entries.get(key)?.updated ?? 0) + 1), dirty: 1 }));
  const before = list.map((e) => entries.get(e.key));
  list.forEach((e) => entries.set(e.key, e));
  refresh();
  try {
    const tx = (await db).transaction('entries', 'readwrite');
    await Promise.all([...list.map((e) => tx.store.put(e)), tx.done]);
  } catch (e) {
    list.forEach((x, i) => { if (entries.get(x.key) === x) { const old = before[i]; if (old) entries.set(x.key, old); else entries.delete(x.key); } });
    refresh();
    throw e;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), 400);
}

export async function saveRecipes(list: Recipe[]) {
  await write(list.map((r) => [`recipe:${r.id}`, r]));
  // Bittet den Browser, die Kopie am Gerät bei Platzmangel nicht zu löschen.
  void navigator.storage?.persist?.();
}
export const removeRecipe = (id: string) => write([[`recipe:${id}`, null], ...(state.shopping.recipes[id] ? [[`list:${id}`, null] as [string, unknown]] : [])]);
export const setShopping = (change: (s: Shopping) => Shopping) => write(shoppingChanges(state.shopping, change(state.shopping)));

export async function setSetting(key: 'apiKey', value: string) {
  await (await db).put('settings', value, key);
  set({ [key]: value });
}

// ---------- Server ----------
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
async function api<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(new URL(`api/${path}`, document.baseURI), body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
  } catch { throw new ApiError(0, 'Der Server ist gerade nicht erreichbar.'); }
  const data = await r.json().catch(() => null);
  if (!data || (r.ok && typeof data !== 'object')) throw new ApiError(0, 'Der Server ist gerade nicht erreichbar.');
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Das hat leider nicht geklappt.');
  return data;
}

export const serverStatus = () => api<{ app: string; setup: boolean; name: string | null }>('status');

async function signedIn(name: string) {
  await (await db).put('settings', name, 'account');
  set({ account: name, sync: 'busy' });
  await sync();
}
export const signIn = async (mode: 'login' | 'setup', name: string, password: string) => signedIn((await api<{ name: string }>(mode, { name, password })).name);
/** Nach einem Neuladen ist das Gerät oft noch angemeldet. */
export const resume = signedIn;
export const changePassword = (current: string, password: string) => api('password', { current, password });

export async function signOut() {
  await sync();
  if (state.pending) throw new Error('Es gibt noch Änderungen, die nicht am Server sind. Bitte melde dich ab, sobald er erreichbar ist.');
  await api('logout', {});
  const d = await db;
  const tx = d.transaction(['entries', 'settings'], 'readwrite');
  await Promise.all([tx.objectStore('entries').clear(), tx.objectStore('settings').clear(), tx.done]);
  entries.clear();
  set({ ...empty, account: '', apiKey: '', lastSync: 0 });
}

interface SyncAnswer { server: string; since: number; more: boolean; entries: Entry[] }
const CHUNK = 700_000; // bleibt unter der üblichen 1-MB-Grenze von Reverse Proxys

let running: Promise<void> | null = null;
let again = false;
export function sync(): Promise<void> {
  if (!state.account) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; await syncOnce(); } while (again && state.sync === 'ok');
  })().finally(() => { running = null; });
  return running;
}

async function syncOnce() {
  if (state.pending) set({ sync: 'busy' });
  try {
    const d = await db;
    let since: number = (await d.get('settings', 'since')) ?? 0;
    const known: string | undefined = await d.get('settings', 'server');
    let more = true;
    while (more) {
      const batch: LocalEntry[] = [];
      let size = 0, left = false;
      for (const e of entries.values()) {
        if (!e.dirty) continue;
        const bytes = JSON.stringify(e.value).length;
        if (batch.length && size + bytes > CHUNK) { left = true; break; }
        batch.push(e);
        size += bytes;
      }
      const answer = await api<SyncAnswer>('sync', { since, changes: batch.map(({ key, value, updated }) => ({ key, value, updated })) });
      if (known && answer.server !== known) {
        // Neuer oder zurückgesetzter Server: alles von hier noch einmal hinschicken.
        const all = [...entries.values()].map((e): LocalEntry => ({ ...e, dirty: 1 }));
        const tx = d.transaction(['entries', 'settings'], 'readwrite');
        await Promise.all([...all.map((e) => tx.objectStore('entries').put(e)), tx.objectStore('settings').put(answer.server, 'server'), tx.objectStore('settings').put(0, 'since'), tx.done]);
        all.forEach((e) => entries.set(e.key, e));
        again = true;
        break;
      }
      const changed: LocalEntry[] = [];
      for (const sent of batch) if (entries.get(sent.key) === sent) changed.push({ ...sent, dirty: 0 });
      changed.forEach((e) => entries.set(e.key, e));
      for (const e of answer.entries) {
        if (!acceptRemote(entries.get(e.key), e)) continue;
        const next: LocalEntry = { ...e, dirty: 0 };
        entries.set(e.key, next);
        changed.push(next);
      }
      since = answer.since;
      const tx = d.transaction(['entries', 'settings'], 'readwrite');
      await Promise.all([
        ...changed.map((e) => tx.objectStore('entries').put(e)),
        tx.objectStore('settings').put(since, 'since'), tx.objectStore('settings').put(answer.server, 'server'), tx.done,
      ]);
      if (changed.length) refresh();
      more = answer.more || left;
    }
    const lastSync = Date.now();
    await d.put('settings', lastSync, 'lastSync');
    refresh({ sync: 'ok', lastSync });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) set({ sync: 'signedout' });
    else { if (!(e instanceof ApiError)) console.error(e); set({ sync: 'offline' }); }
  }
}
