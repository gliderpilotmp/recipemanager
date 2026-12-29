import type { Recipe } from './types';

const URL_RE = /((?:https?:\/\/|www\.)[^\s<>"„“”]+)/i;
/** Satzzeichen am Ende gehören nicht zur Adresse, eine geschlossene Klammer in der Adresse schon. */
function trimUrl(raw: string): string {
  let u = raw;
  for (;;) {
    const last = u.slice(-1);
    if (/[.,;:!?'*\]]/.test(last) || (last === ')' && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0))) u = u.slice(0, -1);
    else return u;
  }
}

/** Zerlegt Text in normale Stücke und Adressen. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  text.split(new RegExp(URL_RE, 'gi')).forEach((part, n) => {
    if (n % 2 === 0) { if (part) out.push({ text: part }); return; }
    const url = trimUrl(part);
    const href = /^www\./i.test(url) ? `https://${url}` : url;
    out.push(URL.canParse(href) ? { text: url, href } : { text: url });
    if (part.length > url.length) out.push({ text: part.slice(url.length) });
  });
  return out;
}
export const firstLink = (text: string): string | undefined => splitLinks(text).find((p) => p.href)?.href;
/** Ändert nur den Text rund um Adressen. */
export const outsideLinks = (text: string, change: (t: string) => string): string => splitLinks(text).map((p) => (p.href ? p.text : change(p.text))).join('');

const LABEL = String.raw`(?:quelle|quellen|source|sources|link|links|url|website|webseite|original(?:rezept)?|original recipe|rezept von|recipe from|adapted from|gefunden (?:auf|bei))`;
const LABELED = new RegExp(String.raw`^[•*·▪–—-]?\s*${LABEL}\s*:\s*(.+)$`, 'i');
const NOT_ALONE = /^[•*·▪–—-]?\s*(?:quelle|source|link|url)s?\s*:?$/i;
export const isSourceHeading = (line: string) => NOT_ALONE.test(line);

/** Steht in der Zeile nur eine Quelle („Quelle: Omas Kochbuch“, „Link: https://…“ oder bloß eine Adresse), kommt sie zurück. */
export function sourceLine(line: string): string | undefined {
  const labeled = line.match(LABELED)?.[1].trim();
  if (labeled && (firstLink(labeled) || /^[•*·▪–—-]?\s*(?:quelle|source)/i.test(line))) return labeled;
  const parts = splitLinks(line.replace(/^[•*·▪–—-]\s+/, '').trim());
  return parts.length === 1 && parts[0].href ? parts[0].href : undefined;
}

/**
 * Quelle eines Rezepts. Fehlt sie, zählt der erste Link aus den Anmerkungen. Eine Anmerkung, die nur aus
 * diesem Link besteht, fällt dann weg. '' heißt: ausdrücklich keine Quelle.
 */
export function withSource<T extends Pick<Recipe, 'source' | 'notes'>>(r: T): T {
  if (r.source !== undefined || !r.notes?.length) return r;
  const alone = r.notes.findIndex((n) => sourceLine(n));
  if (alone >= 0) return { ...r, source: sourceLine(r.notes[alone]), notes: r.notes.filter((_, n) => n !== alone) };
  const inText = r.notes.map(firstLink).find(Boolean);
  return inText ? { ...r, source: inText } : r;
}

/** „chefkoch.de/rezepte/1“ ohne https wird zur vollständigen Adresse. */
export function cleanSource(input: string): string {
  const s = input.trim();
  return /^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(s) ? `https://${s}` : s;
}
