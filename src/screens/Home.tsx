import { useState } from 'react';
import { EXAMPLES } from '../lib/examples';
import { saveRecipes, setShopping, useStore } from '../lib/store';
import { CATEGORIES } from '../lib/types';
import { Dish, Icon, Page, colorOf, fail, go, toast } from '../ui';
import { ShopPanel } from './Shop';

export function Home({ selecting }: { selecting: boolean }) {
  const { recipes, shopping } = useStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Alle');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const loadExamples = () => {
    const now = Date.now();
    saveRecipes(EXAMPLES.map((r, i) => ({ ...r, createdAt: now - i, updatedAt: now }))).catch(fail);
  };
  if (!recipes.length) {
    return (
      <Page title="Was kochen wir?">
        <p>Hier ist noch kein Rezept. Fotografiere eines ab, importiere eine Datei oder tippe es ein.</p>
        <button className="primary" onClick={() => go('neu')}>Erstes Rezept anlegen</button>
        <button className="secondary" onClick={loadExamples}>Mit Beispielrezepten ausprobieren</button>
      </Page>
    );
  }

  const q = query.trim().toLowerCase();
  const used = ['Alle', ...CATEGORIES.filter((c) => recipes.some((r) => r.category === c))];
  const cat = used.includes(category) ? category : 'Alle';
  const shown = recipes.filter((r) => (cat === 'Alle' || r.category === cat)
    && (!q || r.name.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q))));
  const toggle = (id: string) => setPicked((old) => { const n = new Set(old); if (!n.delete(id)) n.add(id); return n; });
  const stop = () => { setPicked(new Set()); go('', true); };
  const makeList = () => {
    setShopping((s) => ({ ...s, recipes: { ...Object.fromEntries(recipes.filter((r) => picked.has(r.id)).map((r) => [r.id, r.portions])), ...s.recipes } })).catch(fail);
    toast(picked.size === 1 ? 'Ein Rezept ist auf der Einkaufsliste.' : `${picked.size} Rezepte sind auf der Einkaufsliste.`);
    setPicked(new Set());
    go('einkauf', true);
  };

  return (
    <div className="with-panel">
      <Page title="Was kochen wir?" action={<button className="pill" onClick={() => (selecting ? stop() : go('auswahl'))}>{selecting ? 'Abbrechen' : 'Auswählen'}</button>}>
        <label className="search"><Icon name="search" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rezept oder Zutat suchen" aria-label="Rezept oder Zutat suchen" /></label>
        {used.length > 2 && <div className="chips">{used.map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCategory(c)}>{c}</button>)}</div>}
        <div className="grid">
          {shown.map((r) => {
            const inner = <><Dish recipe={r} /><span><b>{r.name}</b>{r.minutes > 0 && <small>{r.minutes} Min.</small>}</span></>;
            const style = { background: colorOf(r) };
            return selecting
              ? <button key={r.id} className="card" style={style} aria-pressed={picked.has(r.id)} onClick={() => toggle(r.id)}>{inner}<span className="tick"><Icon name="check" size={18} /></span></button>
              : <a key={r.id} className="card" style={style} href={`#/rezept/${r.id}`}>{inner}{shopping.recipes[r.id] && <span className="on-list" title="Auf der Einkaufsliste"><Icon name="shop" size={18} /></span>}</a>;
          })}
        </div>
        {!shown.length && <p>Kein Rezept gefunden. Probier eine andere Zutat.</p>}
      </Page>
      {!selecting && <ShopPanel />}
      {selecting && <div className="bottom-bar"><button className="primary" disabled={!picked.size} onClick={makeList}>{picked.size === 0 ? 'Rezepte antippen' : `Einkaufsliste für ${picked.size} ${picked.size === 1 ? 'Rezept' : 'Rezepte'}`}</button></div>}
    </div>
  );
}
