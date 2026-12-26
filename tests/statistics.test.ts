import { expect, test } from 'vitest';
import { Game, type Result } from '../src/core/game.ts';
import { champions, eveningScores, persons } from '../src/core/statistics.ts';

const { users } = new Game();
const r = (user: number, score: number, points: number, more: Partial<Result> = {}): Result => ({ user, score, points, won: points === 7, ...more });

test('persons and champions of the evening', () => {
  const list = persons(
    [
      { id: 1, results: [r(0, 300, 7, { time: 60, ball: 200, ball_time: 40 }), r(1, 100, 1, { time: 90, ball: 90, ball_time: 80 })] },
      { id: 2, results: [r(1, 250, 7), r(0, 200, 1)] },
    ],
    users,
  );
  expect(list).toMatchObject([
    { name: 'Player 1', games: 2, won: 1, points: 8, best: 300, mean: 250, gain: -100, time: 60 },
    { name: 'Player 2', games: 2, won: 1, points: 8, best: 250, mean: 175, gain: 150, time: 90 },
  ]);
  // REQ:FR-38
  expect(list[1]!.curve).toEqual([{ game: 1, score: 100, time: 90, ball: 90 }, { game: 2, score: 250 }]);
  expect(champions(list).map((c) => [c.title, c.names, c.value])).toEqual([
    ['best', 'Player 1', 300],
    ['ball', 'Player 1', 200],
    ['ballTime', 'Player 2', 80],
    ['time', 'Player 2', 90],
    ['won', 'Player 1, Player 2', 1],
    ['gain', 'Player 2', 150],
  ]);
});

test('what was not measured is left out', () => {
  expect(champions(persons([{ id: 1, results: [r(0, 300, 0)] }], users)).map((c) => c.title)).toEqual(['best']);
  expect(champions([])).toEqual([]);
});

test('the running game is the last point of a person', () => {  // REQ:FR-47
  const games = [{ id: 1, results: [r(0, 300, 7), r(1, 100, 1)] }];
  const players = [{ user: 1, score: 40 }, { user: 2, score: null }];
  expect(eveningScores({ games, running: true, players }, 1)).toEqual([100, 40]);
  expect(eveningScores({ games, running: false, players }, 1)).toEqual([100]); // that game is among the finished ones
  expect(eveningScores({ games: [], running: true, players }, 1)).toEqual([40]);
  expect(eveningScores({ games, running: true, players }, 2)).toEqual([]);
});
