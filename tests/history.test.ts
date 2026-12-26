import { expect, test } from 'vitest';
import { careers, newBadges } from '../src/core/history.ts';
import type { KeptGame } from '../src/core/game.ts';
import { standing } from '../src/core/knockout.ts';

const game = (id: number, day: string, ...rows: [name: string, score: number, signs?: string[]][]): KeptGame => ({
  id,
  day,
  results: rows.map(([name, score, signs], user) => ({ user, name, score, points: 0, won: rows.length > 1 && score === Math.max(...rows.map((r) => r[1])), ...(signs && { signs }) })),
});

// REQ:FR-63,FR-65
test('adds up all evenings by name', () => {
  const [anna, ben] = careers([game(1, '2025-12-01', ['Anna', 300, ['multiball']], ['Ben', 100]), game(2, '2026-12-01', ['Ben', 500, ['multiball', 'noon']], ['Anna', 200, ['multiball', 'multiball']]), game(3, '2026-12-02', ['Anna', 100])]);
  expect(anna).toMatchObject({ name: 'Anna', games: 3, won: 1, best: 300, mean: 200, day: '2026-12-02', beat: [['Ben', 1]] });
  expect(anna!.badges.multiball).toEqual({ games: 2, first: 1 });
  expect(ben).toMatchObject({ games: 2, won: 1, beat: [['Anna', 1]] });
  expect(careers([game(1, '2026-12-01', ['Anna', 100], ['Ben', 100])]).map((c) => c.beat)).toEqual([[], []]);
});

test('a badge is new only the first time, also right after the game', () => {
  const [anna] = careers([game(7, '2026-12-01', ['Anna', 1, ['noon']])]);
  expect(newBadges(undefined, ['noon'])).toEqual(['noon']);
  expect(newBadges(anna, ['noon', 'gun_won'])).toEqual(['gun']);
  expect(newBadges(anna, ['noon'], 7)).toEqual(['noon']);
});

// REQ:FR-64
test('whoever is last gets a strike until one is left', () => {
  const g = (id: number, ...scores: [user: number, score: number][]) => ({ id, results: scores.map(([user, score]) => ({ user, score, points: 0, won: false })) });
  const k = { after: 10, strikes: 2 };
  const games = [g(9, [0, 1], [1, 2]), g(11, [0, 5], [1, 3], [2, 9]), g(12, [0, 5], [1, 3], [2, 9])];
  expect(standing(k, games, [0, 1, 2])).toEqual({ strikes: 2, winner: null, list: [{ user: 0, strikes: 0, out: false }, { user: 2, strikes: 0, out: false }, { user: 1, strikes: 2, out: true }] });
  games.push(g(13, [1, 1], [0, 4], [2, 9]), g(14, [0, 7], [2, 7]), g(15, [0, 7]), g(16, [0, 1], [2, 7]));
  const end = standing(k, games, [0, 1, 2]); // who is out no longer takes the strike; a tie and playing alone give none
  expect(end.list.map((p) => [p.user, p.strikes])).toEqual([[2, 0], [0, 2], [1, 2]]);
  expect(end.winner).toBe(2);
  expect(standing(k, games.slice(0, 1), [0]).winner).toBeNull();
});
