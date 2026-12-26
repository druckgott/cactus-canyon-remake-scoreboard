// Which ball everybody is on. REQ:FR-35
import type { Reading } from './dmd.ts';

export const BALLS = 3; // shortcut: factory setting of the machine, read "Balls per game" if someone plays with another one

export interface Turn {
  active: number;
  ball: number;
  extra: number; // extra balls in this turn
  stage: 'before' | 'ready' | 'played' | 'again'; // where the ball is: launch not seen, waiting for the launch, launched, waiting again
  launched: number; // score at the last launch
}
interface Situation {
  running: boolean;
  missed: boolean;
  active: number | null;
  ball: number | null;
  reading: Reading | null;
  players: { score: number | null }[]; // player 1 first
}

/** Follows the game from one state to the next. Null: not known yet. */
export function nextTurn(turn: Turn | null, s: Situation): Turn | null {
  const { active, ball, reading: r } = s;
  if (!active || !(s.running || s.missed)) return null;
  const shown = r?.screen === 'play' && r.active === active && r.ball === ball;
  let now: number | null = ball;
  if (ball === null) now = turn?.ball === 1 || !s.players.some((p) => p.score) ? 1 : null; // a game starts
  else if (!shown) now = turn && turn.ball + (active < turn.active ? 1 : 0); // before a launch the machine shows no number
  if (!now) return null;
  const score = s.players[active - 1]?.score ?? 0;
  const alone = s.players.filter((p) => p.score !== null).length === 1;
  const same = turn?.active === active && turn.ball === now;
  let extra = same ? turn.extra : 0;
  let launched = same ? turn.launched : 0;
  let stage: Turn['stage'] = same ? turn.stage : turn?.active === active && turn.stage === 'again' ? 'ready' : 'before';
  if (r?.screen === 'skill' && r.active === active) {
    // up again after playing: an extra ball, or the next ball of someone who plays alone; its number will tell
    if (stage === 'played' && score > launched && !alone) extra++;
    stage = alone && (stage === 'again' || (stage === 'played' && score > launched)) ? 'again' : 'ready';
    launched = score;
  } else if (shown) {
    if (stage === 'again') extra++;
    if (stage !== 'before') stage = 'played';
  }
  return { active, ball: now, extra, stage, launched };
}

export function ballsOf(turn: Turn, player: number) {
  const now = player === turn.active;
  const played = player < turn.active ? turn.ball : turn.ball - 1;
  return { played, now, left: Math.max(0, BALLS - played - (now ? 1 : 0)), total: Math.max(BALLS, turn.ball) };
}
