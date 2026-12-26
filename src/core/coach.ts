// The coach names one goal per person that is within their reach. No guessing: it only knows the titles the machine showed. REQ:FR-49
import type { Turn } from './balls.ts';
import type { KeptGame, RatedGame, User } from './game.ts';
import { allGames } from './history.ts';

// From easy to hard by the rules of the machine, until enough games show how often people really make it.
const RULES = {
  lock: { got: ['lock_lit', 'locked', 'multiball'] },
  marksman: { got: ['marksman'] },
  quick: { got: ['quick'] },
  bounty: { got: ['bounty'], lit: ['bounty_lit'] },
  bart: { got: ['bart_won', 'barts'] },
  multiball: { got: ['multiball'], lit: ['lock_lit', 'locked'] },
  jackpot: { got: ['jackpot'] },
  gun: { got: ['gun_won'], lit: ['gun_lit'] },
  saloon: { got: ['saloon'], lit: ['saloon_lit'], kit: true },
  polly: { got: ['polly_saved'] },
  extra: { got: ['extra'], lit: ['extra_lit'] },
  jackpots: { got: ['mother_lit'] },
  showdown: { got: ['showdown'] },
  deputy: { got: ['deputy', 'sheriff', 'marshall'] },
  mother: { got: ['mother'] },
  combos: { got: ['combos'] },
  barts: { got: ['barts'] },
  stampede: { got: ['stampede'] },
  noon: { got: ['noon'] },
} satisfies Record<string, Rule>;
interface Rule {
  got: string[];
  lit?: string[];
  kit?: boolean; // only with the Lyman Sheats upgrade
}
export type Goal = keyof typeof RULES;
export const GOALS = Object.keys(RULES) as Goal[];
const rule = (g: Goal): Rule => RULES[g];
const ENOUGH = 20; // finished games before their numbers replace the order above
const enough = (t: Tally) => Object.values(t).some((c) => c.games >= ENOUGH);

export const OFTEN = ['off', 'game', 'ball'] as const;
export const WHEN = ['before', 'after', 'between'] as const;
export const REACH = ['easy', 'normal', 'ambitious'] as const;
const STEPS = { easy: 1, normal: 2, ambitious: 4 }; // how many goals ahead something lit may be
/** REQ:FR-50 */
export interface CoachChoice {
  often: (typeof OFTEN)[number];
  when: (typeof WHEN)[number];
}
export interface CoachSettings extends CoachChoice {
  reach: (typeof REACH)[number];
  need: number; // a goal is done when it worked in so many
  of: number; // of the last games
  people: Record<number, Partial<CoachChoice>>; // what differs for a person
}
export const COACH: CoachSettings = { often: 'ball', when: 'before', reach: 'normal', need: 3, of: 5, people: {} };
export interface NextGoal {
  goal: Goal;
  lit: boolean; // it waits in the running game
  made: number; // of the last games
  games: number;
}

export const got = (signs: string[], g: Goal) => signs.some((s) => rule(g).got.includes(s));
const last = (signs: string[], of: string[] = []) => signs.findLastIndex((s) => of.includes(s));
const isLit = (signs: string[], g: Goal) => last(signs, rule(g).lit) > last(signs, rule(g).got);

/** How often each goal was made, and in how many games. */
export type Tally = Partial<Record<Goal, { made: number; games: number }>>;
export const tally = (games: string[][], kit: boolean): Tally =>
  Object.fromEntries(GOALS.filter((g) => kit || !rule(g).kit).map((g) => [g, { made: games.filter((s) => got(s, g)).length, games: games.length }]));

/** Easy goals first: what most people make in most games. */
export function byDifficulty(counted: Tally, kit: boolean): Goal[] {
  const goals = GOALS.filter((g) => kit || !rule(g).kit);
  if (!enough(counted)) return goals;
  const share = (g: Goal) => (counted[g]?.made ?? 0) / (counted[g]?.games || 1);
  return goals.toSorted((a, b) => share(b) - share(a)); // equals keep their order
}

/** past: titles per finished game, oldest first; now: those of the running game. */
export function nextGoal(past: string[][], now: string[], order: Goal[], { reach, need, of }: Pick<CoachSettings, 'reach' | 'need' | 'of'> = COACH): NextGoal {
  const recent = past.slice(-of);
  const made = (g: Goal) => recent.filter((s) => got(s, g)).length;
  const open = order.filter((g) => made(g) < need && !got(now, g));
  const lit = order.findLast((g) => isLit(now, g) && open.indexOf(g) < STEPS[reach]); // -1: they can do it already
  const goal = lit ?? open[0] ?? 'noon'; // whoever can do everything keeps the hardest
  return { goal, lit: !!lit, made: made(goal), games: recent.length };
}

interface Evening {
  users: User[];
  games: RatedGame[];
  day: string;
  players: { player: number; user: number | null; score: number | null }[];
  running: boolean;
  signs: Record<number, string[]>;
}
/**
 * The goal of every person, from all evenings, and what the round could share. Kept games know persons by name, as an import replaces their numbers.
 * others: the numbers of everyone who shares, which then decide how hard a goal is. REQ:FR-49,FR-53
 */
export function goalsOf(s: Evening, kept: KeptGame[], settings: CoachSettings, kit: boolean, others: Tally = {}): { goals: NextGoal[]; own: Tally } {
  const results = allGames(s, kept)
    .flatMap((g) => g.results)
    .filter((r) => r.signs);
  const own = tally(results.map((r) => r.signs!), kit);
  const order = byDifficulty(enough(others) ? others : own, kit);
  const goals = s.users.map((u, user) => {
    const player = s.running && s.players.find((p) => p.user === user && p.score !== null)?.player;
    return nextGoal(results.filter((r) => r.name === u.name).map((r) => r.signs!), (player && s.signs[player]) || [], order, settings);
  });
  return { goals, own };
}

interface Situation extends Pick<Evening, 'players' | 'running'> {
  games: { results: { user: number }[] }[];
  queue: number[];
  coach: CoachSettings;
}
/** Who gets a tip at this moment. It changes only between two balls, so nobody is disturbed while playing. REQ:FR-50 */
export function coached(state: Situation, turn: Turn | null): number[] {
  const shown = state.players.filter((p) => p.score !== null);
  const wants = (user: number | null | undefined, when: CoachChoice['when'], ball = 1): user is number => {
    if (user === null || user === undefined) return false;
    const c = { ...state.coach, ...state.coach.people[user] };
    return c.when === when && (c.often === 'ball' || (c.often === 'game' && ball === 1));
  };
  if (!state.running) {
    const played = state.games.at(-1)?.results.map((r) => r.user) ?? state.queue.slice(0, 4);
    return [...new Set([...[shown.at(-1)?.user].filter((u): u is number => wants(u, 'after', 0)), ...played.filter((u) => wants(u, 'between'))])];
  }
  if (!turn) return [];
  const { active, ball } = turn;
  const before = shown[(active + shown.length - 2) % shown.length]; // whose ball just ended
  const ended = active > 1 ? ball : ball - 1;
  const after = [before?.user].filter((u): u is number => ended > 0 && wants(u, 'after', ended));
  const now = [shown[active - 1]?.user].filter((u): u is number => wants(u, 'before', ball));
  return [...new Set([...after, ...now])];
}
