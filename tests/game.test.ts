import { beforeEach, expect, test } from 'vitest';
import type { Reading } from '../src/core/dmd.ts';
import { Game, NEW_GAME_READINGS, playingDay, type KeptGame } from '../src/core/game.ts';

let clock = 0;
let day = '2026-01-01';
let game: Game;
const make = (saved = {}) => new Game(saved, undefined, () => clock, () => day);
beforeEach(() => {
  clock = 0;
  day = '2026-01-01';
  game = make();
});
function feed(scores: number[], screen: Reading['screen'] = 'play', active = 1, times = 2, g = game) {
  for (let i = 0; i < times; i++) g.update({ screen, scores: Object.fromEntries(scores.map((s, p) => [p + 1, s])), active: screen === 'final' ? null : active, ball: 1 });
}
/** A new game with these users on the players; null is a guest. */
function start(...users: (number | null)[]) {
  feed(users.map(() => 0), 'play', 1, NEW_GAME_READINGS + 1);
  users.forEach((u, i) => game.assign(i + 1, u));
}
function playWith(users: (number | null)[], ...scores: number[]) {
  start(...users);
  feed(scores);
  feed(scores, 'final', 1, 4);
}
function play(...scores: number[]) {
  feed(scores.map(() => 0), 'play', 1, NEW_GAME_READINGS + 1);
  feed(scores);
  feed(scores, 'final', 1, 4); // the result stays on the display
}
const rated = (i: number) => game.games[i]!.results.map((r) => [r.user, r.score, r.points]);

// REQ:FR-48
test('a new day hands over the old games before the list starts anew', () => {
  const kept: KeptGame[] = [];
  game = new Game({}, undefined, () => clock, () => day, (g) => kept.push(...g));
  playWith([0, null], 500, 900);
  expect(kept).toEqual([]);
  day = '2026-01-02';
  playWith([1], 700);
  expect(kept).toMatchObject([{ day: '2026-01-01', guests: [900], results: [{ user: 0, name: 'Player 1', score: 500 }] }]);
  expect(rated(0)).toEqual([[1, 700, 0]]);
});

test('games stay when they cannot be handed over', () => {
  let broken = true;
  game = new Game({}, undefined, () => clock, () => day, () => {
    if (broken) throw new Error('disk full');
  });
  playWith([0], 500);
  day = '2026-01-02';
  expect(() => playWith([1], 700)).toThrow('disk full');
  expect(game.games).toHaveLength(1);
  broken = false;
  feed([800]);
  expect(game.games).toHaveLength(0);
});

test('one reading is not enough', () => {  // REQ:FR-5
  feed([100], 'play', 1, 1);
  expect(game.scores).toEqual({});
  feed([120], 'play', 1, 1);
  expect(game.scores).toEqual({ 1: 120 });
});

test('lower scores start a new game only when they stay', () => {  // REQ:FR-6
  feed([5000, 100]);
  feed([0, 0], 'play', 1, NEW_GAME_READINGS - 1);
  feed([5000, 100]);
  expect(game.scores).toEqual({ 1: 5000, 2: 100 });
  feed([0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game.scores).toEqual({ 1: 0, 2: 0 });
});

test('the high score follows the user and the final screen', () => {  // REQ:FR-9
  start(3);
  feed([5000]);
  feed([9000], 'final');
  expect(game.users[3]!.highscore).toBe(9000);
  expect(game.running).toBe(false);
});

test('an old result is not credited to the next user', () => {  // REQ:FR-9
  feed([9000], 'final');
  game.assign(1, 2);
  feed([9000], 'final');
  expect(game.users[2]!.highscore).toBe(0);
});

test('a manual reset ignores the old result', () => {  // REQ:FR-7
  feed([9000]);
  game.newGame();
  feed([9000], 'final', 1, 9);
  expect(game.scores).toEqual({});
  feed([0]);
  expect(game.scores).toEqual({ 1: 0 });
});

test('correcting an assignment moves the high score', () => {  // REQ:FR-8
  game.users[0]!.highscore = 50;
  start(0);
  feed([9000]);
  game.assign(1, 1);
  expect(game.users.slice(0, 2).map((u) => u.highscore)).toEqual([50, 9000]);
});

test('every number of players', () => {  // REQ:FR-6
  for (const before of [1, 2, 3, 4])
    for (const after of [1, 2, 3, 4]) {
      const g = make();
      feed(Array(before).fill(5000), 'play', 1, 2, g);
      feed(Array(after).fill(0), 'play', 1, NEW_GAME_READINGS + 1, g);
      expect(Object.values(g.scores)).toEqual(Array(after).fill(0));
    }
});

test('players join during the first ball', () => {  // REQ:FR-6
  for (const scores of [[700], [700, 0], [700, 0, 0], [700, 0, 0, 0]]) {
    feed(scores);
    expect(Object.values(game.scores)).toEqual(scores);
  }
});

test('best of the day', () => {  // REQ:FR-18
  start(3);
  game.users[3]!.highscore = 8000;
  feed([5000]);
  start(3);
  feed([3000]);
  expect(game.view().today).toEqual({ 3: 5000 });
  game.assign(1, 4); // the 3000 belong to someone else, the 5000 stay
  expect(game.view().today).toEqual({ 3: 5000, 4: 3000 });
  day = '2026-01-02';
  feed([3100]);
  expect(game.view().today).toEqual({ 4: 3100 });
});

test('cheers once for a new best of the day', () => {  // REQ:FR-20
  start(0, 1);
  feed([5000, 100]);
  expect(game.cheer).toBeNull(); // nothing to beat in the first game
  start(0, 1);
  feed([10, 5000]);
  expect(game.cheer).toBeNull();
  feed([10, 5010]);
  const first = game.cheer;
  expect(first).toMatchObject({ name: 'Player 2', score: 5010 });
  feed([10, 6000]);
  expect(game.cheer).toBe(first);
  feed([7000, 6000]);
  expect(game.cheer).toMatchObject({ name: 'Player 1' });
  const last = game.cheer;
  game.assign(1, 7); // only a corrected name, not a new best
  feed([7100, 6000]);
  expect(game.cheer).toBe(last);
});

test('late player', () => {  // REQ:FR-21
  const seconds = [0, 1, 2, 3, 4, 5, 6, ...Array.from({ length: 15 }, (_, i) => 10 + i)]; // 4 seconds covered by "LAUNCH BALL"
  for (const s of seconds) {
    clock = 100 + s;
    feed([500, 100], 'skill', 2, 1);
    expect(game.late()).toBe(s >= 20 ? 2 : null);
  }
  clock += 6; // the screen is gone
  expect(game.late()).toBeNull();
  feed([500, 100], 'skill', 2);
  expect(game.late()).toBeNull(); // counts from the start again
  clock += 19;
  feed([500, 100], 'skill', 2);
  clock += 2; // launched in time
  expect(game.late()).toBeNull();
});

test('play time and best ball', () => {  // REQ:FR-27
  game.queue = [0, 1];
  const at = (second: number, screen: Reading['screen'], active: number, ...scores: number[]) => {
    clock = second;
    feed(scores, screen, active);
  };
  at(0, 'play', 1, 0, 0); // shown before every ball
  at(3, 'skill', 1, 0, 0);
  at(10, 'skill', 1, 0, 0); // waited 7 s, launches now
  at(12, 'play', 1, 500, 0);
  at(40, 'play', 1, 9000, 0);
  at(50, 'play', 2, 9500, 0); // bonus counted, next player
  at(53, 'skill', 2, 9500, 0);
  at(60, 'play', 2, 9500, 700);
  at(73, 'skill', 2, 9500, 800); // extra ball: same player again
  at(75, 'play', 2, 9500, 900);
  at(83, 'final', 1, 9500, 1000);
  expect(game.games[0]!.results).toMatchObject([
    { time: 40, ball: 9500, ball_time: 40 },
    { time: 30, ball: 800, ball_time: 20 },
  ]);
});

test('without a launch in sight balls are not counted', () => {
  game.queue = [0, 1];
  feed([0, 0]);
  feed([9000, 0]);
  feed([9000, 900], 'play', 2);
  feed([9000, 1000], 'final');
  expect(rated(0)).toEqual([[0, 9000, 7], [1, 1000, 1]]);
  for (const r of game.games[0]!.results) expect([r.time, r.ball, r.ball_time]).toEqual([0, 0, 0]);
});

// REQ:FR-27 with CODE = EXTENDED the machine shows the awards of the skill shot before a launch, and the score in between
test('EXTENDED: play time and best ball', () => {
  game.queue = [0, 1];
  const at = (second: number, ball: number, active: number, ...scores: number[]) => {
    clock = second;
    for (let i = 0; i < 2; i++) game.update({ screen: 'play', scores: { 1: scores[0]!, 2: scores[1]! }, active, ball });
  };
  const wait = (second: number) => {
    clock = second;
    game.wait();
  };
  wait(1);
  wait(5);
  at(7, 1, 1, 0, 0); // the score in between: still waiting
  wait(9);
  expect(game.kit).toBe(false);
  wait(10); // launched
  at(12, 1, 1, 500, 0);
  at(40, 1, 1, 9000, 0);
  at(50, 1, 2, 9500, 0); // bonus counted, next player
  wait(52);
  wait(55);
  at(58, 1, 2, 9500, 700);
  at(60, 1, 2, 9500, 750);
  wait(75); // extra ball, or the machine skipped the score: only the time counts
  wait(80);
  at(82, 1, 2, 9500, 900);
  wait(95); // straight to the next player: the old score of player 1 is known
  wait(99);
  at(103, 2, 1, 9700, 1000);
  clock = 120;
  feed([20000, 1000], 'final');
  expect(game.games[0]!.results).toMatchObject([
    { time: 61, ball: 10500, ball_time: 40 },
    { time: 35, ball: 750, ball_time: 20 },
  ]);
  expect(game.games[0]!.kit).toBe(false);
});

test('EXTENDED: balls that passed without a readable score are in nobody\'s best ball', () => {
  game.queue = [0, 1];
  feed([0, 0]);
  for (clock = 1; clock <= 5; clock++) game.wait();
  clock = 10;
  feed([500, 0]);
  for (const second of [30, 60, 90]) {
    clock = second;
    game.wait();
  }
  clock = 120;
  feed([9000, 700], 'final');
  expect(game.games[0]!.results).toMatchObject([{ time: 25, ball: 500, ball_time: 25 }, { score: 700 }]);
});

test('EXTENDED: alone, and a late player', () => {
  const at = (second: number, ball: number, score: number) => {
    clock = second;
    for (let i = 0; i < 2; i++) game.update({ screen: 'play', scores: { 1: score }, active: 1, ball });
  };
  at(0, 1, 0);
  for (let s = 1; s <= 25; s++) {
    if (s > 9 && s % 10 < 3) at(s, 1, 0);
    else {
      clock = s;
      game.wait();
    }
    expect(game.late()).toBe(s >= 21 ? 1 : null);
  }
  at(27, 1, 300);
  expect(game.late()).toBeNull();
  at(35, 2, 1000); // the next ball is up
  clock = 40;
  game.wait();
  at(42, 2, 1400);
  clock = 50;
  feed([3000], 'final');
  game.assign(1, 0);
  expect(game.games[0]!.results).toMatchObject([{ time: 20, ball: 2000, ball_time: 10 }]);
});

test('evening rating', () => {  // REQ:FR-23,FR-25
  playWith([0, 1, 2, null], 100, 300, 200, 50); // player 4 is a guest without a name
  expect(rated(0)).toEqual([[1, 300, 7], [2, 200, 5], [0, 100, 3]]);
  expect(game.cheer).toMatchObject({ kind: 'win', name: 'Player 2' });
  game.newGame();
  feed([100, 300, 200, 50]); // the old scores show up again
  feed([100, 300, 200, 50], 'final');
  expect(game.games.length).toBe(1);
  playWith([0, 1], 500, 500); // a tie shares the first place
  expect(rated(1)).toEqual([[0, 500, 7], [1, 500, 7]]);
  const win = game.cheer;
  playWith([null, 1, 2], 900, 100, 50); // the guest wins, so nobody is cheered as winner
  expect(rated(2)).toEqual([[1, 100, 4], [2, 50, 1]]);
  expect(game.cheer).toBe(win);
  playWith([4], 700); // alone: counts as played, no points
  expect(rated(3)).toEqual([[4, 700, 0]]);
  game.deleteGame(game.games[0]!.id);
  expect(game.games.length).toBe(3);
  expect(make(game.saved()).games).toEqual(game.games);
});

const onlyActive = (...users: number[]) => game.users.forEach((_, u) => game.editUser(u, { here: users.includes(u) }));

// REQ:FR-57
test('who is switched off stays off on the next day and keeps the high score', () => {
  playWith([0, 1, 7], 100, 200, 300);
  game.setQueue(7, true);
  game.editUser(7, { here: false });
  expect(game.queue).toEqual([]);
  day = '2099-01-01';
  play(10, 20, 30);
  expect(game.slots).toMatchObject({ 1: 0, 2: 1 });
  expect(game.slots[3]).not.toBe(7); // not taken over from the last game either
  expect(game.games.length).toBe(1);
  game = make(game.saved());
  expect(game.view().here).not.toContain(7);
  expect(game.users[7]!.highscore).toBe(300);
  game.assign(4, 7);
  expect(game.view().here).toContain(7); // back again
});

test('no two people have the same name', () => {
  game.addUser('Anna');
  expect(() => game.addUser(' anna ')).toThrow('nameTaken');
  expect(() => game.editUser(0, { name: 'ANNA' })).toThrow('nameTaken');
  expect(() => game.editUser(1, { name: 'Player 1' })).toThrow('nameTaken');
  game.editUser(10, { name: 'anna' }); // their own
  expect(game.users.map((u) => u.name)).toEqual([...Array.from({ length: 10 }, (_, i) => `Player ${i + 1}`), 'anna']);
});

// REQ:FR-59
test('tells games with the Lyman Sheats upgrade from others', () => {
  start(0, 1);
  feed([0, 0], 'skill');
  expect(game.view().kit).toBe(true);
  feed([500, 0], 'final', 1, 4);
  expect(game.games.at(-1)!.kit).toBe(true);
  expect(game.users[0]!.kit).toBe(true);
  start(0, 1);
  feed([900, 0]);
  expect(game.kit).toBeUndefined(); // the first ball does not prove it yet
  feed([900, 50], 'play', 2);
  expect(game.kit).toBe(false);
  feed([900, 50], 'final', 1, 4);
  expect(game.games.at(-1)!.kit).toBe(false);
  expect(game.users[0]).toMatchObject({ highscore: 900, kit: false });
  expect(game.users[1]!.kit).toBe(false);
  start(0, 1);
  feed([10, 0]);
  game.note('mug'); // only the upgrade has it
  expect(game.kit).toBe(true);
});

test('says nothing about the upgrade when the start was not seen', () => {
  feed([700, 900]);
  game.count();
  feed([800, 900], 'play', 2);
  feed([800, 950], 'play', 1);
  feed([850, 950], 'play', 2);
  expect(game.kit).toBeUndefined();
  feed([850, 950], 'final', 1, 4);
  expect(game.games[0]).not.toHaveProperty('kit');
});

test('the next round takes those who waited', () => {  // REQ:FR-24
  onlyActive();
  expect(() => game.nextRound()).toThrow('nobodyHere');
  onlyActive(0, 1, 2, 3, 4, 5);
  const rounds = [];
  for (let n = 0; n < 3; n++) {
    game.nextRound();
    play(1000 + n, 2000, 3000, 4000);
    rounds.push(Object.values(game.slots));
  }
  expect(rounds).toEqual([[0, 1, 2, 3], [4, 5, 0, 1], [2, 3, 4, 5]]);
  for (const u of [0, 2, 3, 4]) game.editUser(u, { here: false });
  game.nextRound();
  expect(game.queue).toEqual([1, 5]);
  start(1, 0);
  game.nextRound(); // also while a game is running: those who play now come last
  expect(game.queue).toEqual([5, 0, 1]);
});

// REQ:FR-81
test.each(['play', 'skill', 'final'] as const)('switched on, the machine shows the last game again (%s): it counts for nobody', (screen) => {
  start(3);
  feed([5000]);
  game = make(game.saved()); // the app was closed during a game
  game.switchedOn();
  feed([6999740], screen, 1, 20);
  feed([0], 'final', 1, 4);
  feed([6999740], screen, 1, 20);
  expect([game.view().today, game.users[3]!.highscore, game.games]).toEqual([{ 3: 5000 }, 5000, []]);
  feed([0], 'play', 1, NEW_GAME_READINGS + 1);
  feed([5188770]);
  feed([14751870], 'final');
  expect([game.view().today, game.games.length]).toEqual([{ 3: 14751870 }, 1]);
});
test('a game goes on after a restart of the app as soon as a score moves', () => {  // REQ:FR-13,FR-81
  start(3);
  feed([5000]);
  game = make(game.saved());
  game.switchedOn();
  feed([5000]);
  feed([5100]);
  feed([9000], 'final');
  expect(rated(0)).toEqual([[3, 9000, 0]]);
});

test('nothing counts without a start', () => {  // REQ:FR-6
  game.queue = [0, 1];
  feed([700, 900]); // the app started in the middle of a game
  expect(game).toMatchObject({ running: false, missed: true, scores: { 1: 700, 2: 900 } });
  game.assign(1, 5);
  feed([800, 900], 'final');
  expect(game).toMatchObject({ games: [], missed: false });
  expect(game.users[5]!.highscore).toBe(0);
  feed([0, 0], 'final', 1, 9); // shown after switching on
  expect(game.running).toBe(false);
  feed([0, 0]);
  expect(game).toMatchObject({ running: true, slots: { 1: 0, 2: 1, 3: null, 4: null } });
});

test('a start without zeros: the first picture of a game with CODE = EXTENDED', () => {
  game.queue = [2, 3];
  feed([44060, 0]);
  expect(game).toMatchObject({ running: true, slots: { 1: 2, 2: 3 } });
});

test('a missed start can be counted', () => {  // REQ:FR-6
  feed([700, 900]);
  game.count();
  game.assign(2, 3);
  feed([800, 990], 'final');
  expect(rated(0)).toEqual([[3, 990, 7]]);
  game.count(); // nothing to count any more
  expect(game.slots[2]).toBe(3);
});

test('the last result is no new game', () => {  // REQ:FR-6
  playWith([0, 1], 100, 200);
  feed([100, 200]);
  expect(game).toMatchObject({ running: false, missed: false });
});

test('the queue fills the next games', () => {  // REQ:FR-28
  for (const u of [4, 5, 6, 7, 8]) game.setQueue(u, true);
  game.setQueue(5, true); // once is enough
  game.setQueue(8, false);
  feed([0]);
  expect(game.slots).toEqual({ 1: 4, 2: null, 3: null, 4: null });
  feed([0, 0]); // a second player pressed start
  expect(game).toMatchObject({ slots: { 1: 4, 2: 5 }, queue: [6, 7] });
  game.assign(2, null);
  feed([10, 0]);
  expect(game.slots[2]).toBeNull(); // taken off by hand
  game.setQueue(4, true); // plays again later
  feed([50, 60], 'final');
  expect(game.slots[1]).toBe(4);
  feed([0, 0, 0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game).toMatchObject({ slots: { 1: 6, 2: 7, 3: 4, 4: null }, queue: [] });
  game.setQueue(9, true);
  expect(make(game.saved()).queue).toEqual([9]);
  expect(() => game.setQueue(10, true)).toThrow('unknown');
});

test('places in the next game are swapped and filled while a game runs', () => {  // REQ:FR-46
  feed([0, 0]);
  const playing = structuredClone(game.slots);
  for (const u of [4, 5, 6]) game.setQueue(u, true);
  game.placeNext(4, 2); // swaps with 6
  expect(game.queue).toEqual([6, 5, 4]);
  game.placeNext(7, 1); // new: the others move back, nobody is lost
  expect(game.queue).toEqual([6, 7, 5, 4]);
  game.placeNext(6, 9); // behind the end: the last place
  expect(game.queue).toEqual([4, 7, 5, 6]);
  expect(game.slots).toEqual(playing);
  expect(() => game.placeNext(99, 0)).toThrow('unknown');
  expect(() => game.placeNext(4, -1)).toThrow('unknown');
  feed([50, 60], 'final');
  feed([0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game).toMatchObject({ slots: { 1: 4, 2: 7 }, queue: [5, 6] });
});

test('without a queue the last players stay', () => {  // REQ:FR-28
  playWith([4, 5, 6], 500, 900, 100);
  feed([0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game.slots).toEqual({ 1: 4, 2: 5, 3: null, 4: null });
  onlyActive(4, 5, 6);
  game.nextRound();
  expect(game.queue).toEqual([6, 4, 5]); // user 6 does not play this time
  feed([700, 50], 'final');
  expect(rated(1)).toEqual([[4, 700, 7], [5, 50, 1]]);
  feed([0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game.slots).toEqual({ 1: 6, 2: 4, 3: null, 4: null });
  feed([0, 0, 0]); // the queue has one more
  expect(game).toMatchObject({ slots: { 3: 5 }, queue: [] });
});

test('a short queue is filled up', () => {  // REQ:FR-28
  playWith([4, 5, 6], 500, 900, 100);
  playWith([7], 300);
  game = make(game.saved());
  game.setQueue(5, true);
  feed([0, 0, 0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game.slots).toEqual({ 1: 5, 2: 7, 3: 6, 4: 4 });
  game.assign(2, null); // a guest
  feed([10, 20, 30, 40], 'final');
  feed([0, 0], 'play', 1, NEW_GAME_READINGS + 1);
  expect(game.slots).toEqual({ 1: 5, 2: null, 3: null, 4: null });
});

test('a name added after the end', () => {  // REQ:FR-28
  playWith([null, 0], 500, 900);
  game.assign(1, 3);
  expect(rated(0)).toEqual([[0, 900, 7], [3, 500, 1]]);
  game.assign(2, 4); // it was not user 0
  expect(rated(0)).toEqual([[4, 900, 7], [3, 500, 1]]);
  expect(game.view().today).toEqual({ 3: 500, 4: 900 });
  expect(game.users[0]!.highscore).toBe(0);
  game.slots = { 1: null, 2: null, 3: null, 4: null };
  play(1, 2);
  expect(game.users[4]!.highscore).toBe(900);
  expect(game.games[1]!.results).toEqual([]);
  game.editGame(game.games[1]!.id, [{ user: null, score: 1 }, { user: 4, score: 2 }]);
  expect(rated(1)).toEqual([[4, 2, 7]]);
});

test('correct a finished game', () => {  // REQ:FR-29
  playWith([0, 1, null], 500, 900, 100);
  playWith([0], 700);
  const { id } = game.games[0]!;
  game.editGame(id, [{ user: 1, score: 90 }, { user: 2, score: 500 }, { user: null, score: 100 }]);
  expect(rated(0)).toEqual([[2, 500, 7], [1, 90, 1]]);
  expect(game.view().today).toEqual({ 0: 700, 1: 90, 2: 500 });
  const rows = [{ user: 2, score: 500 }, { user: 1, score: 90 }];
  for (const wrong of [rows, [...rows, { user: 1, score: 5 }], [...rows, { user: 10, score: 5 }], [...rows, { user: 3, score: -1 }]]) expect(() => game.editGame(id, wrong)).toThrow('unknown');
  expect(() => game.editGame(1, rows)).toThrow('unknown');
  game.deleteGame(id);
  expect(game.view().today).toEqual({ 0: 700 });
});

test('names and high scores can be edited', () => {  // REQ:FR-10
  game.editUser(1, { name: '  Anna  ', highscore: 500 });
  expect(game.users[1]).toMatchObject({ name: 'Anna', highscore: 500 });
  game.editUser(1, { name: ' ', highscore: -5 });
  expect(game.users[1]).toMatchObject({ name: 'Player 2', highscore: 0 });
  expect(() => game.editUser(10, { name: 'Too many' })).toThrow('unknown');
  game.editUser(2, { highscore: 700 });
  game.resetHighscores();
  expect(new Set(game.users.map((u) => u.highscore))).toEqual(new Set([0]));
});

test('a user holds one player', () => {  // REQ:FR-8
  game.assign(1, 0);
  game.assign(2, 0);
  expect(game.slots).toEqual({ 1: null, 2: 0, 3: null, 4: null });
  expect(() => game.assign(5, 0)).toThrow('unknown');
});

test('the day changes at 6 in the morning', () => {
  expect(playingDay(new Date(2026, 11, 24, 5, 59))).toBe('2026-12-23');
  expect(playingDay(new Date(2026, 11, 24, 6))).toBe('2026-12-24');
});

test('titles belong to the player and stay with the game', () => {  // REQ:FR-39,FR-54
  game.note('lock_lit'); // nobody plays
  start(0, 1);
  feed([10, 0]);
  for (const sign of ['lock_lit', 'lock_lit', 'multiball', 'jackpot', 'multiball', 'jackpot', 'gun_won', 'partner', 'gun_won', 'partner']) game.note(sign);
  feed([10, 20], 'play', 2);
  game.note('bounty_lit');
  const first = ['lock_lit', 'multiball', 'jackpot', 'gun_won', 'partner'];
  expect(game.view().signs).toEqual({ 1: first, 2: ['bounty_lit'] });
  expect(make(game.saved()).view().signs).toEqual(game.view().signs);
  feed([10, 20], 'final', 1, 4);
  const signs = () => Object.fromEntries(game.games[0]!.results.map((r) => [r.user, r.signs]));
  expect(signs()).toEqual({ 0: first, 1: ['bounty_lit'] });
  game.editGame(game.games[0]!.id, [{ user: 1, score: 30 }, { user: 0, score: 30 }]);
  expect(signs()).toEqual({ 0: first, 1: ['bounty_lit'] });
});

// REQ:FR-64
test('a knockout survives a restart, follows corrections and ends with the day', () => {
  for (const u of [3, 4, 5, 6, 7, 8, 9]) game.editUser(u, { here: false });
  playWith([0, 1], 100, 200);
  game.startKnockout(1);
  expect(game.view().knockout!.list.map((p) => p.strikes)).toEqual([0, 0, 0]);
  playWith([0, 1], 300, 200);
  expect(game.view().knockout!.list.find((p) => p.out)!.user).toBe(1);
  game.nextRound();
  expect(game.queue).toEqual([2, 0]);
  game = make(game.saved());
  game.editGame(game.games.at(-1)!.id, [{ user: 0, score: 100 }, { user: 1, score: 200 }]);
  expect(game.view().knockout!.list.find((p) => p.out)!.user).toBe(0);
  expect(() => game.startKnockout(6)).toThrow('unknown');
  day = '2026-01-02';
  game.startKnockout(2); // before the first game of the evening
  playWith([1, 2], 700, 100);
  expect(game.view().knockout!.list.at(-1)).toEqual({ user: 2, strikes: 1, out: false });
  day = '2026-01-03';
  playWith([1, 2], 700, 100);
  expect(game.view().knockout).toBeUndefined();
});
