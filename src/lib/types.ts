export interface Ingredient {
  name: string;
  /** null: ohne Menge, zum Beispiel „Salz“ */
  amount: number | null;
  /** obere Grenze bei Angaben wie „2-3“ */
  max?: number;
  unit: string;
  /** Zwischenüberschrift wie „Für den Teig“ */
  heading?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  category: string;
  /** Minuten, 0 = unbekannt */
  minutes: number;
  portions: number;
  ingredients: Ingredient[];
  steps: string[];
  /** Tipps, Warnungen und was sonst zum Rezept gehört */
  notes?: string[];
  /** Woher das Rezept stammt: Link oder Text wie „Kochbuch, Seite 12“ */
  source?: string;
  /** Foto des Gerichts als data-URL */
  photo?: string;
  createdAt: number;
  updatedAt: number;
}

/** Ein Rezept, bevor es gespeichert ist */
export type Draft = Pick<Recipe, 'name' | 'category' | 'minutes' | 'portions' | 'ingredients' | 'steps' | 'notes' | 'source'>;

export interface Shopping {
  /** Rezept-ID → gewünschte Portionen */
  recipes: Record<string, number>;
  /** Selbst ergänzte Einträge */
  extra: string[];
  /** Schlüssel abgehakter Einträge → abgehakte Menge */
  done: Record<string, string>;
}

export const CATEGORIES = ['Hauptspeise', 'Suppe', 'Vorspeise', 'Beilage', 'Salat', 'Süßes', 'Brot', 'Getränk', 'Sonstiges'];
export const emptyDraft = (): Draft => ({ name: '', category: 'Hauptspeise', minutes: 0, portions: 4, ingredients: [], steps: [] });
