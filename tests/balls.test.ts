import { expect, test } from 'vitest';
import { ballsOf, nextTurn, type Turn } from '../src/core/balls.ts';

type State = Parameters<typeof nextTurn>[1];
/** The ball number is the last one the machine showed; before a launch it shows none. */
const play = (active: number, ball: number, score = 5, players = 4): State => ({ running: true, missed: false, active, ball, reading: { screen: 'play', scores: {}, active, ball }, players: Array.from({ length: 4 }, (_, i) => ({ score: i < players ? score : null })) });
const skill = (active: number, ball: number | null, score = 5, players = 4): State => ({ ...play(active, 0, score, players), ball, reading: { screen: 'skill', scores: {}, active, ball: null } });

test('follows the balls', () => {  // REQ:FR-35
  const run = (...states: State[]) => {
    const turn = states.reduce<Turn | null>((t, s) => nextTurn(nextTurn(t, s), s), null); // the same state twice changes nothing
    return turn && `P${turn.active} ball ${turn.ball}${' extra'.repeat(turn.extra)}`;
  };
  expect(run(skill(1, null, 0))).toBe('P1 ball 1'); // a game starts
  expect(run(skill(1, null, 0), skill(1, null))).toBe('P1 ball 1');
  expect(run(play(1, 1), skill(2, 1))).toBe('P2 ball 1');
  expect(run(play(4, 1), skill(1, 1))).toBe('P1 ball 2'); // the machine still said ball 1
  expect(run(play(4, 1), skill(1, 1), { ...skill(1, 1), reading: null }, skill(2, 1))).toBe('P2 ball 2');
  expect(run(skill(1, 1))).toBeNull(); // page opened just now: ball 1 or 2, so say nothing
  expect(run({ ...play(3, 2), reading: null })).toBeNull();
  expect(run(play(3, 3), { ...play(3, 3), running: false })).toBeNull(); // over
  expect(run(play(3, 3), skill(1, null, 0))).toBe('P1 ball 1'); // started again in the middle of a game

  // extra balls
  expect(run(play(2, 2), skill(2, 2), skill(2, 2, 6), play(2, 2, 7), skill(2, 2, 9))).toBe('P2 ball 2 extra');
  expect(run(skill(2, 2), play(2, 2), skill(2, 2))).toBe('P2 ball 2'); // the ball number shows up with the play screen
  expect(run(play(2, 2), skill(2, 2), play(2, 2), skill(2, 2))).toBe('P2 ball 2'); // nothing scored: still the same launch
  expect(run(play(2, 2), skill(2, 2), play(2, 2, 6), skill(2, 2, 7), play(2, 2, 8), skill(2, 2, 9))).toBe('P2 ball 2 extra extra');
  expect(run(play(2, 2), skill(2, 2), play(2, 2, 6), skill(2, 2, 7), skill(3, 2, 7))).toBe('P3 ball 2');
  const alone = [play(1, 1, 5, 1), skill(1, 1, 5, 1), play(1, 1, 6, 1), skill(1, 1, 7, 1)];
  expect(run(...alone)).toBe('P1 ball 1'); // could be ball 2 or an extra ball
  expect(run(...alone, play(1, 1, 8, 1))).toBe('P1 ball 1 extra');
  expect(run(...alone, play(1, 2, 8, 1))).toBe('P1 ball 2');
  expect(run(...alone, play(1, 2, 8, 1), skill(1, 2, 9, 1), play(1, 2, 9, 1))).toBe('P1 ball 2 extra');

  const at = (active: number, ball: number): Turn => ({ active, ball, extra: 0, stage: 'played', launched: 0 });
  const all = (turn: Turn) => [1, 2, 3, 4].map((p) => Object.values(ballsOf(turn, p)));
  expect(all(at(2, 1))).toEqual([[1, false, 2, 3], [0, true, 2, 3], [0, false, 3, 3], [0, false, 3, 3]]);
  expect(all(at(4, 3))).toEqual([[3, false, 0, 3], [3, false, 0, 3], [3, false, 0, 3], [2, true, 0, 3]]);
  expect(ballsOf(at(1, 5), 1)).toEqual({ played: 4, now: true, left: 0, total: 5 }); // set to more than 3 balls
});
