import { useEffect, useState } from 'react';
import { ApiError, changePassword, getState, resume, serverStatus, signIn, signOut, sync, useStore } from '../lib/store';
import { fail, toast } from '../ui';

export function SignIn() {
  const { account } = useStore();
  const [mode, setMode] = useState<'load' | 'login' | 'setup' | 'offline'>('load');
  const [name, setName] = useState(account);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setMode('load');
    try {
      const s = await serverStatus();
      if (s.name) await resume(s.name); else setMode(s.setup ? 'setup' : 'login');
    } catch { setMode('offline'); }
  };
  useEffect(() => { void check(); }, []);

  const submit = async () => {
    if (mode !== 'login' && mode !== 'setup') return;
    setBusy(true);
    setError('');
    try { await signIn(mode, name, password); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) setMode('login');
      setError(e instanceof Error ? e.message : 'Das hat leider nicht geklappt.');
    } finally { setBusy(false); }
  };

  if (mode === 'load') return <main className="sign-in"><p role="status">Verbindung wird aufgebaut …</p></main>;
  if (mode === 'offline') return (
    <main className="sign-in">
      <h1>Server nicht erreichbar</h1>
      <p>Prüfe, ob deine Synology läuft und du mit dem richtigen Netz verbunden bist.</p>
      <button className="primary" onClick={check}>Noch einmal versuchen</button>
    </main>
  );
  return (
    <main className="sign-in">
      <img src="./icon.svg" alt="" width="96" height="96" />
      <h1>{mode === 'setup' ? 'Konto anlegen' : 'Anmelden'}</h1>
      <p>{mode === 'setup' ? 'Mit diesem Konto meldest du dich auf all deinen Geräten an. Es ist das einzige auf diesem Server.' : 'Danach sind deine Rezepte auf diesem Gerät.'}</p>
      <form className="edit" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label>
        <label>Passwort<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} minLength={mode === 'setup' ? 10 : undefined} required />{mode === 'setup' && <small>Mindestens 10 Zeichen. Notiere es gut, es gibt kein „Passwort vergessen“.</small>}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Einen Moment …' : mode === 'setup' ? 'Konto anlegen' : 'Anmelden'}</button>
      </form>
    </main>
  );
}

const ago = (t: number) => (Date.now() - t < 60_000 ? 'gerade eben' : new Date(t).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' }));

export function AccountBox() {
  const { account, sync: status, lastSync, pending } = useStore();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = async () => {
    try { await changePassword(current, next); setOpen(false); setCurrent(''); setNext(''); toast('Passwort geändert. Andere Geräte müssen sich neu anmelden.'); } catch (e) { fail(e); }
  };
  const retry = async () => { await sync(); if (getState().sync === 'ok') toast('Alles ist abgeglichen.'); else fail(new Error('Der Server ist gerade nicht erreichbar.')); };
  return (
    <section className="account">
      <h2>Konto</h2>
      <p>Angemeldet als <b>{account}</b>. {status === 'offline' ? 'Der Server ist gerade nicht erreichbar, du kannst trotzdem weiterarbeiten.' : lastSync ? `Abgeglichen: ${ago(lastSync)}.` : ''}{pending > 0 && ` ${pending} ${pending === 1 ? 'Änderung wartet' : 'Änderungen warten'} noch.`}</p>
      <div className="tools">
        <button onClick={retry}>Jetzt abgleichen</button>
        <button onClick={() => setOpen(!open)} aria-expanded={open}>Passwort ändern</button>
        <button onClick={() => signOut().catch(fail)}>Abmelden</button>
      </div>
      {open && <form className="edit" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input type="text" hidden readOnly autoComplete="username" value={account} />
        <label>Bisheriges Passwort<input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
        <label>Neues Passwort<input type="password" autoComplete="new-password" minLength={10} value={next} onChange={(e) => setNext(e.target.value)} required /></label>
        <button className="primary">Passwort speichern</button>
      </form>}
    </section>
  );
}
