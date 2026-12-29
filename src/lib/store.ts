import { openDB } from 'idb';
import { useSyncExternalStore } from 'react';
import type { Recipe, Shopping } from './types';

export interface State { ready: boolean; recipes: Recipe[]; shopping: Shopping; apiKey: string; lastBackup: number }

const db = openDB('rezepte', 1, {
  upgrade(d) {
    d.createObjectStore('recipes', { keyPath: 'id' });
    d.createObjectStore('settings');
  },
});

let state: State = { ready: false, recipes: [], shopping: { recipes: {}, extra: [], done: {} }, apiKey: '', lastBackup: 0 };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const sorted = (r: Recipe[]) => [...r].sort((a, b) => b.createdAt - a.createdAt || a.name.localeCompare(b.name, 'de'));

export const getState = () => state;
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getState);

export async function load() {
  const d = await db;
  const [recipes, shopping, apiKey, lastBackup] = await Promise.all([
    d.getAll('recipes'), d.get('settings', 'shopping'), d.get('settings', 'apiKey'), d.get('settings', 'lastBackup'),
  ]);
  set({ ready: true, recipes: sorted(recipes), shopping: shopping ?? state.shopping, apiKey: apiKey ?? '', lastBackup: lastBackup ?? 0 });
}

export async function saveRecipes(list: Recipe[]) {
  const tx = (await db).transaction('recipes', 'readwrite');
  await Promise.all([...list.map((r) => tx.store.put(r)), tx.done]);
  const ids = new Set(list.map((r) => r.id));
  set({ recipes: sorted([...state.recipes.filter((r) => !ids.has(r.id)), ...list]) });
  // Bittet den Browser, die Rezepte bei Platzmangel nicht zu löschen.
  void navigator.storage?.persist?.();
}

export async function removeRecipe(id: string) {
  await (await db).delete('recipes', id);
  set({ recipes: state.recipes.filter((r) => r.id !== id) });
}

export async function setShopping(change: (s: Shopping) => Shopping) {
  const shopping = change(state.shopping);
  set({ shopping });
  await (await db).put('settings', shopping, 'shopping');
}

export async function setSetting(key: 'apiKey' | 'lastBackup', value: string | number) {
  await (await db).put('settings', value, key);
  set({ [key]: value });
}
