import { Button } from '@heroui/react';
import { OFTEN, REACH, WHEN } from '../../core/coach.ts';
import { useControl } from '../control.ts';
import { usePrefs } from '../usePrefs.ts';
import { Choice, Panel, Setting } from './Parts.tsx';

const ALL = 'all'; // like everyone

/** How often and when the coach speaks up, for everyone or for one person. REQ:FR-50 */
export function CoachTimes({ user }: { user?: number }) {
  const { t } = usePrefs();
  const { state, unlocked, act } = useControl();
  const { coach } = state;
  const own = user === undefined ? coach : (coach.people[user] ?? {});
  const field = (key: 'often' | 'when', all: readonly string[], names: Record<string, string>) => (
    <Setting label={t[key]}>
      <Choice
        label={t[key]}
        value={own[key] ?? ALL}
        isDisabled={!unlocked}
        options={[...(user === undefined ? [] : [{ id: ALL, name: t.likeAll(names[coach[key]]!) }]), ...all.map((id) => ({ id, name: names[id]! }))]}
        onChange={(id) => void act('coach', { ...(user !== undefined && { user }), [key]: id === ALL ? null : id })}
      />
    </Setting>
  );
  return (
    <div data-req="FR-50 Set up the coach" className="flex flex-col gap-4">
      {field('often', OFTEN, t.oftenNames)}
      {field('when', WHEN, t.whenNames)}
    </div>
  );
}

export function CoachCard() {
  const { t } = usePrefs();
  const { state, unlocked, act } = useControl();
  const { reach, need, of } = state.coach;
  const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: String(from + i), name: t.doneGames(from + i) }));
  return (
    <Panel title={t.coach} about={t.coachAbout} req="FR-49 Next goal,FR-50 Set up the coach">
      <CoachTimes />
      <Setting label={t.reach} note={t.reachAbout}>
        <Choice label={t.reach} value={reach} isDisabled={!unlocked} options={REACH.map((id) => ({ id, name: t.reachNames[id] }))} onChange={(id) => void act('coach', { reach: id })} />
      </Setting>
      <div className="flex flex-wrap items-center gap-2 border-t border-separator pt-4">
        <span className="font-medium">{t.done}</span>
        <Choice label={t.done} className="w-36" value={String(need)} isDisabled={!unlocked} options={numbers(1, of)} onChange={(n) => void act('coach', { need: Number(n) })} />
        {t.doneOf}
        <Choice label={t.doneOf} className="w-36" value={String(of)} isDisabled={!unlocked} options={numbers(need, 10)} onChange={(n) => void act('coach', { of: Number(n) })} />
      </div>
      {state.local && !state.demo && <Comparison />}
    </Panel>
  );
}

/** Whose games decide how hard a goal is, and sharing the own ones. REQ:FR-53 */
function Comparison() {
  const { t, lang } = usePrefs();
  const { state, act } = useControl();
  const { all, at, games, url } = state.shared;
  return (
    <div data-req="FR-53 Share statistics" className="flex flex-col gap-4 border-t border-separator pt-4">
      <Setting label={t.basis}>
        <Choice label={t.basis} value={all ? 'all' : 'own'} options={(['own', 'all'] as const).map((id) => ({ id, name: t.basisNames[id] }))} onChange={(id) => void act('compare', { all: id === 'all' })} />
      </Setting>
      {all && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          {at ? t.basisAt(new Date(at).toLocaleDateString(lang)) : t.basisNone}
          <Button variant="secondary" onPress={() => void act('compare', { all: true })}>
            {t.reload}
          </Button>
        </div>
      )}
      <Setting label={t.shareNumbers} note={url ? t.shareAbout(games) : t.shareNone}>
        <Button variant="secondary" isDisabled={!url} onPress={() => window.open(url, '_blank', 'noreferrer')}>
          {t.share}
        </Button>
      </Setting>
    </div>
  );
}
