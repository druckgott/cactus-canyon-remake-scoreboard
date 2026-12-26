import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Reading } from '../src/core/dmd.ts';
import { paths, type Paths } from '../src/core/paths.ts';
import type { StateView } from '../src/server/api.ts';
import { startServer, type RunningServer } from '../src/server/server.ts';

let root: string;
let p: Paths;
let s: RunningServer;
const start = async () => (s = await startServer({ paths: p, port: 0, host: '127.0.0.1' }));
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'pin-stream-'));
  p = paths(root);
  await start();
});
afterEach(async () => {
  await s.close();
  rmSync(root, { recursive: true, force: true });
});

const own = () => ({ 'x-app-token': s.token });
const pin = () => (JSON.parse(readFileSync(p.state, 'utf8')) as { pin: string }).pin;
const post = (action: string, body: unknown = {}, headers: Record<string, string> = own()) => fetch(`${s.url}/api/${action}`, { method: 'POST', headers, body: JSON.stringify(body) });
async function state(key = ''): Promise<StateView> {
  const stop = new AbortController();
  const res = await fetch(`${s.url}/api/events?token=${key}`, { signal: stop.signal });
  const { value } = await res.body!.getReader().read();
  stop.abort();
  return JSON.parse(new TextDecoder().decode(value).split('data: ')[1]!.split('\n')[0]!) as StateView; // a second message may follow in the same piece
}
const reading = (...scores: number[]): Reading => ({ screen: 'play', scores: Object.fromEntries(scores.map((v, i) => [i + 1, v])), active: 1, ball: 1 });
/** A request with any host name, which fetch does not allow. */
const withHost = (host: string, path = '/api/licenses') =>
  new Promise<number>((resolve, reject) => {
    const { port } = new URL(s.url);
    request({ host: '127.0.0.1', port, path, headers: { host } }, (r) => resolve(r.resume().statusCode ?? 0)).on('error', reject).end();
  });

test('everyone may watch, but the PIN shows only on this computer', async () => {
  expect(await state()).toMatchObject({ local: false, running: false });
  expect((await state()).pin).toBeUndefined();
  expect((await state(s.token)).pin).toBe(pin());
});

test('operating needs the key or the PIN', async () => {  // REQ:FR-14
  expect((await post('assign', { player: 1, user: 0 }, {})).status).toBe(403);
  expect((await post('assign', { player: 1, user: 0 }, { 'x-pin': 'ü' })).status).toBe(403);
  expect((await post('assign', { player: 1, user: 0 }, { 'x-pin': pin() })).status).toBe(200);
  expect((await state()).players[0]!.user).toBe(0);
}, 10_000);

test('the picture and the settings belong to the page on this computer', async () => {
  for (const action of ['capture', 'report', 'settings', 'prefs', 'import', 'picture', 'file']) expect((await post(action, {}, { 'x-pin': pin() })).status, action).toBe(403);
});

test('foreign host names are turned away', async () => {
  expect(await withHost('evil.example')).toBe(403);
  expect(await withHost('192.168.1.5:8050')).toBe(404); // a phone asks for the address; no licenses built here
});

test('reads scores and keeps them over a restart', async () => {  // REQ:FR-13,FR-15,FR-81
  await post('queue', { user: 2, on: true });
  await post('capture', { id: 'a', source: 'camera' });
  const report = (...scores: number[]) => post('report', { id: 'a', machine: true, readings: scores.map((n) => reading(n, 0)), seen: reading(scores.at(-1)!, 0) });
  expect((await report(100, 100, 100)).status).toBe(200);
  expect(await state()).toMatchObject({ signal: true, running: false, today: {} }); // stood there when the machine came on
  await report(500);
  expect(await state()).toMatchObject({ signal: true, running: true, players: [{ user: 2, score: 500 }, { score: 0 }, { score: null }, { score: null }] });
  await s.close();
  await start();
  expect((await state()).users[2]!.highscore).toBe(500);
});

test('only the newest page reads the picture', async () => {  // REQ:FR-77
  await post('capture', { id: 'a', source: 'camera' });
  await post('capture', { id: 'b', source: 'camera' });
  expect((await post('report', { id: 'a', readings: [], seen: null })).status).toBe(409);
  expect((await post('report', { id: 'b', readings: [], seen: null })).status).toBe(200);
});

test('a recording changes nothing that is saved', async () => {  // REQ:FR-2
  await post('queue', { user: 0, on: true });
  await post('capture', { id: 'a', source: 'evening.mp4', test: true });
  await post('report', { id: 'a', readings: [reading(900), reading(900)], seen: reading(900) });
  await post('user', { user: 0, name: 'Test' });
  const v = await state();
  expect(v.test).toBe(true);
  expect(v.users[0]).toMatchObject({ name: 'Test', highscore: 900 });
  await post('capture', { id: 'a', source: 'camera' });
  expect((await state()).users[0]).toMatchObject({ name: 'Player 1', highscore: 0 });
});

// REQ:FR-59,FR-68
test('a phone tells of the upgrade, but its silence means nothing', async () => {
  await post('capture', { id: 'a', source: 'phone.mp4', test: true });
  const turn = (scores: number[], active: number, ball: number) => ({ screen: 'play', scores: Object.fromEntries(scores.map((s, i) => [i + 1, s])), active, ball });
  const report = (kit: boolean, ...r: unknown[]) => post('report', { id: 'a', readings: r.flatMap((v) => [v, v]), seen: null, kit });
  await report(false, turn([0, 0], 1, 1), turn([900, 0], 1, 1), turn([900, 0], 2, 1), turn([900, 50], 1, 2), turn([950, 50], 2, 2));
  expect((await state()).kit).toBeUndefined();
  await report(true, turn([950, 80], 2, 2));
  expect(await state()).toMatchObject({ kit: true, phone: true });
  await post('capture', { id: 'a', source: 'camera' });
  await post('report', { id: 'a', readings: [], seen: null, machine: true });
  expect((await state()).phone).toBe(false);
});

test('refuses broken requests', async () => {
  await post('capture', { id: 'a', source: 'camera' });
  const report = (r: unknown) => post('report', { id: 'a', readings: [r], seen: null });
  for (const signs of ['lock_lit', ['nonsense'], [1]]) expect((await post('report', { id: 'a', readings: [], seen: null, signs })).status).toBe(400);
  for (const r of [null, {}, { ...reading(1), scores: { 2: 5 } }, { ...reading(1), scores: { 1: -5 } }, { ...reading(1), active: 3 }, { ...reading(1), scores: JSON.parse('{"__proto__":1}') }]) expect((await report(r)).status).toBe(400);
  for (const [action, b] of [['assign', { player: 9, user: 0 }], ['assign', { player: 1, user: '0' }], ['user', { user: 0, highscore: 1.5 }], ['settings', { area: [0, 0, 2, 1] }], ['user', { user: 1, name: 'player 1' }], ['add-user', { name: 'Player 1' }], ['queue', { user: 99, on: true }], ['queue', { user: 1, place: -1 }], ['queue', { user: 1, place: 'x' }], ['prefs', { cardCurves: 1 }], ['edit-game', { id: 1, rows: [] }], ['edit-game', { id: 1, rows: [{ user: '1', score: 5 }] }], ['prefs', { lang: 'xx' }], ['import', { text: '{}' }]] as const)
    expect((await post(action, b)).status, action).toBe(400);
  expect((await fetch(`${s.url}/api/login`, { method: 'POST', headers: own(), body: '[' })).status).toBe(400);
  expect((await post('__proto__')).status).toBe(404);
});

test('saves snapshots under a name of its own', async () => {  // REQ:FR-12
  const res = await fetch(`${s.url}/api/file?kind=png&name=../../x`, { method: 'POST', headers: own(), body: 'PNG' });
  expect(res.status).toBe(200);
  const [file, text, ...more] = readdirSync(p.recordings).sort();
  expect(more).toEqual([]);
  expect(text).toBe(file!.replace('.png', '.txt')); // what was read. REQ:FR-12
  expect(readFileSync(join(p.recordings, text!), 'utf8')).toContain('null');
  expect(file).toMatch(/^snapshot_\d{8}_\d{6}\.png$/);
  expect(readFileSync(join(p.recordings, file!), 'utf8')).toBe('PNG');
});

test('more than ten people, kept over a restart', async () => {  // REQ:FR-30
  expect((await post('add-user', { name: '  ' })).status).toBe(400);
  expect((await post('add-user', { name: 'Eleventh' }, {})).status).toBe(403);
  expect((await post('add-user', { name: 'Eleventh' })).status).toBe(200);
  await post('assign', { player: 1, user: 10 });
  await s.close();
  await start();
  const v = await state();
  expect(v.users).toHaveLength(11);
  expect(v.users[10]).toMatchObject({ name: 'Eleventh', highscore: 0 });
  expect(v.here).toContain(10);
  expect(v.players[0]!.user).toBe(10);
});

test('a recording arrives in parts', async () => {  // REQ:FR-11
  for (const part of ['AAA', 'BBB']) await fetch(`${s.url}/api/file?kind=webm&id=r1`, { method: 'POST', headers: own(), body: part });
  await fetch(`${s.url}/api/file?kind=png`, { method: 'POST', headers: own(), body: 'PNG' });
  const files = readdirSync(p.recordings).filter((f) => f.endsWith('.webm'));
  expect(files.map((f) => readFileSync(join(p.recordings, f), 'utf8'))).toEqual(['AAABBB']);
});

test('takes over the state of the Python version', async () => {  // REQ:FR-31
  const users = Array.from({ length: 10 }, (_, i) => ({ name: `N${i}`, color: '#FF3B30', highscore: i }));
  const game = { users, slots: { 1: 3, 2: 99 }, scores: {}, running: false, day: '', today: {}, games: [{ id: 1766500000.5, results: [{ user: 1, score: 5, points: 7, won: true }] }], here: [1, 99], here_day: '', stats: {} };
  expect((await post('import', { text: JSON.stringify({ pin: 'x', game }) })).status).toBe(200);
  const v = await state();
  expect(v.users[9]).toMatchObject({ name: 'N9', highscore: 9 });
  expect(v.players.map((x) => x.user)).toEqual([3, null, null, null]);
  expect(v.games[0]!.id).toBe(1766500000500);
});

test('a broken state file is not overwritten', async () => {
  const other = paths(join(root, 'other'));
  writeFileSync(other.state, '{ broken');
  await expect(startServer({ paths: other, port: 0, host: '127.0.0.1' })).rejects.toThrow();
  expect(readFileSync(other.state, 'utf8')).toBe('{ broken');
});

test('passes the video on to other devices', async () => {  // REQ:FR-16
  const stop = new AbortController();
  const res = await fetch(`${s.url}/api/video`, { signal: stop.signal });
  await post('capture', { id: 'a', source: 'camera' });
  expect((await state()).watched).toBe(true);
  await fetch(`${s.url}/api/picture?id=a`, { method: 'POST', headers: own(), body: 'JPEGDATA' });
  const { value } = await res.body!.getReader().read();
  expect(new TextDecoder().decode(value)).toContain('JPEGDATA');
  stop.abort();
});

test('without the machine in the picture there is no signal', async () => {  // REQ:FR-55
  await post('capture', { id: 'a', source: 'card' });
  await post('report', { id: 'a', readings: [], seen: null, machine: false });
  expect((await state()).signal).toBe(false);
  await post('report', { id: 'a', readings: [], seen: null, machine: true });
  expect((await state()).signal).toBe(true);
});

test('a launch is awaited although no score shows', async () => {  // REQ:FR-27
  await post('capture', { id: 'a', source: 'card' });
  await post('report', { id: 'a', readings: Array.from({ length: 6 }, () => reading(0)), seen: reading(0), machine: true });
  expect((await state()).kit).toBeUndefined();
  await post('report', { id: 'a', readings: [], seen: null, machine: true, waiting: true });
  await post('report', { id: 'a', readings: [reading(700), reading(700)], seen: reading(700), machine: true });
  expect((await state()).kit).toBe(false);
});

test('the lists of the machine survive a restart, those of a recording do not', async () => {  // REQ:FR-60
  const report = (...champions: unknown[]) => post('report', { id: 'a', readings: [], seen: null, machine: true, champions });
  const mugs = { list: 'mugs', initials: 'SAM', value: 20 };
  const grand = { list: 'grand', initials: 'D O', value: 100000000 };
  await post('capture', { id: 'a', source: 'card' });
  await report(mugs, { ...grand, value: 5 });
  await report(grand);
  expect((await state()).machineChampions).toEqual([grand, mugs]);
  for (const wrong of [{ ...mugs, list: 'x' }, { ...mugs, initials: '<b>' }, { ...mugs, value: -1 }, null]) expect((await report(wrong)).status).toBe(400);
  await post('capture', { id: 'a', source: 'video', test: true });
  await report({ ...mugs, value: 99 });
  expect((await state()).machineChampions[1]!.value).toBe(99);
  await s.close();
  await start();
  expect((await state()).machineChampions).toEqual([grand, mugs]);
  await post('capture', { id: 'a', source: 'card' });
  await report({ ...mugs, initials: 'ANN', value: 30 });
  expect((await state()).machineHistory).toEqual([mugs, grand, { ...mugs, initials: 'ANN', value: 30 }]);
});

test('initials of the machine belong to one person and survive a restart', async () => {  // REQ:FR-61
  const own = async () => (await state()).users.map((u) => u.initials ?? []).slice(0, 2);
  expect((await post('initials', { initials: 'MIC', user: 0 })).status).toBe(200);
  await post('initials', { initials: 'M C', user: 0 });
  expect(await own()).toEqual([['MIC', 'M C'], []]);
  await post('initials', { initials: 'MIC', user: 1 });
  expect(await own()).toEqual([['M C'], ['MIC']]);
  await post('initials', { initials: 'M C', user: null });
  for (const wrong of [{ initials: 'MIC', user: 99 }, { initials: '   ', user: 0 }, { initials: 'mic', user: 0 }, { initials: 'MIC' }]) expect((await post('initials', wrong)).status).toBe(400);
  await s.close();
  await start();
  expect(await own()).toEqual([[], ['MIC']]);
});

test('an update shows on this computer only and installs on request, never during a game', async () => {  // REQ:FR-56
  await s.close();
  const view = { version: '9.0.0', url: 'https://example.com', installable: true };
  let installs = 0;
  let fail = false;
  const install = async () => {
    if (fail) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    installs++;
  };
  let at: number | undefined;
  const check = async () => {
    if (fail) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    at = 5;
  };
  s = await startServer({ paths: p, port: 0, host: '127.0.0.1', appUpdates: { view: () => view, onChange: () => {}, install, check, checkedAt: () => at } });
  expect((await state()).appUpdate).toBeUndefined();
  expect((await state(s.token)).appUpdate).toEqual(view);
  expect((await state()).updateCheck).toBeUndefined();
  expect((await post('update-check', {}, { 'x-pin': pin() })).status).toBe(403);
  expect((await post('update-check')).status).toBe(200);
  expect((await state(s.token)).updateCheck).toEqual({ at: 5 });
  expect((await post('app-update', {}, { 'x-pin': pin() })).status).toBe(403);
  expect(installs).toBe(0);
  expect((await post('app-update')).status).toBe(200);
  expect(installs).toBe(1);
  view.installable = false;
  expect((await post('app-update')).status).toBe(400);
  view.installable = fail = true;
  expect((await post('app-update')).status).toBe(502);
  expect((await post('update-check')).status).toBe(502);
  await post('capture', { id: 'a', source: 'card' });
  await post('report', { id: 'a', readings: Array.from({ length: 30 }, () => ({ ...reading(0, 0), screen: 'skill', ball: null })), seen: null, machine: true });
  expect((await state()).running).toBe(true);
  expect((await post('app-update')).status).toBe(409);
});

// REQ:FR-49,FR-50
test('the coach knows earlier evenings and keeps its settings', async () => {
  const game = (id: number) => JSON.stringify({ id, day: '2026-01-01', results: [{ user: 0, name: 'Player 1', score: 5, points: 0, won: false, signs: ['lock_lit'] }] });
  writeFileSync(p.games, `${game(1)}\n${game(2)}\n${game(3)}\n{"id":4,"res`);
  await s.close();
  await start();
  const goals = async () => (await state()).coach.goals.map((g) => g.goal);
  expect((await goals()).slice(0, 2)).toEqual(['marksman', 'lock']);
  expect((await post('coach', { need: 4, reach: 'easy' })).status).toBe(200);
  expect((await goals())[0]).toBe('lock');
  await post('coach', { user: 1, often: 'off', when: 'after' });
  await post('coach', { user: 1, when: null });
  await s.close();
  await start();
  expect((await state()).coach).toMatchObject({ often: 'ball', when: 'before', reach: 'easy', need: 4, of: 5, people: { 1: { often: 'off' } } });
  for (const b of [{ often: 'x' }, { often: null }, { when: 1 }, { reach: 'x' }, { need: 6 }, { need: 0 }, { of: 1.5 }, { user: 99, often: 'off' }, { user: '__proto__', often: 'off' }]) expect((await post('coach', b)).status, JSON.stringify(b)).toBe(400);
  expect((await post('coach', { often: 'off' }, {})).status).toBe(403);
});

// REQ:FR-51
test('the character who speaks is chosen for everyone and stays', async () => {
  expect((await state()).character).toBe('announcer');
  expect((await post('character', { character: 'saloon' })).status).toBe(200);
  await s.close();
  await start();
  expect((await state()).character).toBe('saloon');
  for (const b of [{}, { character: 'x' }]) expect((await post('character', b)).status).toBe(400);
  expect((await post('character', { character: 'saloon' }, {})).status).toBe(403);
});

test('the numbers of others are loaded on request and stay without internet', async () => {
  let answer = () => Promise.resolve(new Response(JSON.stringify({ goals: { jackpot: { made: 90, games: 100 }, lock: { made: 10, games: 100 } } })));
  const calls: string[] = [];
  const again = async () => {
    await s.close();
    s = await startServer({ paths: p, port: 0, host: '127.0.0.1', fetch: (url) => (calls.push(url), answer()) });
  };
  await again();
  expect((await state()).shared).toEqual({ all: false, games: 0 });
  expect((await state()).coach.goals[0]!.goal).toBe('lock');
  expect(calls).toEqual([]);
  expect((await post('compare', { all: true })).status).toBe(200);
  expect((await state()).coach.goals[0]!.goal).toBe('jackpot');
  answer = () => Promise.reject(new Error('offline'));
  await again();
  expect((await post('compare', { all: true })).status).toBe(502);
  expect((await state()).coach.goals[0]!.goal).toBe('jackpot');
  answer = () => Promise.resolve(new Response('not found', { status: 404 }));
  expect((await post('compare', { all: true })).status).toBe(502);
  expect((await post('compare', { all: false })).status).toBe(200);
  expect((await state()).coach.goals[0]!.goal).toBe('lock');
  expect(calls).toHaveLength(3);
  expect((await post('compare', { all: 1 })).status).toBe(400);
  expect((await post('compare', { all: true }, { 'x-pin': pin() })).status).toBe(403);
});

test('the character speaks for every device, each text is made once', async () => {
  const made: string[] = [];
  const prepared: string[] = [];
  const loadVoice = () => Promise.resolve({ prepare: (who: string) => Promise.resolve(prepared.push(who)), say: (text: string, lang: string, who: string) => (made.push(`${who} ${lang} ${text}`), Promise.resolve(Buffer.from('sound'))) });
  await s.close();
  s = await startServer({ paths: p, port: 0, host: '127.0.0.1', voiceDir: 'src/voices', loadVoice });
  const phone = { 'x-app-token': '' };
  expect((await state()).voice).toEqual({ ready: false });
  expect((await post('speech', { text: 'Anna', lang: 'de' }, phone)).status).toBe(404); // the phone then uses its own voice
  mkdirSync(p.voices);
  for (const f of ['vocab.json', 'duration_predictor_style.onnx', 'text_encoder.onnx', 'vector_estimator.int8.onnx', 'vocoder.onnx', 'de.lex', 'en.lex', 'en-large.g2p']) writeFileSync(join(p.voices, f), '');
  expect((await state()).voice).toEqual({ ready: true });
  const [a, b] = await Promise.all([1, 2].map(() => post('speech', { text: 'Anna', lang: 'de' }, phone)));
  expect(a!.headers.get('content-type')).toBe('audio/wav');
  expect(await b!.text()).toBe('sound');
  await post('character', { character: 'saloon' });
  await post('speech', { text: 'Anna', lang: 'de' }, phone);
  expect(made).toEqual(['announcer de Anna', 'saloon de Anna']);
  expect(new Set(prepared)).toEqual(new Set(['announcer', 'saloon']));
  expect((await post('speech', { text: 'Anna', lang: 'de' }, {})).status).toBe(403); // another website
  expect((await post('speech', { text: 'Anna', lang: 'fr' }, phone)).status).toBe(400);
  expect((await post('speech', { text: 'x'.repeat(1001), lang: 'de' }, phone)).status).toBe(400);
  expect((await post('voice-package', {}, { 'x-pin': pin() })).status).toBe(403);
});

// REQ:FR-66
test('the demo changes nothing that is saved', async () => {
  await post('user', { user: 0, name: 'Real' });
  await post('coach', { user: 0, often: 'off' });
  await post('character', { character: 'saloon' });
  const before = { ...(await state(s.token)), log: [] };
  const files = () => [p.state, p.games].map((f) => (existsSync(f) ? readFileSync(f, 'utf8') : ''));
  const saved = files();
  expect((await post('demo', { on: true }, { 'x-pin': pin() })).status).toBe(403); // from this computer only
  expect((await post('demo-end-game')).status).toBe(400);
  await post('demo', { on: true });
  await post('capture', { id: 'a', source: 'camera' }); // a camera without a game does not end it
  await post('report', { id: 'a', machine: true, readings: [], seen: null });
  for (const [action, body] of [['demo-end-game', {}], ['demo-end-game', {}], ['user', { user: 1, name: 'Changed' }], ['initials', { user: 1, initials: 'XYZ' }], ['coach', { user: 0, often: 'game' }], ['character', { character: 'announcer' }], ['add-user', { name: 'New' }], ['next-round', {}], ['knockout', { strikes: 2 }]] as const)
    expect((await post(action, body)).status, action).toBe(200);
  const demo = await state(s.token);
  expect(demo).toMatchObject({ demo: true, test: false, signal: true, character: 'announcer' });
  expect(demo.games).toHaveLength(5);
  expect(demo.shared.url).toBeUndefined(); // invented numbers are never shared
  expect((await post('import', { text: '{}' })).status).toBe(400);
  await post('demo', { on: false });
  expect(files()).toEqual(saved);
  expect({ ...(await state(s.token)), log: [], source: '', capturer: '', signal: false }).toEqual(before);
});

test('a game at the machine ends the demo and counts; a recording does not run on into it', async () => {
  await post('capture', { id: 'a', source: 'camera' });
  await post('demo', { on: true });
  const played = [reading(0, 0), reading(0, 0), reading(500, 0), reading(500, 0)];
  await post('report', { id: 'a', machine: true, readings: played, seen: played[3] });
  expect(await state()).toMatchObject({ demo: false, running: true, players: [{ score: 500 }, { score: 0 }, { score: null }, { score: null }] });
  expect((await post('demo', { on: true })).status).toBe(409);
  await post('capture', { id: 'a', source: 'film', test: true });
  await s.close();
  await start();
  await post('capture', { id: 'b', source: 'film', test: true });
  await post('demo', { on: true });
  expect((await post('report', { id: 'b', readings: played, seen: null })).status).toBe(409);
  expect(await state()).toMatchObject({ demo: true });
});
