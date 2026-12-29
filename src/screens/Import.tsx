import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { Incoming } from '../App';
import { BACKUP_APP, mergeRecipes, newId, readBackup } from '../lib/backup';
import { isEnglish } from '../lib/english';
import { parseRecipe } from '../lib/recipeText';
import { getState, saveRecipes, setSetting, useStore } from '../lib/store';
import type { Draft, Recipe } from '../lib/types';
import { Icon, Page, fail, go, toast } from '../ui';

type OnResult = (i: Incoming) => void;
const PHOTO_TYPES = 'image/*';

export const newRecipe = (d: Draft, photo?: string): Recipe => ({ ...d, id: newId(), createdAt: Date.now(), updatedAt: Date.now(), ...(photo ? { photo } : {}) });

export async function importBackup(text: string) {
  const { changed, added, updated, same } = mergeRecipes(getState().recipes, readBackup(text));
  if (changed.length) await saveRecipes(changed);
  toast([`${added} neu`, updated ? `${updated} aktualisiert` : '', same ? `${same} schon vorhanden` : ''].filter(Boolean).join(', ') + '.');
}

async function decode(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); } // ältere Windows-Dateien
}

const isBackup = (text: string) => text.trimStart().startsWith('{') && text.includes(`"${BACKUP_APP}"`);

/** Übernimmt eingefügten Text. false: darin war kein Rezept zu erkennen. */
async function takeText(text: string, onResult: OnResult): Promise<boolean> {
  if (isBackup(text)) { await importBackup(text); go('', true); return true; }
  const draft = parseRecipe(text);
  if (!draft.name || !draft.ingredients.length || !draft.steps.length) return false;
  onResult({ draft, source: 'text', english: isEnglish(text) ? text : undefined });
  go('neu/pruefen', true);
  return true;
}

export function PasteImport({ onResult }: { onResult: OnResult }) {
  const [text, setText] = useState('');
  // Direkt lesen darf der Browser nur über HTTPS und mit Erlaubnis, sonst fügt man von Hand ein.
  const canRead = !!navigator.clipboard?.readText;
  const take = async (t: string) => {
    try { if (!await takeText(t, onResult)) toast(t.trim() ? 'Darin sind keine Zutaten und Schritte zu erkennen. Überschriften wie „Zutaten“ und „Zubereitung“ helfen.' : 'Die Zwischenablage enthält keinen Text.'); }
    catch (e) { fail(e); }
  };
  const read = async () => {
    let t: string;
    try { t = await navigator.clipboard.readText(); } catch { toast('Der Browser gibt die Zwischenablage nicht frei. Füge den Text bitte im Feld ein.'); return; }
    setText(t);
    await take(t);
  };
  return (
    <Page title="Rezept einfügen" action={<button className="pill" onClick={() => go('neu', true)}>Abbrechen</button>}>
      <form className="edit" onSubmit={(e) => { e.preventDefault(); void take(text); }}>
        {canRead && <button type="button" className="primary" onClick={read}>Aus der Zwischenablage holen</button>}
        <label>{canRead ? 'Oder Text hier einfügen' : 'Text hier einfügen'}<textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Palatschinken (4 Personen)\n\nZutaten\n* 250 g Mehl\n* 3 Eier\n\nZubereitung\n1. Alles glatt rühren.'} /></label>
        <button className={canRead ? 'secondary' : 'primary'} disabled={!text.trim()}>Rezept übernehmen</button>
      </form>
    </Page>
  );
}

export function Add({ setPhotos, onResult }: { setPhotos: (f: File[]) => void; onResult: OnResult }) {
  const pickPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    if (files.length) { setPhotos(files); go('neu/foto'); }
  };
  const pickText = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = [...(input.files ?? [])];
    try {
      const drafts: Draft[] = [];
      let english: string | undefined;
      for (const f of files) {
        const text = await decode(f);
        if (isBackup(text)) { await importBackup(text); continue; }
        const d = parseRecipe(text);
        if (isEnglish(text)) english = text;
        if (d.name) drafts.push(d);
        else throw new Error(`In „${f.name}“ steht kein Text.`);
      }
      if (drafts.length === 1) { setPhotos([]); onResult({ draft: drafts[0], source: 'datei', english }); go('neu/pruefen'); }
      else if (drafts.length) { await saveRecipes(drafts.map((d) => newRecipe(d))); toast(`${drafts.length} Rezepte importiert. ${english ? 'Englische Schritte übersetzt du, indem du das Rezept einzeln importierst.' : 'Schau sie kurz durch.'}`); go(''); }
    } catch (err) { fail(err); }
    input.value = '';
  };
  return (
    <Page title="Neues Rezept">
      <div className="ways">
        <label className="way photo"><input type="file" accept={PHOTO_TYPES} multiple onChange={pickPhotos} /><Icon name="camera" size={52} /><span><b>Vom Foto einlesen</b>Kochbuchseite, Zettel oder Screenshot</span></label>
        <label className="way file"><input type="file" accept=".txt,.md,.json,text/plain,text/markdown,application/json" multiple onChange={pickText} /><span><b>Textdatei importieren</b>Die App erkennt Zutaten und Schritte</span></label>
        <a className="way paste" href="#/neu/einfuegen"><span><b>Text einfügen</b>Kopiertes Rezept aus der Zwischenablage</span></a>
        <a className="way type" href="#/neu/tippen"><span><b>Selbst eintippen</b>Eine Zutat pro Zeile, fertig</span></a>
      </div>
    </Page>
  );
}

export function KeyForm({ onSaved }: { onSaved?: () => void }) {
  const [key, setKey] = useState('');
  const save = async () => {
    const k = key.trim();
    if (!k.startsWith('sk-ant-')) { toast('Ein Claude-Schlüssel beginnt mit „sk-ant-“.'); return; }
    try { await setSetting('apiKey', k); setKey(''); toast('Schlüssel auf diesem Gerät gespeichert.'); onSaved?.(); } catch (e) { fail(e); }
  };
  return (
    <form className="key-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p>Dafür brauchst du einen eigenen API-Schlüssel von <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>. Jedes Rezept kostet dort ein paar Cent. Der Schlüssel bleibt auf diesem Gerät und ist in keiner Sicherung enthalten.</p>
      <div className="add-row"><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" aria-label="Claude API-Schlüssel" /><button className="pill">Speichern</button></div>
    </form>
  );
}

export function useReader(photos: File[], onResult: OnResult) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (how: 'foto' | 'claude' | 'uebersetzt', source = '') => {
    setBusy(how === 'uebersetzt' ? 'Claude übersetzt das Rezept …' : how === 'claude' ? 'Claude liest das Rezept …' : 'Texterkennung wird geladen …');
    try {
      let draft: Draft;
      let english: string | undefined;
      if (how === 'uebersetzt') {
        const { translateWithClaude } = await import('../lib/claude');
        draft = await translateWithClaude(source, getState().apiKey);
        // Den Link nimmt die App lieber selbst aus dem Text, damit er sicher unverändert bleibt.
        draft.source = parseRecipe(source).source ?? draft.source;
      } else if (how === 'claude') {
        const { readRecipeWithClaude } = await import('../lib/claude');
        draft = await readRecipeWithClaude(photos, getState().apiKey);
      } else {
        const { readTextFromPhotos } = await import('../lib/ocr');
        const text = await readTextFromPhotos(photos, (p) => setBusy(`Text wird gelesen … ${Math.round(p * 100)} %`));
        if (text.replace(/\s/g, '').length < 10) throw new Error('Auf dem Foto war kein Text zu erkennen. Versuch es mit mehr Licht oder näher dran.');
        draft = parseRecipe(text);
        if (isEnglish(text)) english = text;
      }
      onResult({ draft, source: how, english });
      go('neu/pruefen', true);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  return { busy, run };
}

export function PhotoImport({ photos, setPhotos, onResult }: { photos: File[]; setPhotos: (f: File[]) => void; onResult: OnResult }) {
  const { apiKey } = useStore();
  const { busy, run } = useReader(photos, onResult);
  const [askKey, setAskKey] = useState(false);
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const cancel = () => { setPhotos([]); go('neu', true); };
  return (
    <main className="scan">
      <header className="page-head"><h1>Ist alles lesbar?</h1><button className="pill" onClick={cancel} disabled={!!busy}>Abbrechen</button></header>
      <div className="photos">
        {urls.map((u, i) => <img key={u} src={u} alt={`Foto ${i + 1}`} />)}
        {!photos.length && <p>Kein Foto ausgewählt.</p>}
      </div>
      <label className={`more-photos${busy ? ' off' : ''}`}><input type="file" accept={PHOTO_TYPES} multiple disabled={!!busy} onChange={(e) => { setPhotos([...photos, ...(e.target.files ?? [])]); e.target.value = ''; }} />Weitere Seite hinzufügen</label>
      {busy ? <p className="busy" role="status">{busy}</p> : <>
        <button className="yellow" disabled={!photos.length} onClick={() => run('foto')}><b>Am Gerät einlesen</b><small>Kostenlos, gut bei Gedrucktem</small></button>
        <button className="outline" disabled={!photos.length} onClick={() => (apiKey ? run('claude') : setAskKey(true))}><b>Mit Claude einlesen</b><small>Auch Handschrift, Foto geht an Anthropic</small></button>
        {askKey && !apiKey && <KeyForm onSaved={() => run('claude')} />}
      </>}
    </main>
  );
}
