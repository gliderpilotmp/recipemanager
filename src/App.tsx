import { useEffect, useState } from 'react';
import { load, useStore } from './lib/store';
import type { Draft } from './lib/types';
import { SignIn } from './screens/Account';
import { Cook } from './screens/Cook';
import { Detail } from './screens/Detail';
import { Edit } from './screens/Edit';
import { Files } from './screens/Files';
import { Home } from './screens/Home';
import { Add, PasteImport, PhotoImport } from './screens/Import';
import { Shop } from './screens/Shop';
import { Icon, Page, ToastHost, go, useRoute } from './ui';

export interface Incoming {
  draft: Draft;
  source: 'foto' | 'claude' | 'datei' | 'text' | 'uebersetzt';
  /** Ausgangstext eines englischen Rezepts, das noch nicht ganz übersetzt ist */
  english?: string;
}

const NAV = [['', 'home', 'Rezepte'], ['einkauf', 'shop', 'Einkauf'], ['neu', 'add', 'Neu'], ['dateien', 'files', 'Dateien']] as const;

export function App() {
  const { ready, recipes, shopping, account, sync } = useStore();
  const [a = '', b, c] = useRoute();
  const [error, setError] = useState(false);
  // Fotos und gelesenes Rezept überleben den Wechsel zwischen Einlesen und Prüfen.
  const [photos, setPhotos] = useState<File[]>([]);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  useEffect(() => { load().catch(() => setError(true)); }, []);

  if (error) return <Page title="Speicher nicht verfügbar"><p>Der Browser erlaubt der App nicht, Rezepte zu speichern. Im privaten Modus ist das oft so. Öffne die App bitte in einem normalen Fenster.</p></Page>;
  if (!ready) return null;
  // Ist nur die Anmeldung abgelaufen, bleiben Änderungen am Gerät und werden danach gesendet.
  if (!account || sync === 'signedout') return <><SignIn /><ToastHost /></>;

  const recipe = a === 'rezept' ? recipes.find((r) => r.id === b) : undefined;
  const planned = recipes.filter((r) => shopping.recipes[r.id]).length;
  const focused = (a === 'rezept' && (c === 'kochen' || c === 'bearbeiten')) || (a === 'neu' && !!b);

  let screen;
  if (a === 'rezept' && !recipe) screen = <Page title="Rezept nicht gefunden" back={() => go('')}><p>Vielleicht wurde es gelöscht oder liegt auf einem anderen Gerät.</p></Page>;
  else if (recipe && c === 'kochen') screen = <Cook recipe={recipe} />;
  else if (recipe && c === 'bearbeiten') screen = <Edit key={recipe.id} recipe={recipe} />;
  else if (recipe) screen = <Detail key={recipe.id} recipe={recipe} />;
  else if (a === 'einkauf') screen = <Shop />;
  else if (a === 'dateien') screen = <Files />;
  else if (a === 'neu' && b === 'foto') screen = <PhotoImport photos={photos} setPhotos={setPhotos} onResult={setIncoming} />;
  else if (a === 'neu' && b === 'pruefen' && incoming) screen = <Edit incoming={incoming} photos={photos} onResult={setIncoming} />;
  else if (a === 'neu' && b === 'einfuegen') screen = <PasteImport onResult={(i) => { setPhotos([]); setIncoming(i); }} />;
  else if (a === 'neu' && b === 'tippen') screen = <Edit />;
  else if (a === 'neu') screen = <Add setPhotos={setPhotos} onResult={setIncoming} />;
  else screen = <Home selecting={a === 'auswahl'} />;

  const current = a === 'rezept' || a === 'auswahl' ? '' : a;
  return (
    <div className={`app${focused ? ' focused' : ''}${a === 'auswahl' ? ' selecting' : ''}`}>
      <nav className="nav" aria-label="Hauptmenü">
        <div className="brand">Rezepte</div>
        {NAV.map(([path, icon, label]) => (
          <a key={path} href={`#/${path}`} aria-current={current === path ? 'page' : undefined}>
            <span className="nav-icon"><Icon name={icon} /></span>
            {label}{path === 'einkauf' && planned > 0 ? ` (${planned})` : ''}
          </a>
        ))}
      </nav>
      {screen}
      <ToastHost />
    </div>
  );
}
