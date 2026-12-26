import { createContext, use } from 'react';
import type { StateView } from '../server/api.ts';

export interface Control {
  state: StateView;
  unlocked: boolean; // this device may operate
  act: (action: string, body?: unknown) => Promise<boolean>; // shows what went wrong by itself
  ask: (question: Question) => Promise<boolean>;
}
export interface Question {
  title: string;
  text: string;
  yes: string;
}
export const ControlContext = createContext<Control | null>(null);

export function useControl(): Control {
  const c = use(ControlContext);
  if (!c) throw new Error('ControlContext missing');
  return c;
}
