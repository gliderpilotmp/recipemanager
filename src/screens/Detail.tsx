import { useState } from 'react';
import { deliverFile, fileName } from '../lib/files';
import { formatAmount, isFixed, scaleName } from '../lib/ingredients';
import { recipeToText } from '../lib/recipeText';
import { removeRecipe, saveRecipes, setShopping, useStore } from '../lib/store';
import type { Recipe } from '../lib/types';
import { Dish, Icon, colorOf, fail, go, toast } from '../ui';
import { Stepper } from './Shop';

export function Detail({ recipe }: { recipe: Recipe }) {
  const { shopping } = useStore();
  const listed = shopping.recipes[recipe.id];
  const [portions, setPortions] = useState(listed ?? recipe.portions);
  const factor = portions / recipe.portions;

  const addToList = () => {
    setShopping((s) => ({ ...s, recipes: { ...s.recipes, [recipe.id]: portions } })).catch(fail);
    toast('Zutaten sind auf der Einkaufsliste.', { label: 'Ansehen', run: () => go('einkauf') });
  };
  const remove = async () => {
    try {
      await removeRecipe(recipe.id);
      go('', true);
      toast(`„${recipe.name}“ ist gelöscht.`, { label: 'Rückgängig', run: () => { saveRecipes([recipe]).catch(fail); } });
    } catch (e) { fail(e); }
  };
  const exportText = async () => {
    try { if (await deliverFile(`${fileName(recipe.name)}.txt`, recipeToText(recipe), 'text/plain') === 'saved') toast('Textdatei gespeichert.'); }
    catch (e) { fail(e); }
  };

  return (
    <main className="detail">
      <div className="hero" style={{ background: colorOf(recipe) }}>
        <button className="round" onClick={() => go('')} aria-label="Zurück zu den Rezepten"><Icon name="back" /></button>
        <Dish recipe={recipe} />
        <h1>{recipe.name}</h1>
        <p>{[recipe.minutes ? `${recipe.minutes} Minuten` : '', recipe.category].filter(Boolean).join(', ')}</p>
      </div>
      <div className="detail-body">
        <section className="ingredients">
          <div className="section-head"><h2>Zutaten</h2><Stepper value={portions} onChange={setPortions} /></div>
          <ul className="sheet amounts">
            {recipe.ingredients.map((i, n) => i.heading
              ? <li key={n} className="sub"><h3>{i.name}</h3></li>
              : isFixed(recipe.ingredients, n)
                ? <li key={n}><b>{formatAmount(i)}</b><span>{i.name}{factor !== 1 && i.amount !== null && <small>Bleibt bei jeder Portionszahl gleich</small>}</span></li>
                : <li key={n}><b>{formatAmount(i, factor)}</b><span>{scaleName(i, factor)}</span></li>)}
          </ul>
          <button className="primary no-print" onClick={addToList} disabled={listed === portions}>{listed === portions ? 'Auf der Einkaufsliste' : listed ? 'Menge auf der Liste ändern' : 'Auf die Einkaufsliste'}</button>
        </section>
        <section className="steps">
          <h2>So geht’s</h2>
          {recipe.steps.length ? <ol>{recipe.steps.map((s, n) => <li key={n}><span className="number" style={{ background: colorOf(recipe) }} aria-hidden="true">{n + 1}</span><p>{s}</p></li>)}</ol> : <p>Noch keine Schritte eingetragen.</p>}
          {recipe.steps.length > 0 && <button className="secondary no-print" onClick={() => go(`rezept/${recipe.id}/kochen`)}>Kochmodus starten</button>}
          {!!recipe.notes?.length && <div className="notes"><h2>Tipps und Anmerkungen</h2><ul>{recipe.notes.map((t, n) => <li key={n} className={/^(?:wichtig|achtung|vorsicht)\b/i.test(t) ? 'warn' : undefined}>{t}</li>)}</ul></div>}
        </section>
        <div className="tools no-print">
          <button onClick={() => go(`rezept/${recipe.id}/bearbeiten`)}>Bearbeiten</button>
          <button onClick={exportText}>Als Textdatei</button>
          <button onClick={() => print()}>Drucken oder PDF</button>
          <button onClick={remove}>Löschen</button>
        </div>
      </div>
    </main>
  );
}
