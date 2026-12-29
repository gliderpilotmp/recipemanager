import { useState, type ChangeEvent } from 'react';
import type { Incoming } from '../App';
import { resizeImage, toDataUrl } from '../lib/images';
import { ingredientLine, parseIngredient } from '../lib/ingredients';
import { cleanSource, withSource } from '../lib/source';
import { saveRecipes, useStore } from '../lib/store';
import { CATEGORIES, emptyDraft, type Draft, type Recipe } from '../lib/types';
import { Page, fail, go, toast } from '../ui';
import { KeyForm, newRecipe, useReader } from './Import';

interface Props { recipe?: Recipe; incoming?: Incoming; photos?: File[]; onResult?: (i: Incoming) => void }

const toFields = (draft: Draft) => { const d = withSource(draft); return {
  name: d.name, category: d.category, minutes: d.minutes ? String(d.minutes) : '', portions: String(d.portions),
  ingredients: d.ingredients.map(ingredientLine).join('\n'), steps: d.steps.join('\n'), notes: (d.notes ?? []).join('\n'), source: d.source ?? '',
}; };
const rows = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);

export function Edit({ recipe, incoming, photos = [], onResult }: Props) {
  const { apiKey } = useStore();
  const [f, setF] = useState(() => toFields(recipe ?? incoming?.draft ?? emptyDraft()));
  const [photo, setPhoto] = useState(recipe?.photo);
  const [saving, setSaving] = useState(false);
  const { busy, run } = useReader(photos, (i) => { setF(toFields(i.draft)); onResult?.(i); });
  const [askKey, setAskKey] = useState(false);
  const english = incoming?.english;
  // Vom Foto liest Claude lieber selbst, als den Text der Texterkennung zu übersetzen.
  const translate = () => (incoming?.source === 'foto' && photos.length ? run('claude') : run('uebersetzt', english));
  const field = (k: keyof typeof f) => ({ value: f[k], onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value }) });

  const pickPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    try { if (file) setPhoto(await toDataUrl(await resizeImage(file, 1000, 0.8))); } catch (err) { fail(err); }
  };
  const save = async () => {
    const name = f.name.trim();
    if (!name) { toast('Gib dem Rezept noch einen Namen.'); return; }
    const draft: Draft = {
      name, category: f.category,
      minutes: Math.max(0, Math.round(Number(f.minutes)) || 0),
      portions: Math.min(99, Math.max(1, Math.round(Number(f.portions)) || 4)),
      ingredients: rows(f.ingredients).map(parseIngredient), steps: rows(f.steps), notes: rows(f.notes), source: cleanSource(f.source),
    };
    const r: Recipe = recipe ? { ...recipe, ...draft, photo, updatedAt: Date.now() } : newRecipe(draft, photo);
    if (!r.photo) delete r.photo;
    if (!r.notes?.length) delete r.notes;
    // Leer bleibt nur gespeichert, wenn sonst ein Link aus den Anmerkungen nachrücken würde.
    if (!r.source && !withSource<Pick<Recipe, 'source' | 'notes'>>({ notes: r.notes }).source) delete r.source;
    setSaving(true);
    try { await saveRecipes([r]); toast('Rezept gespeichert.'); go(`rezept/${r.id}`, true); }
    catch { fail(new Error('Speichern hat nicht geklappt. Vielleicht ist der Speicher am Gerät voll.')); setSaving(false); }
  };

  const title = recipe ? 'Rezept bearbeiten' : incoming ? 'Stimmt alles?' : 'Rezept eintippen';
  const hint = incoming ? { foto: 'Am Gerät aus dem Foto gelesen. Schau vor allem die Mengen kurz durch.', claude: 'Von Claude aus dem Foto gelesen. Schau vor allem die Mengen kurz durch.', datei: 'Aus der Textdatei gelesen. Du kannst alles noch ändern.', uebersetzt: 'Von Claude übersetzt. Schau vor allem die Mengen kurz durch.', text: 'Aus dem eingefügten Text gelesen. Du kannst alles noch ändern.' }[incoming.source] : '';
  return (
    <Page title={title} action={<button className="pill" onClick={() => go(recipe ? `rezept/${recipe.id}` : 'neu', true)}>Abbrechen</button>}>
      {english && (
        <section className="translate">
          <p><b>Das Rezept ist auf Englisch.</b> Überschriften, Einheiten und gängige Zutaten sind schon übersetzt. Name und Schritte übersetzt Claude, dabei geht das Rezept an Anthropic.</p>
          <button type="button" className="primary" disabled={!!busy} onClick={() => (apiKey ? translate() : setAskKey(true))}>{busy ?? 'Ganz auf Deutsch übersetzen'}</button>
          {askKey && !apiKey && <KeyForm onSaved={translate} />}
        </section>
      )}
      <form className="edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {hint && <p>{hint}</p>}
        {!english && incoming?.source === 'foto' && apiKey && photos.length > 0 && <button type="button" className="secondary" disabled={!!busy} onClick={() => run('claude')}>{busy ?? 'Nicht gut erkannt? Mit Claude einlesen'}</button>}
        <label>Name<input {...field('name')} autoComplete="off" /></label>
        <div className="three">
          <label>Kategorie<select {...field('category')}>{[...new Set([...CATEGORIES, f.category])].map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Minuten<input {...field('minutes')} type="number" min="0" inputMode="numeric" /></label>
          <label>Portionen<input {...field('portions')} type="number" min="1" max="99" inputMode="numeric" /></label>
        </div>
        <label>Zutaten, eine pro Zeile<textarea {...field('ingredients')} rows={Math.max(7, f.ingredients.split('\n').length + 1)} placeholder={'200 g Mehl\n3 Eier\nSalz'} /></label>
        <label>Schritte, einer pro Zeile<textarea {...field('steps')} rows={Math.max(7, f.steps.split('\n').length * 2 + 1)} placeholder={'Mehl und Eier verrühren.\n10 Minuten rasten lassen.'} /></label>
        <label>Quelle, optional<input {...field('source')} autoComplete="off" autoCapitalize="off" placeholder="Link oder zum Beispiel Kochbuch, Seite 12" /></label>
        <label>Tipps und Anmerkungen, optional<textarea {...field('notes')} rows={Math.max(3, f.notes.split('\n').length + 1)} /></label>
        <div className="dish-photo">
          {photo && <img src={photo} alt="Foto des Gerichts" />}
          <label className="secondary"><input type="file" accept="image/*" onChange={pickPhoto} />{photo ? 'Anderes Foto' : 'Foto vom Gericht (optional)'}</label>
          {photo && <button type="button" className="secondary" onClick={() => setPhoto(undefined)}>Foto entfernen</button>}
        </div>
        <button className="primary" disabled={saving || !!busy}>Rezept speichern</button>
      </form>
    </Page>
  );
}
