// Who has played how often today, and who should be next. REQ:FR-36
import type { RatedGame, User } from './game.ts';

interface Evening {
  users: User[];
  games: RatedGame[];
  day: string;
  here: number[];
  running: boolean;
  players: { user: number | null; score: number | null }[];
}

/** Per user the numbers of the games they were in, the running one included. The games stay from the last evening until the first new one ends. */
export function gamesOf(s: Evening, day: string): number[][] {
  const games: (number | null)[][] = s.day === day ? s.games.map((g) => g.results.map((r) => r.user)) : [];
  if (s.running) games.push(s.players.filter((p) => p.score !== null).map((p) => p.user));
  return s.users.map((_, user) => games.flatMap((g, n) => (g.includes(user) ? [n] : [])));
}

/** Who is here first, then who played least; among equals, who has waited longest. */
export function byGames(s: Evening, played: number[][]): number[] {
  const last = (user: number) => played[user]!.at(-1) ?? -1;
  return s.users
    .map((_, user) => user)
    .sort((a, b) => Number(s.here.includes(b)) - Number(s.here.includes(a)) || played[a]!.length - played[b]!.length || last(a) - last(b));
}
