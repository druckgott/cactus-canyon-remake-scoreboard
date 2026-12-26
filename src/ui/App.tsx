import { Alert, Button, Spinner, Toast } from '@heroui/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { coached } from '../core/coach.ts';
import type { Cheer } from '../core/game.ts';
import { ApiError, firstPrefs, keepPin, post, savePrefs, storedPin, useServer } from './api.ts';
import { captureView, setWatched, startCamera } from './capture.ts';
import { ControlContext, type Question } from './control.ts';
import { Celebration } from './components/Celebration.tsx';
import { DebugIds } from './components/DebugIds.tsx';
import { Confirm, PinDialog } from './components/Parts.tsx';
import { Scene } from './components/Scene.tsx';
import { Sidebar, type Page } from './components/Sidebar.tsx';
import { OPEN_SETTINGS } from './menu.ts';
import { notify } from './notify.ts';
import { BoardPage } from './pages/BoardPage.tsx';
import { PeoplePage } from './pages/PeoplePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StatisticsPage } from './pages/StatisticsPage.tsx';
import { VideoPage } from './pages/VideoPage.tsx';
import { useCollapseShortcut } from './sidebarLayout.ts';
import { goalText } from './coach.ts';
import { announce, anyOf, coachAloud, say } from './sounds.ts';
import { turnOf } from './turn.ts';
import { usePrefs } from './usePrefs.ts';

const CALL_AGAIN = 20_000; // ms between two calls for someone who keeps the others waiting

export function App() {
  const { t, lang } = usePrefs();
  const { state, connected } = useServer();
  const [page, setPage] = useState<Page>('board');
  const [collapsed, setCollapsed] = useState(firstPrefs.sidebarCollapsed === true);
  const [pinOk, setPinOk] = useState(false);
  const [askPin, setAskPin] = useState(false);
  const [question, setQuestion] = useState<Question & { answer: (yes: boolean) => void }>();
  const unlocked = !!state?.local || pinOk;

  // REQ:FR-79
  const act = useCallback(
    async (action: string, body?: unknown) => {
      try {
        await post(action, body);
        return true;
      } catch (e) {
        const code = e instanceof ApiError ? e.code : 'failed';
        if (code === 'pin') setPinOk(false);
        notify({ status: 'danger', title: t.errors[code] });
        return false;
      }
    },
    [t],
  );
  const ask = useCallback((q: Question) => new Promise<boolean>((answer) => setQuestion({ ...q, answer })), []);
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      savePrefs({ sidebarCollapsed: !c });
      return !c;
    });
  }, []);
  useCollapseShortcut(toggle);
  useEffect(() => void scrollTo(0, 0), [page]);
  useEffect(() => {
    const open = () => setPage('settings');
    addEventListener(OPEN_SETTINGS, open);
    return () => removeEventListener(OPEN_SETTINGS, open);
  }, []);

  // the page on this computer reads the picture, from its first message on
  const first = useRef(true);
  useEffect(() => {
    if (!state) return;
    setWatched(state.local && state.watched);
    if (!first.current) return;
    first.current = false;
    if (state.local && captureView().status === 'off') void startCamera(state.capture.camera, state.capture.area);
    if (!state.local && storedPin()) post('login').then(() => setPinOk(true), () => {});
  }, [state]);
  useAwake(!!state?.local);

  const late = state?.late ? (state.users[state.players[state.late - 1]?.user ?? -1]?.name ?? t.player(state.late)) : undefined;
  const character = state?.character ?? 'announcer';
  // REQ:FR-21,FR-51
  useEffect(() => {
    if (!late) return;
    const call = () => say(anyOf(t.characters[character].turn)(late), lang);
    call();
    const timer = setInterval(call, CALL_AGAIN);
    return () => clearInterval(timer);
  }, [late, character, t, lang]);

  // The coach speaks once per ball, never into it. REQ:FR-34,FR-50
  const turn = state && turnOf(state);
  // alone, the number of the next ball shows only after its launch
  const moment = turn ? `${turn.active}-${turn.ball + (turn.stage === 'again' ? 1 : 0)}` : state && !state.running ? 'between' : '';
  const said = useRef<Set<string>>(null); // moments of this game; what was there before this page opened is not said
  useEffect(() => {
    if (!state || !moment || said.current?.has(moment)) return;
    const first = !said.current;
    if (!said.current || moment === 'between' || moment === '1-1') said.current = new Set();
    said.current.add(moment);
    const line = coached(state, turn ?? null).map((u) => `${t.goalFor(state.users[u]!.name)} ${goalText(state, t, u)}`).join(' ');
    if (!first && line && !late && coachAloud()) announce(line, lang);
    // only a new moment counts
    // oxlint-disable-next-line react/exhaustive-deps
  }, [moment]);

  // what was there before this page opened is not cheered again
  const [cheer, setCheer] = useState<{ seen: number; show?: Cheer }>();
  if (state && (!cheer || (state.cheer?.id ?? 0) > cheer.seen)) setCheer({ seen: state.cheer?.id ?? 0, ...(cheer && state.cheer && { show: state.cheer }) });

  const newer = useRef(state?.appUpdate);
  useEffect(() => void (newer.current = state?.appUpdate));
  const checkUpdates = async () => {
    if ((await act('update-check')) && !newer.current) notify({ status: 'success', title: t.updateNone });
  };

  // REQ:FR-66
  const demo = async (on: boolean) => {
    if (await act('demo', { on })) setPage('board');
  };

  const view: Record<Page, () => ReactNode> = { board: () => <BoardPage />, people: () => <PeoplePage />, statistics: () => <StatisticsPage />, video: () => <VideoPage />, settings: () => <SettingsPage /> };
  const status = state?.running ? (state.ball ? t.ball(state.ball) : t.playing) : t.noGame;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Toast.Provider placement="bottom end" />
      <Sidebar state={connected ? state : undefined} page={page} onPage={setPage} collapsed={collapsed} onToggle={toggle} onInstall={() => void act('app-update')} onCheck={checkUpdates} />
      <main className="@container isolate flex min-w-0 flex-1 flex-col gap-5 p-4 pb-28 md:p-7 md:pb-32 [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[1500px]">
        {state && <Scene state={state} left={collapsed ? '5rem' : '15rem'} />}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="western m-0 text-3xl">{t[page]}</h1>
          <div role="status" className="ml-auto flex flex-wrap gap-2 [&>*]:rounded-md [&>*]:bg-surface [&>*]:px-3 [&>*]:py-1">
            {connected && state && (
              <span data-req="FR-55 HDMI connection" className="flex items-center gap-2 md:hidden">
                <span aria-hidden="true" className={`size-2.5 rounded-full ${state.signal ? 'bg-success' : 'bg-danger'}`} />
                {!state.signal ? t.hdmiOff : state.phone ? t.phoneOn : t.hdmiOn}
              </span>
            )}
            <span>{connected ? status : t.offline}</span>
          </div>
          {state?.local && !state.demo && (
            <span data-req="FR-66 Demo" title={state.signal ? t.errors.demoBusy : undefined}>
              <Button variant={state.signal || state.test ? 'outline' : 'primary'} isDisabled={state.signal || state.test} onPress={() => void demo(true)}>
                ▶ {t.demoStart}
              </Button>
            </span>
          )}
          {state && !unlocked && (
            <Button data-req="FR-14 Operate with a PIN" onPress={() => setAskPin(true)}>
              {t.unlock}
            </Button>
          )}
        </div>
        {state?.test && (
          <Alert status="warning" data-req="FR-2 Test mode">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t.testMode}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {state?.demo && (
          <Alert status="accent" data-req="FR-66 Demo" className="items-center">
            <Alert.Indicator />
            <Alert.Content className="self-center">
              <Alert.Title>{t.demoMode}</Alert.Title>
            </Alert.Content>
            {state.local && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onPress={() => void act('demo-end-game')}>
                  {t.demoFinish}
                </Button>
                <Button size="sm" onPress={() => void demo(false)}>
                  {t.demoEnd}
                </Button>
              </div>
            )}
          </Alert>
        )}
        {state ? <ControlContext value={{ state, unlocked, act, ask }}>{view[page]()}</ControlContext> : <Spinner />}
      </main>
      {question && (
        <Confirm
          question={question}
          onAnswer={(yes) => {
            question.answer(yes);
            setQuestion(undefined);
          }}
        />
      )}
      {askPin && (
        <PinDialog
          onClose={() => setAskPin(false)}
          onPin={(pin) => {
            keepPin(pin);
            post('login').then(
              () => {
                setPinOk(true);
                setAskPin(false);
              },
              (e: unknown) => notify({ status: 'danger', title: e instanceof ApiError && e.code === 'pin' ? t.pinWrong : t.errors.offline }),
            );
          }}
        />
      )}
      {cheer?.show && <Celebration cheer={cheer.show} character={character} onEnd={() => setCheer({ seen: cheer.seen })} />}
      {state?.debugIds && <DebugIds />}
    </div>
  );
}

/** The scoreboard stays visible: the screen does not switch off while this page shows. */
/** REQ:FR-78 */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const take = () => {
      if (!document.hidden) navigator.wakeLock.request('screen').then((l) => (lock = l), () => {}); // the browser drops it with every hidden page
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [on]);
}
