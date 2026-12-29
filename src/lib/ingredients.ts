import type { Ingredient } from './types';

const UNITS: Record<string, string> = {
  g: 'g', gr: 'g', gramm: 'g', kg: 'kg', kilo: 'kg', kilogramm: 'kg', dag: 'dag', deka: 'dag',
  ml: 'ml', milliliter: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  el: 'EL', esslöffel: 'EL', tl: 'TL', teelöffel: 'TL', msp: 'Msp.', messerspitze: 'Msp.',
  prise: 'Prise', prisen: 'Prise', bund: 'Bund', zehe: 'Zehe', zehen: 'Zehe', dose: 'Dose', dosen: 'Dose',
  glas: 'Glas', gläser: 'Glas', becher: 'Becher', pkg: 'Pkg.', pck: 'Pkg.', pkt: 'Pkg.', päckchen: 'Pkg.',
  packung: 'Pkg.', packungen: 'Pkg.', tasse: 'Tasse', tassen: 'Tasse', scheibe: 'Scheibe', scheiben: 'Scheibe',
  blatt: 'Blatt', blätter: 'Blatt', zweig: 'Zweig', zweige: 'Zweig', würfel: 'Würfel', schuss: 'Schuss',
  handvoll: 'Handvoll', stange: 'Stange', stangen: 'Stange', stück: '', stk: '', st: '',
};
const PLURAL: Record<string, string> = {
  Prise: 'Prisen', Zehe: 'Zehen', Dose: 'Dosen', Glas: 'Gläser', Tasse: 'Tassen', Scheibe: 'Scheiben',
  Blatt: 'Blätter', Zweig: 'Zweige', Stange: 'Stangen',
};
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])`;
const LINE = new RegExp(String.raw`^(?:ca\.?|etwa|circa)?\s*(${NUM})(?:\s*(?:-|–|bis)\s*(${NUM}))?\s*(.*)$`, 'i');

export function parseNumber(text: string): number {
  let rest = text.trim();
  let sum = 0;
  for (const [sign, value] of Object.entries(FRACTIONS)) {
    if (rest.includes(sign)) { sum += value; rest = rest.replace(sign, '').trim(); }
  }
  for (const part of rest.split(/\s+/).filter(Boolean)) {
    const [a, b] = part.split('/');
    const n = parseFloat(a.replace(',', '.'));
    sum += b ? n / (parseFloat(b) || 1) : n;
  }
  return sum;
}

export function parseIngredient(line: string): Ingredient {
  const text = line.replace(/^[\s•*·▪–—-]+/, '').replace(/\s+/g, ' ').trim();
  if (/:$/.test(text)) return { name: text.slice(0, -1).trim(), amount: null, unit: '', heading: true };
  const m = text.match(LINE);
  if (!m || !m[3].trim()) return { name: text, amount: null, unit: '' };
  const amount = parseNumber(m[1]);
  const max = m[2] ? parseNumber(m[2]) : undefined;
  let name = m[3].trim();
  let unit = '';
  const word = name.match(/^([A-Za-zÄÖÜäöüß]+)\.?(?=\s)\s*/);
  if (word && word[1].toLowerCase() in UNITS) {
    unit = UNITS[word[1].toLowerCase()];
    name = name.slice(word[0].length).trim();
  }
  // „4 Knoblauchzehen“ und „4 Zehen Knoblauch“ sollen auf der Einkaufsliste zusammenfinden
  if (!unit && /^knoblauchzehen?\b/i.test(name)) { unit = 'Zehe'; name = name.replace(/^knoblauchzehen?/i, 'Knoblauch'); }
  return { name, amount, unit, ...(max !== undefined && max > amount ? { max } : {}) };
}

export function formatNumber(n: number): string {
  const rounded = n >= 20 ? Math.round(n) : n >= 3 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  return String(rounded).replace('.', ',');
}

export function formatAmount(i: Pick<Ingredient, 'amount' | 'max' | 'unit'>, factor = 1): string {
  if (i.amount === null) return '';
  let a = i.amount * factor;
  let b = i.max === undefined ? undefined : i.max * factor;
  let unit = i.unit;
  if ((unit === 'g' || unit === 'ml') && (b ?? a) >= 1000) {
    a /= 1000;
    if (b !== undefined) b /= 1000;
    unit = unit === 'g' ? 'kg' : 'l';
  }
  if ((b ?? a) > 1 && PLURAL[unit]) unit = PLURAL[unit];
  return `${formatNumber(a)}${b === undefined ? '' : `–${formatNumber(b)}`} ${unit}`.trim();
}

const WEIGHED = new Set(['g', 'kg', 'dag', 'ml', 'l', 'dl', 'cl']);
const QUANTITY = new RegExp(String.raw`^((?:ca\.?\s*|etwa\s*)?)(${NUM})(?:\s*(?:-|–|bis)\s*(${NUM}))?\s*([A-Za-zÄÖÜäöüß]+)`, 'i');
/**
 * Rechnet auch Mengen im Namen um: „frische Hefe (½ Würfel) oder 1 Packung Trockenhefe (7 g)“.
 * Eine Klammer hinter einer Stückzahl wie „2 Dosen Tomaten (400 g)“ gilt pro Stück und bleibt.
 */
export function scaleName(i: Ingredient, factor: number): string {
  if (factor === 1 || i.amount === null) return i.name;
  let unit = i.unit;
  const scale = (text: string) => text.replace(QUANTITY, (all, ca: string, a: string, b: string | undefined, word: string) => {
    if (!(word.toLowerCase() in UNITS)) return all;
    unit = UNITS[word.toLowerCase()];
    return ca + (formatAmount({ amount: parseNumber(a), unit, ...(b ? { max: parseNumber(b) } : {}) }, factor) || all);
  });
  return i.name.split(/(\s+oder\s+)/).map((part, n) => {
    if (n % 2) return part;
    const text = n ? scale(part) : part;
    return WEIGHED.has(unit) ? text.replace(/\(([^)]*)\)/, (_, inner: string) => { const keep = unit; const t = `(${scale(inner)})`; unit = keep; return t; }) : text;
  }).join('');
}

/** Frittieröl hängt vom Topf ab und nicht von den Portionen: Mengen unter „Zum Frittieren“ bleiben gleich. */
export function isFixed(list: Ingredient[], index: number): boolean {
  for (let n = index - 1; n >= 0; n--) if (list[n].heading) return /\b(?:frittieren|(?:her)?ausbacken)\b/i.test(list[n].name);
  return false;
}

/** Zeile, wie sie im Eingabefeld und in der Textdatei steht */
export function ingredientLine(i: Ingredient): string {
  if (i.heading) return `${i.name}:`;
  if (i.amount === null) return i.name;
  // Volle Genauigkeit, damit Bearbeiten keine Mengen verändert
  const exact = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
  const amount = exact(i.amount) + (i.max === undefined ? '' : `-${exact(i.max)}`);
  return [amount, i.unit, i.name].filter(Boolean).join(' ');
}

const BASE: Record<string, [string, number]> = {
  kg: ['g', 1000], dag: ['g', 10], g: ['g', 1], l: ['ml', 1000], dl: ['ml', 100], cl: ['ml', 10], ml: ['ml', 1],
};
export const toBase = (amount: number, unit: string): [number, string] => {
  const b = BASE[unit];
  return b ? [amount * b[1], b[0]] : [amount, unit];
};

const ADJECTIVES = /^(?:(?:sehr|große[rsn]?|kleine[rsn]?|mittelgroße[rsn]?|mittlere[rsn]?|frische[rsn]?|frisch|reife[rsn]?)\s+)+/i;
/** „große Zwiebeln, gehackt (rot)“ → „Zwiebeln“ */
export function shoppingName(name: string): string {
  const cleaned = name.replace(/\([^)]*\)/g, ' ').split(/,|\s+oder\s+(?=[\d½¼¾⅓⅔⅛])/)[0].replace(ADJECTIVES, '').replace(/\s+/g, ' ').trim();
  return cleaned || name.trim();
}
const IRREGULAR: Record<string, string> = { eier: 'ei', äpfel: 'apfel', öle: 'öl', nüsse: 'nuss', kürbisse: 'kürbis', knödel: 'knödel' };
/** Gleicher Schlüssel für Einzahl und Mehrzahl */
export function mergeKey(name: string): string {
  const n = shoppingName(name).toLowerCase();
  return IRREGULAR[n] ?? n.replace(/(e|el|er)n$/, '$1');
}

export const AISLES = ['Obst und Gemüse', 'Kühlregal', 'Fleisch und Fisch', 'Vorrat', 'Gewürze', 'Brot', 'Sonstiges'] as const;
export type Aisle = (typeof AISLES)[number];
// Reihenfolge zählt: Zusammengesetztes wie „Kokosmilch“ steht vor „Milch“.
const RULES: [Aisle, RegExp][] = [
  ['Vorrat', /kokosmilch|erdnussbutter|brühe|suppenwürfel|fond|passierte|passata|tomatenmark|dosentomate|stückige|geschälte tomate|ketchup|senf|mayo|essig|öl$|öl\b|zucker|mehl|grieß|stärke|backpulver|natron|germ|hefe|kürbiskern|sonnenblumenkern|honig|sirup|marmelade|röster|schokolade|kakao|nudel|spaghetti|penne|pasta|lasagne|reis|couscous|bulgur|quinoa|linsen|kichererbse|bohnen|haferflocken|rosinen|mandel|nüsse|nuss|kokos|currypaste|sojasauce|sojasoße|semmelbrösel|paniermehl|brösel|gelatine|wein|bier|rum/],
  ['Gewürze', /salz|pfeffer|paprikapulver|kümmel|zimt|muskat|vanille|kurkuma|currypulver|curry\b|koriandersamen|nelken|lorbeer|oregano|majoran|chilipulver|gewürz|safran|kardamom/],
  ['Fleisch und Fisch', /faschiert|hackfleisch|gehacktes|rind|schwein|huhn|hühn|hähnchen|pute|lamm|kalb|speck|schinken|wurst|würstchen|salami|fleisch|schnitzel|filet|lachs|thunfisch|fisch|garnele|shrimps|forelle/],
  ['Kühlregal', /^ei$|^eier$|eigelb|eiweiß|dotter|eiklar|butter|margarine|milch|obers|sahne|rahm|crème|creme fra|käse|parmesan|mozzarella|feta|gouda|emmentaler|topfen|quark|joghurt|mascarpone|ricotta|tofu|blätterteig|strudelteig/],
  ['Obst und Gemüse', /zwiebel|schalotte|knoblauch|zehe|karotte|möhre|kartoffel|erdäpfel|tomate|paradeiser|paprika|gurke|zucchini|melanzani|aubergine|kürbis|kraut|kohl|brokkoli|karfiol|spinat|mangold|salat|lauch|porree|sellerie|fenchel|rübe|rettich|radieschen|spargel|pilz|champignon|schwammerl|erbse|mais|avocado|ingwer|chili|petersilie|schnittlauch|basilikum|dill|koriander|minze|rosmarin|thymian|salbei|kräuter|apfel|äpfel|birne|banane|zitrone|limette|orange|beere|kirsche|zwetschke|pflaume|marille|aprikose|pfirsich|mango|ananas|traube|rhabarber|süßkartoffel|jungzwiebel|suppengrün/],
  ['Brot', /brot|semmel|brötchen|toast|baguette|ciabatta|tortilla|wrap|weckerl/],
];
export function aisleOf(name: string, unit = ''): Aisle {
  const n = shoppingName(name).toLowerCase();
  if (/^wasser$|^(warmes|kaltes|lauwarmes) wasser$/.test(n)) return 'Sonstiges';
  if (unit === 'Bund') return 'Obst und Gemüse';
  return RULES.find(([, re]) => re.test(n))?.[0] ?? 'Sonstiges';
}
