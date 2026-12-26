// Looks for the display in a phone picture outside the page's thread: it takes seconds.
import type { Frame } from '../core/dmd.ts';
import { find } from '../core/phone.ts';

onmessage = (e: MessageEvent<Frame>) => postMessage(find(e.data));
