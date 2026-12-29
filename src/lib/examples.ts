import { parseIngredient } from './ingredients';
import type { Recipe } from './types';

const make = (id: string, name: string, category: string, minutes: number, ingredients: string[], steps: string[]): Recipe => ({
  id: `beispiel-${id}`, name, category, minutes, portions: 4, ingredients: ingredients.map(parseIngredient), steps, createdAt: 1, updatedAt: 1,
});

export const EXAMPLES: Recipe[] = [
  make('suppe', 'Kürbiscremesuppe', 'Suppe', 40, ['1 kg Hokkaido-Kürbis', '1 Zwiebel', '20 g Ingwer', '30 g Butter', '150 ml Schlagobers', '800 ml Gemüsebrühe', '40 g Kürbiskerne'], ['Kürbis waschen, entkernen und samt Schale würfeln. Zwiebel und Ingwer fein hacken.', 'Zwiebel und Ingwer in der Butter glasig dünsten, Kürbis kurz mitrösten.', 'Mit Brühe aufgießen und 20 Minuten weich köcheln.', 'Schlagobers zugeben, fein pürieren und abschmecken. Mit Kürbiskernen servieren.']),
  make('spaetzle', 'Käsespätzle', 'Hauptspeise', 35, ['400 g Mehl', '4 Eier', '250 g Bergkäse', '3 Zwiebeln', '50 g Butter', '1 Bund Schnittlauch', '1 TL Salz'], ['Mehl, Eier, 150 ml Wasser und Salz zu einem zähen Teig schlagen. 10 Minuten rasten lassen.', 'Zwiebeln in Ringe schneiden und in der Butter langsam goldbraun rösten.', 'Teig portionsweise durch die Presse in kochendes Salzwasser drücken. Abschöpfen, sobald die Spätzle oben schwimmen.', 'Spätzle mit dem geriebenen Käse schichten, Zwiebeln und Schnittlauch darübergeben.']),
  make('curry', 'Gemüsecurry mit Reis', 'Hauptspeise', 30, ['2 Paprika', '3 Karotten', '1 Zwiebel', '15 g Ingwer', '150 g Erbsen', '400 ml Kokosmilch', '2 EL Currypaste', '300 g Basmatireis'], ['Reis nach Packungsangabe kochen. Gemüse in mundgerechte Stücke schneiden.', 'Zwiebel, Ingwer und Currypaste 2 Minuten anrösten, bis es duftet.', 'Karotten und Paprika zugeben, mit Kokosmilch aufgießen und 10 Minuten köcheln.', 'Erbsen 3 Minuten mitziehen lassen, abschmecken und mit Reis anrichten.']),
  make('schmarrn', 'Kaiserschmarrn', 'Süßes', 25, ['200 g Mehl', '300 ml Milch', '5 Eier', '40 g Butter', '40 g Zucker', '1 Glas Zwetschkenröster'], ['Eier trennen. Mehl, Milch und Dotter glatt rühren.', 'Eiklar mit dem Zucker steif schlagen und locker unterheben.', 'Butter in einer großen Pfanne schmelzen, Teig eingießen und bei mittlerer Hitze stocken lassen. Wenden.', 'In Stücke reißen, kurz karamellisieren und mit Zwetschkenröster servieren.']),
];
