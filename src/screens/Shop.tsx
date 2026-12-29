import { useState } from 'react';
import { buildList, groupByAisle, listAsText, type ShoppingItem } from '../lib/shopping';
import { setShopping, useStore } from '../lib/store';
import { Dish, Icon, Page, colorOf, fail, go, toast } from '../ui';

const change = (f: Parameters<typeof setShopping>[0]) => { setShopping(f).catch(fail); };

function Items({ items }: { items: ShoppingItem[] }) {
  const toggle = (i: ShoppingItem) => change((s) => {
    const done = { ...s.done };
    if (i.done) delete done[i.key]; else done[i.key] = i.amount;
    return { ...s, done };
  });
  const drop = (i: ShoppingItem) => change((s) => ({ ...s, extra: s.extra.filter((x) => x !== i.name) }));
  return groupByAisle(items).map(([aisle, list]) => (
    <section key={aisle}>
      <h2>{aisle}</h2>
      <ul className="sheet">
        {list.map((i) => (
          <li key={i.key}>
            <label className={i.done ? 'done' : ''}><input type="checkbox" checked={i.done} onChange={() => toggle(i)} /><span>{i.name}</span><b>{i.amount}</b></label>
            {i.extra && <button className="plain" aria-label={`${i.name} entfernen`} onClick={() => drop(i)}><Icon name="close" size={18} /></button>}
          </li>
        ))}
      </ul>
    </section>
  ));
}

/** Spalte neben den Rezepten auf breiten Bildschirmen */
export function ShopPanel() {
  const { recipes, shopping } = useStore();
  const items = buildList(recipes, shopping);
  if (!items.length) return null;
  const names = recipes.filter((r) => shopping.recipes[r.id]).map((r) => r.name);
  return <aside className="panel" aria-label="Einkaufsliste"><div><h2>Einkaufsliste</h2>{names.length > 0 && <p>{names.join(', ')}</p>}</div><Items items={items} /></aside>;
}

export function Shop() {
  const { recipes, shopping, sync } = useStore();
  const [text, setText] = useState('');
  const items = buildList(recipes, shopping);
  const planned = recipes.filter((r) => shopping.recipes[r.id]);
  const open = items.filter((i) => !i.done);

  const add = () => {
    const t = text.trim();
    if (!t) return;
    change((s) => { const done = { ...s.done }; delete done[`+${t}`]; return { ...s, done, extra: [...s.extra.filter((x) => x !== t), t] }; });
    setText('');
  };
  const setPortions = (id: string, n: number) => change((s) => ({ ...s, recipes: { ...s.recipes, [id]: Math.min(99, Math.max(1, n)) } }));
  const drop = (id: string) => change((s) => { const r = { ...s.recipes }; delete r[id]; return { ...s, recipes: r }; });
  const clear = () => {
    const before = shopping;
    change(() => ({ recipes: {}, extra: [], done: {} }));
    toast('Die Einkaufsliste ist leer.', { label: 'Rückgängig', run: () => change(() => before) });
  };
  const share = async () => {
    const list = listAsText(items);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Einkaufsliste', text: list });
      else { await navigator.clipboard.writeText(list); toast('Die offene Liste ist kopiert.'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') fail(new Error('Die Liste konnte nicht geteilt werden.')); }
  };

  return (
    <Page title="Einkaufsliste">
      {sync === 'offline' && <p className="offline">Offline. Häkchen und Änderungen werden abgeglichen, sobald der Server erreichbar ist.</p>}
      {planned.length > 0 && <ul className="planned">
        {planned.map((r) => (
          <li key={r.id} style={{ background: colorOf(r) }}>
            <a href={`#/rezept/${r.id}`}><Dish recipe={r} /><b>{r.name}</b></a>
            <Stepper value={shopping.recipes[r.id]} onChange={(n) => setPortions(r.id, n)} short />
            <button className="plain" aria-label={`${r.name} von der Liste nehmen`} onClick={() => drop(r.id)}><Icon name="close" size={20} /></button>
          </li>
        ))}
      </ul>}
      {!planned.length && <>
        <p>Wähle ein oder mehrere Rezepte. Gleiche Zutaten werden zusammengezählt.</p>
        {recipes.length > 0 && <button className="primary" onClick={() => go('auswahl')}>Rezepte auswählen</button>}
      </>}
      {items.length > 0 && <p className="progress">{open.length ? `${items.length - open.length} von ${items.length} erledigt` : 'Alles erledigt'}</p>}
      <Items items={items} />
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Noch etwas ergänzen" aria-label="Noch etwas ergänzen" enterKeyHint="done" />
        <button className="pill">Dazu</button>
      </form>
      {items.length > 0 && <div className="row">
        <button className="secondary" onClick={share} disabled={!open.length}>Liste teilen</button>
        <button className="secondary" onClick={clear}>Liste leeren</button>
      </div>}
    </Page>
  );
}

export function Stepper({ value, onChange, short }: { value: number; onChange: (n: number) => void; short?: boolean }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Eine Portion weniger">−</button>
      <span aria-live="polite">{short ? <span aria-label={`${value} Portionen`}>{value}</span> : `${value} ${value === 1 ? 'Portion' : 'Portionen'}`}</span>
      <button onClick={() => onChange(value + 1)} disabled={value >= 99} aria-label="Eine Portion mehr">+</button>
    </div>
  );
}
