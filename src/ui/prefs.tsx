import { I18nProvider } from '@heroui/react';
import { useEffect, useState, type ReactNode } from 'react';
import { firstPrefs, savePrefs } from './api.ts';
import { toTheme, type Theme } from './appearance.ts';
import { TEXTS, type Lang } from './texts.ts';
import { PrefsContext, showTheme, type Prefs } from './usePrefs.ts';

/** REQ:FR-75 */
export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(firstPrefs.lang === 'de' ? 'de' : 'en');
  const [theme, setTheme] = useState<Theme>(toTheme(firstPrefs.theme));
  const [cardCurves, setCardCurves] = useState(firstPrefs.cardCurves !== false);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => showTheme(theme), [theme]);
  const value: Prefs = {
    t: TEXTS[lang],
    lang,
    setLang: (l) => {
      setLang(l);
      savePrefs({ lang: l });
    },
    theme,
    setTheme: (v) => {
      setTheme(v);
      savePrefs({ theme: v });
    },
    cardCurves,
    setCardCurves: (on) => {
      setCardCurves(on);
      savePrefs({ cardCurves: on });
    },
  };
  return (
    <PrefsContext value={value}>
      <I18nProvider locale={value.t.locale}>{children}</I18nProvider>
    </PrefsContext>
  );
}
