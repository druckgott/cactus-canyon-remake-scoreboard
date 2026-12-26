// REQ:FR-66
import { expect, test } from 'vitest';
import { demoEvening, demoGame, demoPlayers, TICKS } from '../src/core/demo.ts';
import { Game } from '../src/core/game.ts';
import { SIGNS } from '../src/core/signs.ts';

test('the game of the demo runs through every step the app knows', () => {
  const { game: saved, kept } = demoEvening('2026-12-24');
  let seconds = 0;
  const game = new Game(saved, undefined, () => seconds, () => '2026-12-24');
  const late = new Set<number | null>();
  for (const { reading, sign } of demoGame(3)) {
    seconds += 1 / TICKS;
    game.update(reading);
    if (sign) expect(SIGNS).toContain(sign);
    if (sign) game.note(sign);
    late.add(game.late());
  }
  const last = game.games.at(-1)!;
  expect(game.games).toHaveLength(4);
  expect(last.results.map((r) => r.user).sort()).toEqual([0, 1, 2]);
  expect(last.results.every((r) => r.time! > 10 && r.ball! > 0 && r.score > 0)).toBe(true);
  expect(last.kit).toBe(true);
  expect(late.size).toBe(2); // one player lets the others wait
  expect(game.cheer).toMatchObject({ kind: 'win' });
  expect(kept).toHaveLength(15);
  expect(new Set(kept.map((g) => g.day)).size).toBe(3);
});

test('as many play as wait', () => {
  expect([[0, 5], [1, 5], [2, 5], [5, 5], [0, 1]].map(([queue, here]) => demoPlayers(queue!, here!))).toEqual([3, 2, 2, 4, 1]);
});
