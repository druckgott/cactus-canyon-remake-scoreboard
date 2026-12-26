// What the coach says. REQ:FR-49
import type { StateView } from '../server/api.ts';
import type { Texts } from './texts.ts';

export function goalText({ coach }: StateView, t: Texts, user: number) {
  const { goal, lit, made, games } = coach.goals[user]!;
  const g = t.goals[goal];
  return lit && g.lit ? g.lit : `${g.name}. ${g.how}${made ? ` ${t.madeIn(made, games)}` : ''}`;
}
