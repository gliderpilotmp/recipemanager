import { AISLES, aisleOf, formatAmount, isFixed, mergeKey, shoppingName, toBase, type Aisle } from './ingredients';
import type { Recipe, Shopping } from './types';

export interface ShoppingItem { key: string; name: string; amount: string; aisle: Aisle | 'Selbst ergänzt'; done: boolean; extra?: boolean }

/** Zählt gleiche Zutaten aller gewählten Rezepte zusammen, umgerechnet auf die gewünschten Portionen. */
export function buildList(recipes: Recipe[], shopping: Shopping): ShoppingItem[] {
  const sums = new Map<string, { name: string; aisle: Aisle; units: Map<string, number> }>();
  for (const r of recipes) {
    const portions = shopping.recipes[r.id];
    if (!portions) continue;
    for (const [n, i] of r.ingredients.entries()) {
      if (i.heading || /^(?:(?:warmes|kaltes|lauwarmes|heißes) )?wasser$/i.test(shoppingName(i.name))) continue;
      const key = mergeKey(i.name);
      const name = shoppingName(i.name);
      let entry = sums.get(key);
      if (!entry) sums.set(key, (entry = { name, aisle: aisleOf(i.name, i.unit), units: new Map() }));
      else if (name.length > entry.name.length) entry.name = name;
      if (i.amount === null) continue;
      const [amount, unit] = toBase((i.max ?? i.amount) * (isFixed(r.ingredients, n) ? 1 : portions / (r.portions || 1)), i.unit);
      entry.units.set(unit, (entry.units.get(unit) ?? 0) + amount);
    }
  }
  const items: ShoppingItem[] = [...sums].map(([key, e]) => {
    const amount = [...e.units].map(([unit, a]) => formatAmount({ amount: a, unit })).join(' + ');
    // Nur erledigt, solange die Menge gleich bleibt: kommt mehr dazu, muss man wieder hinschauen.
    return { key, name: e.name, amount, aisle: e.aisle, done: shopping.done[key] === amount };
  });
  items.sort((a, b) => AISLES.indexOf(a.aisle as Aisle) - AISLES.indexOf(b.aisle as Aisle));
  for (const text of shopping.extra)
    items.push({ key: `+${text}`, name: text, amount: '', aisle: 'Selbst ergänzt', done: shopping.done[`+${text}`] === '', extra: true });
  return items;
}

export function groupByAisle(items: ShoppingItem[]): [string, ShoppingItem[]][] {
  const groups = new Map<string, ShoppingItem[]>();
  for (const i of items) groups.set(i.aisle, [...(groups.get(i.aisle) ?? []), i]);
  return [...groups];
}

export function listAsText(items: ShoppingItem[]): string {
  return groupByAisle(items.filter((i) => !i.done))
    .map(([aisle, list]) => `${aisle}\n${list.map((i) => `- ${[i.amount, i.name].filter(Boolean).join(' ')}`).join('\n')}`)
    .join('\n\n');
}
