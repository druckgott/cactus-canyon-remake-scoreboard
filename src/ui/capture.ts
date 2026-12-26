// Reads the picture of the machine: camera or recording -> dots -> readings for the server. Runs once per page,
// outside the components, so changing the page does not stop it.
import { isCard } from '../core/card.ts';
import { AREAS, brightness, isMachine, isWaiting, locate, read, ROWS, COLS, sampleColors, type Area, type Frame, type Reading } from '../core/dmd.ts';
import { readMachineList, type MachineChampion } from '../core/machineLists.ts';
import { checks, COMPLETE, corners, Tracker, type Check, type Look, type Point, type Raster } from '../core/phone.ts';
import { findSigns } from '../core/signs.ts';
import { ApiError, post, send } from './api.ts';

const SEARCH_EVERY = 1000; // ms between two looks for the dots, only until the first score is read
const REPORT_EVERY = 100;
const PICTURE_EVERY = 100; // for the video on other devices
const RETRY_AFTER = 2000;
const PHONE_LOST = 5000; // ms without a score before the display is looked for again
const PHONE_AWAY = 60_000; // ms without a score before the machine counts as not connected
const PHONE_PULL = 100; // ms between two corrections of the position
const PHONE_SHOWN = 500;
const PHONE_MEMORY = 300; // pictures with scores that the share is taken from, about 10 s

export interface CaptureView {
  status: 'off' | 'starting' | 'running' | 'noCamera' | 'denied' | 'busy' | 'elsewhere';
  cameras: string[];
  source: string;
  test: boolean;
  size: string;
  searching: boolean;
  recording: boolean;
  area: Area;
  phone: PhoneView | null;
  aim: boolean; // no display found yet in a picture that is not HDMI
}
/** How well a phone camera sees the display. REQ:FR-69 */
export interface PhoneView {
  corners: Point[];
  width: number;
  height: number;
  share: number | null; // 0 to 1: pictures with scores of the last 10 s that could be read
  seen: number; // pictures with scores since the display was found
  read: number; // and how many of them could be read
  checks: Check[];
  lost: boolean; // no scores for a while: an animation, or the phone has moved
}

const id = String(Math.random()); // not randomUUID: phones open the page without HTTPS, where it is missing
export const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
// The browser pauses a video that leaves the page, but the scores need it on every page. REQ:FR-45
video.onpause = () => video.isConnected || video.ended || void video.play().catch(() => {});
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true })!;

let view: CaptureView = { status: 'off', cameras: [], source: '', test: false, size: '', searching: false, recording: false, area: AREAS[0]!, phone: null, aim: false };
let cameraArea: Area = AREAS[0]!;
const listeners = new Set<() => void>();
function set(change: Partial<CaptureView>) {
  view = { ...view, ...change };
  listeners.forEach((l) => l());
}
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const captureView = () => view;

let dots: Uint8Array | null = null; // newest dots, for the picture of what the app reads
export const newestDots = () => dots;
let readings: Reading[] = [];
let seen: Reading | null = null;
let signs: string[] = []; // titles since the last report, each once
let rope = false; // the newest picture shows the awards before a launch
let champions: MachineChampion[] = []; // of the machine, since the last report. REQ:FR-60
let waiting = false; // it did since the last report
let launch = false; // a phone saw the scores before a ball
let fresh = false; // a picture came since the last report
let machine = false; // and it shows the machine, not what a card sends without a signal
let run = 0; // counts up with every start, so an old one ends
let searched = 0;
export const setWatched = (on: boolean) => void (watched = on);
let watched = false;

function grab(): Frame | null {
  const { videoWidth: width, videoHeight: height } = video;
  if (!width || !height) return null;
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  context.drawImage(video, 0, 0);
  return context.getImageData(0, 0, width, height);
}

let tracker: Tracker | null = null; // where a phone camera sees the display
let finder: Worker | null = null;
let looking = false;
let phoneRead = 0; // when a score was read last
let phonePulled = 0;
let phoneShown = 0;
let phoneSeen: boolean[] = []; // the last pictures with scores: could they be read?
let phoneCount = { seen: 0, read: 0 };
let phoneLast: Look | null = null;

/** The display is searched in the background, in the newest picture only. REQ:FR-68 */
function findPhone(frame: Frame) {
  if (looking) return;
  looking = true;
  const mine = run;
  finder ??= new Worker(new URL('./finder.ts', import.meta.url), { type: 'module' });
  finder.onmessage = ({ data }: MessageEvent<Raster | null>) => {
    looking = false;
    // meanwhile the display may read again, or have been found as a straight HDMI picture
    if (mine !== run || !data || (tracker ? performance.now() - phoneRead < PHONE_LOST : !view.searching)) return;
    tracker = new Tracker(data);
    phoneRead = performance.now();
    phoneSeen = [];
    set({ searching: false, aim: false });
  };
  finder.onerror = () => (looking = false);
  finder.postMessage(frame);
}
function forgetPhone() {
  tracker = phoneLast = null;
  phoneSeen = [];
  phoneCount = { seen: 0, read: 0 };
  launch = false;
  if (view.phone || view.aim) set({ phone: null, aim: false });
}
/** Straightens a phone picture; what is read from it and how is the same as for HDMI. */
function phoneColors(frame: Frame): Uint8Array {
  const now = performance.now();
  const mayPull = now - phonePulled > PHONE_PULL;
  const { colors, reads, look: k } = tracker!.next(frame, mayPull);
  if (mayPull) phonePulled = now;
  if (reads) phoneRead = now;
  if (k.fit > COMPLETE && k.whole) {
    [phoneLast, phoneSeen] = [k, [...phoneSeen, reads].slice(-PHONE_MEMORY)];
    phoneCount = { seen: phoneCount.seen + 1, read: phoneCount.read + +reads };
  }
  const lost = now - phoneRead > PHONE_LOST;
  if (lost) findPhone(frame);
  if (now - phoneShown > PHONE_SHOWN) {
    phoneShown = now;
    const { width, height } = frame;
    const { raster } = tracker!;
    set({ phone: { corners: corners(raster), width, height, share: phoneSeen.length ? phoneSeen.filter(Boolean).length / phoneSeen.length : null, ...phoneCount, checks: phoneLast ? checks(frame, raster, phoneLast) : [], lost } });
  }
  return colors;
}

function readFrame(again = false) {
  const frame = grab();
  if (!frame) return;
  fresh = true;
  machine = tracker ? performance.now() - phoneRead < PHONE_AWAY : isMachine(frame);
  const colors = tracker ? phoneColors(frame) : sampleColors(frame, view.area);
  const now = brightness(colors);
  // An unchanged picture gives the same reading; only the expensive part is skipped.
  const changed = again || !dots || now.some((v, i) => Math.abs(v - dots![i]!) > 12);
  dots = now;
  if (changed) {
    seen = read(now);
    // before a ball only grey or white tells whose turn it is, and in a phone picture they are too close (NFR-1)
    if (tracker && seen?.screen === 'skill') {
      seen = null;
      launch = true;
    }
    if (!seen) signs = [...new Set([...signs, ...findSigns(colors)])];
    rope = !tracker && !seen && isWaiting(now); // on a phone the screen without scores cannot be told from the one with them
    if (!seen) champions.push(...readMachineList(now));
  }
  waiting ||= rope;
  if (seen) {
    readings.push(seen);
    if (view.searching) set({ searching: false });
  } else if (view.searching && performance.now() - searched > SEARCH_EVERY) {
    const found = locate(frame);
    searched = performance.now();
    if (found) setArea(found, true);
    else {
      findPhone(frame);
      if (view.aim === machine) set({ aim: !machine });
    }
  }
}

function watchFrames(mine: number) {
  const next = () => {
    if (mine !== run) return;
    readFrame();
    video.requestVideoFrameCallback(next);
  };
  video.requestVideoFrameCallback(next);
}

setInterval(() => void report(), REPORT_EVERY);
let reporting = false;
async function report() {
  if (reporting || (!fresh && !(video.paused && view.status === 'running'))) return;
  reporting = true;
  const batch = readings.slice(-100);
  const titles = signs;
  const waited = waiting;
  const machineChampions = champions.slice(-100);
  readings = [];
  signs = [];
  champions = [];
  waiting = false;
  fresh = false;
  try {
    await post('report', { id, readings: batch, seen, machine, signs: titles, waiting: waited, ...(tracker && { kit: launch }), champions: machineChampions });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'notCapturing') {
      stop();
      set({ status: 'elsewhere' });
    }
  } finally {
    reporting = false;
  }
}

setInterval(() => {
  if (!watched || view.status !== 'running' || !canvas.width) return;
  canvas.toBlob((b) => b && void send(`picture?id=${id}`, b).catch(() => {}), 'image/jpeg', 0.7);
}, PICTURE_EVERY);

function stop() {
  run++;
  stopRecording();
  if (video.srcObject instanceof MediaStream) video.srcObject.getTracks().forEach((t) => t.stop());
  if (video.src) URL.revokeObjectURL(video.src);
  video.srcObject = null;
  video.removeAttribute('src');
  dots = seen = null;
  readings = [];
  signs = [];
  champions = [];
  searched = 0;
  forgetPhone();
}

/** The camera with this name; without one the likeliest capture card. REQ:FR-1 */
export async function startCamera(name = '', area: Area = cameraArea): Promise<void> {
  stop();
  const mine = run;
  cameraArea = area;
  set({ status: 'starting', test: false, area, searching: true, size: '' });
  const again = (status: CaptureView['status']) => {
    if (mine !== run) return;
    set({ status });
    setTimeout(() => mine === run && void startCamera(name), RETRY_AFTER);
  };
  try {
    let all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (all.some((d) => !d.label)) {
      // names show only once the camera was allowed
      (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop());
      all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    }
    if (mine !== run) return;
    set({ cameras: all.map((d) => d.label) });
    // a chosen camera that is gone is waited for, never replaced by a webcam
    const device = name ? all.find((d) => d.label === name) : (all.find((d) => isCard(d.label)) ?? all[0]);
    if (!device) return again('noCamera');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: device.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    if (mine !== run) return stream.getTracks().forEach((t) => t.stop());
    stream.getVideoTracks()[0]!.onended = () => again('noCamera');
    video.srcObject = stream;
    await video.play();
    await post('capture', { id, source: device.label });
    const { width, height, frameRate } = stream.getVideoTracks()[0]!.getSettings();
    set({ status: 'running', source: device.label, size: `${width} × ${height}, ${Math.round(frameRate ?? 0)} fps` });
    watchFrames(mine);
  } catch (e) {
    again(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : e instanceof DOMException && e.name === 'NotReadableError' ? 'busy' : 'noCamera');
  }
}

/** Plays a recording as a test; nothing of it is saved. REQ:FR-2 */
export async function playFile(file: File): Promise<void> {
  stop();
  const mine = run;
  set({ status: 'starting', test: true, source: file.name, area: AREAS[0]!, searching: true, size: '' });
  video.src = URL.createObjectURL(file);
  try {
    await post('capture', { id, source: file.name, test: true });
    await video.play();
    set({ status: 'running', size: `${video.videoWidth} × ${video.videoHeight}` });
    watchFrames(mine);
  } catch (e) {
    if (mine === run) set({ status: 'off' });
    throw e;
  }
}
// After a jump the scores of another moment would count as a new game or not at all. REQ:FR-3
video.onseeking = () => {
  if (!view.test || view.status !== 'running') return;
  readings = [];
  signs = [];
  champions = [];
  void post('capture', { id, source: view.source, test: true }).catch(() => {});
};

/** REQ:FR-22 */
export function setArea(area: Area, located = false, save = true) {
  forgetPhone();
  set({ area, searching: false });
  readFrame(true);
  if (view.test || !save) return;
  cameraArea = area;
  void post('settings', { area, located }).catch(() => {});
}
export function searchArea() {
  forgetPhone();
  searched = 0;
  set({ searching: true });
  if (video.paused) readFrame(true);
}

let recorder: MediaRecorder | null = null;
/** Records the picture in parts of 5 seconds, so it need not fit into memory. REQ:FR-11 */
export function startRecording() {
  if (!(video.srcObject instanceof MediaStream)) return;
  const type = ['video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp8'].find((t) => MediaRecorder.isTypeSupported(t));
  recorder = new MediaRecorder(video.srcObject, { ...(type && { mimeType: type }), videoBitsPerSecond: 8_000_000 });
  const url = `file?kind=${type?.includes('mp4') ? 'mp4' : 'webm'}&id=${crypto.randomUUID()}`;
  let parts = Promise.resolve();
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts = parts.then(() => send(url, e.data)).catch(() => stopRecording());
  };
  recorder.start(5000);
  set({ recording: true });
}
export function stopRecording() {
  if (recorder?.state === 'recording') recorder.stop();
  recorder = null;
  if (view.recording) set({ recording: false });
}
/** REQ:FR-12 */
export async function snapshot(): Promise<void> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (blob) await send('file?kind=png', blob);
}

/** Draws the dots as the app reads them. REQ:FR-16 */
export function drawDots(target: HTMLCanvasElement) {
  const g = target.getContext('2d')!;
  Object.assign(target, { width: COLS * 4, height: ROWS * 4 });
  g.fillStyle = '#120c06';
  g.fillRect(0, 0, target.width, target.height);
  dots?.forEach((v, i) => {
    if (v < 25) return;
    g.fillStyle = `rgb(${v} ${v * 0.66} ${v * 0.2})`;
    g.fillRect((i % COLS) * 4, Math.floor(i / COLS) * 4, 3, 3);
  });
}
