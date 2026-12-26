// The server of the app. Everyone in the network may watch; operating needs the PIN; only the page on this computer,
// which gets a new key at every start, reads the picture and changes settings.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { COACH, goalsOf, OFTEN, REACH, WHEN, type CoachChoice, type CoachSettings, type NextGoal, type Tally } from '../core/coach.ts';
import { demoEvening, demoGame, demoPlayers, TICKS } from '../core/demo.ts';
import type { Area, Reading } from '../core/dmd.ts';
import { CHARACTERS, type Character } from '../core/characters.ts';
import { allGames, careers, type Career } from '../core/history.ts';
import { MACHINE_LISTS, remember, type MachineChampion, type MachineList } from '../core/machineLists.ts';
import { readTally, SHARED_FILE, shareUrl } from '../core/share.ts';
import { SIGNS } from '../core/signs.ts';
import { Game, playingDay, Refused, type GameView, type KeptGame, type SavedGame } from '../core/game.ts';
import type { Paths } from '../core/paths.ts';
import { fromPython, Store, type Data } from '../core/store.ts';
import { answerMcp } from './mcp.ts';
import { loadVoice, type Lang, type Voice } from './voice.ts';
import { loadPackage, packageReady } from './voicePackage.ts';
import { PIN_HEADER, TOKEN_HASH, TOKEN_HEADER, withPrefs, type AppUpdateView, type ErrorCode, type LicensesView, type LogEvent, type PrefsView, type Report, type StateView } from './api.ts';

export const PORT = 8050; // the same address every evening, so the phones find it again
const NO_SIGNAL_AFTER = 3000;
const SWITCHED_OFF_AFTER = 10_000; // a shorter gap is a loose cable, not the machine
const SAVE_EVERY = 5000;
const LOG_LINES = 200;
const MAX_FILE = 8 * 1024 ** 3;
const SPOKEN = 40; // announcements kept, so a second phone need not wait
const WAITING = 4; // announcements in the making; more than that would come too late anyway

export interface ServerOptions {
  paths: Paths;
  port?: number;
  host?: string;
  staticDir?: string;
  licensesFile?: string;
  voiceDir?: string; // the characters and polyg2p
  loadVoice?: typeof loadVoice; // tests
  debugIds?: boolean;
  appUpdates?: AppUpdates; // desktop app only
  fetch?: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
}
/** The desktop app's own updates: the newer release found, and installing it where the app can do that itself. REQ:FR-56 */
export interface AppUpdates {
  view: () => AppUpdateView | undefined;
  checkedAt: () => number | undefined;
  check: () => Promise<void>;
  onChange: (fn: () => void) => void;
  install: () => Promise<void>;
}
export interface RunningServer {
  url: string;
  token: string;
  open: string; // address with the key behind #, which the browser never sends to the server
  close: () => Promise<void>;
}

class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  constructor(status: number, code: ErrorCode, message: string = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const invalid = (message: string) => new HttpError(400, 'invalidRequest', message);

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const hostName = (host = '') => URL.parse(`http://${host}`)?.hostname ?? '';
const isLocal = (name: string) => name === 'localhost' || name === '127.0.0.1';
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function bytes(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    if ((size += c.length) > limit) throw new HttpError(413, 'invalidRequest', 'Request too large.');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const text = (await bytes(req, 1024 * 1024)).toString('utf8');
  try {
    const v: unknown = JSON.parse(text || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // below
  }
  throw invalid('Not a JSON object.');
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isScore = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const INITIALS = /^[A-Z ]{0,3}$/;
const isMachineChampion = (v: unknown) => isObject(v) && MACHINE_LISTS.includes(v.list as MachineList) && typeof v.initials === 'string' && INITIALS.test(v.initials) && isScore(v.value);
function isReading(v: unknown): v is Reading {
  if (!isObject(v) || !['play', 'skill', 'final'].includes(v.screen as string) || !isObject(v.scores)) return false;
  const players = Object.keys(v.scores);
  const inGame = v.active === null || (typeof v.active === 'number' && String(v.active) in v.scores);
  return players.length > 0 && players.length <= 4 && players.every((p, i) => p === String(i + 1)) && Object.values(v.scores).every(isScore) && inGame && (v.ball === null || isScore(v.ball));
}
/** Games of earlier evenings. A line that a crash cut off is skipped. REQ:FR-48,FR-49 */
function readKept(file: string): Map<number, KeptGame> {
  const games = new Map<number, KeptGame>();
  if (!existsSync(file)) return games;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      const g = JSON.parse(line) as KeptGame;
      if (Array.isArray(g.results)) games.set(g.id, g);
    } catch {
      // the empty last line, too
    }
  }
  return games;
}
const isArea = (v: unknown): v is Area =>
  Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) && v[0] >= 0 && v[1] >= 0 && v[2] >= 0.1 && v[3] >= 0.1 && v[0] + v[2] <= 1.02 && v[1] + v[3] <= 1.02;

const lanAddresses = () =>
  Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.'))); // the home network before virtual ones

const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_');

export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const token = randomBytes(24).toString('base64url');
  const store = new Store(o.paths.state);
  let prefs: PrefsView = existsSync(o.paths.settings) ? ((JSON.parse(readFileSync(o.paths.settings, 'utf8')) as { ui?: PrefsView }).ui ?? {}) : {};
  const log: StateView['log'] = [];
  // REQ:FR-76
  const note = (event: LogEvent, detail?: string) => {
    log.push({ time: Date.now(), event, ...(detail && { detail }) });
    if (log.length > LOG_LINES) log.shift();
  };
  // One line per game. A game can appear twice after a crash or an import; its id tells. REQ:FR-48
  const keep = (games: KeptGame[]) => {
    appendFileSync(o.paths.games, games.map((g) => `${JSON.stringify(g)}\n`).join(''), { mode: 0o600 });
    for (const g of games) liveKept.set(g.id, g);
  };
  const liveKept = readKept(o.paths.games);
  let kept = liveKept;
  const realGame = (saved?: Partial<SavedGame>) => new Game(saved, note, undefined, undefined, keep);
  let live = realGame(store.data.game);
  let game = live;
  let machineChampions = store.data.machineChampions ?? [];
  let machineHistory = remember(store.data.machineHistory ?? [], machineChampions);
  let source = '';
  let reading: Reading | null = null;
  let seenAt = 0;
  let machineAt = 0; // when the machine was last seen, also by another page
  let capturer = ''; // REQ:FR-77
  let port = 0;
  let recording: { id: string; file: string } | undefined;
  const test = () => game !== live;
  // The demo has its own of everything the pages can change, but the PIN and the camera. REQ:FR-66
  let demo: { data: Partial<Data>; tick: () => Reading['screen']; timer: ReturnType<typeof setInterval> } | undefined;
  const data = (): Partial<Data> => demo?.data ?? store.data;
  const keepData = (values: Partial<Data>) => void (demo ? Object.assign(demo.data, values) : store.save(values));
  const save = () => store.save({ game: live.saved() });

  // --- live state and video for every open page ---
  const clients = new Map<ServerResponse, boolean>(); // connection -> page on this computer
  const viewers = new Set<ServerResponse>();
  let everKit = false; // the Lyman Sheats upgrade runs: without it the machine shows no scores before the ball
  // ONNX Runtime has no version for Macs with an Intel processor. REQ:FR-52
  const canSpeak = !!o.voiceDir && !(process.platform === 'darwin' && process.arch === 'x64');
  let loading: number | undefined; // percent of the voice package
  const stop = new AbortController();
  let voice: Promise<Voice> | undefined;
  const spoken = new Map<string, Promise<Buffer>>();
  let last: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  const prepareVoice = () => void voice?.then((v) => v.prepare(data().character ?? 'announcer')).catch(() => {}); // speaking reports it
  const wakeVoice = () => {
    voice ??= (o.loadVoice ?? loadVoice)(o.paths.voices, o.voiceDir!);
    voice.catch((e: unknown) => {
      console.error(e);
      voice = undefined;
    });
    prepareVoice();
    return voice;
  };
  if (canSpeak && packageReady(o.paths.voices)) void wakeVoice(); // it takes seconds, the first name should not wait
  /** One text at a time; the same text for several devices is made once. REQ:FR-52 */
  const speech = (said: string, lang: Lang) => {
    const character = data().character ?? 'announcer';
    const key = `${character} ${lang} ${said}`;
    const known = spoken.get(key);
    if (known) return known;
    if (!canSpeak || !packageReady(o.paths.voices)) throw new HttpError(404, 'noVoice', 'The voice package is missing.');
    if (waiting >= WAITING) throw new HttpError(503, 'noVoice', 'Too many announcements at once.');
    waiting++;
    const sound = last.then(async () => (await wakeVoice()).say(said, lang, character));
    last = sound.catch(() => spoken.delete(key)).finally(() => waiting--);
    spoken.set(key, sound);
    if (spoken.size > SPOKEN) spoken.delete(spoken.keys().next().value!);
    return sound;
  };
  let goals: { key: string; list: NextGoal[]; own: Tally; careers: Career[] } | undefined;
  /** REQ:FR-49,FR-53 */
  const coach = (s: GameView): Pick<StateView, 'coach' | 'shared' | 'careers'> => {
    const { all = false, at, goals: others } = data().shared ?? {};
    const settings = data().coach ?? COACH;
    if (!demo) everKit ||= reading?.screen === 'skill' || [...s.games, ...kept.values()].some((g) => g.kit ?? g.results.some((r) => r.time));
    const kit = s.kit ?? (!!demo || everKit);
    const { users, games, players, running, signs } = s;
    const key = JSON.stringify([users.map((u) => u.name), games, players.map((p) => [p.user, p.score !== null]), running, signs, kept.size, settings, kit, all, at]);
    if (goals?.key !== key) {
      const { goals: list, own } = goalsOf(s, [...kept.values()], settings, kit, all ? others : undefined);
      goals = { key, list, own, careers: careers(allGames(s, [...kept.values()])) };
    }
    const counted = goals.own.lock!.games;
    return { careers: goals.careers, coach: { ...settings, goals: goals.list }, shared: { all, ...(at && { at }), games: counted, ...(counted && !demo && { url: shareUrl(goals.own) }) } };
  };
  const view = (local: boolean, s = game.view()): StateView => ({
    ...s,
    ...coach(s),
    character: data().character ?? 'announcer',
    ...(canSpeak && { voice: { ready: packageReady(o.paths.voices), ...(loading !== undefined && { percent: loading }) } }),
    local,
    test: test() && !demo,
    demo: !!demo,
    signal: Date.now() - seenAt < NO_SIGNAL_AFTER,
    phone: !game.guessKit,
    source,
    reading,
    machineChampions,
    machineHistory,
    capture: store.data.capture ?? {},
    capturer,
    watched: viewers.size > 0,
    log,
    addresses: lanAddresses().map((a) => `http://${a}:${port}`),
    ...(local && { pin: store.data.pin, appUpdate: o.appUpdates?.view(), ...(o.appUpdates && { updateCheck: { at: o.appUpdates.checkedAt() } }) }),
    debugIds: !!o.debugIds,
  });
  const message = (local: boolean) => `event: state\ndata: ${JSON.stringify(view(local))}\n\n`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const push = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      if (!clients.size) return;
      const text = { true: message(true), false: message(false) };
      // a phone that does not keep up skips a message instead of piling them up here
      for (const [res, local] of clients) if (!res.writableNeedDrain) res.write(text[`${local}`]);
    }, 80);
  };
  o.appUpdates?.onChange(push);
  const beat = setInterval(push, 1000); // for what only changes with time: the signal, a late player
  const saver = setInterval(save, SAVE_EVERY);

  const mayCapture = (id: unknown) => {
    if (typeof id !== 'string' || !id || id !== capturer) throw new HttpError(409, 'notCapturing', 'Another page reads the picture.');
  };
  const text = (v: unknown, max = 200) => {
    if (typeof v !== 'string' || v.length > max) throw invalid('Not a text.');
    return v;
  };
  const integer = (v: unknown) => {
    if (!Number.isSafeInteger(v)) throw invalid('Not a number.');
    return v as number;
  };

  /** The lists stand still between the games, so only a new champion is stored. A recording stores nothing. REQ:FR-60 */
  const seeChampions = (seen: MachineChampion[]) => {
    const lists = new Map(machineChampions.map((c) => [c.list, c]));
    for (const { list, initials, value } of seen) lists.set(list, { list, initials, value });
    const next = MACHINE_LISTS.flatMap((l) => lists.get(l) ?? []);
    if (JSON.stringify(next) === JSON.stringify(machineChampions)) return;
    machineChampions = next;
    machineHistory = remember(machineHistory, seen);
    if (!test()) keepData({ machineChampions, machineHistory });
  };

  /** Back to what is saved. */
  const showLive = () => {
    game = live;
    kept = liveKept;
    reading = null;
    machineChampions = store.data.machineChampions ?? [];
    machineHistory = remember(store.data.machineHistory ?? [], machineChampions);
  };
  const endDemo = () => {
    if (!demo) return;
    clearInterval(demo.timer);
    demo = undefined;
    showLive();
  };
  const startDemo = () => {
    endDemo();
    if (test()) capturer = ''; // a recording must not go on into the real game
    const evening = demoEvening(playingDay());
    let seconds = 0; // its own clock, so a game can be played to its end at once
    kept = new Map(evening.kept.map((g) => [g.id, g]));
    game = new Game(evening.game, note, () => seconds, undefined, (games) => games.forEach((g) => kept.set(g.id, g)));
    machineChampions = evening.champions;
    machineHistory = remember([], machineChampions);
    const next = () => demoGame(demoPlayers(game.queue.length, game.view().here.length));
    let plays = next();
    const tick = () => {
      let { value } = plays.next();
      if (!value) {
        plays = next();
        value = plays.next().value!;
      }
      seconds += 1 / TICKS;
      reading = value.reading;
      game.update(value.reading);
      if (value.sign) game.note(value.sign);
      return value.reading.screen;
    };
    demo = { data: { character: store.data.character }, tick, timer: setInterval(() => (tick(), push()), 1000 / TICKS) };
  };

  type Action = (b: Record<string, unknown>) => void;
  // with the PIN from any device
  const operate: Record<string, Action> = {
    login: () => {},
    assign: (b) => game.assign(integer(b.player), b.user === null ? null : integer(b.user)),
    user: (b) =>
      game.editUser(integer(b.user), {
        ...(b.name !== undefined && { name: text(b.name) }),
        ...(b.highscore !== undefined && { highscore: integer(b.highscore) }),
        ...(b.here !== undefined && { here: b.here === true }),
      }),
    'add-user': (b) => game.addUser(text(b.name)),
    initials: (b) => {
      const initials = text(b.initials);
      if (!initials.trim() || !INITIALS.test(initials)) throw invalid('No initials.');
      game.setInitials(initials, b.user === null ? null : integer(b.user));
    },
    'new-game': () => game.newGame(),
    'next-round': () => game.nextRound(),
    knockout: (b) => game.startKnockout(integer(b.strikes)),
    queue: (b) => (b.place === undefined ? game.setQueue(integer(b.user), b.on === true) : game.placeNext(integer(b.user), integer(b.place))),
    count: () => game.count(),
    'edit-game': (b) => {
      if (!Array.isArray(b.rows) || !b.rows.every((r) => isObject(r) && (r.user === null || isScore(r.user)) && isScore(r.score))) throw invalid('Not a result.');
      game.editGame(integer(b.id), b.rows as { user: number | null; score: number }[]);
    },
    'delete-game': (b) => game.deleteGame(integer(b.id)),
    'reset-highscores': () => game.resetHighscores(),
  };
  const run = (action: string, b: Record<string, unknown>) => {
    operate[action]!(b);
    if (!test()) save();
  };
  // only the page on this computer
  const own: Record<string, Action> = {
    // The newest page reads the picture. A recording gets a copy of the game, so nothing of it is saved.
    capture: (b) => {
      const id = text(b.id);
      if (!id) throw invalid('No page id.');
      const name = text(b.source);
      capturer = id;
      source = name;
      seenAt = 0;
      note('source', name);
      if (demo && b.test !== true) return; // a camera was found, the demo goes on
      endDemo();
      showLive();
      if (b.test === true) game = new Game({ ...live.saved(), scores: {}, running: false }, note);
    },
    report: (b) => {
      const { id, readings, seen, machine, signs = [], waiting, kit, champions = [] } = b as unknown as Report;
      mayCapture(id);
      if (!Array.isArray(readings) || readings.length > 100 || !readings.every(isReading) || !(seen === null || isReading(seen))) throw invalid('Not a report.');
      if (!Array.isArray(signs) || signs.length > 100 || !signs.every((s) => SIGNS.has(s))) throw invalid('Unknown titles.');
      if (!Array.isArray(champions) || champions.length > 100 || !champions.every(isMachineChampion)) throw invalid('Unknown champions.');
      if (demo) {
        if (machine === true) seenAt = Date.now();
        if (!readings.some((r) => r.screen !== 'final')) return;
        endDemo(); // someone plays at the machine: that counts
      }
      if (machine === true && !test()) {
        if (Date.now() - machineAt > SWITCHED_OFF_AFTER) game.switchedOn(); // REQ:FR-81
        machineAt = Date.now();
      }
      game.guessKit = kit === undefined;
      for (const r of readings) game.update(r);
      if (kit === true) game.kit = true;
      for (const s of signs) game.note(s);
      if (waiting === true) game.wait();
      seeChampions(champions);
      reading = seen;
      if (machine === true) seenAt = Date.now();
    },
    settings: (b) => {
      const capture = { ...store.data.capture };
      if (b.camera !== undefined) capture.camera = text(b.camera);
      if (b.area !== undefined) {
        if (!isArea(b.area)) throw invalid('The area lies outside the picture.');
        capture.area = b.area;
        if (b.located === true) note('located');
      }
      store.save({ capture });
    },
    import: (b) => {
      const saved = fromPython(text(b.text, 1024 * 1024));
      if (!saved) throw invalid('Not a state.json of Pin Stream.');
      if (test()) throw invalid('Not while a recording plays.');
      live.keepGames();
      game = live = realGame(saved);
      if (store.data.coach) store.save({ coach: { ...store.data.coach, people: {} } }); // the persons are others now
      note('imported');
    },
    coach: (b) => {
      const old = data().coach ?? COACH;
      const { user, often, when, reach = old.reach, need = old.need, of = old.of } = b as Partial<CoachSettings> & { user?: number };
      // null: like for everybody
      const valid = (v: unknown, all: readonly string[]) => v === undefined || (v === null && user !== undefined) || all.includes(v as string);
      if (!valid(often, OFTEN) || !valid(when, WHEN) || !valid(reach, REACH)) throw invalid('Unknown coach setting.');
      if (![need, of].every((n) => Number.isInteger(n) && n >= 1 && n <= 20) || need > of) throw invalid('Unknown number of games.');
      const choice = { ...(often !== undefined && { often }), ...(when !== undefined && { when }) } as CoachChoice;
      if (user === undefined) return keepData({ coach: { ...old, ...choice, reach, need, of } });
      if (!Number.isInteger(user) || !game.users[user]) throw new Refused('unknown');
      const own = Object.fromEntries(Object.entries({ ...old.people[user], ...choice }).filter(([, v]) => v !== null));
      keepData({ coach: { ...old, people: { ...old.people, [user]: own } } });
    },
    /** REQ:FR-66 */
    demo: (b) => {
      if (b.on !== true) return endDemo();
      if (Date.now() - seenAt < NO_SIGNAL_AFTER) throw new HttpError(409, 'demoBusy', 'The machine is connected.');
      startDemo();
    },
    /** Plays the game of the demo to its end; after the result the next one starts. REQ:FR-66 */
    'demo-end-game': () => {
      if (!demo) throw invalid('No demo.');
      const { tick } = demo;
      if (reading?.screen === 'final') while (tick() === 'final');
      while (tick() !== 'final');
      tick(); // the second reading confirms the result
    },
    /** REQ:FR-51 */
    character: (b) => {
      if (!CHARACTERS.includes(b.character as Character)) throw invalid('Unknown character.');
      keepData({ character: b.character as Character });
      prepareVoice();
    },
    prefs: (b) => {
      const { lang, theme, sidebarCollapsed, cardCurves } = b as PrefsView;
      if (lang !== undefined && !['en', 'de'].includes(lang)) throw invalid('Unknown language.');
      if (theme !== undefined && !['system', 'light', 'dark'].includes(theme)) throw invalid('Unknown theme.');
      if (sidebarCollapsed !== undefined && typeof sidebarCollapsed !== 'boolean') throw invalid('Unknown sidebar state.');
      if (cardCurves !== undefined && typeof cardCurves !== 'boolean') throw invalid('Unknown curve choice.');
      prefs = { ...prefs, ...(lang && { lang }), ...(theme && { theme }), ...(sidebarCollapsed !== undefined && { sidebarCollapsed }), ...(cardCurves !== undefined && { cardCurves }) };
      writeFileSync(o.paths.settings, `${JSON.stringify({ ui: prefs }, null, 2)}\n`);
    },
  };

  let guesses = Promise.resolve();
  /** One guess at a time and one second per wrong guess. */
  const checkPin = (pin: string) => {
    const result = guesses.then(async () => {
      if (same(pin, store.data.pin)) return true;
      await new Promise((r) => setTimeout(r, 1000));
      return false;
    });
    guesses = result.then(() => {});
    return result;
  };

  const showVideo = (picture: Buffer) => {
    for (const res of viewers) if (!res.writableNeedDrain) res.write(Buffer.concat([Buffer.from(`--picture\r\nContent-Type: image/jpeg\r\nContent-Length: ${picture.length}\r\n\r\n`), picture, Buffer.from('\r\n')]));
  };

  const serveStatic = async (res: ServerResponse, path: string) => {
    const root = o.staticDir!;
    let file = normalize(join(root, decodeURIComponent(path)));
    if (!file.startsWith(root + sep) || !(await stat(file).catch(() => undefined))?.isFile()) file = join(root, 'app.html');
    const html = extname(file) === '.html';
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...(html && { 'Cache-Control': 'no-store' }) });
    res.end(html ? withPrefs(await readFile(file, 'utf8'), prefs) : await readFile(file));
  };

  const json = (res: ServerResponse, status: number, value: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };

  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const name = hostName(req.headers.host);
    // a name pointed here by someone else's DNS (rebinding) is turned away
    if (!isLocal(name) && !isIP(name)) throw new HttpError(403, 'invalidRequest', 'Wrong host.');
    const key = String(req.headers[TOKEN_HEADER] ?? url.searchParams.get(TOKEN_HASH) ?? '');
    const local = isLocal(name) && same(key, token);
    // REQ:FR-71
    if (url.pathname === '/mcp') {
      const { origin } = req.headers;
      if (origin !== undefined && URL.parse(origin)?.host !== req.headers.host) throw new HttpError(403, 'invalidRequest', 'Wrong origin.');
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        throw new HttpError(405, 'invalidRequest', 'Only POST.');
      }
      if (!local && !(await checkPin(String(req.headers[PIN_HEADER] ?? '')))) throw new HttpError(403, 'pin');
      const operateAndShow = (action: string, b: Record<string, unknown>) => (run(action, b), push());
      const { status, body: reply } = answerMcp({ view: () => view(false), kept: () => [...kept.values()], operate: operateAndShow }, await body(req), req.headers);
      return reply === undefined ? void res.writeHead(status).end() : json(res, status, reply);
    }
    if (req.method === 'GET') {
      if (url.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        clients.set(res, local);
        res.on('close', () => clients.delete(res));
        return void res.write(message(local));
      }
      if (url.pathname === '/api/video') {
        res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=picture', 'Cache-Control': 'no-store' });
        res.flushHeaders();
        viewers.add(res);
        res.on('close', () => viewers.delete(res));
        return push();
      }
      if (url.pathname === '/api/licenses') {
        const licenses = o.licensesFile && (await readFile(o.licensesFile, 'utf8').catch(() => ''));
        if (!licenses) throw new HttpError(404, 'licensesMissing', 'Build the app first.');
        const own = o.voiceDir && (await readFile(join(o.voiceDir, 'LICENSES.txt'), 'utf8').catch(() => ''));
        return json(res, 200, { text: own ? `${licenses}\n${own}` : licenses } satisfies LicensesView);
      }
      if (url.pathname.startsWith('/api/') || !o.staticDir) throw new HttpError(404, 'invalidRequest', 'Not found.');
      return serveStatic(res, url.pathname);
    }
    const action = url.pathname.startsWith('/api/') ? url.pathname.slice(5) : '';
    if (req.method !== 'POST' || !action) throw new HttpError(404, 'invalidRequest', 'Not found.');
    if (action === 'speech') {
      // everyone who may watch may hear, too; another site cannot send this header
      if (req.headers[TOKEN_HEADER] === undefined) throw new HttpError(403, 'invalidRequest', 'Wrong key.');
      const { text: said, lang } = await body(req);
      if (lang !== 'en' && lang !== 'de') throw invalid('Unknown language.');
      if (!text(said, 1000).trim()) throw invalid('Nothing to say.');
      const sound = await speech(said as string, lang);
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': sound.length, 'Cache-Control': 'no-store' });
      return void res.end(sound);
    }
    if (Object.hasOwn(operate, action)) {
      // Browsers send this header to another site only after asking it, which is never answered.
      if (!local && !(await checkPin(String(req.headers[PIN_HEADER] ?? '')))) throw new HttpError(403, 'pin');
      run(action, await body(req));
    } else {
      if (!local) throw new HttpError(403, 'invalidRequest', 'Wrong key.');
      if (action === 'picture') {
        mayCapture(url.searchParams.get('id'));
        showVideo(await bytes(req, 4 * 1024 * 1024));
      } else if (action === 'file') {
        // a recording or snapshot; the name is made here, the page only says which kind
        const kind = url.searchParams.get('kind') ?? '';
        if (!['webm', 'mp4', 'png'].includes(kind)) throw invalid('Unknown kind of file.');
        if (Number(req.headers['content-length'] ?? 0) > MAX_FILE) throw new HttpError(413, 'invalidRequest', 'Request too large.');
        const id = url.searchParams.get('id') ?? '';
        const known = id && id === recording?.id; // a recording arrives in parts, so it need not fit into memory
        const file = known ? recording!.file : join(o.paths.recordings, `${kind === 'png' ? 'snapshot' : 'recording'}_${stamp()}.${kind}`);
        await pipeline(req, createWriteStream(file, { flags: known ? 'a' : 'wx' }));
        if (id) recording = { id, file };
        if (kind === 'png') writeFileSync(file.replace(/png$/, 'txt'), `${source}\n${JSON.stringify(reading)}\n`); // REQ:FR-12
        if (!known) note('saved', file);
      } else if (action === 'update-check') {
        const found = o.appUpdates?.view();
        if (!o.appUpdates || found?.percent !== undefined || found?.restarting) throw invalid('Nothing to check now.');
        await o.appUpdates.check().catch((e: unknown) => {
          console.error(e);
          throw new HttpError(502, 'updateCheckFailed', 'Could not look for updates.');
        });
        push();
      } else if (action === 'app-update') {
        if (!o.appUpdates?.view()?.installable) throw invalid('No update to install.');
        if (live.view().running) throw new HttpError(409, 'playing', 'A game is running, the restart would miss balls.');
        await o.appUpdates.install().catch((e: unknown) => {
          console.error(e);
          throw new HttpError(502, 'updateFailed', 'The update could not be downloaded.');
        });
      } else if (action === 'voice-package') {
        if (!canSpeak) throw invalid('No voices for this computer.');
        if (loading !== undefined) throw invalid('Already loading.');
        const show = (percent: number) => {
          if (percent !== loading) push();
          loading = percent;
        };
        show(0);
        await loadPackage(o.paths.voices, o.fetch ?? fetch, show, stop.signal)
          .then(wakeVoice)
          .catch((e: unknown) => {
            console.error(e);
            throw new HttpError(502, 'voiceFailed', 'The voices could not be loaded.');
          })
          .finally(() => (loading = undefined));
      } else if (action === 'compare') {
        const { all } = await body(req);
        if (typeof all !== 'boolean') throw invalid('Unknown choice.');
        keepData({ shared: { ...data().shared, all } }); // stays chosen without internet, too
        push();
        if (all) {
          const loaded = await (o.fetch ?? fetch)(SHARED_FILE, { signal: AbortSignal.timeout(15_000) })
            .then(async (r) => (r.ok ? readTally(await r.text()) : null))
            .catch(() => null);
          if (!loaded) throw new HttpError(502, 'loadFailed', 'The numbers of the others could not be loaded.');
          keepData({ shared: { ...data().shared!, goals: loaded, at: Date.now() } });
        }
      } else if (Object.hasOwn(own, action)) own[action]!(await body(req));
      else throw new HttpError(404, 'invalidRequest', 'Not found.');
      if (action === 'import') save();
    }
    push();
    json(res, 200, {});
  };

  const server = createServer((req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    answer(req, res).catch((e: unknown) => {
      const err = e instanceof HttpError ? e : e instanceof Refused ? new HttpError(400, e.message as ErrorCode) : new HttpError(500, 'failed');
      if (err.status === 500) console.error(e);
      if (res.headersSent) return void res.destroy();
      json(res, err.status, { code: err.code, error: err.message });
    });
  });
  const listen = (p: number) =>
    new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port: p, host: o.host ?? '0.0.0.0', exclusive: true }, () => {
        server.off('error', reject);
        resolve();
      });
    });
  await listen(o.port ?? PORT).catch((e: NodeJS.ErrnoException) => {
    if (o.port !== undefined || !['EADDRINUSE', 'EACCES'].includes(e.code ?? '')) throw e;
    return listen(0); // taken by another program: any free port
  });
  const address = server.address();
  port = typeof address === 'object' && address ? address.port : 0;
  const url = `http://localhost:${port}`;
  return {
    url,
    token,
    open: `${url}/#${TOKEN_HASH}=${token}`,
    close: async () => {
      stop.abort();
      endDemo();
      clearInterval(beat);
      clearInterval(saver);
      clearTimeout(timer);
      save();
      const closed = new Promise<void>((r) => server.close(() => r()));
      server.closeAllConnections();
      await closed;
    },
  };
}
