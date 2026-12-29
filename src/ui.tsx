import { useEffect, useState, type ReactNode } from 'react';
import dishes from './dishes.json';
import type { Recipe } from './lib/types';

type Kind = keyof typeof dishes;
const KINDS: [Kind, RegExp][] = [
  ['strudel', /strudel|roulade|rolle/i], ['schmarrn', /schmarrn|pancake|palatschinke|pfannkuchen|waffel/i],
  ['spaetzle', /spätzle|gröstl|nockerl|gnocchi|rösti/i], ['bolo', /spaghetti|nudel|pasta|bolognese|penne|tagliatelle|lasagne/i],
  ['curry', /curry|reis|risotto|dal\b|chili/i], ['suppe', /suppe|eintopf|püree/i],
];
const COLORS: Record<Kind, string> = { suppe: '#FFC08A', spaetzle: '#FFE07A', curry: '#9FDCD3', schmarrn: '#E6C3DC', bolo: '#FFB3A3', strudel: '#CFE3A4', neu: '' };
const PALETTE = ['#FFC08A', '#FFE07A', '#9FDCD3', '#E6C3DC', '#FFB3A3', '#CFE3A4', '#BFE0F2'];

const kindOf = (r: Pick<Recipe, 'name' | 'category'>): Kind => KINDS.find(([, re]) => re.test(r.name))?.[0] ?? (r.category === 'Suppe' ? 'suppe' : 'neu');
export function colorOf(r: Pick<Recipe, 'name' | 'category'>): string {
  return COLORS[kindOf(r)] || PALETTE[[...r.name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7) % PALETTE.length];
}

export function Dish({ recipe }: { recipe: Pick<Recipe, 'name' | 'category' | 'photo'> }) {
  if (recipe.photo) return <img className="dish" src={recipe.photo} alt="" />;
  // Feste, mitgelieferte Zeichnungen, keine Nutzereingaben
  return <svg className="dish" viewBox="0 0 200 200" aria-hidden="true" dangerouslySetInnerHTML={{ __html: dishes[kindOf(recipe)] }} />;
}

const ICONS = {
  home: 'M4 5H9Q11 5 11 7Q11 5 13 5H18V17H13Q11 17 11 18Q11 17 9 17H4ZM11 7V18',
  shop: 'M3 8H19L17 18H5ZM7 8L10 3M15 8L12 3',
  add: 'M11 4V18M4 11H18',
  files: 'M7 17V5M3 9L7 5L11 9M15 5V17M11 13L15 17L19 13',
  back: 'M13 5L7 11L13 17',
  close: 'M5 5L17 17M17 5L5 17',
  search: 'M15 10A5 5 0 1 1 5 10A5 5 0 1 1 15 10M14 14L18 18',
  check: 'M5 11L9 15L17 6',
  camera: 'M2 7H6.5L8 4H14L15.5 7H20V18H2ZM14.5 12.2A3.5 3.5 0 1 1 7.5 12.2A3.5 3.5 0 1 1 14.5 12.2',
};
export function Icon({ name, size = 22 }: { name: keyof typeof ICONS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

export const go = (path: string, replace = false) => {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `/${path}`;
};
export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '');
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const on = () => { setHash(read()); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash.split('/').filter(Boolean).map(decodeURIComponent);
}

export interface Toast { text: string; action?: { label: string; run: () => void } }
let showToast: (t: Toast) => void = () => {};
export const toast = (text: string, action?: Toast['action']) => showToast({ text, action });
export function ToastHost() {
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => { showToast = setT; }, []);
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => setT(null), t.action ? 7000 : 3500);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div className="toast-host" role="status">
      {t && <div className="toast"><span>{t.text}</span>{t.action && <button onClick={() => { t.action!.run(); setT(null); }}>{t.action.label}</button>}</div>}
    </div>
  );
}
export const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'Das hat leider nicht geklappt.');

export function Page({ title, back, action, children }: { title: string; back?: () => void; action?: ReactNode; children: ReactNode }) {
  return (
    <main className="page">
      {back && <button className="round" onClick={back} aria-label="Zurück"><Icon name="back" /></button>}
      <header className="page-head"><h1>{title}</h1>{action}</header>
      {children}
    </main>
  );
}
