// Who came last in a game gets a strike; with too many of them they are out, and the last one left wins. REQ:FR-64
import type { RatedGame } from './game.ts';

export interface Knockout {
  after: number; // time it was started; only later games count
  strikes: number; // out with so many
}
export interface Standing {
  strikes: number;
  list: { user: number; strikes: number; out: boolean }[]; // everyone active, fewest strikes first
  winner: number | null;
}
/** Counted from the games of the evening, so a corrected or deleted game corrects the strikes. */
export function standing(k: Knockout, games: RatedGame[], here: number[]): Standing {
  const strikes = new Map<number, number>();
  const out = (u: number) => (strikes.get(u) ?? 0) >= k.strikes;
  for (const g of games.filter((g) => g.id > k.after)) {
    const still = g.results.filter((r) => !out(r.user));
    const low = Math.min(...still.map((r) => r.score));
    if (still.some((r) => r.score > low)) for (const r of still) if (r.score === low) strikes.set(r.user, (strikes.get(r.user) ?? 0) + 1);
  }
  const list = here.map((user) => ({ user, strikes: strikes.get(user) ?? 0, out: out(user) })).sort((a, b) => a.strikes - b.strikes);
  const left = list.filter((p) => !p.out);
  return { strikes: k.strikes, list, winner: left.length === 1 && list.length > 1 ? left[0]!.user : null };
}
