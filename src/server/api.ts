// What the page and the server exchange.
import type { CoachSettings, NextGoal } from '../core/coach.ts';
import type { Character } from '../core/characters.ts';
import type { Area, Reading } from '../core/dmd.ts';
import type { GameEvent, GameView } from '../core/game.ts';
import type { Career } from '../core/history.ts';
import type { MachineChampion } from '../core/machineLists.ts';

export type Theme = 'system' | 'light' | 'dark';
export interface PrefsView {
  lang?: 'en' | 'de';
  theme?: Theme;
  sidebarCollapsed?: boolean;
  cardCurves?: boolean; // the small curves on the score cards; missing: shown
}
export type LogEvent = GameEvent | 'source' | 'located' | 'saved' | 'imported';
/** How the picture gets in; kept so the next start finds it again. */
export interface CaptureSettings {
  camera?: string; // name of the device: its id changes with the address of the page
  area?: Area;
}
export interface StateView extends GameView {
  local: boolean; // the page on this computer, which may do everything and reads the picture
  test: boolean; // a recording plays: nothing is saved
  demo: boolean; // an invented evening plays by itself: nothing is saved. REQ:FR-66
  signal: boolean; // pictures of the machine are coming in
  phone: boolean; // from a phone camera
  source: string;
  reading: Reading | null;
  coach: CoachSettings & { goals: NextGoal[] }; // the next goal of every person
  careers: Career[]; // everybody over all evenings, who played most first. REQ:FR-63,FR-65
  character: Character; // who speaks
  voice?: VoiceView; // missing: the characters cannot speak on this computer
  shared: { all: boolean; at?: number; games: number; url?: string }; // whose games decide how hard a goal is; games: of the own round; url: shares them. REQ:FR-53
  machineChampions: MachineChampion[]; // the machine's own lists, as last seen. REQ:FR-60
  machineHistory: MachineChampion[]; // the best entry ever seen per list and initials. REQ:FR-62
  capture: CaptureSettings;
  capturer: string; // the page that reads the picture; another one stops
  watched: boolean; // someone looks at the video on another device
  log: { time: number; event: LogEvent; detail?: string }[];
  addresses: string[]; // for the other devices
  pin?: string; // only for the page on this computer
  debugIds: boolean;
  appUpdate?: AppUpdateView; // a newer release, only for the page on this computer in the desktop app
  updateCheck?: { at?: number }; // there, too: when it last looked for one
}
/** The voices of the characters. REQ:FR-52 */
export interface VoiceView {
  ready: boolean; // the package is there
  percent?: number; // while it is loaded
}
export interface AppUpdateView {
  version: string; // without "v"
  url: string; // its release page
  installable: boolean; // the app installs it itself; else the page links to the download
  percent?: number; // while it is downloaded
  restarting?: boolean; // downloaded, the app is about to restart into it
}
/** What the capturing page reports, about ten times a second. */
export interface Report {
  id: string;
  readings: Reading[]; // one per picture that could be read, oldest first
  seen: Reading | null; // what the newest picture shows
  signs?: string[]; // titles seen since the last report
  machine: boolean; // the newest picture comes from the machine
  waiting?: boolean; // a launch was awaited since the last report (CODE = EXTENDED)
  kit?: boolean; // only from a phone camera: it saw the scores before a ball, but not whose turn it is
  champions?: MachineChampion[]; // of the machine's own lists, seen since the last report
}
export type ErrorCode = 'invalidRequest' | 'pin' | 'unknown' | 'nobodyHere' | 'nameTaken' | 'notCapturing' | 'licensesMissing' | 'playing' | 'demoBusy' | 'updateFailed' | 'updateCheckFailed' | 'loadFailed' | 'voiceFailed' | 'noVoice' | 'failed';
export interface LicensesView {
  text: string;
}
export const TOKEN_HASH = 'token';
export const TOKEN_HEADER = 'x-app-token';
export const PIN_HEADER = 'x-pin';

/** Puts the stored choices into the page, so it opens in the right language and theme. */
export const withPrefs = (html: string, prefs: PrefsView) => html.replace('<head>', `<head><meta name="prefs" content="${JSON.stringify(prefs).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">`);
