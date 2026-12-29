import { isEnglish, translateIngredient, translateLine, translateMeasures } from './english';
import { ingredientLine, parseIngredient } from './ingredients';
import { isSourceHeading, outsideLinks, sourceLine, withSource } from './source';
import { CATEGORIES, emptyDraft, type Draft, type Recipe } from './types';

const H_ING = /^(?:die\s+)?(?:zutaten|einkaufsliste)\b(.*)$/i;
const H_STEPS = /^(?:die\s+)?(?:zubereitung|anleitung|arbeitsschritte|schritte|so geht['’]?s|und so wird['’]?s gemacht|vorgehen)\b\s*:?\s*(.*)$/i;
const H_NOTES = /^(?:tipps?|hinweise?|notizen?|anmerkungen?|gut zu wissen|tipps\s*(?:und|&)\s*(?:hinweise|tricks))\s*(?::\s*(.*))?$/i;
/** Einzelner Hinweis mitten im Text, bleibt samt Beginn erhalten */
const WARNING = /^(?:wichtig|achtung|vorsicht)\s*[:!]/i;
const BULLET = /^[•*·▪–—-]\s+/;
const PORTIONS = /(\d+)\s*(?:portionen|portion|personen|person|stück|stk)\b/i;
const META = /^(?:kategorie|dauer|arbeitszeit|zubereitungszeit|gesamtzeit|kochzeit|backzeit|zeit|portionen|für\s+\d+|ergibt|quelle|schwierigkeit|\d+\s*(?:portion|person))/i;
const TIMEISH = /^(?:ca\.?\s*)?\d+(?:[.,]\d+)?\s*(?:-\s*\d+\s*)?(?:min\b|minuten?\b|std\b|stunden?\b|h\b|°|grad\b)/i;
const NUMBERED = /^(?:schritt\s*)?\d{1,2}\s*[.):]\s+/i;

const PEOPLE = /(\d+)\s*(?:portionen|portion|personen|person)\b/i;
const portionsIn = (text: string) => text.match(PEOPLE) ?? text.match(PORTIONS);

function minutesIn(source: string): number {
  const text = source.replace(/(\d*)\s*½/g, (_, n: string) => `${n || 0},5`);
  const h = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|std\b|stunden?\b)/i);
  const m = text.match(/(\d+)\s*(?:min\b|minuten?\b)/i);
  return Math.round((h ? parseFloat(h[1].replace(',', '.')) * 60 : 0) + (m ? parseInt(m[1]) : 0));
}

/** „Dauer ca. 2 Stunden“ mitten in einem Einleitungssatz */
function durationIn(text: string): number {
  const at = text.search(/\b(?:dauer|arbeitszeit|zubereitungszeit|gesamtzeit|zeitaufwand)\b/i);
  return at < 0 ? 0 : minutesIn(text.slice(at, at + 45));
}

/** Erkennt Zwischenüberschriften ohne Doppelpunkt („Teig“, „Belag“) und teilt „Knoblauchwasser: 4 Zehen, 80 ml Wasser“ auf. */
function ingredientLines(lines: string[]): string[] {
  const bulleted = lines.filter((l) => BULLET.test(l)).length >= 2;
  const out: string[] = [];
  lines.forEach((line, n) => {
    if (!line) return;
    const next = lines.slice(n + 1).find(Boolean) ?? '';
    const alone = !lines[n - 1] && !lines[n + 1];
    if (!BULLET.test(line) && /^[A-ZÄÖÜ][^\d½¼¾⅓⅔⅛,.:]{1,40}$/.test(line) && (bulleted ? BULLET.test(next) : alone && looksLikeIngredient(next))) { out.push(`${line}:`); return; }
    const group = line.replace(BULLET, '').match(/^([A-ZÄÖÜ][^:\d]{2,40}):\s+(.+)$/);
    const parts = group?.[2].split(/,\s+|\s+und\s+(?=[\d½¼¾⅓⅔⅛])/) ?? [];
    if (group && parts.length > 1 && parts.every((p) => /^(?:ca\.?\s*)?[\d½¼¾⅓⅔⅛]/.test(p))) out.push(...parts.map((p) => `${p} (für ${group[1].trim()})`));
    else out.push(line);
  });
  return out;
}

function joinNotes(lines: string[]): string[] {
  const notes: string[] = [];
  let open = false;
  for (const line of lines) {
    if (!line) { open = false; continue; }
    const text = line.replace(BULLET, '');
    if (open && !BULLET.test(line) && !WARNING.test(line)) notes[notes.length - 1] += ` ${text}`;
    else notes.push(text);
    open = true;
  }
  return notes;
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
  const lines = source.replace(/^\uFEFF/, '').trim().replace(/^["„“]([\s\S]*)["“”]$/, '$1').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim())
    .map((l) => l.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, t: string, u: string) => (t === u ? u : `${t}: ${u}`))).map((l) => outsideLinks(l, translateLine));
  const english = isEnglish(source);
  const hasIngHeading = lines.some((l) => H_ING.test(l) && l.length < 60);
  const hasStepsHeading = lines.some((l) => { const m = l.match(H_STEPS); return m && !m[1]; });
  const ing: string[] = [];
  const steps: string[] = [];
  const notes: string[] = [];
  let part: 'head' | 'ing' | 'steps' | 'notes' = 'head';
  let warning = false;
  for (const line of lines) {
    if (!line) { if (part === 'steps') steps.push(''); if (part === 'ing') ing.push(''); if (part === 'notes') notes.push(''); continue; }
    const short = line.length < 60;
    const found = sourceLine(line);
    if (found && !draft.source) { draft.source = found; continue; }
    if (isSourceHeading(line)) { if (draft.name) part = 'notes'; continue; }
    if (short && part !== 'steps' && !(part === 'notes' && ing.length) && H_ING.test(line)) {
      part = 'ing';
      const p = portionsIn(line) ?? line.match(/für\s+(\d+)/i);
      if (p) draft.portions = parseInt(p[1]);
      continue;
    }
    const s = line.match(H_STEPS);
    if (s && (part === 'notes' ? !s[1] : short || /:/.test(line.slice(0, 20)))) {
      part = 'steps';
      if (s[1]) steps.push(s[1]);
      continue;
    }
    if (draft.name) {
      const h = line.match(H_NOTES);
      if (h) { part = 'notes'; warning = false; notes.push('', ...(h[1] ? [h[1]] : [])); continue; }
      if (part !== 'notes' && WARNING.test(line)) {
        notes.push('', line);
        if (part === 'steps') { part = 'notes'; warning = true; }
        continue;
      }
      // Nach einem Hinweis zwischen den Schritten geht es mit dem nächsten nummerierten Schritt weiter.
      if (part === 'notes' && warning && NUMBERED.test(line)) part = 'steps';
      if (part === 'notes') { notes.push(line); continue; }
    }
    if (part === 'head') {
      if (!draft.name) {
        draft.name = line.replace(/^(?:rezept|titel|name)\s*:\s*/i, '');
        const extra = draft.name.match(/^(.+?)\s*\(([^)]*)\)$/);
        const p = extra && (portionsIn(extra[2]) ?? extra[2].match(/^für\s+(\d+)/i));
        if (extra && p) {
          draft.name = extra[1];
          draft.portions = parseInt(p[1]);
          if (extra[2].includes(',')) notes.push(`Ergibt: ${extra[2]}`, '');
        }
        continue;
      }
      const cat = line.match(/^kategorie\s*:\s*(.+)$/i);
      if (cat) { draft.category = CATEGORIES.find((c) => c.toLowerCase() === cat[1].trim().toLowerCase()) ?? 'Sonstiges'; continue; }
      const p = portionsIn(line) ?? line.match(/^(?:portionen\s*:?|für)\s*(\d+)/i);
      const meta = short && (META.test(line) || TIMEISH.test(line));
      if (meta) {
        if (p) draft.portions = parseInt(p[1]);
        const m = minutesIn(line);
        draft.minutes = Math.max(draft.minutes, m);
        if (!p && !m) notes.push(line, '');
        continue;
      }
      if (hasIngHeading) { // Einleitungstext
        draft.minutes = Math.max(draft.minutes, durationIn(line));
        notes.push(line);
        continue;
      }
      part = looksLikeIngredient(line) ? 'ing' : 'steps';
    }
    if (part === 'ing') {
      if (hasIngHeading && (hasStepsHeading || (!NUMBERED.test(line) && line.length < 90))) ing.push(line);
      else if (looksLikeIngredient(line) || (short && !/[.!?]$/.test(line) && line.split(' ').length <= 4)) ing.push(line);
      else part = 'steps';
    }
    if (part === 'steps') steps.push(line);
  }
  draft.ingredients = ingredientLines(ing.map((l) => translateIngredient(l, english))).map(parseIngredient);
  const tips = joinNotes(notes).map((n) => outsideLinks(n, translateMeasures));
  if (tips.length) draft.notes = tips;
  draft.steps = joinSteps(steps).map((s) => outsideLinks(s, translateMeasures));
  draft.portions = Math.min(99, Math.max(1, draft.portions));
  const done = withSource(draft);
  if (!done.notes?.length) delete done.notes;
  return done;
}

export function recipeToText(recipe: Recipe): string {
  const r = withSource(recipe);
  const head = [r.name, '', `Kategorie: ${r.category}`, ...(r.minutes ? [`Dauer: ${r.minutes} Minuten`] : []), ...(r.source ? [`Quelle: ${r.source}`] : [])];
  return [
    ...head, '', `Zutaten für ${r.portions} ${r.portions === 1 ? 'Portion' : 'Portionen'}`, ...r.ingredients.map(ingredientLine),
    '', 'Zubereitung', ...r.steps.map((s, i) => `${i + 1}. ${s}`), '',
    ...(r.notes?.length ? ['Tipps', ...r.notes.map((n) => `- ${n}`), ''] : []),
  ].join('\n');
}
