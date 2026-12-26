import '@fontsource-variable/inter';
import '@fontsource/rye/latin-400.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { firstPrefs } from './api.ts';
import { App } from './App.tsx';
import { toTheme } from './appearance.ts';
import { PrefsProvider } from './prefs.tsx';
import { showTheme } from './usePrefs.ts';

showTheme(toTheme(firstPrefs.theme))(); // before the first paint, no flash in the other theme

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <App />
    </PrefsProvider>
  </StrictMode>,
);
