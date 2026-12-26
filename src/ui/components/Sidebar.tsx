import { Button, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import type { StateView } from '../../server/api.ts';
import { THEMES, type Theme } from '../appearance.ts';
import { shortcutLabel } from '../sidebarLayout.ts';
import { usePrefs } from '../usePrefs.ts';
import { Connection } from './Connection.tsx';
import { AppUpdate, UpdateCheck } from './Parts.tsx';

export type Page = 'board' | 'people' | 'statistics' | 'video' | 'settings';
const ICON: Record<Page, string> = { board: '★', people: '☺', statistics: '♛', video: '▶', settings: '⚙' };
const THEME_ICON = { light: '☀', dark: '☾', system: '◐' };

/** On a phone a row at the top that shows every page without swiping, else on the left. REQ:FR-67 */
export function Sidebar(props: { state?: StateView; page: Page; onPage: (page: Page) => void; collapsed: boolean; onToggle: () => void; onInstall: () => void; onCheck: () => Promise<void> }) {
  const { state, page, onPage, collapsed, onToggle, onInstall, onCheck } = props;
  const { t, theme, setTheme } = usePrefs();
  const heading = (text: string) => <div className={`mt-4 mb-1 hidden shrink-0 px-1 text-[0.68rem] font-semibold tracking-[0.14em] uppercase opacity-75 ${collapsed ? '' : 'md:block'}`}>{text}</div>;
  const item = (p: Page) => (
    <button
      key={p}
      type="button"
      onClick={() => onPage(p)}
      aria-current={page === p ? 'page' : undefined}
      aria-label={t[p]}
      title={collapsed ? t[p] : undefined}
      className={`flex min-h-11 flex-auto flex-col items-center justify-center rounded-md px-1 py-1 text-[0.65rem] md:flex-none md:flex-row md:justify-start md:gap-2.5 md:px-3 md:py-2 md:text-left md:text-base ${collapsed ? 'md:justify-center' : ''} ${page === p ? 'nav-on' : 'hover:bg-white/10'}`}
    >
      <span aria-hidden="true" className="text-base">{ICON[p]}</span>
      <span className={collapsed ? 'md:hidden' : ''}>{t[p]}</span>
    </button>
  );
  return (
    <nav
      aria-label={t.nav}
      data-req="FR-67 Menu"
      className={`wood sticky top-0 z-30 flex shrink-0 gap-1 overflow-auto p-2 md:gap-1.5 [scrollbar-width:none] md:h-screen md:[scrollbar-width:thin] md:flex-col md:py-5 ${collapsed ? 'md:w-20 md:px-2' : 'md:w-60 md:px-4'}`}
    >
      <div className={`hidden shrink-0 items-start gap-1 md:flex ${collapsed ? 'justify-center' : 'justify-between'}`}>
        {!collapsed && (
          <div>
            <div className="brand text-[1.7rem]">Pin Stream</div>
            <div data-req="FR-40 Version" className="mt-0.5 text-xs opacity-75">
              v{__APP_VERSION__}
            </div>
          </div>
        )}
        <button type="button" onClick={onToggle} aria-label={collapsed ? t.expand : t.collapse} title={`${collapsed ? t.expand : t.collapse} (${shortcutLabel(t.ctrl)})`} className="rounded px-2 py-1 opacity-70 hover:bg-white/10 hover:opacity-100">
          {collapsed ? '»' : '«'}
        </button>
      </div>
      {state?.appUpdate && <AppUpdate update={state.appUpdate} collapsed={collapsed} onInstall={onInstall} />}
      {state && heading(t.machine)}
      {state && <Connection on={state.signal} phone={state.phone} collapsed={collapsed} />}
      {heading(t.tagline)}
      {(['board', 'people', 'statistics', 'video'] as const).map(item)}
      <span aria-hidden="true" className="hidden md:mt-auto md:block" />
      {item('settings')}
      {/* on the wood the switch keeps the night colours in both themes */}
      <div className="dark ml-auto flex shrink-0 flex-col gap-1.5 md:ml-0" data-theme="saloon">
        <Button variant="ghost" aria-label={`${t.theme}: ${t[theme]}`} onPress={() => setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!)} className={collapsed ? 'min-h-11 min-w-11 px-0 md:w-full md:min-w-0' : 'min-h-11 min-w-11 px-0 md:hidden'}>
          {THEME_ICON[theme]}
        </Button>
        {!collapsed && (
          <ToggleButtonGroup aria-label={t.theme} selectionMode="single" disallowEmptySelection selectedKeys={[theme]} onSelectionChange={(keys) => setTheme([...keys][0] as Theme)} className="hidden md:flex">
            {THEMES.map((k) => (
              <ToggleButton key={k} id={k} isIconOnly aria-label={t[k]}>
                {THEME_ICON[k]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        {state?.updateCheck && <UpdateCheck at={state.updateCheck.at} busy={state.appUpdate?.percent !== undefined || !!state.appUpdate?.restarting} collapsed={collapsed} onCheck={onCheck} />}
      </div>
    </nav>
  );
}
