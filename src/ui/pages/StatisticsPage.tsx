import { Button } from '@heroui/react';
import { useState } from 'react';
import { GOALS } from '../../core/coach.ts';
import type { Career } from '../../core/history.ts';
import { isTime, reached, type MachineChampion } from '../../core/machineLists.ts';
import { champions, persons, type Champion } from '../../core/statistics.ts';
import { advise, tipTurn } from '../../core/tips.ts';
import { useControl } from '../control.ts';
import { Choice, Dialog, Help, Panel, Swatch } from '../components/Parts.tsx';
import { Curves } from '../components/PersonDialog.tsx';
import { ShareDialog } from '../components/ShareDialog.tsx';
import { dayName, duration, signed } from '../format.ts';
import { goalText } from '../coach.ts';
import { usePrefs } from '../usePrefs.ts';

const TABLE = 'w-full border-collapse [&_tbody_th]:border-b [&_tbody_th]:border-separator text-right whitespace-nowrap tabular-nums [&_td]:border-b [&_td]:border-separator [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_:is(td,th):first-child]:text-left';

/** REQ:FR-27 */
export function StatisticsPage() {
  const { t } = usePrefs();
  const { state, unlocked, act } = useControl();
  const [sharing, setSharing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const list = persons(state.games, state.users);
  const num = (n: number) => n.toLocaleString(t.locale);
  const show: Record<Champion, (n: number) => string> = { best: num, ball: num, won: num, ballTime: duration, time: duration, gain: (n) => signed(n, t.locale) };
  const top = champions(list).map((c) => ({ title: t.champion[c.title], about: t.championAbout[c.title], names: c.names, value: show[c.title](c.value) }));
  const head = `${t.champions}, ${dayName(state.day, t.locale)}`;
  const goals = (
    <Panel title={t.coach} about={t.coachAbout} req="FR-49 Next goal">
      {list.map((p) => (
        <div key={p.user}>
          <b>{t.goalFor(p.name)}</b> {goalText(state, t, p.user)}
        </div>
      ))}
      <details>
        <summary className="cursor-pointer">{t.allGoals}</summary>
        <ol className="mb-0 flex flex-col gap-2">
          {GOALS.map((g) => (
            <li key={g}>
              <b>{t.goals[g].name}</b>: {t.goals[g].how}
            </li>
          ))}
        </ol>
      </details>
    </Panel>
  );
  const kit = state.kit ?? state.games.some((g) => g.kit);
  const tips = (
    <Panel title={t.tips} about={t.tipsAbout} req="FR-33 Tips">
      {list.map((p) => {
        const tip = advise(state, p.user, 0, kit, tipTurn(state.games, state.ball ?? 0, p.user));
        return (
          <div key={p.user}>
            <b>{p.name}</b>: {tip ? t.advice[tip.key] : t.noTip} {tip && tip.seen > 1 && t.missedGames(tip.missed, tip.seen)}
          </div>
        );
      })}
      <details>
        <summary className="cursor-pointer">{t.allTips}</summary>
        <ul className="mb-0 flex flex-col gap-2">
          {[...t.shots, ...(kit ? t.kitShots : [])].map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </details>
    </Panel>
  );
  const owner = (initials: string) => state.users.findIndex((u) => u.initials?.includes(initials));
  const initials = [...new Set(state.machineHistory.map((c) => c.initials))].sort();
  const machineValue = (c: MachineChampion) => (isTime(c.list) ? t.seconds((c.value / 100).toLocaleString(t.locale, { minimumFractionDigits: 2 })) : num(c.value));
  const winners = state.users.map((u) => ({ ...u, list: reached(state.machineHistory, state.machineChampions, u.initials ?? []) })).filter((u) => u.list.length);
  const achievements = winners.length > 0 && (
    <Panel title={t.reached} about={t.reachedAbout} req="FR-62 Achievements at the machine">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {winners.map((u) => (
          <div key={u.name} className="rounded-xl border border-border px-4 py-3">
            <h3 className="mt-0 mb-2 flex items-center gap-2 text-lg">
              <Swatch color={u.color} /> {u.name}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {u.list.map((c) => (
                <li key={`${c.list} ${c.initials}`} className="flex flex-wrap items-baseline gap-x-3">
                  <span className="grow text-muted">
                    {t.machineList[c.list]}
                    {!c.now && <small> ({t.noLongerNow})</small>}
                  </span>
                  <span className="tabular-nums">{machineValue(c)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Panel>
  );
  const machine = (
    <Panel
      title={t.machineChampions}
      about={t.machineChampionsAbout}
      req="FR-60 Champions of the machine,FR-61 Initials of a person"
      actions={
        initials.length > 0 && (
          <Button variant="outline" isDisabled={!unlocked} onPress={() => setAssigning(true)}>
            {t.assignInitials}
          </Button>
        )
      }
    >
      {assigning && (
        <Dialog title={t.assignInitials} onClose={() => setAssigning(false)}>
          <p className="m-0 text-muted">{t.assignInitialsAbout}</p>
          {initials.map((i) => (
            <div key={i} className="flex items-center gap-3">
              <b className="w-14 shrink-0 text-accent">{i}</b>
              <Choice
                label={i}
                className="min-w-0 flex-1"
                value={String(owner(i))}
                options={[{ id: '-1', name: t.nobody }, ...state.users.map((u, n) => ({ id: String(n), name: u.name }))]}
                onChange={(id) => void act('initials', { initials: i, user: id === '-1' ? null : Number(id) })}
              />
            </div>
          ))}
        </Dialog>
      )}
      {!state.machineChampions.length && <p className="m-0 text-muted">{t.noMachineChampions}</p>}
      <dl className="m-0 grid gap-x-8 sm:grid-cols-2">
        {state.machineChampions.map((c) => (
          <div key={c.list} className="flex flex-wrap items-baseline gap-x-3 border-b border-separator py-2">
            <dt className="grow text-muted">{t.machineList[c.list]}</dt>
            <dd className="m-0 flex flex-wrap items-baseline justify-end gap-x-3 tabular-nums">
              {state.users[owner(c.initials)] && (
                <b className="flex items-center gap-2 break-words">
                  <Swatch color={state.users[owner(c.initials)]!.color} /> {state.users[owner(c.initials)]!.name}
                </b>
              )}
              <b className="text-accent">{c.initials || '–'}</b>
              {machineValue(c)}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
  const history = state.careers.length > 0 && <History />;
  if (!list.length)
    return (
      <>
        <Panel title={head} req="FR-27 Statistics">
          <p className="m-0 text-muted">{t.noStatistics}</p>
        </Panel>
        {machine}
        {achievements}
        {history}
        {goals}
        {tips}
      </>
    );
  return (
    <>
      {sharing && <ShareDialog head={head} rows={top.map((c) => ({ name: c.title, text: `${c.names}, ${c.value}` }))} onClose={() => setSharing(false)} />}
      <Panel
        title={head}
        about={t.explain.champions}
        req="FR-27 Champions of the evening"
        actions={
          <Button variant="outline" onPress={() => setSharing(true)}>
            {t.share}
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {top.map((c) => (
            <div key={c.title} className="rounded-xl border border-border px-4 py-3">
              <div className="flex items-center text-muted">
                {c.title}
                <Help about={c.title}>{c.about}</Help>
              </div>
              <b className="block text-2xl break-words text-accent">{c.names}</b>
              <div className="tabular-nums">{c.value}</div>
            </div>
          ))}
        </div>
      </Panel>
      {machine}
      {achievements}
      <Panel title={t.everyone} about={t.statisticsNote} req="FR-27 Statistics per person">
        <div className="overflow-x-auto" tabIndex={0}>
          <table className={TABLE}>
            <thead>
              <tr>
                {t.columns.map((c, i) => (
                  <th key={c}>
                    {c}
                    {t.columnsAbout[i] && <Help about={c}>{t.columnsAbout[i]}</Help>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.user}>
                  {[p.name, p.games, p.won, p.time ? duration(p.time) : '–', num(p.best), num(p.mean), p.gain === null ? '–' : signed(p.gain, t.locale)].map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={t.curves} about={t.curvesNote} req="FR-38 Curves per person">
        {list.map((p) => (
          <div key={p.user} className="rounded-xl border border-border px-4 py-3">
            <h3 className="mt-0 mb-2 flex items-center gap-2 text-lg">
              <Swatch color={state.users[p.user]!.color} /> {p.name}
            </h3>
            <Curves person={p} />
          </div>
        ))}
      </Panel>
      {history}
      {goals}
      {tips}
    </>
  );
}

/** What everybody did over all evenings. */
function History() {
  const { t } = usePrefs();
  const { state } = useControl();
  const all = state.careers;
  const num = (n: number) => n.toLocaleString(t.locale);
  const beat = (a: Career, b: Career) => a.beat.find(([name]) => name === b.name)?.[1] ?? 0;
  const color = (name: string) => state.users.find((u) => u.name === name)?.color;
  return (
    <>
      <Panel title={t.badges} about={t.badgesAbout} req="FR-63 Badges">
        <div className="grid gap-4 lg:grid-cols-2">
          {all.map((c) => {
            const open = GOALS.filter((g) => !c.badges[g]);
            return (
              <div key={c.name} className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3">
                <h3 className="m-0 flex items-center gap-2 text-lg">
                  <Swatch color={color(c.name)} /> <span className="truncate">{c.name}</span> <small className="ml-auto font-normal whitespace-nowrap text-muted">{t.badgesOf(GOALS.length - open.length, GOALS.length)}</small>
                </h3>
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {GOALS.filter((g) => c.badges[g]).map((g) => (
                    <li key={g} className="rounded-full border border-accent px-3 py-1 text-sm">
                      <span aria-hidden="true" className="text-accent">★</span> {t.goals[g].name} <b className="tabular-nums">×{c.badges[g]!.games}</b>
                    </li>
                  ))}
                </ul>
                {open.length > 0 && (
                  <details className="text-sm text-muted">
                    <summary className="cursor-pointer">{t.badgesOpen}</summary>
                    {open.map((g) => t.goals[g].name).join(', ')}
                  </details>
                )}
              </div>
            );
          })}
        </div>
      </Panel>
      <Panel title={t.allEvenings} about={t.allEveningsAbout} req="FR-65 All evenings">
        <div className="overflow-x-auto" tabIndex={0}>
          <table className={TABLE}>
            <thead>
              <tr>
                {t.allColumns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.map((c) => (
                <tr key={c.name}>
                  {[c.name, num(c.games), num(c.won), num(c.best), num(c.mean), new Date(`${c.day}T12:00`).toLocaleDateString(t.locale, { dateStyle: 'medium' })].map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {all.length > 1 && (
        <Panel title={t.duels} about={t.duelsAbout} req="FR-65 Duels">
          <div className="overflow-x-auto" tabIndex={0}>
            <table className={TABLE}>
              <thead>
                <tr>
                  <th />
                  {all.map((c) => (
                    <th key={c.name}>{c.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {all.map((a) => (
                  <tr key={a.name}>
                    <th scope="row">{a.name}</th>
                    {all.map((b) => {
                      const [won, lost] = [beat(a, b), beat(b, a)];
                      return (
                        <td key={b.name} className={won > lost ? 'font-bold text-accent' : 'text-muted'}>
                          {won + lost ? `${won} : ${lost}` : '–'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
