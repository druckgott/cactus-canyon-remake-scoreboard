// An invented evening that plays by itself, to try the app without a machine. All names and scores are made up. REQ:FR-66
import type { Reading } from './dmd.ts';
import { gameRows, rate, type KeptGame, type SavedGame } from './game.ts';
import type { MachineChampion } from './machineLists.ts';

export const TICKS = 4; // readings per second
const PEOPLE = [['Anna', '#FF3B30'], ['Ben', '#34C759'], ['Carla', '#007BFF'], ['David', '#AF52DE'], ['Emma', '#FF9500']] as const;
const BALLS = 3;
const PAUSE = 12; // seconds the result stays before the next game
const LATE = 24; // seconds one player lets the others wait in every game, so the call shows
/** What happens on a ball, in the order the machine shows it. */
const STORIES = [
  ['quick', 'lock_lit'],
  ['bounty_lit', 'bounty', 'mug'],
  ['lock_lit', 'locked', 'multiball', 'jackpot', 'jackpot'],
  ['marksman', 'gun_lit', 'gun', 'gun_won', 'deputy'],
  ['saloon_lit', 'saloon', 'bart', 'bart_won'],
  ['extra_lit', 'extra', 'quick'],
  ['polly_saved', 'showdown'],
  ['combos'],
  [],
];
type Random = () => number;
const below = (random: Random, n: number) => Math.floor(random() * n);

export interface Tick {
  reading: Reading;
  sign?: string;
}
/** One game as the app reads it: a tick is a quarter of a second. */
export function* demoGame(players: number, random: Random = Math.random): Generator<Tick, void> {
  const scores: Record<number, number> = Object.fromEntries(Array.from({ length: players }, (_, i) => [i + 1, 0]));
  const reading = (screen: Reading['screen'], active: number | null, ball: number | null): Reading => ({ screen, scores: { ...scores }, active, ball });
  const slow = `${1 + below(random, players)}-2`;
  for (let ball = 1; ball <= BALLS; ball++)
    for (let player = 1; player <= players; player++) {
      const wait = `${player}-${ball}` === slow ? LATE : 3;
      for (let i = 0; i < wait * TICKS; i++) yield { reading: reading('skill', player, ball) };
      const story = STORIES[below(random, STORIES.length)]!;
      const hits = story.length + 4 + below(random, 6);
      for (let hit = 0; hit < hits; hit++) {
        scores[player]! += (1 + below(random, 90)) * 10_000 * (hit < story.length ? 4 : 1);
        for (let i = 0; i < TICKS; i++) yield { reading: reading('play', player, ball), ...(i === 2 && story[hit] && { sign: story[hit] }) };
      }
    }
  for (let i = 0; i < PAUSE * TICKS; i++) yield { reading: reading('final', null, null) };
}

/** Finished games, so every page has something to show. */
function finished(id: number, day: string, random: Random): KeptGame {
  const users = PEOPLE.map((_, user) => user).sort(() => random() - 0.5).slice(0, 3 + below(random, 2));
  const rows = users.map((user) => {
    const signs = Array.from({ length: BALLS }, () => STORIES[below(random, STORIES.length)]!).flat();
    const ball = (200 + below(random, 900)) * 10_000;
    const ball_time = 20 + below(random, 70);
    return { user, score: ball + (300 + below(random, 1500)) * 10_000, ball, ball_time, time: ball_time * 2 + below(random, 40), signs };
  });
  return { id, day, kit: true, results: rate(rows).results.map((r) => ({ ...r, name: PEOPLE[r.user]![0] })) };
}

/** The same start every time; only what is played from then on differs. */
export function demoEvening(today: string, now = Date.now()): { game: Partial<SavedGame>; kept: KeptGame[]; champions: MachineChampion[] } {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const DAY = 86_400_000;
  const before = (days: number) => new Date(Date.parse(today) - days * DAY).toISOString().slice(0, 10);
  const kept = [200, 60, 7].flatMap((days) => Array.from({ length: 5 }, (_, i) => finished(now - days * DAY + i * 900_000, before(days), random)));
  const games = Array.from({ length: 3 }, (_, i) => finished(now - (3 - i) * 900_000, today, random));
  const best = (all: KeptGame[], user: number) => Math.max(0, ...all.flatMap((g) => gameRows(g).flatMap((r) => (r.user === user ? r.score : []))));
  const champions: MachineChampion[] = [
    { list: 'grand', initials: 'ANN', value: 48_250_000 },
    { list: 'high1', initials: 'BEN', value: 39_100_000 },
    { list: 'mugs', initials: 'CAR', value: 14 },
    { list: 'stampede', initials: 'ANN', value: 9_400_000 },
    { list: 'shootout', initials: 'ZOE', value: 187 },
  ];
  return {
    game: {
      users: PEOPLE.map(([name, color], user) => ({ name, color, highscore: best([...kept, ...games], user), kit: true, initials: [name.slice(0, 3).toUpperCase()] })),
      day: today,
      today: Object.fromEntries(PEOPLE.flatMap((_, user) => (best(games, user) ? [[user, best(games, user)]] : []))),
      games: games.map(({ id, kit, results }) => ({ id, kit: !!kit, results: results.map(({ user, score, points, won, time, ball, ball_time, signs }) => ({ user, score, points, won, time: time!, ball: ball!, ball_time: ball_time!, signs: signs! })) })),
      queue: [0, 1, 2],
    },
    kept,
    champions,
  };
}

/** How many play next: whoever waits, else three. */
export const demoPlayers = (queue: number, here: number) => Math.min(4, here, queue ? Math.max(2, queue) : 3);
