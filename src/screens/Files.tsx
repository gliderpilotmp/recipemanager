import type { ChangeEvent } from 'react';
import { makeBackup } from '../lib/backup';
import { deliverFile } from '../lib/files';
import { setSetting, useStore } from '../lib/store';
import { Page, fail, toast } from '../ui';
import { KeyForm, importBackup } from './Import';

export function Files() {
  const { recipes, apiKey, lastBackup } = useStore();
  const backup = async () => {
    try {
      const day = new Date().toLocaleDateString('sv-SE');
      const how = await deliverFile(`Rezepte-${day}.json`, makeBackup(recipes), 'application/json');
      if (how === 'cancelled') return;
      await setSetting('lastBackup', Date.now());
      toast(`${recipes.length} ${recipes.length === 1 ? 'Rezept' : 'Rezepte'} gesichert.`);
    } catch (e) { fail(e); }
  };
  const restore = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    try { if (file) await importBackup(await file.text()); } catch (err) { fail(err); }
    input.value = '';
  };
  return (
    <Page title="Import und Export">
      <p>Deine Rezepte liegen nur auf diesem Gerät. Mit einer Sicherung nimmst du sie auf Handy oder Computer mit.</p>
      <div className="ways">
        <button className="way type" onClick={backup} disabled={!recipes.length}><span><b>Alle Rezepte sichern</b>{lastBackup ? `Zuletzt am ${new Date(lastBackup).toLocaleDateString('de-AT')}` : 'Eine Datei mit allen Rezepten und Fotos'}</span></button>
        <label className="way type"><input type="file" accept=".json,application/json" onChange={restore} /><span><b>Sicherung einspielen</b>Fügt Rezepte hinzu, löscht nichts</span></label>
        <a className="way type" href="#/neu"><span><b>Rezepte aus Textdateien</b>Eine oder mehrere .txt-Dateien auf einmal</span></a>
      </div>
      <p>Einzelne Rezepte speicherst du auf ihrer Seite als Textdatei oder PDF.</p>
      <h2>Fotos mit Claude einlesen</h2>
      {apiKey
        ? <div className="key-set"><p>Ein Schlüssel ist auf diesem Gerät gespeichert (endet auf {apiKey.slice(-4)}).</p><button className="secondary" onClick={() => setSetting('apiKey', '').then(() => toast('Schlüssel entfernt.')).catch(fail)}>Schlüssel entfernen</button></div>
        : <KeyForm />}
    </Page>
  );
}
