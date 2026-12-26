// Which tip helps a person, from what the machine showed while they played. REQ:FR-33,FR-39
import type { RatedGame } from './game.ts';

export type Chance = 'extra' | 'gun' | 'bounty' | 'saloon' | 'lock' | 'jackpot' | 'duel' | 'noLock' | 'noBounty' | 'noGun' | 'noSaloon';

/** What someone lit and left behind comes first, then what they never got to. */
export function chances(signs: string[], kit: boolean): Chance[] {
  const has = (sign: string) => signs.includes(sign);
  const left = (lit: string, ...got: string[]) => has(lit) && got.every((g) => signs.lastIndexOf(g) < signs.lastIndexOf(lit));
  const pick = (list: Partial<Record<Chance, boolean>>) => (Object.keys(list) as Chance[]).filter((key) => list[key]);
  const open = pick({
    extra: left('extra_lit', 'extra'),
    gun: left('gun_lit', 'gun', 'gun_won'),
    bounty: left('bounty_lit', 'bounty'),
    saloon: left('saloon_lit', 'saloon'),
    lock: left('lock_lit', 'multiball'),
    jackpot: has('multiball') && !has('jackpot'),
    duel: has('gun') && !has('gun_won'),
  });
  if (open.length) return open;
  return pick({
    noLock: !has('lock_lit') && !has('multiball'),
    noBounty: !has('bounty_lit') && !has('bounty'),
    noGun: !has('gun_lit') && !has('gun'),
    noSaloon: kit && !has('saloon_lit') && !has('saloon'),
  });
}

interface Evening {
  running: boolean;
  players: { player: number; user: number | null; score: number | null }[];
  signs?: Record<number, string[]>;
  games: RatedGame[];
}
/** Null unless their own games show what to do: first what still waits in the running game, then what they missed most often today. */
export function advise(s: Evening, user: number | null, player: number, kit: boolean, turn: number): { key: Chance; missed: number; seen: number } | null {
  const own = s.running ? s.players.find((p) => p.score !== null && (user === null ? p.player === player : p.user === user)) : undefined;
  const signs = (own && s.signs?.[own.player]) || [];
  const now = chances(signs, kit);
  const some = (keys: Chance[]) => keys[turn % keys.length]!;
  if (now.length && !now[0]!.startsWith('no')) return { key: some(now), missed: 0, seen: 0 };
  const past = s.games.flatMap((g) => g.results).flatMap((r) => (user !== null && r.user === user && r.signs ? [chances(r.signs, kit)] : []));
  const count = (key: Chance) => past.filter((keys) => keys.includes(key)).length;
  const keys = [...new Set(past.flat())];
  const missed = Math.max(0, ...keys.map(count));
  if (missed) return { key: some(keys.filter((key) => count(key) === missed)), missed, seen: past.length };
  return !past.length && signs.length && now.length ? { key: some(now), missed: 0, seen: 0 } : null;
}
/** Every ball another one, and different ones for everybody. */
export const tipTurn = (games: RatedGame[], ball: number, user: number) => games.length * 3 + ball + user * 7;
