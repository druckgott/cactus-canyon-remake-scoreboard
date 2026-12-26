// REQ:FR-32
// The desktop app: the server for the phones and the page that reads the picture, in its own window.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, net, screen, session, shell, systemPreferences } from 'electron';
import { paths } from '../core/paths.ts';
import { noteRunning, running } from '../server/running.ts';
import { startServer, type RunningServer } from '../server/server.ts';
import { isOwnPage, isWebLink } from './links.ts';
import { setAppMenu } from './menu.ts';
import { appUpdates } from './update.ts';

// --data=<folder> keeps a test away from the real scores
const p = paths(app.commandLine.getSwitchValue('data') || undefined);
let server: RunningServer | undefined;
let forget: (() => void) | undefined;
let win: BrowserWindow | undefined;
let quitting = false;

function german(): boolean {
  try {
    return (JSON.parse(readFileSync(p.settings, 'utf8')) as { ui?: { lang?: string } }).ui?.lang === 'de';
  } catch {
    return false; // no choice yet
  }
}

function openWindow(url: string, open: string): BrowserWindow {
  // on the screen with the mouse pointer, centred, 24 pt from its edges
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width = Math.max(900, Math.min(1280, area.width - 48));
  const height = Math.max(600, Math.min(860, area.height - 48));
  const w = new BrowserWindow({
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
    minWidth: 900,
    minHeight: 600,
    title: 'Pin Stream',
    // it keeps reading behind other windows, and calls out names before anyone clicked
    webPreferences: { sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  if (process.platform !== 'darwin') w.removeMenu();
  w.webContents.setWindowOpenHandler(({ url: to }) => {
    if (isWebLink(to)) void shell.openExternal(to);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, to) => {
    if (isOwnPage(to, url)) return;
    e.preventDefault();
    if (isWebLink(to)) void shell.openExternal(to);
  });
  void w.loadURL(open);
  return w;
}

async function start(): Promise<void> {
  if (await running(p.server)) {
    await dialog.showMessageBox(
      german()
        ? { type: 'info', message: 'Pin Stream läuft schon', detail: 'Es wurde im Terminal gestartet. Beende es dort und öffne die App dann noch einmal.' }
        : { type: 'info', message: 'Pin Stream is already running', detail: 'It was started in the terminal. Quit it there, then open the app again.' },
    );
    return app.quit();
  }
  // only the packaged app looks for updates, not a start from the repo
  const updates = app.isPackaged ? appUpdates('https://github.com/druckgott/cactus-canyon-remake-scoreboard/releases') : undefined;
  server = await startServer({
    paths: p,
    staticDir: join(app.getAppPath(), 'dist', 'ui'),
    licensesFile: app.isPackaged ? join(process.resourcesPath, 'THIRD_PARTY_LICENSES.txt') : join(app.getAppPath(), 'dist', 'THIRD_PARTY_LICENSES.txt'),
    voiceDir: join(app.getAppPath(), 'src', 'voices'),
    debugIds: app.commandLine.hasSwitch('debug-ids'),
    appUpdates: updates,
    fetch: (url, init) => net.fetch(url, init), // knows the certificates of the system, unlike the one of Node
  });
  // the own page may use the capture card and keep the screen on, any other page nothing
  const { url } = server;
  const allowed = (perm: string, origin: string) => ['media', 'screen-wake-lock', 'clipboard-sanitized-write'].includes(perm) && isOwnPage(origin, url);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb, details) => cb(allowed(perm, details.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm, origin) => allowed(perm, origin));
  if (process.platform === 'darwin') {
    setAppMenu(() => win, true);
    await systemPreferences.askForMediaAccess('camera');
  }
  forget = noteRunning(p.server, url);
  win = openWindow(url, server.open);
  // at the start and every hour, but never into a running download
  const lookForUpdate = () => {
    const found = updates?.view();
    if (found?.percent === undefined && !found?.restarting) updates?.check().catch((e: unknown) => console.error('Update check failed:', e));
  };
  lookForUpdate();
  setInterval(lookForUpdate, 60 * 60 * 1000);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  // the server saves the scores while it closes
  app.on('before-quit', (e) => {
    if (quitting || !server) return;
    e.preventDefault();
    quitting = true;
    forget?.();
    void server.close().finally(() => app.quit());
  });
  app
    .whenReady()
    .then(start)
    .catch((e: unknown) => {
      dialog.showErrorBox('Pin Stream', e instanceof Error ? e.message : String(e));
      app.exit(1);
    });
}
