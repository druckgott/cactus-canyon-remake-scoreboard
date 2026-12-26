// Game state: turns display readings into scores, player assignments, high scores and the rating of the evening.
import { standing, type Knockout } from './knockout.ts';
import type { Reading } from './dmd.ts';

const COLORS = ['#FF3B30', '#34C759', '#007BFF', '#AF52DE', '#FF2D55', '#FF9500', '#FFCC00', '#5AC8FA', '#5856D6', '#8E8E93'];
const MAX_USERS = 1000; // every open page gets all of them
const TAKE_TURNS = ['multiball', 'jackpot', 'gun_won', 'partner', 'deputy', 'sheriff', 'marshall']; // a multiball and its jackpots, a won duel and the rank below it
const KIT_ONLY = ['saloon_lit', 'saloon', 'mug', 'marksman']; // titles only the Lyman Sheats upgrade (CODE = UPDATE KIT) shows
const LATE_AFTER = 20; // seconds before the launch; in the recordings 90 % of the balls were launched within 4
const LAUNCH_HINT = 5; // the machine covers that screen with "LAUNCH BALL" for 3 seconds now and then
const PLACE_POINTS: Record<number, number[]> = { 1: [0], 2: [7, 1], 3: [7, 4, 1], 4: [7, 5, 3, 1] }; // by number of players, as in pinball leagues
export const NEW_GAME_READINGS = 5; // lower scores must show up this often in a row before they count as a new game

export interface User {
  name: string;
  color: string;
  highscore: number;
  kit?: boolean | undefined; // the high score was made with the Lyman Sheats upgrade; absent: not known. REQ:FR-59
  initials?: string[]; // what they enter at the machine. REQ:FR-61
}
export interface BallStats {
  time: number;
  ball: number;
  ball_time: number;
  signs?: string[]; // titles the machine showed, in their order. REQ:FR-39
}
export interface Result extends Partial<BallStats> {
  user: number;
  score: number;
  points: number;
  won: boolean;
}
export interface RatedGame {
  id: number;
  results: Result[]; // best first
  guests?: number[]; // scores of players without a name
  kit?: boolean; // played with the Lyman Sheats upgrade; absent: not known. REQ:FR-59
}
/** A game kept beyond its day. With names, as an import replaces the persons and their numbers. REQ:FR-48 */
export interface KeptGame extends RatedGame {
  day: string;
  results: (Result & { name: string })[];
}
export interface Cheer {
  id: number;
  kind: 'best' | 'win';
  name: string;
  score: number;
}
/** What survives a restart. REQ:FR-13 The names are those of the first version in Python, so its state.json can be taken over. */
export interface SavedGame {
  users: User[];
  slots: Record<number, number | null>;
  scores: Record<number, number>;
  running: boolean;
  day: string;
  today: Record<number, number>;
  games: RatedGame[];
  here: number[];
  stats: Record<number, BallStats>;
  queue?: number[];
  last?: Record<number, number | null>;
  kit?: boolean | undefined;
  knockout?: Knockout | undefined;
}
interface Ball {
  player: number;
  number: number | null;
  start: number | null; // score at the launch; null: not known
  from: number; // the first score seen
  score: number; // the newest
  launch: number | null;
  since?: number | undefined; // waits for the launch, with CODE = EXTENDED
  played: boolean;
  ended: boolean; // its time is counted
}
export type GameEvent = 'newGame' | 'manualGame' | 'gameOver' | 'gameDeleted' | 'gameEdited' | 'highscoresReset';
/** An action that is not possible; the UI translates the code. */
export class Refused extends Error {}

const ids = (o: object) => Object.keys(o).map(Number);
const byNumber = (a: number, b: number) => a - b;

/** The day changes at 6 in the morning, so a long evening stays in one list. */
export function playingDay(date = new Date()): string {
  const d = new Date(date.getTime() - 6 * 3_600_000);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Everyone has 0, or only the first player on the first ball: CODE = EXTENDED may show no zeros. */
const isStart = ({ scores, ball, active }: Reading) =>
  !Object.values(scores).some(Boolean) || (ball === 1 && active === 1 && !ids(scores).some((p) => p !== 1 && scores[p]));

type Row = Partial<BallStats> & { user: number | null; score: number };
/** The rows of a finished game: its results, then its guests. */
export const gameRows = (g: RatedGame): Row[] => [...g.results.map(({ user, score, time, ball, ball_time, signs }) => ({ user, score, ...(time !== undefined && { time, ball, ball_time }), ...(signs && { signs }) }) as Row), ...(g.guests ?? []).map((score) => ({ user: null, score }))];

/** Points by place for all players; equal scores share the better place. REQ:FR-23 */
export function rate(rows: Row[]) {
  const places = rows.map((r) => r.score).sort((a, b) => b - a);
  const results = [...rows]
    .sort((a, b) => b.score - a.score)
    .flatMap(({ user, score, ...stats }): Result[] =>
      user === null ? [] : [{ user, score, points: PLACE_POINTS[places.length]![places.indexOf(score)]!, won: places.length > 1 && score === places[0], ...stats }],
    );
  return { results, guests: rows.filter((r) => r.user === null).map((r) => r.score) };
}

export class Game {
  users: User[];
  slots: Record<number, number | null>;
  scores: Record<number, number>;
  running: boolean;
  missed = false; // a game is on the display whose start was not seen, so it counts for nobody
  queue: number[]; // users waiting for the next games
  games: RatedGame[];
  cheer: Cheer | null = null; // last time someone became the best of the day or won a game
  active: number | null = null;
  ball: number | null = null;
  day: string;
  private today: Record<number, number>; // user -> best score of that day
  private here: Set<number>; // active users: only they are offered on the scoreboard. REQ:FR-57
  kit: boolean | undefined; // the running game has the Lyman Sheats upgrade; undefined: not known yet. REQ:FR-59
  guessKit = true; // no scores before the balls mean no upgrade; not with a phone camera, which cannot read them. REQ:FR-59,FR-68
  private knockout: Knockout | undefined; // REQ:FR-64
  private turns = -Infinity; // since the start of this game, if its start was seen
  private stats: Record<number, BallStats>; // player -> play time and best balls in this game
  private current: Ball | null = null; // the ball being played
  private awaited: { first: number; last: number; more: boolean } | null = null; // launch of a ball whose player is not known yet, with CODE = EXTENDED; more: not the first one without a score in between
  private last: Record<number, number | null>; // player -> who played there last
  private rated = ''; // scores of the last rated game
  private ended: number | null = null; // id of the game on the display; until the next one its players can be corrected
  private cheered: number | null = null; // user already cheered for in this game
  private toBeat: number; // best of the day before this game
  private previous: Reading | null = null; // waiting to be confirmed by the next one
  private lower = 0;
  private doubt: string | undefined; // the scores that stood there when the machine came on; empty: none read yet
  private turn: { player: number; score: number; first: number; last: number } | null = null; // waiting for the launch
  private waitForPlay = false;
  private before: Record<number, [highscore: number, today: number, kit?: boolean]> = {}; // user -> values before this game raised them

  private readonly log: (event: GameEvent, detail?: string) => void;
  private readonly now: () => number; // seconds
  private readonly playing: () => string;
  private readonly keep: (games: KeptGame[]) => void;
  constructor(saved: Partial<SavedGame> = {}, log: (event: GameEvent, detail?: string) => void = () => {}, now = () => performance.now() / 1000, playing = playingDay as () => string, keep: (games: KeptGame[]) => void = () => {}) {
    this.keep = keep;
    this.log = log;
    this.now = now;
    this.playing = playing;
    const s = structuredClone(saved);
    this.users = s.users ?? COLORS.map((color, i) => ({ name: `Player ${i + 1}`, color, highscore: 0 }));
    this.slots = s.slots ?? { 1: null, 2: null, 3: null, 4: null };
    this.scores = s.scores ?? {};
    this.running = s.running ?? false;
    this.day = s.day ?? '';
    this.today = s.today ?? {};
    this.games = s.games ?? [];
    this.queue = s.queue ?? [];
    this.last = s.last ?? {};
    this.here = new Set(s.here?.length ? s.here : this.users.keys());
    this.kit = s.kit;
    this.knockout = s.knockout;
    this.stats = s.stats ?? {};
    this.toBeat = this.best();
  }

  saved(): SavedGame {
    const { users, slots, scores, running, day, today, games, stats, queue, last, kit, knockout } = this;
    return structuredClone({ users, slots, scores, running, day, today, games, queue, last, here: [...this.here].sort(byNumber), stats, kit, knockout });
  }

  /** The machine was just switched on and shows the last game again: nothing counts until a score moves or a game starts at 0. REQ:FR-81 */
  switchedOn() {
    this.doubt = '';
    this.previous = null;
  }

  /** Take a reading that the next one confirms. Returns true when something visible changed. REQ:FR-5,FR-6 */
  update(reading: Reading): boolean {
    const previous = this.previous;
    this.previous = reading;
    this.timeLaunch(reading);
    const players = ids(reading.scores);
    if (!previous || String(ids(previous.scores)) !== String(players)) return false;
    if (players.some((p) => reading.scores[p]! < previous.scores[p]!)) return false;
    if (reading.screen === 'final' && this.waitForPlay) return false; // still the old game's result
    if (this.doubt !== undefined) {
      const shown = JSON.stringify(reading.scores);
      if (reading.screen !== 'final') this.doubt ||= shown;
      if (reading.screen === 'final' || (this.doubt === shown && players.some((p) => reading.scores[p]))) return false;
      this.doubt = undefined;
    }
    const visible = () => JSON.stringify([this.scores, this.active, this.ball, this.running]);
    const old = visible();
    if (ids(this.scores).some((p) => (reading.scores[p] ?? -1) < this.scores[p]!)) {
      if (++this.lower < NEW_GAME_READINGS) return false;
      if (reading.screen === 'final') {
        // an old result, or a game nobody saw
        this.startGame();
        this.running = false;
        this.ended = null;
      } else this.begin();
    }
    this.lower = 0;
    if (reading.screen !== 'final') {
      this.waitForPlay = false;
      if (!this.running && isStart(reading)) this.begin();
      else if (!this.running && JSON.stringify(reading.scores) !== JSON.stringify(this.scores)) this.missed = true;
    }
    if (this.running) {
      this.seat(players.filter((p) => !(p in this.scores)));
      this.tellKit(reading);
    }
    const before = this.scores;
    this.scores = { ...reading.scores };
    this.active = reading.active;
    this.ball = reading.ball ?? this.ball;
    if (this.running) {
      this.timeBall(reading, before);
      this.raiseHighscores();
    }
    this.awaited = null;
    if (reading.screen === 'final') {
      if (this.running) {
        this.log('gameOver', players.map((p) => `P${p} ${this.scores[p]}`).join(', '));
        this.rateGame();
      }
      this.running = this.missed = false;
      this.ball = null;
    }
    return old !== visible();
  }

  /** Only the upgrade shows the scores before a ball. Later balls may miss that screen, but the first one had it in every game measured. REQ:FR-59 */
  private tellKit({ screen, active, ball }: Reading) {
    if (screen === 'skill') this.kit = true;
    else if (this.guessKit && screen === 'play' && this.kit === undefined && (active !== this.active || (ball ?? this.ball) !== this.ball) && ++this.turns > 1) this.kit = false;
  }

  /** A game starts. The players are seated anew. REQ:FR-6,FR-28 */
  private begin() {
    for (const p of ids(this.slots)) if (this.slots[p] !== null || p in this.scores) this.last[p] = this.slots[p]!;
    this.startGame();
    this.turns = 0;
    this.running = true;
    this.missed = false;
    this.ended = null;
    for (const p of ids(this.slots)) this.slots[p] = null;
    this.log('newGame');
  }

  /** Players that just joined get the next ones from the queue, and when it is empty who played there last, then who else played last. REQ:FR-28 */
  private seat(players: number[]) {
    for (const player of players) {
      // null: a guest played there, the next one may be a guest too
      const waiting = this.last[player] === null ? this.queue : [...this.queue, this.last[player], ...this.games.toReversed().flatMap((g) => g.results.map((r) => r.user))];
      const uid = waiting.find((u) => u != null && this.here.has(u) && !Object.values(this.slots).includes(u));
      if (this.slots[player] === null && uid != null) this.assign(player, uid);
    }
  }

  /** With CODE = EXTENDED the machine shows the awards of the skill shot before a launch, but not who plays. REQ:FR-27 */
  wait() {
    const now = this.now();
    const ball = this.current;
    if (ball && ball.score === ball.from && (ball.since === undefined || now - ball.launch! < LAUNCH_HINT)) return this.waits(ball);
    if (ball) this.endBall(ball, now);
    const { awaited } = this;
    if (awaited && now - awaited.last < LAUNCH_HINT) awaited.last = now;
    else this.awaited = { first: now, last: now, more: !!awaited };
  }

  private waits(ball: Ball) {
    const now = this.now();
    ball.launch = now;
    ball.since ??= now;
    this.turn = { player: ball.player, score: ball.score, first: ball.since, last: now };
  }

  private endBall(ball: Ball, now: number) {
    if (ball.launch === null || ball.ended) return;
    const stats = this.statsOf(ball.player);
    stats.time += now - ball.launch;
    stats.ball_time = Math.max(stats.ball_time, now - ball.launch);
    ball.ended = true;
  }

  /** A ball lasts from its launch (the skill shot screen disappears) until another ball or the result shows. */
  private timeBall(reading: Reading, before: Record<number, number>) {
    const now = this.now();
    const { awaited } = this;
    const { active, screen } = reading;
    let ball = this.current;
    const last = ball?.player;
    // After awaited launches a score is only sure to hold no points of a newer ball when a single one went by and it was someone else's.
    const other = !!awaited && !awaited.more && active !== null && active !== last;
    if (ball) {
      const stats = this.statsOf(ball.player);
      if (ball.launch !== null && ball.start !== null && (!awaited || other)) stats.ball = Math.max(stats.ball, this.scores[ball.player]! - ball.start);
      const next = reading.ball !== null && ball.number !== null && reading.ball !== ball.number;
      if (active !== last || next || awaited || (screen === 'skill' && ball.played)) {
        this.endBall(ball, now);
        ball = null;
      }
    }
    if (active) {
      const score = this.scores[active]!;
      if (!ball) {
        let start: number | null = score;
        if (awaited && last === undefined) start = isStart(reading) ? 0 : null;
        else if (awaited) start = other ? (before[active] ?? null) : null;
        ball = { player: active, number: null, start, from: start ?? score, score, launch: awaited?.last ?? null, since: awaited?.first, played: false, ended: false };
      }
      ball.number ??= reading.ball;
      ball.score = score;
      if (screen === 'skill') ball.launch = now;
      else ball.played = true;
      if (ball.since !== undefined) {
        this.kit ??= false;
        if (score === ball.start) this.waits(ball); // the score shows between the awards, too
      }
    }
    this.current = ball;
  }

  private statsOf = (player: number) => (this.stats[player] ??= { time: 0, ball: 0, ball_time: 0, signs: [] });

  /** The machine shows what the active player just lit, started or won. REQ:FR-39,FR-54 */
  note(sign: string) {
    if (!this.running || !this.active) return;
    if (KIT_ONLY.includes(sign)) this.kit = true;
    const signs = (this.statsOf(this.active).signs ??= []);
    if (!signs.slice(TAKE_TURNS.includes(sign) ? -2 : -1).includes(sign)) signs.push(sign);
  }

  private timeLaunch({ screen, active, scores }: Reading) {
    if (screen !== 'skill' || !active) {
      this.turn = null;
      return;
    }
    const now = this.now();
    const score = scores[active]!;
    const t = this.turn;
    const same = t && t.player === active && t.score === score && now - t.last < LAUNCH_HINT;
    this.turn = { player: active, score, first: same ? t.first : now, last: now };
  }

  /** The player who keeps everyone waiting, or null. */
  late(): number | null {
    const now = this.now();
    const t = this.turn;
    return t && now - t.last < LAUNCH_HINT && t.last - t.first >= LATE_AFTER ? t.player : null;
  }

  private best = () => Math.max(0, ...Object.values(this.today));

  private startGame() {
    this.scores = {};
    this.active = this.ball = this.current = this.cheered = null;
    this.lower = 0;
    this.before = {};
    this.stats = {};
    this.kit = undefined;
    this.turns = -Infinity;
    this.toBeat = this.best();
  }

  /** REQ:FR-9,FR-18,FR-20 */
  private raiseHighscores(cheer = true) {
    this.startDay();
    for (const player of ids(this.scores)) {
      const score = this.scores[player]!;
      const uid = this.slots[player] ?? null;
      if (uid === null || !score) continue;
      const user = this.users[uid]!;
      if (this.toBeat && score > this.best() && uid !== this.cheered) {
        this.cheered = uid;
        if (cheer) this.cheer = { id: this.id(), kind: 'best', name: user.name, score };
      }
      const [highscore] = (this.before[uid] ??= [user.highscore, this.today[uid] ?? 0, user.kit]);
      user.highscore = Math.max(score, user.highscore);
      if (score > highscore && score === user.highscore) user.kit = this.kit;
      this.today[uid] = Math.max(score, this.today[uid] ?? 0);
    }
  }

  private lastId = 0;
  /** The time, but never the same twice. */
  private id = () => (this.lastId = Math.max(this.lastId + 1, Date.now()));

  /** Hands over the games of the day, before they are replaced. */
  keepGames() {
    if (this.games.length) this.keep(this.games.map((g) => ({ day: this.day, ...g, results: g.results.map((r) => ({ ...r, name: this.users[r.user]!.name })) })));
  }

  private startDay() {
    if (this.day === this.playing()) return;
    this.keepGames(); // first: if it fails, nothing is lost and the next score tries again
    this.day = this.playing();
    this.today = {};
    this.before = {};
    this.toBeat = 0;
    this.games = [];
    this.knockout = undefined;
  }

  private rateGame() {
    const key = JSON.stringify(this.scores);
    if (key === this.rated) return; // the machine may show an old result again
    this.rated = key;
    this.ended = this.id();
    const best = this.addResult()?.[0];
    if (best?.won) this.cheer = { id: this.id(), kind: 'win', name: this.users[best.user]!.name, score: best.score };
  }

  /** The game that just ended, or again after one of its players was corrected. */
  private addResult(): Result[] | undefined {
    this.games = this.games.filter((g) => g.id !== this.ended);
    if (!Object.values(this.scores).some(Boolean)) return undefined;
    this.startDay();
    const rows = ids(this.scores).map((p) => ({ user: this.slots[p] ?? null, score: this.scores[p]!, ...this.stats[p] }));
    const game = { id: this.ended!, ...rate(rows), ...(this.kit !== undefined && { kit: this.kit }) }; // also without names, they can be added later
    this.games.push(game);
    return game.results;
  }

  /** Correct persons and scores of a finished game. The rows are its results, then its guests. REQ:FR-29 */
  editGame(id: number, rows: { user: number | null; score: number }[]) {
    const game = this.games.find((g) => g.id === id);
    const old = game ? gameRows(game) : [];
    const users = rows.flatMap((r) => (r.user === null ? [] : [r.user]));
    const valid = game && rows.length === old.length && users.length && new Set(users).size === users.length && users.every((u) => this.users[u]) && rows.every((r) => Number.isSafeInteger(r.score) && r.score >= 0);
    if (!valid) throw new Refused('unknown');
    Object.assign(game, rate(rows.map(({ user, score }, i) => ({ ...old[i], user, score }))));
    for (const { user, score } of rows) if (user !== null && score > this.users[user]!.highscore) Object.assign(this.users[user]!, { highscore: score, kit: game.kit });
    this.recountToday([...old.map((r) => r.user), ...users]);
    if (id === this.ended) this.ended = null; // corrected by hand, so moving a name on the display must not undo it
    this.log('gameEdited');
  }

  /** A game was changed or deleted: the best of the day comes from the games that are left. */
  private recountToday(users: (number | null)[]) {
    for (const uid of new Set(users)) {
      if (uid === null) continue;
      const scores = this.games.flatMap((g) => g.results.filter((r) => r.user === uid).map((r) => r.score));
      if (this.running) for (const p of ids(this.scores)) if (this.slots[p] === uid) scores.push(this.scores[p]!);
      this.today[uid] = Math.max(0, ...scores);
    }
  }

  deleteGame(id: number) {
    const gone = this.games.find((g) => g.id === id);
    this.games = this.games.filter((g) => g !== gone);
    this.recountToday(gone?.results.map((r) => r.user) ?? []);
    if (id === this.ended) this.ended = null;
    this.log('gameDeleted');
  }

  /** REQ:FR-28 */
  setQueue(uid: number, on: boolean) {
    if (!this.users[uid]) throw new Refused('unknown');
    if (on) this.here.add(uid);
    if (on !== this.queue.includes(uid)) this.queue = on ? [...this.queue, uid] : this.queue.filter((u) => u !== uid);
  }

  /** The next game: the first in the queue plays as player 1 and so on. Whoever is queued already swaps places, anyone else moves the others back. REQ:FR-46 */
  placeNext(uid: number, place: number) {
    if (!this.users[uid] || place < 0) throw new Refused('unknown');
    this.here.add(uid);
    const queue = [...this.queue];
    const from = queue.indexOf(uid);
    if (from < 0) queue.splice(place, 0, uid);
    else {
      const to = Math.min(place, queue.length - 1);
      [queue[from], queue[to]] = [queue[to]!, uid];
    }
    this.queue = queue;
  }

  /** Queue everyone who is active: who played least today comes first; among equals, who has waited longest. REQ:FR-24 */
  nextRound() {
    if (!this.here.size) throw new Refused('nobodyHere');
    const games = this.day === this.playing() ? this.games.map((g) => g.results.map((r) => r.user as number | null)) : [];
    if (this.running) games.push(ids(this.scores).map((p) => this.slots[p]!)); // who plays right now
    const played = (u: number) => games.flatMap((g, n) => (g.includes(u) ? [n] : []));
    const knockout = this.standing();
    const over = new Set(knockout?.winner === null ? knockout.list.flatMap((p) => (p.out ? p.user : [])) : []);
    this.queue = [...this.here].filter((u) => !over.has(u)).sort((a, b) => played(a).length - played(b).length || (played(a).at(-1) ?? 0) - (played(b).at(-1) ?? 0) || a - b);
  }

  /** Everyone active takes part, from the next finished game on; 0 strikes end it. REQ:FR-64 */
  startKnockout(strikes: number) {
    if (strikes < 0 || strikes > 5) throw new Refused('unknown');
    this.startDay(); // first: a new day would end it
    this.knockout = strikes ? { after: this.id(), strikes } : undefined;
  }
  private standing = () => this.knockout && standing(this.knockout, this.games, [...this.here].sort(byNumber));

  /** The start of this game was not seen, but it is ours: count it from now on. REQ:FR-6 */
  count() {
    if (!this.missed) return;
    const { scores } = this;
    this.begin();
    this.turns = -Infinity;
    this.seat(ids(scores));
    this.scores = scores;
  }

  /** REQ:FR-7 */
  newGame() {
    this.startGame();
    this.running = this.missed = false;
    this.ended = null;
    this.waitForPlay = true;
    this.previous = null;
    this.log('manualGame');
  }

  /** Put a user on a player (null clears it). A user holds one player at most. */
  assign(player: number, uid: number | null) {
    if (!(player in this.slots) || (uid !== null && !this.users[uid])) throw new Refused('unknown');
    if (uid !== null && !Object.values(this.slots).includes(uid)) this.queue = this.queue.filter((u) => u !== uid);
    const counts = this.running || this.ended !== null;
    for (const slot of ids(this.slots)) {
      const holder = this.slots[slot]!;
      if (holder === null || (slot === player) === (holder === uid)) continue;
      this.slots[slot] = null;
      const before = this.before[holder];
      if (counts && before) {
        // points of this game were not theirs
        this.users[holder]!.highscore = before[0];
        this.users[holder]!.kit = before[2];
        this.today[holder] = before[1];
        delete this.before[holder];
      }
    }
    this.slots[player] = uid;
    if (uid !== null) this.here.add(uid);
    if (counts) this.raiseHighscores(false); // nobody scored, the name was only corrected
    if (this.ended !== null) this.addResult(); // the game just ended without this name
  }

  editUser(uid: number, { name, highscore, here }: { name?: string; highscore?: number; here?: boolean }) {
    const user = this.users[uid];
    if (!user || (highscore !== undefined && !Number.isSafeInteger(highscore))) throw new Refused('unknown');
    if (name !== undefined) user.name = this.freeName(name.trim().slice(0, 30) || `Player ${uid + 1}`, uid);
    if (here) this.here.add(uid);
    else if (here === false) {
      this.here.delete(uid);
      this.queue = this.queue.filter((u) => u !== uid);
    }
    if (highscore !== undefined) {
      user.highscore = Math.max(0, highscore);
      user.kit = undefined; // typed in
      if (this.before[uid]) this.before[uid][0] = user.highscore;
    }
  }

  /** Earlier evenings know people by name, so every name stands for one person. REQ:FR-57 */
  private freeName(name: string, uid: number) {
    if (this.users.some((u, i) => i !== uid && u.name.toLowerCase() === name.toLowerCase())) throw new Refused('nameTaken');
    return name;
  }

  /** Initials at the machine stand for one person, who may use several. REQ:FR-61 */
  setInitials(initials: string, uid: number | null) {
    if (uid !== null && !this.users[uid]) throw new Refused('unknown');
    for (const [i, user] of this.users.entries()) {
      const others = user.initials?.filter((x) => x !== initials) ?? [];
      if (i === uid) user.initials = [...others, initials];
      else if (user.initials) user.initials = others;
    }
  }

  /** A new person takes part right away. */
  addUser(name: string) {
    const uid = this.users.length;
    if (!name.trim() || uid >= MAX_USERS) throw new Refused('unknown');
    this.freeName(name.trim().slice(0, 30), uid);
    this.users.push({ name: '', color: COLORS[uid] ?? `hsl(${Math.round((uid * 137.5) % 360)} 70% 55%)`, highscore: 0 }); // the golden angle keeps neighbours apart
    this.editUser(uid, { name, here: true });
  }

  resetHighscores() {
    for (const user of this.users) Object.assign(user, { highscore: 0, kit: undefined });
    this.today = {};
    this.before = {};
    this.toBeat = 0;
    this.log('highscoresReset');
  }

  view() {
    const { running, missed, queue, active, ball, users, day, cheer, games, today, kit } = this;
    const players = ids(this.slots).map((player) => ({ player, user: this.slots[player]!, score: this.scores[player] ?? null }));
    const signs = Object.fromEntries(Object.entries(this.stats).map(([p, s]) => [p, s.signs ?? []])) as Record<number, string[]>;
    const scored = Object.fromEntries(Object.entries(today).filter(([, score]) => score)) as Record<number, number>;
    return { running, missed, queue, active, ball, late: this.late(), signs, players, users, day, cheer, today: scored, games, here: [...this.here].sort(byNumber), kit, knockout: this.standing() };
  }
}
export type GameView = ReturnType<Game['view']>;
