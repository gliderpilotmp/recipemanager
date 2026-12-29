import { ingredientLine, parseIngredient } from './ingredients';
import { CATEGORIES, emptyDraft, type Draft, type Recipe } from './types';

const H_ING = /^(?:die\s+)?(?:zutaten|einkaufsliste)\b(.*)$/i;
const H_STEPS = /^(?:die\s+)?(?:zubereitung|anleitung|arbeitsschritte|schritte|so geht['’]?s|und so wird['’]?s gemacht|vorgehen)\b\s*:?\s*(.*)$/i;
const PORTIONS = /(\d+)\s*(?:portionen|portion|personen|person|stück|stk)\b/i;
const META = /^(?:kategorie|dauer|arbeitszeit|zubereitungszeit|gesamtzeit|kochzeit|backzeit|zeit|portionen|für\s+\d+|ergibt|quelle|schwierigkeit|\d+\s*(?:portion|person))/i;
const TIMEISH = /^(?:ca\.?\s*)?\d+(?:[.,]\d+)?\s*(?:-\s*\d+\s*)?(?:min\b|minuten?\b|std\b|stunden?\b|h\b|°|grad\b)/i;
const NUMBERED = /^(?:schritt\s*)?\d{1,2}\s*[.):]\s+/i;

function minutesIn(text: string): number {
  const h = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|std\b|stunden?\b)/i);
  const m = text.match(/(\d+)\s*(?:min\b|minuten?\b)/i);
  return Math.round((h ? parseFloat(h[1].replace(',', '.')) * 60 : 0) + (m ? parseInt(m[1]) : 0));
}

function looksLikeIngredient(line: string): boolean {
  if (/^[•*·▪–—-]\s*\S/.test(line) && line.length < 60) return true;
  return /^(?:ca\.?\s*)?[\d½¼¾⅓⅔⅛]/.test(line) && !TIMEISH.test(line) && !NUMBERED.test(line) && line.length < 60 && !/[a-zäöüß]{3,}\.$/i.test(line);
}

/** Fügt umgebrochene Zeilen wieder zu ganzen Schritten zusammen. */
export function joinSteps(lines: string[]): string[] {
  const numbered = lines.filter((l) => NUMBERED.test(l)).length >= 2;
  const steps: string[] = [];
  let open = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (!numbered) open = false; continue; }
    const starts = numbered ? NUMBERED.test(line) : !open;
    const text = line.replace(NUMBERED, '').replace(/^[•*·▪–—-]\s+/, '');
    if (starts || !steps.length) steps.push(text);
    else {
      const last = steps[steps.length - 1];
      // Silbentrennung am Zeilenende auflösen
      steps[steps.length - 1] = /[a-zäöüß]-$/.test(last) && /^[a-zäöüß]/.test(text) ? last.slice(0, -1) + text : `${last} ${text}`;
    }
    open = numbered || !/[.!?:]$/.test(text);
  }
  return steps;
}

/** Liest ein Rezept aus freiem Text: aus einer Textdatei oder aus der Texterkennung. */
export function parseRecipe(source: string): Draft {
  const draft = emptyDraft();
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim());
  const hasIngHeading = lines.some((l) => H_ING.test(l) && l.length < 60);
  const ing: string[] = [];
  const steps: string[] = [];
  let part: 'head' | 'ing' | 'steps' = 'head';
  for (const line of lines) {
    if (!line) { if (part === 'steps') steps.push(''); continue; }
    const short = line.length < 60;
    if (short && part !== 'steps' && H_ING.test(line)) {
      part = 'ing';
      const p = line.match(PORTIONS) ?? line.match(/für\s+(\d+)/i);
      if (p) draft.portions = parseInt(p[1]);
      continue;
    }
    const s = line.match(H_STEPS);
    if (s && (short || /:/.test(line.slice(0, 20)))) {
      part = 'steps';
      if (s[1]) steps.push(s[1]);
      continue;
    }
    if (part === 'head') {
      if (!draft.name) { draft.name = line.replace(/^(?:rezept|titel|name)\s*:\s*/i, ''); continue; }
      const cat = line.match(/^kategorie\s*:\s*(.+)$/i);
      if (cat) { draft.category = CATEGORIES.find((c) => c.toLowerCase() === cat[1].trim().toLowerCase()) ?? 'Sonstiges'; continue; }
      const p = line.match(PORTIONS) ?? line.match(/^(?:portionen\s*:?|für)\s*(\d+)/i);
      const meta = short && (META.test(line) || TIMEISH.test(line));
      if (meta) {
        if (p) draft.portions = parseInt(p[1]);
        draft.minutes = Math.max(draft.minutes, minutesIn(line));
        continue;
      }
      if (hasIngHeading) continue; // Einleitungstext
      part = looksLikeIngredient(line) ? 'ing' : 'steps';
    }
    if (part === 'ing') {
      if (hasIngHeading && !NUMBERED.test(line) && line.length < 90) ing.push(line);
      else if (looksLikeIngredient(line) || (short && !/[.!?]$/.test(line) && line.split(' ').length <= 4)) ing.push(line);
      else part = 'steps';
    }
    if (part === 'steps') steps.push(line);
  }
  draft.ingredients = ing.map(parseIngredient);
  draft.steps = joinSteps(steps);
  draft.portions = Math.min(99, Math.max(1, draft.portions));
  return draft;
}

export function recipeToText(r: Recipe): string {
  const head = [r.name, '', `Kategorie: ${r.category}`, ...(r.minutes ? [`Dauer: ${r.minutes} Minuten`] : [])];
  return [
    ...head, '', `Zutaten für ${r.portions} ${r.portions === 1 ? 'Portion' : 'Portionen'}`, ...r.ingredients.map(ingredientLine),
    '', 'Zubereitung', ...r.steps.map((s, i) => `${i + 1}. ${s}`), '',
  ].join('\n');
}
