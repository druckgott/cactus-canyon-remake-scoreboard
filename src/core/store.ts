// Everything that survives a restart, in one JSON file.
import { randomInt } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { CaptureSettings } from '../server/api.ts';
import type { CoachSettings, Tally } from './coach.ts';
import type { Character } from './characters.ts';
import type { SavedGame } from './game.ts';
import type { MachineChampion } from './machineLists.ts';

export interface Data {
  pin: string;
  game?: SavedGame;
  capture?: CaptureSettings;
  coach?: CoachSettings;
  character?: Character;
  machineChampions?: MachineChampion[]; // the machine's own lists, as last seen. REQ:FR-60
  machineHistory?: MachineChampion[]; // the best entry ever seen per list and initials. REQ:FR-62
  shared?: { all: boolean; at?: number; goals?: Tally }; // the numbers of everyone who shares, as last loaded. REQ:FR-53
}

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export class Store {
  readonly data: Data;
  private readonly file: string;
  private written = '';

  constructor(file: string) {
    this.file = file;
    let found: Partial<Data> = {};
    try {
      this.written = readFileSync(file, 'utf8');
      found = JSON.parse(this.written) as Partial<Data>;
    } catch (e) {
      // no file yet is fine; a broken one must not be overwritten silently
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    this.data = { ...found, pin: found.pin ?? String(randomInt(1_000_000)).padStart(6, '0') };
    this.save();
  }

  save(values: Partial<Data> = {}) {
    Object.assign(this.data, values);
    const text = JSON.stringify(this.data, null, 2);
    if (text === this.written) return;
    writeFileSync(`${this.file}.tmp`, text, { mode: 0o600 }); // replaced in one step, so a crash never leaves half a file
    for (const wait of [50, 100, 200, 400, 0]) {
      try {
        renameSync(`${this.file}.tmp`, this.file);
        break;
      } catch (e) {
        if (!wait) throw e;
        pause(wait); // a virus scanner holds the file for a moment
      }
    }
    this.written = text;
  }
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Names, high scores and games of the evening from the state.json of the first version in Python; null if it is something else. */
export function fromPython(text: string): Partial<SavedGame> | null {
  try {
    const { game } = JSON.parse(text) as { game: SavedGame };
    const users = game.users.map(({ name, color, highscore }) => ({ name, color, highscore }));
    if (users.length !== 10 || !users.every((u) => typeof u.name === 'string' && /^#[0-9a-f]{6}$/i.test(u.color) && isNumber(u.highscore))) return null;
    const user = (u: unknown) => isNumber(u) && u in users;
    const games = (game.games ?? []).map((g) => ({
      id: Math.round(g.id * 1000), // seconds there, milliseconds here
      results: g.results.map(({ user, score, points, won, time, ball, ball_time }) => ({ user, score, points, won: won === true, ...(isNumber(time) && isNumber(ball) && isNumber(ball_time) && { time, ball, ball_time }) })),
      guests: (g.guests ?? []).filter(isNumber),
    }));
    if (!games.every((g) => isNumber(g.id) && g.results.every((r) => user(r.user) && isNumber(r.score) && isNumber(r.points)))) return null;
    const today = Object.fromEntries(Object.entries(game.today ?? {}).filter(([u, s]) => user(Number(u)) && isNumber(s)));
    const slots = Object.fromEntries([1, 2, 3, 4].map((p) => [p, user(game.slots?.[p]) ? game.slots[p]! : null]));
    return { users, queue: (game.queue ?? []).filter(user), games, today, slots, day: String(game.day ?? ''), here: (game.here ?? []).filter(user) };
  } catch {
    return null;
  }
}
