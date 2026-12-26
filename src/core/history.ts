// What everybody did over all evenings. Kept games know persons by name, as an import replaces their numbers. REQ:FR-63,FR-65
import { got, GOALS, type Goal } from './coach.ts';
import type { KeptGame, RatedGame, User } from './game.ts';

/** Every finished game, oldest first, today's included. */
export function allGames(s: { users: User[]; games: RatedGame[]; day: string }, kept: KeptGame[]): KeptGame[] {
  const today = new Set(s.games.map((g) => g.id));
  return [...kept.filter((g) => !today.has(g.id)), ...s.games.map((g) => ({ ...g, day: s.day, results: g.results.map((r) => ({ ...r, name: s.users[r.user]!.name })) }))];
}

export interface Career {
  name: string;
  games: number;
  won: number;
  best: number;
  mean: number;
  day: string; // of the last game
  badges: Partial<Record<Goal, { games: number; first: number }>>; // in how many games, and the id of the first one
  beat: [name: string, times: number][]; // who had fewer points in the same game
}
export function careers(games: KeptGame[]): Career[] {
  const all = new Map<string, Career & { sum: number; beaten: Map<string, number> }>();
  for (const g of games)
    for (const r of g.results) {
      const c = all.get(r.name) ?? { name: r.name, games: 0, won: 0, best: 0, mean: 0, day: '', badges: {}, beat: [], sum: 0, beaten: new Map<string, number>() };
      all.set(r.name, c);
      c.games++;
      c.won += Number(r.won);
      c.best = Math.max(c.best, r.score);
      c.sum += r.score;
      c.day = g.day;
      for (const goal of GOALS) if (got(r.signs ?? [], goal)) c.badges[goal] = { first: g.id, ...c.badges[goal], games: (c.badges[goal]?.games ?? 0) + 1 };
      for (const o of g.results) if (o.score < r.score) c.beaten.set(o.name, (c.beaten.get(o.name) ?? 0) + 1);
    }
  return [...all.values()].map(({ sum, beaten, ...c }) => ({ ...c, mean: Math.round(sum / c.games), beat: [...beaten] })).sort((a, b) => b.games - a.games);
}

/** What someone does for the first time ever in the game on the display. first: the id of that game once it is over. */
export const newBadges = (career: Career | undefined, signs: string[], game?: number): Goal[] => GOALS.filter((g) => got(signs, g) && (!career?.badges[g] || career.badges[g].first === game));
