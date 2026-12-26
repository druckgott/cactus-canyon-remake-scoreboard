import { expect, test } from 'vitest';
import { byGames, gamesOf } from '../src/core/turns.ts';

type Evening = Parameters<typeof gamesOf>[0];
const game = (...users: number[]) => ({ id: 1, results: users.map((user) => ({ user, score: 1, points: 0, won: false })) });
const evening: Evening = {
  users: Array.from({ length: 6 }, () => ({ name: '', color: '', highscore: 0 })),
  games: [game(0, 1, 2), game(1, 0), game(2, 3)],
  day: '2026-12-23',
  here: [0, 1, 2, 3, 4], // 5 is not here
  running: false,
  players: [{ user: 1, score: 5 }, { user: null, score: 5 }, { user: 4, score: null }], // 4 is on a player that nobody plays
};

test('puts who played least first', () => {  // REQ:FR-36
  const look = (s: Evening, day = '2026-12-23') => {
    const played = gamesOf(s, day);
    return [played.map((p) => p.length), byGames(s, played)];
  };
  expect(look(evening)).toEqual([[2, 2, 2, 1, 0, 0], [4, 3, 0, 1, 2, 5]]);
  expect(look({ ...evening, running: true })).toEqual([[2, 3, 2, 1, 0, 0], [4, 3, 0, 2, 1, 5]]);
  expect(look(evening, '2026-12-24')).toEqual([[0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5]]); // the games are from the evening before
});
