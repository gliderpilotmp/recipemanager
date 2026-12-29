import { useEffect, useState } from 'react';
import type { Recipe } from '../lib/types';
import { colorOf, go } from '../ui';

export function Cook({ recipe }: { recipe: Recipe }) {
  const [n, setN] = useState(0);
  const last = n >= recipe.steps.length - 1;
  const leave = () => go(`rezept/${recipe.id}`, true);

  // Bildschirm beim Kochen anlassen, auch nach einem Wechsel in eine andere App.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let active = true;
    const keep = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try { const l = await navigator.wakeLock.request('screen'); if (active) lock = l; else void l.release(); } catch { /* nicht erlaubt, z. B. im Stromsparmodus */ }
    };
    void keep();
    document.addEventListener('visibilitychange', keep);
    return () => { active = false; document.removeEventListener('visibilitychange', keep); void lock?.release(); };
  }, []);

  return (
    <main className="cook" style={{ background: colorOf(recipe) }}>
      <div className="cook-head"><span>Schritt {n + 1} von {recipe.steps.length}</span><button className="pill white" onClick={leave}>Beenden</button></div>
      <div className="cook-text" aria-live="polite"><p>{recipe.steps[n]}</p></div>
      <div className="cook-nav">
        <button onClick={() => (n ? setN(n - 1) : leave())}>Zurück</button>
        <button className="dark" onClick={() => (last ? leave() : setN(n + 1))}>{last ? 'Fertig' : 'Weiter'}</button>
      </div>
    </main>
  );
}
