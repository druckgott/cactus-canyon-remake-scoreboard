import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { paths, type Paths } from '../src/core/paths.ts';
import { startServer, type RunningServer } from '../src/server/server.ts';

// REQ:FR-71
let root: string;
let p: Paths;
let s: RunningServer;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'pin-stream-'));
  p = paths(root);
  s = await startServer({ paths: p, port: 0, host: '127.0.0.1' });
});
afterEach(async () => {
  await s.close();
  rmSync(root, { recursive: true, force: true });
});

const saved = () => JSON.parse(readFileSync(p.state, 'utf8')) as { pin: string; game: { queue: number[]; slots: Record<number, number | null> } };
const send = (message: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  fetch(`${s.url}/mcp`, { method, headers: { 'x-pin': saved().pin, ...headers }, ...(method === 'POST' && { body: JSON.stringify(message) }) });
const V = '2026-07-28';
const M = 'io.modelcontextprotocol/';
/** A request of the newest version, which carries everything with it. */
async function ask(method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}, version = V) {
  const _meta = { [`${M}protocolVersion`]: version, [`${M}clientCapabilities`]: {} };
  const res = await send({ jsonrpc: '2.0', id: 7, method, params: { ...params, _meta } }, { 'mcp-protocol-version': version, 'mcp-method': method, ...(params.name !== undefined && { 'mcp-name': String(params.name) }), ...headers });
  return { status: res.status, ...((await res.json()) as { id: number; result: any; error: any }) };
}
async function tool(name: string, args: Record<string, unknown> = {}) {
  const { result } = await ask('tools/call', { name, arguments: args });
  const text = result.content[0].text as string;
  return result.isError ? { error: text } : JSON.parse(text);
}

test('only with the PIN, by POST and not from another site', async () => {
  expect((await send({}, { 'x-pin': 'wrong' })).status).toBe(403);
  expect((await send({}, { origin: 'http://evil.example' })).status).toBe(403);
  expect((await send(null, {}, 'GET')).status).toBe(405);
  expect((await send(null, {}, 'DELETE')).status).toBe(405);
  expect((await send({ jsonrpc: '2.0' })).status).toBe(400);
}, 10_000);

test('the newest version: discover, list, errors', async () => {
  expect(await ask('server/discover')).toMatchObject({ status: 200, id: 7, result: { resultType: 'complete', supportedVersions: [V], capabilities: { tools: {} }, _meta: { [`${M}serverInfo`]: { name: 'pin-stream' } } } });
  const { result } = await ask('tools/list');
  expect(result.tools.map((t: any) => [t.name, t.annotations.readOnlyHint])).toEqual([['get_scoreboard', true], ['get_statistics', true], ['list_games', true], ['get_machine_champions', true], ['queue_person', false], ['assign_player', false]]);
  expect(await ask('nothing')).toMatchObject({ status: 404, error: { code: -32601 } });
  expect(await ask('tools/list', {}, { 'mcp-method': 'tools/call' })).toMatchObject({ status: 400, error: { code: -32020 } });
  expect(await ask('tools/call', { name: 'nothing' })).toMatchObject({ status: 400, error: { code: -32602 } });
  expect(await ask('tools/list', {}, {}, '1900-01-01')).toMatchObject({ status: 400, error: { code: -32022, data: { supported: [V], requested: '1900-01-01' } } });
  const encoded = `=?base64?${Buffer.from('get_scoreboard').toString('base64')}?=`;
  expect((await ask('tools/call', { name: 'get_scoreboard' }, { 'mcp-name': encoded })).status).toBe(200);
  const bare = await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'mcp-protocol-version': V, 'mcp-method': 'tools/list' });
  expect([bare.status, ((await bare.json()) as any).error.code]).toEqual([400, -32602]);
});

test('older clients shake hands first', async () => {
  const old = async (method: string, params = {}) => (await (await send({ jsonrpc: '2.0', id: 1, method, params }, { 'mcp-protocol-version': '2025-06-18' })).json()) as any;
  expect((await old('initialize', { protocolVersion: '2025-06-18' })).result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'pin-stream' } });
  expect((await old('initialize', { protocolVersion: '2024-01-01' })).result.protocolVersion).toBe('2025-11-25');
  const note = await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect([note.status, await note.text()]).toEqual([202, '']);
  expect((await old('ping')).result).toEqual({});
  expect((await old('tools/list')).result.tools).toHaveLength(6);
  expect((await old('tools/call', { name: 'get_scoreboard' })).result.isError).toBe(false);
  expect((await old('nothing')).error.code).toBe(-32601);
});

test('plans the next game and says who plays, saved like in the app', async () => {
  const [a, b] = (await tool('get_scoreboard')).people.map((u: any) => u.name) as string[];
  await tool('queue_person', { name: a });
  expect((await tool('queue_person', { name: b!.toUpperCase(), place: 1 })).nextGame).toEqual([b, a]);
  expect((await tool('queue_person', { name: a, queued: false })).nextGame).toEqual([b]);
  expect(saved().game.queue).toEqual([1]);
  expect((await tool('assign_player', { player: 2, name: a })).players).toMatchObject([{ player: 2, name: a }]);
  expect(saved().game.slots[2]).toBe(0);
  expect((await tool('assign_player', { player: 2, name: null })).players).toEqual([]);
});

test('says what is wrong with an argument and changes nothing', async () => {
  for (const [name, args] of [['queue_person', { name: 'Nobody' }], ['queue_person', { name: 5 }], ['queue_person', { name: 'Player 1', place: 0 }], ['queue_person', { name: 'Player 1', queued: 'no' }], ['assign_player', { player: 5, name: null }], ['assign_player', { player: 1 }], ['list_games', { limit: 0 }], ['get_scoreboard', { user: 1 }]] as const)
    expect(await tool(name, args), `${name} ${JSON.stringify(args)}`).toHaveProperty('error');
  expect(saved().game).toBeUndefined(); // nothing was ever saved
});

test('reads statistics, games and the champions of the machine', async () => {
  await tool('queue_person', { name: 'Player 1' });
  const own = { 'x-app-token': s.token };
  const post = (action: string, b: unknown) => fetch(`${s.url}/api/${action}`, { method: 'POST', headers: own, body: JSON.stringify(b) });
  const r = (score: number, screen = 'play') => ({ screen, scores: { 1: score, 2: 50 }, active: screen === 'final' ? null : 1, ball: screen === 'final' ? null : 1 });
  await post('capture', { id: 'a', source: 'camera' });
  const zero = { ...r(0), scores: { 1: 0, 2: 0 } };
  await post('report', { id: 'a', machine: true, readings: [zero, zero, r(700), r(700), r(900, 'final'), r(900, 'final')], seen: null, champions: [{ list: 'grand', initials: 'ABC', value: 5 }, { list: 'noonTime', initials: 'XY', value: 1234 }] });
  expect(await tool('get_scoreboard')).toMatchObject({ machineConnected: true, gameRunning: false, bestToday: [{ name: 'Player 1', score: 900 }] });
  expect(await tool('list_games', { limit: 1 })).toMatchObject({ total: 1, games: [{ results: [{ name: 'Player 1', score: 900 }], guests: [50] }] });
  expect(await tool('get_statistics')).toMatchObject({ evening: [{ name: 'Player 1', games: 1, best: 900 }], allEvenings: [{ name: 'Player 1', best: 900 }] });
  expect(await tool('get_machine_champions')).toEqual([{ list: 'grand', initials: 'ABC', value: 5 }, { list: 'noonTime', initials: 'XY', seconds: 12.34 }]);
});
