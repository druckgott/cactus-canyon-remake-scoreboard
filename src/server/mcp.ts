// Lets an AI assistant read the scores and seat people, over MCP (Model Context Protocol). REQ:FR-71
// Every message is one POST with one JSON answer. Newest version: https://modelcontextprotocol.io/specification/2026-07-28
import type { IncomingHttpHeaders } from 'node:http';
import pkg from '../../package.json' with { type: 'json' };
import { Refused, type KeptGame } from '../core/game.ts';
import { allGames } from '../core/history.ts';
import { isTime } from '../core/machineLists.ts';
import { champions, persons } from '../core/statistics.ts';
import type { StateView } from './api.ts';

const MODERN = '2026-07-28'; // tells its version with every request
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26']; // agree on it once, with "initialize"
const META = 'io.modelcontextprotocol/';
const SERVER = { name: 'pin-stream', title: 'Pin Stream', version: pkg.version };
const ABOUT = 'Live scores and statistics of a Cactus Canyon pinball machine. People are called by their names. Times are in seconds.';
const CAPABILITIES = { tools: {} };

export interface Source {
  view: () => StateView;
  kept: () => KeptGame[];
  operate: (action: 'queue' | 'assign', body: Record<string, unknown>) => void;
}
type Args = Record<string, unknown>;
interface Tool {
  name: string;
  title: string;
  description: string;
  properties?: Record<string, unknown>;
  required?: string[];
  writes?: boolean;
  run: (s: Source, args: Args) => unknown;
}
const isObject = (v: unknown): v is Args => !!v && typeof v === 'object' && !Array.isArray(v);

function person(s: Source, name: unknown): number {
  const { users } = s.view();
  const user = typeof name === 'string' ? users.findIndex((u) => u.name.toLowerCase() === name.trim().toLowerCase()) : -1;
  if (user < 0) throw new Refused(`Nobody is called ${JSON.stringify(name)}. Known people: ${users.map((u) => u.name).join(', ')}`);
  return user;
}
function whole(v: unknown, what: string, from: number, to: number): number {
  if (!Number.isInteger(v) || (v as number) < from || (v as number) > to) throw new Refused(`${what} has to be a whole number from ${from} to ${to}.`);
  return v as number;
}

function scoreboard(s: Source) {
  const v = s.view();
  const name = (user: number | null) => (user === null ? null : v.users[user]!.name);
  return {
    machineConnected: v.signal,
    ...((v.demo || v.test) && { notReal: v.demo ? 'demo' : 'recording' }),
    gameRunning: v.running,
    ...(v.missed && { note: 'The start of this game was not seen, so it counts for nobody.' }),
    ball: v.ball,
    players: v.players.filter((p) => p.user !== null || p.score !== null).map((p) => ({ player: p.player, name: name(p.user), score: p.score, playing: v.running && p.player === v.active })),
    nextGame: v.queue.map(name),
    bestToday: Object.entries(v.today).map(([user, score]) => ({ name: name(Number(user)), score })).sort((a, b) => b.score - a.score),
    people: v.users.map((u, i) => ({ name: u.name, hereToday: v.here.includes(i), highScore: u.highscore })),
  };
}

const TOOLS: Tool[] = [
  { name: 'get_scoreboard', title: 'Scoreboard', description: 'The game on the machine now, who plays the next one, the best scores of today and everyone known with their high score.', run: scoreboard },
  {
    name: 'get_statistics',
    title: 'Statistics',
    description: 'Champions and numbers per person: for this evening, and over all evenings (games, wins, best and mean score).',
    run: (s) => {
      const v = s.view();
      const evening = persons(v.games, v.users);
      return {
        day: v.day,
        champions: champions(evening),
        evening: evening.map(({ name, games, won, points, best, mean, gain, time, ball, ballTime }) => ({ name, games, won, points, best, mean, gain, playingTime: time, bestBall: ball, longestBall: ballTime })),
        allEvenings: v.careers.map(({ name, games, won, best, mean, day }) => ({ name, games, won, best, mean, lastPlayed: day })),
      };
    },
  },
  {
    name: 'list_games',
    title: 'Finished games',
    description: 'Finished games of all evenings with the results, newest first. guests: scores of players without a name.',
    properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 } },
    run: (s, { limit = 20 }) => {
      const games = allGames(s.view(), s.kept()).sort((a, b) => b.id - a.id);
      const shown = games.slice(0, whole(limit, 'limit', 1, 200));
      return { total: games.length, games: shown.map((g) => ({ day: g.day, results: g.results.map(({ name, score, won, points }) => ({ name, score, won, points })), ...(g.guests?.length && { guests: g.guests }) })) };
    },
  },
  {
    name: 'get_machine_champions',
    title: 'Champions of the machine',
    description: 'The champion lists the machine itself shows between the games, with the initials entered there.',
    run: (s) => s.view().machineChampions.map(({ list, initials, value }) => ({ list, initials, ...(isTime(list) ? { seconds: value / 100 } : { value }) })),
  },
  {
    name: 'queue_person',
    title: 'Plan the next game',
    description: 'Puts a person on the list for the next game, or takes them off it. Without a place they go to the end; on a place that is taken, two queued people swap.',
    properties: { name: { type: 'string' }, queued: { type: 'boolean', default: true, description: 'false takes the person off the list' }, place: { type: 'integer', minimum: 1, maximum: 100, description: '1 plays as player 1 of the next game' } },
    required: ['name'],
    writes: true,
    run: (s, { name, queued = true, place }) => {
      const user = person(s, name);
      if (typeof queued !== 'boolean') throw new Refused('queued has to be true or false.');
      s.operate('queue', queued && place !== undefined ? { user, place: whole(place, 'place', 1, 100) - 1 } : { user, on: queued });
      return scoreboard(s);
    },
  },
  {
    name: 'assign_player',
    title: 'Say who plays',
    description: 'Says who is player 1 to 4 of the game on the machine. The score of this game counts for that person from then on. null: a guest.',
    properties: { player: { type: 'integer', minimum: 1, maximum: 4 }, name: { type: ['string', 'null'] } },
    required: ['player', 'name'],
    writes: true,
    run: (s, { player, name }) => {
      s.operate('assign', { player: whole(player, 'player', 1, 4), user: name === null ? null : person(s, name) });
      return scoreboard(s);
    },
  },
];
const LIST = TOOLS.map(({ name, title, description, properties = {}, required = [], writes = false }) => ({
  name,
  title,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: !writes, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));

function call(s: Source, tool: Tool, args: Args) {
  try {
    const unknown = Object.keys(args).find((k) => !Object.hasOwn(tool.properties ?? {}, k));
    if (unknown !== undefined) throw new Refused(`Unknown argument: ${unknown}`);
    return { content: [{ type: 'text', text: JSON.stringify(tool.run(s, args)) }], isError: false };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { content: [{ type: 'text', text: e.message }], isError: true }; // the assistant may correct itself
  }
}

/** What a header says; names that do not fit into one arrive in Base64. */
const plain = (v = '') => (/^=\?base64\?.*\?=$/.test(v) ? Buffer.from(v.slice(9, -2), 'base64').toString('utf8') : v);

export interface Answer {
  status: number;
  body?: unknown;
}
export function answerMcp(s: Source, message: Args, headers: IncomingHttpHeaders): Answer {
  const { id, method } = message;
  const fail = (status: number, code: number, text: string, data?: unknown): Answer => ({ status, body: { jsonrpc: '2.0', ...(id !== undefined && { id }), error: { code, message: text, ...(data !== undefined && { data }) } } });
  if (message.jsonrpc !== '2.0' || typeof method !== 'string') return fail(400, -32600, 'Not a JSON-RPC request');
  if (id === undefined) return { status: 202 }; // a notification
  const params = isObject(message.params) ? message.params : {};
  const meta = isObject(params._meta) ? params._meta : {};
  const version = meta[`${META}protocolVersion`];
  const header = (name: string) => (headers[name] === undefined ? undefined : String(headers[name]));
  const modern = version !== undefined || header('mcp-protocol-version') === MODERN;
  if (modern) {
    if (typeof version !== 'string' || !isObject(meta[`${META}clientCapabilities`])) return fail(400, -32602, 'protocolVersion or clientCapabilities is missing in _meta');
    const wrong = [['mcp-protocol-version', version], ['mcp-method', method], ...(method === 'tools/call' ? [['mcp-name', params.name]] : [])].find(([name, value]) => plain(header(name as string)) !== value);
    if (wrong) return fail(400, -32020, `Header mismatch: ${String(wrong[0])}`);
    if (version !== MODERN) return fail(400, -32022, 'Unsupported protocol version', { supported: [MODERN], requested: version });
  }
  const done = (result: object): Answer => ({ status: 200, body: { jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...result, _meta: { [`${META}serverInfo`]: SERVER } } : result } });
  const cached = modern && { ttlMs: 3_600_000, cacheScope: 'private' };
  if (method === 'tools/list') return done({ tools: LIST, ...cached });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return fail(modern ? 400 : 200, -32602, `Unknown tool: ${String(params.name)}`);
    if (params.arguments !== undefined && !isObject(params.arguments)) return fail(modern ? 400 : 200, -32602, 'arguments is not an object');
    return done(call(s, tool, params.arguments ?? {}));
  }
  if (modern && method === 'server/discover') return done({ supportedVersions: [MODERN], capabilities: CAPABILITIES, instructions: ABOUT, ...cached });
  if (!modern && method === 'ping') return done({});
  if (!modern && method === 'initialize') return done({ protocolVersion: LEGACY.find((v) => v === params.protocolVersion) ?? LEGACY[0], capabilities: CAPABILITIES, serverInfo: SERVER, instructions: ABOUT });
  return fail(modern ? 404 : 200, -32601, `Method not found: ${method}`);
}
