import { expect, test } from 'vitest';
import { byDifficulty, GOALS, tally } from '../src/core/coach.ts';
import { readTally, shareUrl } from '../src/core/share.ts';

const goals = (made: number, games: number) => JSON.stringify({ goals: { lock: { made, games } } });

test('the address to share carries the numbers and stays short enough', () => {
  const url = shareUrl(tally([['lock_lit'], ['marksman'], []], false));
  expect(url.length).toBeLessThan(8000); // GitHub refuses longer ones
  const { goals: shared } = JSON.parse(/\{.*\}/s.exec(new URL(url).searchParams.get('body')!)![0]) as { goals: object };
  expect(shared).toMatchObject({ lock: { made: 1, games: 3 }, marksman: { made: 1, games: 3 } });
  expect(shared).not.toHaveProperty('saloon'); // cannot be made without the upgrade, so it must not count as missed
});

test('a file with odd numbers is refused, unknown goals are dropped', () => {
  for (const text of ['', '[]', '{}', '{"goals":[1]}', goals(3, 2), goals(0.5, 2), '{"goals":{"lock":"x"}}', '{"goals":{"__proto__":{"made":1,"games":1}}}']) expect(readTally(text), text).toBeNull();
  expect(readTally('{"rounds":0,"goals":{}}')).toEqual({}); // nobody has shared yet
  expect(readTally('{"goals":{"lock":{"made":1,"games":2,"x":1},"new":{"made":1,"games":1}}}')).toEqual({ lock: { made: 1, games: 2 } });
});

test('goals are ordered by their share of games, not by the number', () => {
  const order = byDifficulty({ lock: { made: 50, games: 100 }, saloon: { made: 9, games: 10 } }, true);
  expect(order.slice(0, 2)).toEqual(['saloon', 'lock']);
  expect(order.at(-1)).toBe(GOALS.at(-1));
});
