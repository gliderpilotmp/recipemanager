import { describe, expect, it } from 'vitest';
import { makeBackup, mergeRecipes, readBackup } from '../src/lib/backup';
import { aisleOf, formatAmount, ingredientLine, mergeKey, parseIngredient, scaleName } from '../src/lib/ingredients';
import { acceptRemote, shoppingChanges, toShopping } from '../src/lib/entries';
import { isEnglish, translateIngredient, translateLine, translateMeasures } from '../src/lib/english';
import { fixOcr } from '../src/lib/ocr';
import { parseRecipe, recipeToText } from '../src/lib/recipeText';
import { cleanSource, splitLinks, withSource } from '../src/lib/source';
import { buildList, listAsText } from '../src/lib/shopping';
import type { Recipe } from '../src/lib/types';

const recipe = (id: string, portions: number, lines: string[], more: Partial<Recipe> = {}): Recipe => ({
  id, name: id, category: 'Suppe', minutes: 20, portions, ingredients: lines.map(parseIngredient), steps: ['Kochen.'], createdAt: 1, updatedAt: 1, ...more,
});

describe('Zutaten', () => {
  it.each([
    ['200 g Mehl', { name: 'Mehl', amount: 200, unit: 'g' }],
    ['200g Mehl', { name: 'Mehl', amount: 200, unit: 'g' }],
    ['1,5 l Wasser', { name: 'Wasser', amount: 1.5, unit: 'l' }],
    ['- 1 1/2 TL Salz', { name: 'Salz', amount: 1.5, unit: 'TL' }],
    ['½ Bund Petersilie', { name: 'Petersilie', amount: 0.5, unit: 'Bund' }],
    ['1½ EL Öl', { name: 'Öl', amount: 1.5, unit: 'EL' }],
    ['2-3 Zehen Knoblauch', { name: 'Knoblauch', amount: 2, max: 3, unit: 'Zehe' }],
    ['3 Eier', { name: 'Eier', amount: 3, unit: '' }],
    ['25 dag Butter', { name: 'Butter', amount: 25, unit: 'dag' }],
    ['Salz und Pfeffer', { name: 'Salz und Pfeffer', amount: null, unit: '' }],
    ['Für den Teig:', { name: 'Für den Teig', amount: null, unit: '', heading: true }],
    ['1 Glasnudelpackung', { name: 'Glasnudelpackung', amount: 1, unit: '' }],
  ])('liest „%s“', (line, want) => expect(parseIngredient(line)).toEqual(want));

  it('schreibt Zeilen so, dass sie gleich wieder gelesen werden', () => {
    for (const l of ['200 g Mehl', '2-3 Zehe Knoblauch', '0,5 Bund Dill', 'Salz', 'Für die Sauce:']) {
      expect(ingredientLine(parseIngredient(l))).toBe(l);
    }
  });
  it('rechnet um und formatiert deutsch', () => {
    expect(formatAmount({ amount: 400, unit: 'g' }, 3)).toBe('1,2 kg');
    expect(formatAmount({ amount: 1, unit: 'Dose' }, 2)).toBe('2 Dosen');
    expect(formatAmount({ amount: 1, unit: '' }, 0.5)).toBe('0,5');
  });
  it('rechnet Mengen im Namen mit um, Angaben pro Packung aber nicht', () => {
    expect(scaleName(parseIngredient('20 g frische Hefe (½ Würfel) oder 1 Packung Trockenhefe (7 g)'), 2)).toBe('frische Hefe (1 Würfel) oder 2 Pkg. Trockenhefe (7 g)');
    expect(scaleName(parseIngredient('1 Dose Tomaten (400 g)'), 2)).toBe('Tomaten (400 g)');
    expect(scaleName(parseIngredient('500 g Mehl (glatt, Type 700)'), 2)).toBe('Mehl (glatt, Type 700)');
  });
  it('erkennt Einzahl und Mehrzahl', () => {
    expect(mergeKey('große Zwiebeln, gehackt')).toBe(mergeKey('Zwiebel'));
    expect(mergeKey('Ei')).toBe(mergeKey('Eier'));
    expect(mergeKey('Karotten')).toBe(mergeKey('Karotte'));
  });
  it('sortiert in die richtige Abteilung', () => {
    expect(aisleOf('Kokosmilch')).toBe('Vorrat');
    expect(aisleOf('Milch')).toBe('Kühlregal');
    expect(aisleOf('Paprikapulver')).toBe('Gewürze');
    expect(aisleOf('Paprika')).toBe('Obst und Gemüse');
    expect(aisleOf('Eier')).toBe('Kühlregal');
    expect(aisleOf('Reis')).toBe('Vorrat');
    expect(aisleOf('Schnittlauch', 'Bund')).toBe('Obst und Gemüse');
  });
});

describe('Einkaufsliste', () => {
  const a = recipe('a', 4, ['1 Zwiebel', '1 kg Kürbis', '30 g Butter', 'Salz']);
  const b = recipe('b', 2, ['2 Zwiebeln, in Ringen', '500 g Kürbis', '1 EL Butter', '100 ml Wasser']);
  it('zählt gleiche Zutaten zusammen und rechnet Portionen um', () => {
    const list = buildList([a, b], { recipes: { a: 4, b: 4 }, extra: ['Servietten'], done: {} });
    const get = (n: string) => list.find((i) => i.name === n)?.amount;
    expect(get('Zwiebeln')).toBe('5');
    expect(get('Kürbis')).toBe('2 kg');
    expect(get('Butter')).toBe('30 g + 2 EL');
    expect(get('Salz')).toBe('');
    expect(get('Wasser')).toBeUndefined();
    expect(list.at(-1)?.name).toBe('Servietten');
  });
  it('öffnet Abgehaktes wieder, wenn mehr dazukommt', () => {
    const done = { zwiebel: '1' };
    expect(buildList([a, b], { recipes: { a: 4 }, extra: [], done }).find((i) => i.key === 'zwiebel')?.done).toBe(true);
    expect(buildList([a, b], { recipes: { a: 4, b: 2 }, extra: [], done }).find((i) => i.key === 'zwiebel')?.done).toBe(false);
  });
  it('teilt nur Offenes als Text', () => {
    const t = listAsText(buildList([a], { recipes: { a: 4 }, extra: [], done: { zwiebel: '1' } }));
    expect(t).toContain('- 1 kg Kürbis');
    expect(t).not.toContain('Zwiebel');
  });
});

describe('Text einlesen', () => {
  it('liest ein Rezept mit Überschriften', () => {
    const d = parseRecipe('Kürbissuppe\n\nFür 2 Personen, 40 Minuten\n\nZutaten:\n- 1 kg Kürbis\n- Salz\n\nZubereitung:\n1. Kürbis schneiden und\nweich kochen.\n2. Pürieren.\n');
    expect(d).toMatchObject({ name: 'Kürbissuppe', portions: 2, minutes: 40, steps: ['Kürbis schneiden und weich kochen.', 'Pürieren.'] });
    expect(d.ingredients.map((i) => i.name)).toEqual(['Kürbis', 'Salz']);
  });
  it('kommt ohne Überschriften aus', () => {
    const d = parseRecipe('Omas Apfelstrudel\n300 g Mehl\n1 Ei\n1 kg Äpfel\n1 TL Zimt\n\nTeig kneten, 30 Min. rasten.\nDünn ausziehen, füllen, rollen.\n40 Min. bei 190 °C backen.');
    expect(d.name).toBe('Omas Apfelstrudel');
    expect(d.ingredients).toHaveLength(4);
    expect(d.steps).toEqual(['Teig kneten, 30 Min. rasten.', 'Dünn ausziehen, füllen, rollen.', '40 Min. bei 190 °C backen.']);
  });
  it('behebt typische Lesefehler der Texterkennung', () => expect(fixOcr('% TIL Zimt\n1 % EL Öl\nKakao 70 % stark')).toBe('½ TL Zimt\n1 ½ EL Öl\nKakao 70 % stark'));
  it('löst Silbentrennung auf', () => {
    expect(parseRecipe('X\nZutaten\n1 Ei\nZubereitung\nDas Ei vorsich-\ntig kochen.').steps).toEqual(['Das Ei vorsichtig kochen.']);
  });
  it('liest die eigene Textdatei unverändert zurück', () => {
    const r = recipe('Curry', 3, ['Für die Paste:', '2-3 Zehen Knoblauch', '400 ml Kokosmilch', 'Salz'], { steps: ['Erst dies. Dann das.', '10 Minuten kochen.'] });
    const d = parseRecipe(recipeToText(r));
    expect(d).toEqual({ name: r.name, category: r.category, minutes: r.minutes, portions: r.portions, ingredients: r.ingredients, steps: r.steps });
  });
  it('liest Überschriften ohne Doppelpunkt, Untergruppen, Einleitung, Warnung und Tipps', () => {
    const d = parseRecipe(`Testkrapfen (6 Personen, 12 Stück)
Grundrezept für den Test. Dauer ca. 1 ½ Stunden, davon das meiste Gehzeit.
Zutaten
Teig

* 400 g Mehl (glatt, Type 700)
* 20 g frische Hefe (½ Würfel) oder 1 Packung Trockenhefe (7 g)
* Salz

Zum Frittieren

* ca. 700 ml Rapsöl (2–3 cm hoch im Topf, gut 20 cm Durchmesser, damit die Krapfen genug Platz zum Schwimmen haben)

Belag

* Knoblauchwasser: 4 Knoblauchzehen, 80 ml Wasser, ½ TL Salz
* 200 g Sauerrahm

Zubereitung

1. Teig kneten.
2. Frittieren.

Wichtig: Beim Öl bleiben.
Tipps

* Teig weich lassen: lieber Hände ölen.
* Warm essen.`);
    expect(d).toMatchObject({ name: 'Testkrapfen', portions: 6, minutes: 90, steps: ['Teig kneten.', 'Frittieren.'] });
    expect(d.ingredients.filter((i) => i.heading).map((i) => i.name)).toEqual(['Teig', 'Zum Frittieren', 'Belag']);
    expect(d.ingredients.filter((i) => i.name.includes('Knoblauchwasser')).map(ingredientLine)).toEqual(['4 Zehe Knoblauch (für Knoblauchwasser)', '80 ml Wasser (für Knoblauchwasser)', '0,5 TL Salz (für Knoblauchwasser)']);
    expect(d.notes).toEqual(['Ergibt: 6 Personen, 12 Stück', 'Grundrezept für den Test. Dauer ca. 1 ½ Stunden, davon das meiste Gehzeit.', 'Wichtig: Beim Öl bleiben.', 'Teig weich lassen: lieber Hände ölen.', 'Warm essen.']);
    const r: Recipe = { ...d, id: 'k', createdAt: 1, updatedAt: 1 };
    expect(parseRecipe(recipeToText(r))).toEqual(d);
    expect(readBackup(makeBackup([r]))).toEqual([r]);
    const list = buildList([r], { recipes: { k: 12 }, extra: [], done: {} });
    const get = (n: string) => list.find((i) => i.name === n)?.amount;
    expect(get('Rapsöl')).toBe('700 ml');
    expect(get('Hefe')).toBe('40 g');
    expect(get('Knoblauch')).toBe('8 Zehen');
  });
  it('macht nach einem Hinweis zwischen den Schritten weiter', () => {
    const d = parseRecipe('X\nZutaten\n1 Ei\nZubereitung\n1. Kochen.\nAchtung: heiß!\n2. Essen.');
    expect(d).toMatchObject({ steps: ['Kochen.', 'Essen.'], notes: ['Achtung: heiß!'] });
  });
  it('verkraftet leeren Text', () => expect(parseRecipe('').ingredients).toEqual([]));
});

describe('Englische Rezepte', () => {
  const EN = `Fluffy Pancakes
Serves 4
Prep time: 10 minutes Total time: 1 hour 5 minutes

Ingridients
For the batter:
- 1 1/2 cups all-purpose flour
- 2 tablespoons sugar
- 1/2 teaspoon salt
- 2 large eggs, beaten
- 1 (14 oz) can coconut milk
- 3 cloves of garlic, minced
- A pinch of cinnamon
- 1 lb ground beef
Steps
1. Mix the flour with 2 tbsp sugar until smooth.
2. Bake at 350°F for 20 minutes.
Remarks
- Serve warm.`;
  it('übersetzt Überschriften, Einheiten und Zutaten', () => {
    const d = parseRecipe(EN);
    expect(isEnglish(EN)).toBe(true);
    expect(d).toMatchObject({ name: 'Fluffy Pancakes', portions: 4, minutes: 65, notes: ['Serve warm.'] });
    expect(d.ingredients.map(ingredientLine)).toEqual([
      'Teig:', '360 ml Mehl', '2 EL Zucker', '0,5 TL Salz', '2 Eier, groß, verquirlt', '1 Dose Kokosmilch (395 g)',
      '3 Zehe Knoblauch, fein gehackt', '1 Prise Zimt', '455 g Rindsfaschiertes',
    ]);
    expect(d.steps).toEqual(['Mix the flour with 2 EL sugar until smooth.', 'Bake at 175 °C for 20 minutes.']);
  });
  it.each([['Steps', 'Zubereitung'], ['Ingredients (serves 6)', 'Zutaten (für 6 Personen)'], ['REMARKS:', 'Anmerkungen:'], ['Makes 12 cookies', 'Ergibt 12 Stück'], ['Steps to success', 'Steps to success']])('„%s“', (en, de) => expect(translateLine(en)).toBe(de));
  it.each([
    ['1 cup finely chopped fresh parsley', '240 ml Petersilie, fein gehackt, frisch'], ['2-3 large carrots, peeled and diced', '2-3 Karotten, groß, geschält und gewürfelt'],
    ['1 teaspoon ground cumin', '1 TL Kreuzkümmel, gemahlen'], ['8 oz. cream cheese, softened', '225 g Frischkäse, weich'], ['Salt and pepper to taste', 'Salz und Pfeffer nach Geschmack'],
    ['1/4 cup (60 ml) olive oil', '60 ml Olivenöl'], ['1 cup (125 g) flour', '125 g Mehl'], ['200 g gochujang', '200 g gochujang'], ['For the sauce:', 'Sauce:'],
  ])('übersetzt „%s“', (en, de) => expect(translateIngredient(en, true)).toBe(de));
  it('lässt deutsche Rezepte in Ruhe', () => {
    const de = 'Hot Dog Suppe\nZutaten\n2 EL Butter\n1 Dose Mais\n200 g Lauch or so\nZubereitung\nMit Butter und Mais bei 180 °C backen.';
    expect(isEnglish(de)).toBe(false);
    expect(parseRecipe(de).ingredients.map(ingredientLine)).toEqual(['2 EL Butter', '1 Dose Mais', '200 g Lauch or so']);
  });
  it('versteht englische Überschriften auch bei deutschem Inhalt', () => {
    expect(parseRecipe('X\nIngridients\n2 tablespoons Öl\n1 teaspoon Salz\nSteps\nAlles gut verrühren.\nRemarks\nSchmeckt mit Brot.')).toMatchObject({
      ingredients: [{ name: 'Öl', amount: 2, unit: 'EL' }, { name: 'Salz', amount: 1, unit: 'TL' }], steps: ['Alles gut verrühren.'], notes: ['Schmeckt mit Brot.'],
    });
  });
  it('rechnet Fahrenheit nicht um, wenn Celsius danebensteht', () => expect(translateMeasures('Bake at 350°F (180°C).')).toBe('Bake at 350°F (180°C).'));
});

describe('Quelle', () => {
  const U = 'https://www.example.com/rezept/1-cup-brot?x=1';
  const text = (extra: string) => `Brot\nZutaten\n500 g Mehl\nZubereitung\n1. Kneten.\n2. Backen.\n${extra}`;
  it.each([
    [`Quelle: ${U}`, U, undefined], [U, U, undefined], [`Quelle:\n${U}`, U, undefined], [`Tipps\n- Warm essen.\n- Link: ${U}`, U, ['Warm essen.']],
    [`Anmerkungen\nMehr dazu auf ${U}.`, U, [`Mehr dazu auf ${U}.`]], ['Quelle: Omas Kochbuch, Seite 12', 'Omas Kochbuch, Seite 12', undefined],
    [`Notes: ${U}`, U, undefined], [`[Original](${U})`, U, undefined], ['Tipps\nOhne Link.', undefined, ['Ohne Link.']],
  ])('liest „%s“', (extra, source, notes) => {
    const d = parseRecipe(text(extra));
    expect(d.steps).toEqual(['Kneten.', 'Backen.']);
    expect(d.source).toBe(source);
    expect(d.notes).toEqual(notes);
    const r: Recipe = { ...d, id: 'q', createdAt: 1, updatedAt: 1 };
    expect(parseRecipe(recipeToText(r))).toEqual(d);
    expect(readBackup(makeBackup([r]))).toEqual([JSON.parse(JSON.stringify(r))]);
  });
  it('findet den Link auch vor dem Namen', () => expect(parseRecipe(`${U}\n${text('')}`)).toMatchObject({ name: 'Brot', source: U }));
  it('nimmt bei gespeicherten Rezepten den Link aus den Anmerkungen, außer die Quelle wurde geleert', () => {
    expect(withSource({ notes: ['Gut.', `Quelle: ${U}`] })).toEqual({ notes: ['Gut.'], source: U });
    expect(withSource({ notes: [`Siehe ${U}`], source: '' }).source).toBe('');
    expect(withSource({ notes: [`Siehe ${U}`], source: 'Oma' }).source).toBe('Oma');
  });
  it('trennt Satzzeichen ab und macht nur Webadressen klickbar', () => {
    expect(splitLinks('(siehe https://de.wikipedia.org/wiki/Brot_(Speise)).')[1]).toEqual({ text: 'https://de.wikipedia.org/wiki/Brot_(Speise)', href: 'https://de.wikipedia.org/wiki/Brot_(Speise)' });
    expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
    expect(cleanSource(' chefkoch.de/rezepte/1 ')).toBe('https://chefkoch.de/rezepte/1');
    expect(cleanSource('Kochbuch, Seite 12')).toBe('Kochbuch, Seite 12');
  });
});

describe('Sicherung', () => {
  const r = recipe('a', 4, ['1 Zwiebel', '2-3 EL Öl'], { photo: 'data:image/jpeg;base64,AAAA' });
  it('liest die eigene Sicherung vollständig zurück', () => expect(readBackup(makeBackup([r]))).toEqual([r]));
  it('lehnt fremde Dateien ab', () => {
    expect(() => readBackup('kein json')).toThrow('keine lesbare');
    expect(() => readBackup('{"recipes":[]}')).toThrow('keine Sicherung');
  });
  it('übernimmt keine fremden Bildadressen', () => {
    const bad = JSON.stringify({ app: 'rezepte', recipes: [{ ...r, photo: 'https://example.com/x.jpg' }] });
    expect(readBackup(bad)[0].photo).toBeUndefined();
  });
  it('löscht nichts und ersetzt nur Älteres', () => {
    const m = mergeRecipes([r, recipe('b', 1, [])], [{ ...r, name: 'neu', updatedAt: 5 }, recipe('b', 1, []), recipe('c', 1, [])]);
    expect(m).toMatchObject({ added: 1, updated: 1, same: 1 });
    expect(m.changed.map((x) => x.id)).toEqual(['a', 'c']);
  });
});

describe('Abgleich', () => {
  const s = { recipes: { a: 4 }, extra: ['Milch', 'Brot'], done: { ei: '3' } };
  it('sendet nur, was sich geändert hat', () => {
    expect(shoppingChanges(s, { recipes: { a: 6, b: 2 }, extra: ['Milch', 'Eis'], done: {} }, 100)).toEqual([
      ['list:a', 6], ['list:b', 2], ['extra:Eis', 101], ['extra:Brot', null], ['done:ei', null],
    ]);
    expect(shoppingChanges(s, s)).toEqual([]);
  });
  it('baut die Liste aus Einträgen wieder zusammen', () => {
    const e = shoppingChanges({ recipes: {}, extra: [], done: {} }, s).map(([key, value]) => ({ key, value, updated: 1 }));
    expect(toShopping([...e].reverse())).toEqual(s);
  });
  it('überschreibt keine neueren, noch nicht gesendeten Änderungen', () => {
    const local = { key: 'k', value: 1, updated: 10, dirty: 1 as const };
    expect(acceptRemote(local, { key: 'k', value: 2, updated: 5 })).toBe(false);
    expect(acceptRemote(local, { key: 'k', value: 2, updated: 11 })).toBe(true);
    expect(acceptRemote({ ...local, dirty: 0 }, { key: 'k', value: 2, updated: 5 })).toBe(true);
  });
});
