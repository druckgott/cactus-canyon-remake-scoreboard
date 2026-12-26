import { nextTurn, type Turn } from '../core/balls.ts';
import type { StateView } from '../server/api.ts';

let turn: Turn | null = null;
/** Follows every state, whichever page is open; the same state twice changes nothing. REQ:FR-35 */
export const turnOf = (state: StateView) => (turn = nextTurn(turn, state));
