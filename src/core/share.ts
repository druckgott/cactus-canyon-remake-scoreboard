// What rounds share: only how often each goal was made and in how many games. No names, no single games. REQ:FR-53
import { GOALS, type Tally } from './coach.ts';

const REPO = 'cactus-canyon-remake-statistics';
export const SHARED_FILE = `https://raw.githubusercontent.com/druckgott/${REPO}/main/statistics.json`;

const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** The file with everyone's numbers was written by strangers: goals this version does not know are dropped, anything odd refuses it all. */
export function readTally(text: string): Tally | null {
  try {
    const all = (JSON.parse(text) as { goals: Record<string, { made: number; games: number }> }).goals;
    const known = GOALS.filter((g) => Object.hasOwn(all, g)).map((g) => [g, { made: all[g]!.made, games: all[g]!.games }] as const);
    if (!known.length && Object.keys(all).length) return null;
    return known.every(([, t]) => isCount(t.made) && isCount(t.games) && t.made <= t.games) ? Object.fromEntries(known) : null;
  } catch {
    return null;
  }
}

/** Opens GitHub with the finished entry; the person sees it there and sends it. */
export const shareUrl = (goals: Tally) =>
  `https://github.com/druckgott/${REPO}/issues/new?${new URLSearchParams({ title: 'Statistics', body: `\`\`\`json\n${JSON.stringify({ goals }, null, 1)}\n\`\`\`` })}`;
