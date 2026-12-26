import { expect, test } from 'vitest';
import { byDifficulty, COACH, coached, GOALS, goalsOf, nextGoal, tally, type CoachSettings } from '../src/core/coach.ts';
import type { KeptGame } from '../src/core/game.ts';

const times = (n: number, ...signs: string[]) => Array.from({ length: n }, () => signs);
const goal = (past: string[][], now: string[] = [], settings = COACH) => nextGoal(past, now, GOALS, settings).goal;
const upToBart = ['lock_lit', 'marksman', 'quick', 'bounty', 'bart_won'];
const upToGun = [...upToBart, 'multiball', 'jackpot'];

// REQ:FR-49
test('a beginner gets the Gold Mine, not High Noon', () => expect(nextGoal(times(5), [], GOALS)).toEqual({ goal: 'lock', lit: false, made: 0, games: 5 }));
test('a goal is done after three of the last five games and comes back when it no longer works', () => {
  expect(nextGoal([...times(2, 'lock_lit'), ...times(3)], [], GOALS)).toMatchObject({ goal: 'lock', made: 2 });
  expect(goal([...times(3, 'lock_lit'), ...times(2)])).toBe('marksman');
  expect(goal([...times(3, 'lock_lit'), ...times(3)])).toBe('lock');
  expect(goal(times(1, 'lock_lit'), [], { ...COACH, need: 1 })).toBe('marksman');
});
test('what worked in the running game already is not the goal any more', () => expect(goal([], ['lock_lit', 'multiball'])).toBe('marksman'));
test('what is lit comes first if it is within reach', () => {
  expect(nextGoal(times(5, 'lock_lit', 'marksman', 'quick'), ['bounty_lit'], GOALS)).toMatchObject({ goal: 'bounty', lit: true });
  expect(goal(times(5), ['gun_lit'])).toBe('lock'); // far too hard
  expect(goal(times(5, ...upToBart), ['gun_lit'], { ...COACH, reach: 'normal' })).toBe('multiball');
  expect(goal(times(5, ...upToBart), ['gun_lit'], { ...COACH, reach: 'ambitious' })).toBe('gun');
  expect(goal(times(5, 'gun_won'), ['gun_lit'])).toBe('gun'); // they can do it
  expect(goal(times(5, ...upToGun), ['gun_lit', 'gun_won'])).toBe('saloon'); // collected
});
test('the stars come last, High Noon stays the goal of whoever can do everything else', () => {
  const all = [...upToGun, 'gun_won', 'saloon', 'polly_saved', 'extra', 'mother_lit', 'showdown', 'deputy'];
  const stars = ['mother', 'combos', 'barts', 'stampede'];
  expect([0, 1, 2, 3, 4].map((n) => goal(times(5, ...all, ...stars.slice(0, n))))).toEqual([...stars, 'noon']);
  expect(goal(times(5, ...all, ...stars, 'noon'))).toBe('noon'); // nothing harder is left
});
test('difficulty follows what people manage, once there are enough games', () => {
  expect(byDifficulty(tally(times(19, 'saloon'), true), true)).toEqual(GOALS);
  const order = byDifficulty(tally([...times(12, 'saloon'), ...times(8, 'bounty')], true), true);
  expect(order.slice(0, 3)).toEqual(['saloon', 'bounty', 'lock']);
  expect(order.at(-1)).toBe('noon');
  expect(byDifficulty({}, false)).not.toContain('saloon');
});
test('earlier evenings count by name, each game once', () => {
  const users = ['Anna', 'Ben'].map((name) => ({ name, color: '', highscore: 0 }));
  const result = (user: number, signs?: string[]) => ({ user, score: 1, points: 0, won: false, ...(signs && { signs }) });
  const kept = [1, 2, 3].map((id): KeptGame => ({ id, day: '', results: [{ ...result(7, ['lock_lit']), name: 'Anna' }, { ...result(0), name: 'Ben' }] }));
  const evening = { day: '', users, games: [{ id: 3, results: [result(0, [])] }], players: [{ player: 2, user: 1, score: 5 }], running: true, signs: { 2: ['lock_lit'] } };
  const [anna, ben] = goalsOf(evening, kept, COACH, true).goals;
  expect(anna).toEqual({ goal: 'lock', lit: false, made: 2, games: 3 });
  expect(ben).toEqual({ goal: 'marksman', lit: false, made: 0, games: 0 }); // no games with titles, but the lock is lit right now
});

// REQ:FR-50
test('the coach speaks to whom and when it was set', () => {
  const players = [0, 1, null, null].map((user, i) => ({ player: i + 1, user, score: i < 2 ? 0 : null }));
  const at = (active: number, ball: number, coach: Partial<CoachSettings>, more = {}) =>
    coached({ running: true, players, queue: [], games: [], coach: { ...COACH, ...coach }, ...more }, { active, ball, extra: 0, stage: 'played', launched: 0 });
  expect([at(1, 1, {}), at(2, 1, {}), at(1, 2, {})]).toEqual([[0], [1], [0]]);
  expect([at(1, 1, { often: 'game' }), at(1, 2, { often: 'game' }), at(1, 1, { often: 'off' })]).toEqual([[0], [], []]);
  expect([at(1, 1, { when: 'after' }), at(2, 1, { when: 'after' }), at(1, 2, { when: 'after' })]).toEqual([[], [0], [1]]);
  expect([at(1, 2, { people: { 0: { often: 'off' } } }), at(2, 2, { people: { 0: { often: 'off' } } })]).toEqual([[], [1]]);
  const over = { running: false, games: [{ id: 1, results: [{ user: 1 }, { user: 0 }] }] };
  expect([at(1, 3, {}, over), at(1, 3, { when: 'between' }, over), at(1, 3, { when: 'after' }, over)]).toEqual([[], [1, 0], [1]]);
});
