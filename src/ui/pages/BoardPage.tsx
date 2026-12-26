import { Alert, Button, Input, Switch } from '@heroui/react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { coached } from '../../core/coach.ts';
import { ballsOf, type Turn } from '../../core/balls.ts';
import { gameRows, playingDay, type RatedGame } from '../../core/game.ts';
import { newBadges } from '../../core/history.ts';
import { persons } from '../../core/statistics.ts';
import { byGames, gamesOf } from '../../core/turns.ts';
import { useControl } from '../control.ts';
import { Choice, Dialog, Kit, Panel, Swatch } from '../components/Parts.tsx';
import { goalText } from '../coach.ts';
import { PersonDialog, SmallCurve } from '../components/PersonDialog.tsx';
import { ShareDialog } from '../components/ShareDialog.tsx';
import { dayName, toScore } from '../format.ts';
import { notify } from '../notify.ts';
import type { Row } from '../picture.ts';
import { fanfare, say, setSound, soundOn } from '../sounds.ts';
import { turnOf } from '../turn.ts';
import { usePrefs } from '../usePrefs.ts';

const NOBODY = -1;
type Target = { player: number } | { place: number };

export function BoardPage() {
  const { t, cardCurves } = usePrefs();
  const { state, unlocked, act, ask } = useControl();
  const [picked, setPicked] = useState<number | null>(null);
  const [watching, setWatching] = useState<number | null>(null); // whose own view is open
  const [editing, setEditing] = useState<RatedGame>();
  const num = (n: number) => n.toLocaleString(t.locale);
  const shown = state.players.filter((p) => p.score !== null); // as many players as the machine shows
  const lead = Math.max(0, ...shown.map((p) => p.score!)); // REQ:FR-26
  // The goal comes and goes between two balls. Its place stays free, or everything below jumps away from the finger.
  const keepPlace = state.running && shown.some(({ user }) => user !== null && { ...state.coach, ...state.coach.people[user] }.often !== 'off');
  const em = num(lead).replace(/\d/g, '').length * 0.32 + String(lead).length * 0.67; // width of the font's bold digits and separators
  const assign = (player: number, user: number) => {
    setPicked(null);
    void act('assign', { player, user: user === NOBODY ? null : user });
  };
  const played = gamesOf(state, playingDay());
  const note = (u: number) => {
    const playing = shown.find((p) => p.user === u)?.player;
    return `${playing ? `P${playing} · ` : ''}${t.gameCount(played[u]!.length)}`;
  };
  /** REQ:FR-8,FR-46 */
  const drop = (user: number, on: Target) => {
    if ('player' in on) return assign(on.player, user);
    setPicked(null);
    const there = state.queue[on.place];
    if (user !== NOBODY) void act('queue', { user, place: on.place });
    else if (there !== undefined) void act('queue', { user: there, on: false });
  };
  const day = dayName(state.day, t.locale);
  const evening = persons(state.games, state.users).sort((a, b) => b.points - a.points);
  const today = Object.entries(state.today).map(([u, score]) => ({ ...state.users[Number(u)]!, score })).sort((a, b) => b.score - a.score);
  const turn = turnOf(state);
  const tips = coached(state, turn).map((user) => ({ user, who: t.goalFor(state.users[user]!.name), text: goalText(state, t, user) }));
  const best = state.users.filter((u, i) => u.highscore && state.here.includes(i)).sort((a, b) => b.highscore - a.highscore);

  return (
    <>
      {state.missed && (
        <Alert status="warning" data-req="FR-6 Recognise a new game">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.missed}</Alert.Title>
          </Alert.Content>
          {unlocked && (
            <Button size="sm" onPress={() => void act('count')}>
              {t.count}
            </Button>
          )}
        </Alert>
      )}
      <section data-req="FR-15 Live scoreboard" className={`grid gap-2 md:gap-4 ${shown.length > 1 ? 'grid-cols-2' : ''}`} style={{ '--em': em } as CSSProperties}>
        {!shown.length && (
          <div className="waiting">
            <b>{state.signal ? t.waiting : t.noSignal}</b>
            {state.signal ? t.waitingText : t.noSignalText}
          </div>
        )}
        {shown.map(({ player, user, score }) => {
          const person = user === null ? undefined : state.users[user];
          const badges = person ? newBadges(state.careers.find((c) => c.name === person.name), state.signs[player] ?? [], state.running ? undefined : state.games.at(-1)?.id) : [];
          const open = picked !== null ? () => assign(player, picked) : person && (() => setWatching(user));
          return (
            <div
              key={player}
              className="player"
              data-player={player}
              data-active={state.active === player}
              data-late={state.late === player}
              data-target={picked !== null}
              {...(open && { role: 'button', tabIndex: 0, onClick: open, onKeyDown: (e) => e.key === 'Enter' && open(), 'aria-label': picked === null ? t.showPerson(person!.name) : t.putOnPlayer(state.users[picked]?.name ?? t.nobody, player) })}
            >
              <div className="flex flex-wrap items-center gap-x-2.5 text-lg md:text-xl">
                <Swatch color={person?.color} />
                <b className="truncate">{person?.name ?? t.player(player)}</b>
                {!person && !state.missed && <span className="rounded-md bg-(--hot) px-2 text-base font-bold whitespace-nowrap text-black">{t.whoPlays}</span>}
                {person && cardCurves && <SmallCurve user={user!} />}
                {person && (
                  <small className="ml-auto text-xs whitespace-nowrap text-(--score-dim) @xs:text-base">
                    {t.highscore} {num(person.highscore)}
                  </small>
                )}
              </div>
              <div className="score">{num(score!)}</div>
              <div className="flex min-h-6 flex-wrap justify-between gap-x-4">
                {turn && <Balls turn={turn} player={player} />}
                <div className="ml-auto text-right text-xs text-(--score-dim) tabular-nums @sm:text-base">{score! < lead && t.toLead(num(lead - score!))}</div>
              </div>
              {badges.length > 0 && (
                <div data-req="FR-63 Badges" className="text-sm text-(--hot) @sm:text-base">
                  ★ {t.newBadge} <b>{badges.map((g) => t.goals[g].name).join(', ')}</b>
                </div>
              )}
            </div>
          );
        })}
      </section>
      {shown.length > 0 && (
        <div className="-mt-3 flex items-center justify-end">
          <span className="rounded-md bg-surface px-2">
            {t.playedWith} <Kit kit={state.kit ?? false} />
          </span>
        </div>
      )}

      {(keepPlace || tips.length > 0) && (
        <div className={`flex flex-col gap-5 ${keepPlace ? 'min-h-20' : ''}`}>
          {tips.map(({ user, who, text }) => (
            <p key={user} data-req="FR-49 Next goal" className="m-0 rounded-md border-l-4 border-accent bg-surface px-4 py-3 text-xl">
              <b className="text-accent">{who}</b> {text}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-5 @4xl:auto-cols-fr @4xl:grid-flow-col">
        <Panel
          title={t.queue}
          about={unlocked ? t.queueHint : undefined}
          req="FR-28 Queue,FR-46 Next game"
          actions={
            unlocked && (
              <>
                <Button variant="outline" className="min-h-11" isDisabled={!state.here.length} onPress={() => void act('next-round')}>
                  {t.queueAll}
                </Button>
                <Button variant="outline" className="min-h-11" onPress={() => void ask({ title: t.clear, text: t.clearAsk, yes: t.clearYes }).then((yes) => yes && act('new-game'))}>
                  {t.clear}
                </Button>
              </>
            )
          }
        >
          <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0">
            {Array.from({ length: Math.max(4, state.queue.length) }, (_, place) => {
              const u = state.queue[place];
              const person = u === undefined ? undefined : state.users[u]!;
              return (
                <li key={place} data-place={place} data-target={picked !== null} className={`place ${place < 4 ? '' : 'place-waiting'}`}>
                  <small className="w-full px-3 text-muted">{place < 4 ? t.player(place + 1) : t.waitingPlace(place - 3)}</small>
                  {unlocked && picked !== null && picked !== u ? (
                    <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 text-left text-lg" aria-label={t.putHere(state.users[picked]?.name ?? t.nobody, place + 1)} onClick={() => drop(picked, { place })}>
                      {person ? <><Swatch color={person.color} /> <b className="truncate">{person.name}</b></> : <span className="text-muted">{t.placeHere}</span>}
                    </button>
                  ) : person && unlocked ? (
                    <>
                      <Chip bare name={person.name} color={person.color} picked={picked === u} onPick={(on) => setPicked(on ? u! : null)} onDrop={(on) => drop(u!, on)} />
                      <Button variant="ghost" isIconOnly className="size-11 shrink-0" aria-label={t.dequeue(person.name)} onPress={() => void act('queue', { user: u, on: false })}>
                        ✕
                      </Button>
                    </>
                  ) : (
                    <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 text-lg">{person ? <><Swatch color={person.color} /> <b className="truncate">{person.name}</b></> : <span className="text-muted">{t.free}</span>}</span>
                  )}
                </li>
              );
            })}
          </ol>
          {!state.queue.length && <p className="m-0 text-muted">{t.queueEmpty}</p>}
        </Panel>
        {unlocked && (
          <Panel title={t.people} about={t.assignHint} req="FR-8 Assign people,FR-36 Fewest games first">
            <div className="flex flex-wrap gap-2">
              {[...byGames(state, played).filter((u) => state.here.includes(u)), NOBODY].map((u) => (
                <Chip
                  key={u}
                  name={state.users[u]?.name ?? t.nobody}
                  color={state.users[u]?.color}
                  note={u === NOBODY ? undefined : note(u)}
                  picked={picked === u}
                  onPick={(on) => setPicked(on ? u : null)}
                  onDrop={(on) => drop(u, on)}
                />
              ))}
            </div>
          </Panel>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Ranking title={t.evening} about={t.explain.evening} req="FR-23 Evening rating" head={`${t.evening}, ${day}`} rows={evening.map((p) => ({ name: p.name, color: state.users[p.user]!.color, text: t.eveningRow(p.points, p.games) }))} />
        <Ranking title={t.dayList} about={t.explain.dayList} req="FR-18 Best of the day" head={`Cactus Canyon, ${day}`} rows={today.map((r) => ({ name: r.name, color: r.color, text: num(r.score) }))} />
        <Ranking title={t.highscores} about={t.explain.highscores} req="FR-19 Share a list" head={`Cactus Canyon, ${t.highscores}`} rows={best.map((u) => ({ name: u.name, color: u.color, text: num(u.highscore), kit: u.kit }))} />
      </div>

      <KnockoutPanel />

      {state.games.length > 0 && (
        <Panel title={t.lastGames} about={t.explain.lastGames} req="FR-29 Change a finished game">
          <div className="flex flex-col divide-y divide-separator">
          {state.games.slice(-5).reverse().map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 tabular-nums">
              <span className="w-12 text-muted">{new Date(g.id).toLocaleTimeString(t.locale, { hour: '2-digit', minute: '2-digit' })}</span>
              <span className="w-20">
                <Kit kit={g.kit} />
              </span>
              <span className="grid min-w-64 flex-1 gap-x-4 gap-y-1 @2xl:grid-cols-2 @5xl:grid-cols-4">
                {g.results.map((r) => (
                  <span key={r.user} className="flex flex-col">
                    <b className="truncate">{state.users[r.user]!.name}</b>
                    <span>
                      {num(r.score)} <span className="text-muted">(+{r.points})</span>
                    </span>
                  </span>
                ))}
                {g.guests?.map((s, i) => (
                  <span key={i} className="flex flex-col text-muted">
                    {t.guest} <span>{num(s)}</span>
                  </span>
                ))}
              </span>
              {unlocked && (
                <span className="ml-auto flex gap-1">
                  <Button variant="ghost" size="sm" onPress={() => setEditing(g)}>
                    {t.editGame}
                  </Button>
                  <Button variant="danger-soft" size="sm" onPress={() => void ask({ title: t.deleteGame, text: t.deleteGameAsk, yes: t.delete }).then((yes) => yes && act('delete-game', { id: g.id }))}>
                    {t.delete}
                  </Button>
                </span>
              )}
            </div>
          ))}
          </div>
        </Panel>
      )}
      <Panel title={t.soundTitle}>
        <SoundSwitch />
        <p className="m-0 text-sm text-muted">{t.soundMore}</p>
      </Panel>
      {watching !== null && <PersonDialog user={watching} onClose={() => setWatching(null)} />}
      {editing && <EditGame game={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

/** REQ:FR-64 */
function KnockoutPanel() {
  const { t } = usePrefs();
  const { state, unlocked, act, ask } = useControl();
  const [strikes, setStrikes] = useState('3');
  const k = state.knockout;
  if (!k && !unlocked) return null;
  return (
    <Panel
      title={t.knockout}
      about={t.knockoutAbout}
      req="FR-64 Knockout"
      actions={
        unlocked &&
        (k ? (
          <Button variant="outline" onPress={() => void ask({ title: t.knockoutEnd, text: t.knockoutEndAsk, yes: t.knockoutEnd }).then((yes) => yes && act('knockout', { strikes: 0 }))}>
            {t.knockoutEnd}
          </Button>
        ) : (
          <>
            <Choice label={t.knockout} className="w-56" value={strikes} options={[1, 2, 3, 4, 5].map((n) => ({ id: String(n), name: t.strikesToOut(n) }))} onChange={setStrikes} />
            <Button variant="outline" isDisabled={state.here.length < 2} onPress={() => void act('knockout', { strikes: Number(strikes) })}>
              {t.knockoutStart}
            </Button>
          </>
        ))
      }
    >
      {k && k.winner !== null && (
        <p role="status" className="western m-0 text-2xl text-accent">
          🏆 {t.knockoutWon(state.users[k.winner]!.name)}
        </p>
      )}
      {k && (
        <ol className="m-0 grid list-none gap-x-8 gap-y-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {k.list.map((p) => (
            <li key={p.user} className={`flex items-center gap-2 text-lg ${p.out ? 'text-muted line-through' : ''}`}>
              <Swatch color={state.users[p.user]!.color} /> <span className="truncate">{state.users[p.user]!.name}</span>
              <span role="img" aria-label={`${t.strikesOf(p.strikes, k.strikes)}${p.out ? `, ${t.out}` : ''}`} className="ml-auto tracking-[0.2em] whitespace-nowrap">
                <span className="text-danger">{'✕'.repeat(Math.min(p.strikes, k.strikes))}</span>
                {'○'.repeat(Math.max(0, k.strikes - p.strikes))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Played, on now and still to come. */
function Balls({ turn, player }: { turn: Turn; player: number }) {
  const { t } = usePrefs();
  const { played, now, left, total } = ballsOf(turn, player);
  return (
    <div data-req="FR-35 Balls per person">
      <span aria-hidden="true" className="tracking-[0.15em] text-(--hot)">
        {'●'.repeat(played)}
        {now && (turn.extra ? '★' : '◉')}
        {'○'.repeat(left)}
      </span>{' '}
      {now ? t.ballsNow(turn.ball, total, turn.extra > 0) : t.ballsLeft(left)}
    </div>
  );
}

/** A person to drag onto a player or a place in the next game with mouse or finger, or to tap first and then the target. */
function Chip(props: { name: string; color?: string; note?: string; bare?: boolean; picked: boolean; onPick: (on: boolean) => void; onDrop: (on: Target) => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const end = () => {
    start.current = null;
    setAt(null);
  };
  const move = (e: PointerEvent) => {
    if (!start.current || (!at && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) < 8)) return;
    if (!at) {
      dragged.current = true;
      props.onPick(true);
    }
    setAt({ x: e.clientX, y: e.clientY });
  };
  return (
    <button
      type="button"
      aria-pressed={props.picked}
      className={`flex min-h-11 min-w-0 touch-none items-center gap-2 rounded-md border-2 px-3 select-none ${props.bare ? 'flex-1 text-lg font-bold' : 'bg-surface'} ${props.picked ? 'border-accent' : props.bare ? 'border-transparent' : 'border-border'}`}
      onPointerDown={(e) => {
        if (e.button) return;
        start.current = { x: e.clientX, y: e.clientY };
        dragged.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        if (start.current && dragged.current) {
          // not “at”: a quick drag ends before it is drawn
          const { player, place } = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-player],[data-place]')?.dataset ?? {};
          if (player) props.onDrop({ player: Number(player) });
          else if (place) props.onDrop({ place: Number(place) });
          else props.onPick(false);
        }
        end();
      }}
      onPointerCancel={() => {
        end();
        props.onPick(false);
      }}
      onClick={() => {
        if (!dragged.current) props.onPick(!props.picked);
        dragged.current = false;
      }}
    >
      <Swatch color={props.color} /> <span className="truncate">{props.name}</span> {props.note && <small className="whitespace-nowrap text-muted">{props.note}</small>}
      {at && (
        <span className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[120%] rounded-md bg-accent px-3 py-2 text-accent-foreground" style={{ left: at.x, top: at.y }}>
          {props.name}
        </span>
      )}
    </button>
  );
}

function Ranking({ title, about, req, head, rows }: { title: string; about: string; req: string; head: string; rows: (Row & { kit?: boolean | undefined })[] }) {
  const { t } = usePrefs();
  const [sharing, setSharing] = useState(false);
  return (
    <Panel
      title={title}
      about={about}
      req={req}
      actions={
        rows.length > 0 && (
          <Button variant="outline" size="sm" onPress={() => setSharing(true)}>
            {t.share}
          </Button>
        )
      }
    >
      {sharing && <ShareDialog head={head} rows={rows.map(({ kit, ...r }) => ({ ...r, ...(kit !== undefined && { note: t.kit(kit) }) }))} onClose={() => setSharing(false)} />}
      {!rows.length && <p className="m-0 text-muted">{t.empty}</p>}
      <ol className="m-0 flex list-none flex-col divide-y divide-separator p-0">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2 py-2 tabular-nums">
            <span className="w-6 text-muted">{i + 1}.</span> <b className="truncate">{r.name}</b> <Kit kit={r.kit} /> <span className="ml-auto whitespace-nowrap">{r.text}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** REQ:FR-29 */
function EditGame({ game, onClose }: { game: RatedGame; onClose: () => void }) {
  const { t } = usePrefs();
  const { state, act } = useControl();
  const [rows, setRows] = useState(() => gameRows(game).map((r) => ({ user: r.user, text: r.score.toLocaleString(t.locale) })));
  const change = (i: number, values: Partial<(typeof rows)[number]>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...values } : r)));
  const save = async () => {
    const result = rows.map((r) => ({ user: r.user, score: toScore(r.text) }));
    const users = result.flatMap((r) => (r.user === null ? [] : [r.user]));
    if (!users.length || new Set(users).size < users.length || result.some((r) => r.score === null)) return notify({ status: 'danger', title: t.editInvalid });
    if (await act('edit-game', { id: game.id, rows: result })) onClose();
  };
  return (
    <Dialog
      title={t.editTitle}
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" onPress={onClose}>
            {t.cancel}
          </Button>
          <Button onPress={() => void save()}>{t.saveChange}</Button>
        </>
      }
    >
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap gap-3">
          <Choice
            label={t.person(i + 1)}
            className="w-56"
            value={String(r.user ?? NOBODY)}
            options={[{ id: String(NOBODY), name: t.nobody }, ...state.users.map((u, n) => ({ id: String(n), name: u.name }))]}
            onChange={(id) => change(i, { user: Number(id) === NOBODY ? null : Number(id) })}
          />
          <Input variant="secondary" aria-label={t.score(i + 1)} inputMode="numeric" value={r.text} onChange={(e) => change(i, { text: e.target.value })} className="w-44 text-right tabular-nums" />
        </div>
      ))}
      <p className="m-0 text-sm text-muted">{t.editText}</p>
    </Dialog>
  );
}

function SoundSwitch() {
  const { t, lang } = usePrefs();
  const [on, setOn] = useState(soundOn());
  const test = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(test.current), []);
  return (
    <div data-req="FR-20 Fireworks and voice">
      <Switch
        isSelected={on}
        onChange={(v) => {
          setOn(v);
          setSound(v);
          if (v) {
            fanfare();
            test.current = setTimeout(() => say(t.soundTest, lang), 2200);
          }
        }}
      >
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          {t.sound}
        </Switch.Content>
      </Switch>
    </div>
  );
}
