// Counted from the finished games of the evening. REQ:FR-23,FR-27
import type { RatedGame, User } from './game.ts';

export interface Person {
  user: number;
  name: string;
  games: number;
  won: number;
  points: number; // for the places in the evening rating
  time: number;
  ball: number;
  ballTime: number;
  best: number;
  mean: number;
  gain: number | null; // first to last game
  curve: { game: number; score: number; time?: number; ball?: number }[]; // game: which one of the evening. REQ:FR-38
}
/** The scores of one person this evening, the running game last. REQ:FR-47 */
export function eveningScores(s: { games: RatedGame[]; running: boolean; players: { user: number | null; score: number | null }[] }, user: number): number[] {
  const now = s.running ? s.players.find((p) => p.user === user && p.score !== null) : undefined;
  return [...s.games.flatMap((g) => g.results.filter((r) => r.user === user).map((r) => r.score)), ...(now ? [now.score!] : [])];
}
export type Champion = 'best' | 'ball' | 'ballTime' | 'time' | 'won' | 'gain';

export function persons(games: RatedGame[], users: User[]): Person[] {
  const scores = new Map<number, number[]>();
  const all = new Map<number, Person>();
  for (const { game, ...r } of games.flatMap((g, n) => g.results.map((r) => ({ ...r, game: n + 1 })))) {
    const p = all.get(r.user) ?? { user: r.user, name: users[r.user]!.name, games: 0, won: 0, points: 0, time: 0, ball: 0, ballTime: 0, best: 0, mean: 0, gain: null, curve: [] };
    const s = [...(scores.get(r.user) ?? []), r.score];
    p.games++;
    p.curve.push({ game, score: r.score, time: r.time, ball: r.ball });
    p.won += Number(r.won);
    p.points += r.points;
    p.time += r.time ?? 0;
    p.ball = Math.max(p.ball, r.ball ?? 0);
    p.ballTime = Math.max(p.ballTime, r.ball_time ?? 0);
    p.best = Math.max(...s);
    p.mean = Math.round(s.reduce((a, b) => a + b) / s.length);
    p.gain = s.length > 1 ? s.at(-1)! - s[0]! : null;
    scores.set(r.user, s);
    all.set(r.user, p);
  }
  return [...all.values()].sort((a, b) => b.best - a.best);
}

/** Who leads in what; a title without a value is left out. */
export function champions(list: Person[]): { title: Champion; names: string; value: number }[] {
  return (['best', 'ball', 'ballTime', 'time', 'won', 'gain'] as const).flatMap((title) => {
    const value = Math.max(0, ...list.map((p) => p[title] ?? 0));
    return value ? [{ title, value, names: list.filter((p) => p[title] === value).map((p) => p.name).join(', ') }] : [];
  });
}
