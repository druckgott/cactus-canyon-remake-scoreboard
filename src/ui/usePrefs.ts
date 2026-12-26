import { createContext, use } from 'react';
import { applyTheme, type Theme } from './appearance.ts';
import type { Lang, Texts } from './texts.ts';

/** The two themes of the Cactus Canyon tools: desert day and saloon night. */
export const showTheme = (theme: Theme) => applyTheme(theme, (look) => (document.documentElement.dataset.theme = look === 'dark' ? 'saloon' : 'desert'));

export interface Prefs {
  t: Texts;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  cardCurves: boolean;
  setCardCurves: (on: boolean) => void;
}
export const PrefsContext = createContext<Prefs | null>(null);

export function usePrefs(): Prefs {
  const p = use(PrefsContext);
  if (!p) throw new Error('PrefsProvider missing');
  return p;
}
