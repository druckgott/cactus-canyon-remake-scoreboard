import { expect, test, vi } from 'vitest';
import { GOALS } from '../src/core/coach.ts';
import type { RatedGame } from '../src/core/game.ts';
import { advise, chances, tipTurn } from '../src/core/tips.ts';

// REQ:FR-33

test.each([
  ['nothing achieved yet', '', ['noLock', 'noBounty', 'noGun', 'noSaloon']],
  ['lit and left behind', 'lock_lit bounty_lit saloon_lit gun_lit extra_lit', ['extra', 'gun', 'bounty', 'saloon', 'lock']],
  ['everything collected', 'lock_lit multiball jackpot bounty_lit bounty saloon_lit saloon gun_lit gun gun_won extra_lit extra', []],
  ['lit again after collecting', 'gun_lit gun gun_won lock_lit multiball jackpot gun_lit', ['gun']],
  ['multi-ball without a jackpot', 'lock_lit multiball', ['jackpot']],
  ['duel lost', 'gun_lit gun', ['duel']],
  ['only what is still missing', 'lock_lit multiball jackpot', ['noBounty', 'noGun', 'noSaloon']],
])('%s', (_, text, expected) => {
  const signs = text ? text.split(' ') : [];
  expect(chances(signs, true)).toEqual(expected);
});

const game = (id: number, signs?: string[]): RatedGame => ({ id, results: [{ user: 5, score: 1, points: 1, won: false, ...(signs && { signs }) }] });
const playing = (signs: string[], ...games: RatedGame[]) => ({ running: true, players: [{ player: 2, user: 5, score: 10 }], signs: { 2: signs }, games });
const bounty = ['lock_lit', 'multiball', 'jackpot', 'bounty_lit'];
const all = ['lock_lit', 'multiball', 'jackpot', 'bounty', 'gun_lit', 'gun', 'gun_won', 'saloon'];
test.each([
  ['what waits in the running game comes first', playing(['saloon_lit'], game(1, bounty)), 5, { key: 'saloon', missed: 0, seen: 0 }],
  ['missed most often this evening', playing([], game(1, bounty), game(2, bounty), game(3, ['gun_lit', 'gun'])), 5, { key: 'bounty', missed: 2, seen: 3 }],
  ['a game with nothing at all', playing([], game(1, [])), 5, { key: 'noLock', missed: 1, seen: 1 }],
  ['first game, something is still missing', playing(['lock_lit', 'multiball', 'jackpot']), 5, { key: 'noBounty', missed: 0, seen: 0 }],
  ['a player without a name', { ...playing(['bounty_lit']), players: [{ player: 2, user: null, score: 10 }] }, null, { key: 'bounty', missed: 0, seen: 0 }],
  ['nothing seen yet: no tip', playing([]), 5, null],
  ['games from before signs were read: no tip', playing([], game(1)), 5, null],
  ['server without signs: no tip', { running: true, players: [{ player: 2, user: 5, score: 10 }], games: [game(1)] }, 5, null],
  ['someone else: no tip', playing([], game(1, bounty)), 6, null],
  ['everything collected: no tip', playing([], game(1, all)), 5, null],
])('%s', (_, state, user, expected) => {
  expect(advise(state, user, 2, true, 0)).toEqual(expected);
});

test('every ball another tip', () => {
  expect(tipTurn([game(1), game(2), game(3)], 3, 4)).toBe(40);
  const state = playing([], game(1, []));
  expect([0, 1, 2, 3, 4].map((turn) => advise(state, 5, 2, true, turn)?.key)).toEqual(['noLock', 'noBounty', 'noGun', 'noSaloon', 'noLock']);
});

test('both languages have the same lines', async () => {  // REQ:FR-42
  const { en, de } = (await vi.importActual<{ TEXTS: Record<'en' | 'de', { sayings: string[]; goals: object; shots: string[]; kitShots: string[]; advice: object }> }>('../src/ui/texts.ts')).TEXTS;
  expect(Object.keys(en.goals)).toEqual(GOALS); // REQ:FR-49
  expect(Object.keys(de.goals)).toEqual(GOALS);
  expect([en.shots.length, en.kitShots.length, Object.keys(en.advice)]).toEqual([de.shots.length, de.kitShots.length, Object.keys(de.advice)]);
  expect(new Set(de.sayings).size).toBe(de.sayings.length);
});
