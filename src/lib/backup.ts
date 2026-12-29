import type { Ingredient, Recipe } from './types';

export const BACKUP_APP = 'rezepte';

/** crypto.randomUUID gibt es nur über HTTPS, im Heimnetz läuft die App oft ohne. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export function makeBackup(recipes: Recipe[]): string {
  return JSON.stringify({ app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), recipes }, null, 1);
}

const str = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function readRecipe(v: unknown): Recipe | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name, 200).trim();
  if (!name) return null;
  const ingredients = (Array.isArray(o.ingredients) ? o.ingredients : []).flatMap((x): Ingredient[] => {
    if (!x || typeof x !== 'object') return [];
    const i = x as Record<string, unknown>;
    if (!str(i.name)) return [];
    return [{
      name: str(i.name, 300), unit: str(i.unit, 20),
      amount: typeof i.amount === 'number' && Number.isFinite(i.amount) ? i.amount : null,
      ...(typeof i.max === 'number' && Number.isFinite(i.max) ? { max: i.max } : {}),
      ...(i.heading === true ? { heading: true } : {}),
    }];
  });
  const now = Date.now();
  const photo = str(o.photo, 10_000_000);
  const notes = (Array.isArray(o.notes) ? o.notes : []).map((s) => str(s)).filter(Boolean);
  return {
    id: str(o.id, 80) || newId(), name, ingredients,
    category: str(o.category, 60) || 'Sonstiges',
    minutes: num(o.minutes, 0, 0, 100000), portions: num(o.portions, 4, 1, 99),
    steps: (Array.isArray(o.steps) ? o.steps : []).map((s) => str(s)).filter(Boolean),
    ...(notes.length ? { notes } : {}),
    ...(typeof o.source === 'string' ? { source: str(o.source, 2000) } : {}),
    ...(/^data:image\/(?:jpeg|png|webp);base64,/.test(photo) ? { photo } : {}),
    createdAt: num(o.createdAt, now, 0, now), updatedAt: num(o.updatedAt, now, 0, now),
  };
}

export function readBackup(text: string): Recipe[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Die Datei ist keine lesbare Sicherung.'); }
  const o = data as { app?: unknown; recipes?: unknown } | null;
  if (!o || o.app !== BACKUP_APP || !Array.isArray(o.recipes)) throw new Error('Das ist keine Sicherung aus dieser App.');
  return o.recipes.map(readRecipe).filter((r) => r !== null);
}

/** Neues kommt dazu, Vorhandenes wird nur durch einen neueren Stand ersetzt, gelöscht wird nichts. */
export function mergeRecipes(existing: Recipe[], incoming: Recipe[]) {
  const byId = new Map(existing.map((r) => [r.id, r]));
  let added = 0, updated = 0, same = 0;
  const changed = new Map<string, Recipe>();
  for (const r of incoming) {
    const old = byId.get(r.id);
    if (old && old.updatedAt >= r.updatedAt) { same++; continue; }
    if (old) updated++; else added++;
    byId.set(r.id, r);
    changed.set(r.id, r);
  }
  return { changed: [...changed.values()], added, updated, same };
}
