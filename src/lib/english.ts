/** Übersetzt englische Rezepte so weit, wie es ohne KI sicher geht: Überschriften, Einheiten und gängige Zutaten. */
import { parseNumber } from './ingredients';

const EN = /\b(?:the|and|with|until|into|add|mix|stir|bake|cook|heat|minutes|hours|of|for|then|over|serve|cups?|tablespoons?|teaspoons?|tbsp|tsp|ounces?|pounds?|flour|sugar|salt|eggs?|chopped|ingr[ei]d[ie]+nts?|directions|instructions|steps|remarks)\b/gi;
const DE = /(?<![a-zäöüß])(?:und|mit|der|die|das|den|dem|ein|eine|bis|bei|im|auf|zu|lassen|minuten|min|stunden?|mehl|zucker|salz|eier|zutaten|zubereitung|schritte|geben|rühren)(?![a-zäöüß])/gi;
export function isEnglish(text: string): boolean {
  const en = text.match(EN)?.length ?? 0;
  return en >= 4 && en > 1.5 * (text.match(DE)?.length ?? 0);
}

const HEADINGS: [RegExp, string][] = [
  [/^ingr[ei]d[ie]+nts?\b(?:\s*list\b)?/i, 'Zutaten'],
  [/^(?:steps?|directions?|instructions?|method|preparation|how to make(?: it)?)\s*(?=:|$)/i, 'Zubereitung'],
  [/^(?:remarks?|notes?|comments?|hints?|tips?(?:\s*(?:and|&)\s*(?:tricks|notes))?)\s*(?=:|$)/i, 'Anmerkungen'],
  [/^(?:important|warning|caution)\s*(?=[:!])/i, 'Wichtig'],
  [/^(?:recipe|title)\s*(?=:)/i, 'Rezept'],
];
const COURSES: [RegExp, string][] = [
  [/main|dinner|lunch/i, 'Hauptspeise'], [/soup/i, 'Suppe'], [/starter|appetizer|snack/i, 'Vorspeise'], [/side/i, 'Beilage'],
  [/salad/i, 'Salat'], [/dessert|sweet|cake|cookie/i, 'Süßes'], [/bread/i, 'Brot'], [/drink|beverage/i, 'Getränk'],
];

/** Zeilen mit fester Bedeutung: Überschriften, Portionen, Dauer, Kategorie */
export function translateLine(line: string): string {
  // Ganze Sätze und nummerierte Schritte sind keine Kopfzeilen
  if (line.length > 90 || /^\d+[.)]\s|[a-z]{3,}\.$/i.test(line)) return line;
  const course = line.match(/^(?:category|course)\s*:\s*(.+)$/i);
  if (course) return `Kategorie: ${COURSES.find(([re]) => re.test(course[1]))?.[1] ?? 'Sonstiges'}`;
  let l = line
    .replace(/^(?:serves|servings|portions|yields?|makes)\s*:?\s*(\d+)(?:\s*(?:-|–|to)\s*\d+)?\s*(?:servings?|people|persons?|portions?)?\s*$/i, (all, n: string) => (/^(?:serves|servings|portions)/i.test(all) || /(?:servings?|people|persons?|portions?)\s*$/i.test(all) ? `Für ${n} Personen` : `Ergibt ${n} Stück`))
    .replace(/^(?:makes|yields?)\s*:?\s*(\d+)\s+[a-z ]+$/i, 'Ergibt $1 Stück')
    .replace(/\b(?:serves\s+(\d+)(?:\s+(?:people|persons?))?|for\s+(\d+)(?:\s+(?:people|persons?|servings?)|(?=\W*$)))/i, (_, a?: string, b?: string) => `für ${a ?? b} Personen`)
    .replace(/(\d+)\s*(?:servings?|people|persons?|portions?)\b/gi, '$1 Personen')
    .replace(/(\d+)\s*pieces\b/gi, '$1 Stück');
  const time = l.match(/^(?:.*\b(?=total time))?(?:(?:prep(?:aration)?|cook(?:ing)?|baking|total|active)\s*time|time|duration|preparation)\s*:?\s*(?=(?:ca\.?|about)?\s*\d)(.*)$/i);
  if (time) return `Dauer: ${time[1].replace(/\b(?:hours?|hrs?)\b/gi, 'Stunden').replace(/\b(?:minutes?|mins?)\b/gi, 'Minuten')}`;
  for (const [re, de] of HEADINGS) if (re.test(l)) { l = l.replace(re, de); break; }
  return l;
}

const NUM = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛]`;
/** Einheit → deutsche Einheit, mit Faktor bei Maßen, die es bei uns nicht gibt */
const MEASURES: [string, string, number?][] = [
  ['tablespoons?|tbsps?|tbs', 'EL'], ['teaspoons?|tsps?', 'TL'],
  ['fluid ounces?|fl\\.? ?oz', 'ml', 30], ['cups?', 'ml', 240], ['pints?', 'ml', 475], ['quarts?', 'ml', 950],
  ['ounces?|oz', 'g', 28.35], ['pounds?|lbs?', 'g', 453.6], ['sticks?(?=\\s+(?:of\\s+)?(?:\\w+\\s+)?butter)', 'g', 113],
];
const COUNTS: [string, string][] = [
  ['pinch(?:es)?', 'Prise'], ['dash(?:es)?|splash(?:es)?', 'Schuss'], ['cans?|tins?', 'Dose'], ['bunch(?:es)?', 'Bund'], ['slices?', 'Scheibe'],
  ['packages?|packets?|packs?|pkgs?', 'Packung'], ['jars?', 'Glas'], ['handfuls?', 'Handvoll'], ['sprigs?', 'Zweig'], ['leaves|leaf', 'Blatt'],
  ['stalks?|ribs?', 'Stange'], ['cloves?(?=\\s+(?:of\\s+)?(?:\\w+\\s+)?garlic)', 'Zehe'], ['pieces?', 'Stück'],
  ['grams?', 'g'], ['kilograms?|kilos?', 'kg'], ['millilit(?:er|re)s?', 'ml'], ['lit(?:er|re)s?', 'l'],
];
const german = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const rounded = (n: number) => german(n >= 100 ? Math.round(n / 5) * 5 : Math.round(n));

function units(text: string, list: [string, string, number?][]): string {
  for (const [en, de, factor] of list) {
    const re = new RegExp(String.raw`(${NUM})(?:\s*(?:-|–|to)\s*(${NUM}))?[\s-]*(?:${en})\b\.?(?:\s+of\b)?`, 'gi');
    text = text.replace(re, (_, a: string, b?: string) => {
      const show = (n: string) => (factor ? rounded(parseNumber(n) * factor) : n.trim());
      return `${show(a)}${b ? `-${show(b)}` : ''} ${de}`;
    });
  }
  return text;
}

/** Löffel, cups, ounces und Fahrenheit in fließendem Text */
export function translateMeasures(text: string): string {
  // Steht Celsius schon daneben, bleibt die Angabe, wie sie ist.
  const celsius = /\d\s*(?:°\s*C|degrees C)/i.test(text) ? text
    : text.replace(/(\d{3})(?:\s*(?:-|–|to)\s*(\d{3}))?\s*(?:°\s*F\b|º\s*F\b|degrees?\s*F(?:ahrenheit)?\b|F\b)/g, (_, a: string, b?: string) => {
      const c = (f: string) => Math.round((Number(f) - 32) / 1.8 / 5) * 5;
      return `${c(a)}${b ? `-${c(b)}` : ''} °C`;
    });
  return units(celsius, MEASURES);
}

// Längere Begriffe stehen durch die Sortierung unten immer vor kürzeren.
const WORDS: Record<string, string> = {
  'all-purpose flour': 'Mehl', 'all purpose flour': 'Mehl', 'plain flour': 'Mehl', 'bread flour': 'Brotmehl', 'whole wheat flour': 'Vollkornmehl', flour: 'Mehl',
  'brown sugar': 'brauner Zucker', 'powdered sugar': 'Staubzucker', 'icing sugar': 'Staubzucker', 'granulated sugar': 'Zucker', 'white sugar': 'Zucker', 'vanilla sugar': 'Vanillezucker', sugar: 'Zucker', honey: 'Honig', 'maple syrup': 'Ahornsirup',
  'baking powder': 'Backpulver', 'baking soda': 'Natron', 'active dry yeast': 'Trockenhefe', 'instant yeast': 'Trockenhefe', 'dry yeast': 'Trockenhefe', yeast: 'Hefe', cornstarch: 'Maisstärke', cornflour: 'Maisstärke', gelatin: 'Gelatine',
  'vanilla extract': 'Vanilleextrakt', vanilla: 'Vanille', 'cocoa powder': 'Kakaopulver', cocoa: 'Kakao', 'dark chocolate': 'dunkle Schokolade', 'chocolate chips': 'Schokostückchen', chocolate: 'Schokolade',
  'kosher salt': 'grobes Salz', 'sea salt': 'Meersalz', salt: 'Salz', 'black pepper': 'schwarzer Pfeffer', pepper: 'Pfeffer', cinnamon: 'Zimt', nutmeg: 'Muskatnuss', cumin: 'Kreuzkümmel', 'caraway seeds': 'Kümmel', turmeric: 'Kurkuma', 'smoked paprika': 'geräuchertes Paprikapulver', paprika: 'Paprikapulver', 'chili powder': 'Chilipulver', 'chili flakes': 'Chiliflocken', 'red pepper flakes': 'Chiliflocken', 'cayenne pepper': 'Cayennepfeffer', oregano: 'Oregano', 'bay leaf': 'Lorbeerblatt', 'bay leaves': 'Lorbeerblätter', 'curry powder': 'Currypulver',
  eggs: 'Eier', egg: 'Ei', 'egg yolks': 'Dotter', 'egg yolk': 'Dotter', 'egg whites': 'Eiklar', 'egg white': 'Eiklar',
  'whole milk': 'Vollmilch', 'coconut milk': 'Kokosmilch', buttermilk: 'Buttermilch', milk: 'Milch', 'unsalted butter': 'ungesalzene Butter', 'peanut butter': 'Erdnussbutter', butter: 'Butter', 'heavy cream': 'Schlagobers', 'whipping cream': 'Schlagobers', 'double cream': 'Schlagobers', 'sour cream': 'Sauerrahm', 'cream cheese': 'Frischkäse', cream: 'Obers', yogurt: 'Joghurt', yoghurt: 'Joghurt', 'cottage cheese': 'Hüttenkäse', 'cheddar cheese': 'Cheddar', 'parmesan cheese': 'Parmesan', 'mozzarella cheese': 'Mozzarella', 'feta cheese': 'Feta', cheese: 'Käse',
  'extra virgin olive oil': 'natives Olivenöl', 'extra-virgin olive oil': 'natives Olivenöl', 'olive oil': 'Olivenöl', 'vegetable oil': 'Pflanzenöl', 'sunflower oil': 'Sonnenblumenöl', 'canola oil': 'Rapsöl', 'sesame oil': 'Sesamöl', oil: 'Öl', vinegar: 'Essig', 'soy sauce': 'Sojasauce', mustard: 'Senf', mayonnaise: 'Mayonnaise', 'tomato paste': 'Tomatenmark', 'tomato sauce': 'Tomatensauce', 'tomato puree': 'passierte Tomaten',
  'chicken broth': 'Hühnerbrühe', 'chicken stock': 'Hühnerbrühe', 'vegetable broth': 'Gemüsebrühe', 'vegetable stock': 'Gemüsebrühe', 'beef broth': 'Rindsbrühe', 'beef stock': 'Rindsbrühe', broth: 'Brühe', stock: 'Brühe', water: 'Wasser', 'white wine': 'Weißwein', 'red wine': 'Rotwein',
  'red onions': 'rote Zwiebeln', 'red onion': 'rote Zwiebel', 'spring onions': 'Jungzwiebeln', 'green onions': 'Jungzwiebeln', scallions: 'Jungzwiebeln', onions: 'Zwiebeln', onion: 'Zwiebel', shallots: 'Schalotten', shallot: 'Schalotte', 'garlic powder': 'Knoblauchpulver', 'garlic cloves': 'Knoblauchzehen', 'garlic clove': 'Knoblauchzehe', garlic: 'Knoblauch', ginger: 'Ingwer',
  'sweet potatoes': 'Süßkartoffeln', 'sweet potato': 'Süßkartoffel', potatoes: 'Erdäpfel', potato: 'Erdapfel', 'cherry tomatoes': 'Kirschtomaten', tomatoes: 'Tomaten', tomato: 'Tomate', carrots: 'Karotten', carrot: 'Karotte', 'bell peppers': 'Paprika', 'bell pepper': 'Paprika', celery: 'Stangensellerie', cucumber: 'Gurke', cucumbers: 'Gurken', zucchini: 'Zucchini', eggplant: 'Melanzani', mushrooms: 'Champignons', spinach: 'Spinat', broccoli: 'Brokkoli', cauliflower: 'Karfiol', cabbage: 'Kraut', leek: 'Lauch', leeks: 'Lauch', peas: 'Erbsen', corn: 'Mais', beans: 'Bohnen', 'green beans': 'Fisolen', 'black beans': 'schwarze Bohnen', 'kidney beans': 'Kidneybohnen', chickpeas: 'Kichererbsen', lentils: 'Linsen', pumpkin: 'Kürbis', avocado: 'Avocado', lettuce: 'Salat',
  parsley: 'Petersilie', basil: 'Basilikum', cilantro: 'Koriander', coriander: 'Koriander', chives: 'Schnittlauch', dill: 'Dill', thyme: 'Thymian', rosemary: 'Rosmarin', mint: 'Minze', sage: 'Salbei',
  'lemon juice': 'Zitronensaft', 'lime juice': 'Limettensaft', 'orange juice': 'Orangensaft', 'lemon zest': 'Zitronenschale', lemons: 'Zitronen', lemon: 'Zitrone', limes: 'Limetten', lime: 'Limette', apples: 'Äpfel', apple: 'Apfel', bananas: 'Bananen', banana: 'Banane', strawberries: 'Erdbeeren', blueberries: 'Heidelbeeren', raspberries: 'Himbeeren', raisins: 'Rosinen',
  almonds: 'Mandeln', walnuts: 'Walnüsse', hazelnuts: 'Haselnüsse', peanuts: 'Erdnüsse', nuts: 'Nüsse', 'rolled oats': 'Haferflocken', oats: 'Haferflocken', rice: 'Reis', pasta: 'Nudeln', noodles: 'Nudeln', breadcrumbs: 'Semmelbrösel', 'bread crumbs': 'Semmelbrösel', bread: 'Brot',
  'chicken breasts': 'Hühnerbrüste', 'chicken breast': 'Hühnerbrust', 'chicken thighs': 'Hühnerkeulen', chicken: 'Huhn', 'ground beef': 'Rindsfaschiertes', 'minced beef': 'Rindsfaschiertes', 'ground pork': 'Schweinsfaschiertes', beef: 'Rindfleisch', pork: 'Schweinefleisch', bacon: 'Speck', ham: 'Schinken', sausages: 'Würste', sausage: 'Wurst', salmon: 'Lachs', tuna: 'Thunfisch', shrimp: 'Garnelen', prawns: 'Garnelen', fish: 'Fisch',
  dough: 'Teig', batter: 'Teig', sauce: 'Sauce', filling: 'Füllung', topping: 'Belag', toppings: 'Belag', dressing: 'Dressing', marinade: 'Marinade', frosting: 'Glasur', glaze: 'Glasur', crust: 'Boden',
  'to taste': 'nach Geschmack', 'at room temperature': 'zimmerwarm', 'room temperature': 'zimmerwarm', 'for serving': 'zum Servieren', 'to serve': 'zum Servieren', 'for garnish': 'zum Garnieren', 'to garnish': 'zum Garnieren', 'for greasing': 'zum Einfetten', 'for deep-frying': 'zum Frittieren', 'for deep frying': 'zum Frittieren', 'for frying': 'zum Braten', 'for dusting': 'zum Bestäuben', 'plus more': 'und etwas mehr', optional: 'optional', about: 'ca.', approximately: 'ca.', 'into cubes': 'in Würfel', and: 'und', or: 'oder', with: 'mit',
};
const ADJECTIVES: Record<string, string> = {
  'finely chopped': 'fein gehackt', 'roughly chopped': 'grob gehackt', 'thinly sliced': 'in dünnen Scheiben', 'freshly grated': 'frisch gerieben', 'freshly ground': 'frisch gemahlen', large: 'groß', big: 'groß', small: 'klein', medium: 'mittelgroß', fresh: 'frisch', dried: 'getrocknet', chopped: 'gehackt', minced: 'fein gehackt', sliced: 'geschnitten', diced: 'gewürfelt', cubed: 'gewürfelt', grated: 'gerieben', shredded: 'gerieben', melted: 'geschmolzen', softened: 'weich', crushed: 'zerdrückt', ground: 'gemahlen', peeled: 'geschält', cooked: 'gekocht', frozen: 'tiefgekühlt', warm: 'lauwarm', lukewarm: 'lauwarm', cold: 'kalt', hot: 'heiß', ripe: 'reif', beaten: 'verquirlt', toasted: 'geröstet', sifted: 'gesiebt', drained: 'abgetropft', halved: 'halbiert', canned: 'eingelegt',
};
const alternatives = (o: object) => Object.keys(o).sort((a, b) => b.length - a.length).join('|');
const ALL = new RegExp(`(?<![\\wäöüß-])(?:${alternatives({ ...WORDS, ...ADJECTIVES })})(?![\\wäöüß-])`, 'gi');
const START_WORD = new RegExp(`^(?:${alternatives(WORDS)})(?![\\w-])`, 'i');
const START_ADJ = new RegExp(`^(${alternatives(ADJECTIVES)})(?:,\\s*|\\s+and\\s+|\\s+)(?=[a-z])`, 'i');
const HEAD = new RegExp(`^(?:ca\\.?\\s*)?(?:${NUM})(?:\\s*-\\s*(?:${NUM}))?\\s*(?:(?:g|kg|ml|l|EL|TL|Prise|Schuss|Dose|Bund|Scheibe|Packung|Glas|Handvoll|Zweig|Blatt|Stange|Zehe|Stück)\\b\\s*)?`);

/** Zutatenzeile: Einheiten immer, Namen nur bei einem englischen Rezept */
export function translateIngredient(line: string, english: boolean): string {
  const bullet = line.match(/^[•*·▪–—-]\s+/)?.[0] ?? '';
  let l = line.slice(bullet.length);
  // „1 cup (125 g) flour“: die metrische Angabe aus dem Rezept ist genauer als jede Umrechnung
  l = l.replace(new RegExp(String.raw`^(?:${NUM})[\s-]*(?:cups?|oz|ounces?|lbs?|pounds?|sticks?|pints?|quarts?)\.?\s*[(/]\s*(\d+)\s*(g|grams?|ml)\b\)?\s*`, 'i'), (_, n: string, u: string) => `${n} ${u[0].toLowerCase() === 'g' ? 'g' : 'ml'} `);
  if (english) {
    l = l.replace(/^for the\s+(?=[\w\s]+:?$)/i, '').replace(/^(?:an?|one)\s+/i, '1 ').replace(/^half an?\s+/i, '½ ');
    // „1 (14 oz) can tomatoes“ → „1 can tomatoes (14 oz)“
    l = l.replace(new RegExp(String.raw`^(${NUM})\s*(\([^)]*\))\s*(.+)$`), '$1 $3 $2').replace(/^(\d+)\s+(\d+(?:\.\d+)?)[\s-](oz|ounces?)\.?\s+(cans?|tins?|packages?|jars?)\s+(.+)$/i, '$1 $4 $5 ($2 $3)');
  }
  l = units(l, MEASURES);
  if (!english) return bullet + l;
  l = units(l, COUNTS);
  // „2 cups chopped onions“ → „480 ml onions, chopped“: nachgestellt braucht das Eigenschaftswort keine Endung
  const head = l.match(HEAD)?.[0] ?? '';
  let name = l.slice(head.length);
  const front: string[] = [];
  for (let m; !START_WORD.test(name) && (m = name.match(START_ADJ)); name = name.slice(m[0].length)) front.push(m[1]);
  if (front.length) name = name.replace(/^[^,(]*[^,(\s]/, (noun) => `${noun}, ${front.join(', ')}`);
  l = head + name.replace(ALL, (w) => WORDS[w.toLowerCase()] ?? ADJECTIVES[w.toLowerCase()]);
  return bullet + l.charAt(0).toUpperCase() + l.slice(1);
}
