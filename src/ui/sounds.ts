// Fanfare, fireworks and spoken names. Only on the device where the sound was switched on. REQ:FR-20
import { speech } from './api.ts';
import { TEXTS } from './texts.ts';

let audio: AudioContext | null = null;
export const soundOn = () => localStorage.getItem('sound') === 'on';
export const setSound = (on: boolean) => localStorage.setItem('sound', on ? 'on' : 'off');
// Browsers allow sound only after a click or key press on the page.
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => soundOn() && void (audio ??= new AudioContext()).resume());

export const anyOf = <T>(all: T[]) => all[Math.floor(Math.random() * all.length)]!;

export function say(text: string, lang: 'en' | 'de') {
  if (soundOn()) announce(text, lang);
}

// A cheeky line before every announcement, only where someone switched it on. REQ:FR-42
export const sayingsOn = () => localStorage.getItem('sayings') === 'on';
export const setSayings = (on: boolean) => localStorage.setItem('sayings', on ? 'on' : 'off');
/** Drawn from the half not heard for longest, so many others come in between, also after a restart. */
export function nextSaying(lang: 'en' | 'de') {
  const { sayings } = TEXTS[lang];
  const key = `sayingOrder-${lang}`;
  const old = (localStorage.getItem(key) ?? '').split(',').filter((n) => n && Number(n) < sayings.length).map(Number);
  const fresh = sayings
    .map((_, n) => ({ n, at: Math.random() }))
    .filter(({ n }) => !old.includes(n))
    .sort((a, b) => a.at - b.at)
    .map(({ n }) => n);
  const order = [...fresh, ...old];
  const next = order.splice(Math.floor((Math.random() * order.length) / 2), 1)[0]!;
  localStorage.setItem(key, [...order, next].join(','));
  return sayings[next]!;
}
export const announce = (text: string, lang: 'en' | 'de') => speak(sayingsOn() ? `${nextSaying(lang)} ${text}` : text, lang);

// Whether this device says what the coach has to say; how often that is belongs to the coach. REQ:FR-34,FR-50
export const coachAloud = () => Number(localStorage.getItem('tipMinutes')) > 0; // earlier versions kept minutes here
export const setCoachAloud = (on: boolean) => localStorage.setItem('tipMinutes', on ? '1' : '0');

// A voice is chosen per device; voices from the internet get the text, names included, so nobody gets one unasked. REQ:FR-37
export const voices = (lang: 'en' | 'de') =>
  speechSynthesis
    .getVoices()
    .filter((v) => v.lang.startsWith(lang))
    .sort((a, b) => Number(b.name.includes('Natural')) - Number(a.name.includes('Natural')));
export function myVoice(lang: 'en' | 'de') {
  const all = voices(lang);
  const own = all.filter((v) => v.localService);
  return all.find((v) => v.name === localStorage.getItem(`voice-${lang}`)) ?? own.find((v) => /Katja|Zira/.test(v.name)) ?? own[0] ?? null;
}
export const setVoice = (lang: 'en' | 'de', name: string) => localStorage.setItem(`voice-${lang}`, name);
speechSynthesis.getVoices(); // the first call only starts loading them
let playing: AudioBufferSourceNode | undefined;
let queue: Promise<void> = Promise.resolve(); // two characters never talk at once
let round = 0;
export function hush() {
  round++;
  queue = Promise.resolve();
  playing?.stop();
  speechSynthesis.cancel();
}
/** The character speaks; without its voices, or where the computer cannot make them, the voice of this device. REQ:FR-52 */
export function speak(text: string, lang: 'en' | 'de') {
  const mine = round;
  const a = (audio ??= new AudioContext());
  const sound = speech(text, lang).then((wav) => a.decodeAudioData(wav));
  sound.catch(() => {}); // seen below, when its turn comes
  queue = queue.then(async () => {
    const buffer = await sound.catch(() => null);
    if (mine !== round) return;
    if (!buffer || a.state !== 'running') return deviceSpeaks(text, lang);
    await new Promise<void>((done) => {
      playing = Object.assign(a.createBufferSource(), { buffer, onended: () => done() });
      playing.connect(a.destination);
      playing.start();
    });
  });
}
function deviceSpeaks(text: string, lang: 'en' | 'de') {
  const voice = myVoice(lang);
  speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: voice?.lang ?? (lang === 'de' ? 'de-DE' : 'en-US'), voice, rate: 0.95, pitch: 0.9 }));
}

export function fanfare() {
  if (!soundOn()) return;
  const a = (audio ??= new AudioContext());
  const out = a.createGain();
  const t0 = a.currentTime + 0.05;
  out.gain.value = 0.35;
  out.connect(a.destination);
  const tone = (freq: number, at: number, length: number, type: OscillatorType = 'sawtooth', to = freq, volume = 0.5) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0 + at);
    o.frequency.exponentialRampToValueAtTime(to, t0 + at + length);
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(volume, t0 + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + at + length);
    o.connect(g).connect(out);
    o.start(t0 + at);
    o.stop(t0 + at + length);
  };
  [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [659, 0.72], [1047, 0.88]].forEach(([f, at], i) => [1, 1.005, 0.5].forEach((d) => tone(f! * d, at!, i === 5 ? 1.6 : 0.22)));
  const noise = a.createBuffer(1, a.sampleRate * 1.5, a.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1));
  for (let n = 0; n < 9; n++) {
    const at = 1 + n * 0.55 + Math.random() * 0.2;
    tone(400, at, 0.45, 'sine', 1800, 0.12); // the rocket rises
    const s = a.createBufferSource();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    s.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3000, t0 + at + 0.45);
    f.frequency.exponentialRampToValueAtTime(80, t0 + at + 1.6);
    g.gain.setValueAtTime(1.6, t0 + at + 0.45);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + at + 1.8);
    s.connect(f).connect(g).connect(out);
    s.start(t0 + at + 0.45);
  }
}
