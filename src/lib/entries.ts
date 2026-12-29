import type { Recipe, Shopping } from './types';

/** Kleinste Einheit des Abgleichs. value null heißt gelöscht. */
export interface Entry { key: string; value: unknown; updated: number }
export type LocalEntry = Entry & { dirty: 0 | 1 };

// recipe:<id> → Rezept, list:<id> → Portionen, extra:<Text> → Zeitpunkt, done:<Schlüssel> → abgehakte Menge.
// Jedes Häkchen ist ein eigener Eintrag, damit zwei Leute gleichzeitig einkaufen können.
export function toShopping(entries: Iterable<Entry>): Shopping {
  const s: Shopping = { recipes: {}, extra: [], done: {} };
  const extra: [string, number][] = [];
  for (const { key, value } of entries) {
    if (value === null) continue;
    const at = key.indexOf(':');
    const kind = key.slice(0, at), id = key.slice(at + 1);
    if (kind === 'list' && typeof value === 'number') s.recipes[id] = value;
    else if (kind === 'extra') extra.push([id, Number(value) || 0]);
    else if (kind === 'done') s.done[id] = String(value);
  }
  s.extra = extra.sort((a, b) => a[1] - b[1]).map(([t]) => t);
  return s;
}

export function toRecipes(entries: Iterable<Entry>): Recipe[] {
  const list: Recipe[] = [];
  for (const e of entries) if (e.value !== null && e.key.startsWith('recipe:')) list.push(e.value as Recipe);
  return list.sort((a, b) => b.createdAt - a.createdAt || a.name.localeCompare(b.name, 'de'));
}

/** Nur das, was sich zwischen zwei Ständen der Einkaufsliste geändert hat. */
export function shoppingChanges(before: Shopping, after: Shopping, now = Date.now()): [string, unknown][] {
  const flat = (s: Shopping) => new Map<string, unknown>([
    ...Object.entries(s.recipes).map(([k, v]) => [`list:${k}`, v] as const),
    ...s.extra.map((t, i) => [`extra:${t}`, now + i] as const),
    ...Object.entries(s.done).map(([k, v]) => [`done:${k}`, v] as const),
  ]);
  const a = flat(before), b = flat(after);
  const out: [string, unknown][] = [];
  for (const [k, v] of b) if (!a.has(k) || (a.get(k) !== v && !k.startsWith('extra:'))) out.push([k, v]);
  for (const k of a.keys()) if (!b.has(k)) out.push([k, null]);
  return out;
}

/** Übernimmt Einträge vom Server, außer hier liegt schon etwas Neueres, das noch nicht gesendet ist. */
export function acceptRemote(local: LocalEntry | undefined, remote: Entry): boolean {
  return !local || !local.dirty || local.updated <= remote.updated;
}
