import { useEffect, useState } from 'react';
import { PIN_HEADER, TOKEN_HASH, TOKEN_HEADER, type ErrorCode, type PrefsView, type StateView } from '../server/api.ts';

// The key of this start: behind # when the page opens, kept for this tab (a reload has no # any more).
function readToken(): string {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get(TOKEN_HASH);
  if (!fromHash) return sessionStorage.getItem(TOKEN_HASH) ?? '';
  sessionStorage.setItem(TOKEN_HASH, fromHash);
  history.replaceState(null, '', location.pathname);
  return fromHash;
}
const token = readToken();

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';
  constructor(code: ErrorCode | 'offline') {
    super(code);
    this.code = code;
  }
}

export const storedPin = () => localStorage.getItem('pin') ?? '';
export const keepPin = (pin: string) => localStorage.setItem('pin', pin);

async function request(action: string, body: BodyInit): Promise<Response> {
  const headers: Record<string, string> = { [TOKEN_HEADER]: token };
  if (/^\d+$/.test(storedPin())) headers[PIN_HEADER] = storedPin();
  const res = await fetch(`/api/${action}`, { method: 'POST', headers, body }).catch(() => {
    throw new ApiError('offline');
  });
  if (!res.ok) throw new ApiError(((await res.json().catch(() => ({}))) as { code?: ErrorCode }).code ?? 'failed');
  return res;
}
export const send = async (action: string, body: BodyInit): Promise<void> => void (await request(action, body));
/** An announcement in the voice of the character. REQ:FR-52 */
export const speech = async (text: string, lang: 'en' | 'de') => (await request('speech', JSON.stringify({ text, lang }))).arrayBuffer();
export const post = (action: string, body: unknown = {}) => send(action, JSON.stringify(body));

// Only this computer keeps its choices on the server (which puts them into the page); a phone keeps its own.
const onServer = JSON.parse(document.querySelector<HTMLMetaElement>('meta[name=prefs]')?.content || '{}') as PrefsView;
const onPhone = () => JSON.parse(localStorage.getItem('prefs') ?? '{}') as PrefsView;
export const firstPrefs: PrefsView = token ? onServer : { ...onServer, ...onPhone() };
export function savePrefs(prefs: PrefsView): void {
  if (token) void post('prefs', prefs).catch(() => {});
  else localStorage.setItem('prefs', JSON.stringify({ ...onPhone(), ...prefs }));
}

/** Live state over one Server-Sent Events connection. */
export function useServer(): { state?: StateView; connected: boolean } {
  const [state, setState] = useState<StateView>();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const es = new EventSource(`/api/events?${TOKEN_HASH}=${encodeURIComponent(token)}`);
    es.addEventListener('state', (e) => {
      setConnected(true);
      setState(JSON.parse((e as MessageEvent<string>).data) as StateView);
    });
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, []);
  return { state, connected };
}
