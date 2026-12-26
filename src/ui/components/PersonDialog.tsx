import { eveningScores, persons, type Person } from '../../core/statistics.ts';
import { useControl } from '../control.ts';
import { duration } from '../format.ts';
import { goalText } from '../coach.ts';
import { usePrefs } from '../usePrefs.ts';
import { CoachTimes } from './CoachSettings.tsx';
import { Curve } from './Curve.tsx';
import { Dialog } from './Parts.tsx';

/** Score, play time and best ball of one person through the evening. REQ:FR-38 */
export function Curves({ person: p }: { person: Person }) {
  const { t } = usePrefs();
  const { state } = useControl();
  return (
    <div className="grid items-end gap-x-8 gap-y-3 md:grid-cols-3">
      {(['score', 'time', 'ball'] as const).map((key) => {
        const values = p.curve.flatMap((r) => (r[key] ? [{ game: r.game, value: r[key] }] : []));
        return values.length > 0 && <Curve key={key} title={t.curve[key]} name={p.name} color={state.users[p.user]!.color} list={values} games={state.games.length} show={key === 'time' ? duration : (n) => n.toLocaleString(t.locale)} />;
      })}
    </div>
  );
}

/** The scores of the evening as a small line; the last point is the running game and grows. REQ:FR-47 */
export function SmallCurve({ user }: { user: number }) {
  const { state } = useControl();
  const scores = eveningScores(state, user);
  if (!scores.length) return null;
  const top = Math.max(1, ...scores);
  const at = scores.map((s, i) => [scores.length > 1 ? 4 + (i / (scores.length - 1)) * 92 : 96, 26 - (s / top) * 22] as const);
  const color = state.users[user]!.color;
  return (
    <svg data-req="FR-47 Curve on the card" aria-hidden="true" viewBox="0 0 100 30" className="h-7 w-24 shrink-0">
      <polyline points={at.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <circle cx={at.at(-1)![0]} cy={at.at(-1)![1]} r="3.5" fill={color} />
    </svg>
  );
}

/** Everything about one person this evening. REQ:FR-47 */
export function PersonDialog({ user, onClose }: { user: number; onClose: () => void }) {
  const { t } = usePrefs();
  const { state } = useControl();
  const list = persons(state.games, state.users);
  const p = list.find((x) => x.user === user);
  const num = (n: number) => n.toLocaleString(t.locale);
  const rank = p && 1 + list.filter((x) => x.points > p.points).length;
  return (
    <Dialog wide title={state.users[user]!.name} onClose={onClose}>
      {p ? (
        <>
          <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([[t.rank, t.rankOf(rank!, list.length)], [t.columns[2]!, num(p.won)], [t.columns[5]!, num(p.mean)], [t.columns[4]!, num(p.best)]] as const).map(([name, value]) => (
              <div key={name} className="rounded-xl border border-border px-3 py-2">
                <dt className="text-sm text-muted">{name}</dt>
                <dd className="m-0 text-lg font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <Curves person={p} />
        </>
      ) : (
        <p className="m-0 text-muted">{t.noGameYet}</p>
      )}
      <p data-req="FR-49 Next goal" className="m-0">
        <b className="text-accent">{t.goalFor(state.users[user]!.name)}</b> {goalText(state, t, user)}
      </p>
      <CoachTimes user={user} />
    </Dialog>
  );
}
