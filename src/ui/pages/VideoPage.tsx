import { Alert, Button, Slider, ToggleButton } from '@heroui/react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { cardChip } from '../../core/card.ts';
import type { Area } from '../../core/dmd.ts';
import { captureView, drawDots, type PhoneView, playFile, searchArea, setArea, snapshot, startCamera, startRecording, stopRecording, subscribe, video } from '../capture.ts';
import { post } from '../api.ts';
import { useControl } from '../control.ts';
import { Choice, Panel } from '../components/Parts.tsx';
import { notify } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';

const AUTOMATIC = '';
const PICTURE_TIME = 1 / 30; // shortcut: one step is 1/30 s, read the rate from the file if recordings come from elsewhere

export function VideoPage() {
  const { t } = usePrefs();
  const { state } = useControl();
  const { reading, log } = state;
  const num = (n: number) => n.toLocaleString(t.locale);
  return (
    <>
      {state.local ? <Local /> : <img src="/api/video" alt={t.video} data-req="FR-16 Video" className="aspect-video w-full max-w-4xl rounded-lg bg-black" />}
      <Panel title={t.log} req="FR-76 Log">
        <p className="m-0">{reading ? t.readNow(Object.entries(reading.scores).map(([p, s]) => `P${p} ${num(s)}`).join(' · ')) : t.readNothing}</p>
        <ol tabIndex={0} className="m-0 max-h-60 list-none overflow-auto p-0 text-sm tabular-nums">
          {[...log].reverse().map((l, i) => (
            <li key={log.length - i} className="break-all">
              <span className="text-muted">{new Date(l.time).toLocaleTimeString(t.locale)}</span> {t.events[l.event]} {l.detail}
            </li>
          ))}
        </ol>
      </Panel>
    </>
  );
}

/** The page on the computer reads the picture itself and shows it without a detour. */
function Local() {
  const { t } = usePrefs();
  const { state } = useControl();
  const view = useSyncExternalStore(subscribe, captureView);
  const [frame, setFrame] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const holder = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    video.className = 'block size-full';
    el.prepend(video);
    if (video.paused && !video.ended && video.srcObject) void video.play(); // the browser pauses a video that is moved
  }, []);
  const running = view.status === 'running';
  const camera = () => void startCamera(state.capture.camera, state.capture.area);
  const saveSnapshot = useCallback(() => void snapshot().catch(() => notify({ status: 'danger', title: t.errors.failed })), [t]);
  const step = (by: number) => {
    video.pause();
    video.currentTime = Math.max(0, video.currentTime + by * PICTURE_TIME);
  };

  // REQ:FR-3 keys of the old app, never while a control has the focus
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest('input, select, button, [role=dialog], [role=slider], [role=group]')) return;
      const key = e.key.toLowerCase();
      if (key === 's') saveSnapshot();
      else if (!captureView().test) return;
      else if (key === ' ') void (video.paused ? video.play() : video.pause());
      else if (key === 'b') step(-1);
      else if (key === 'n') step(1);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [saveSnapshot]);

  const scores = state.reading && Object.values(state.reading.scores).map((s) => s.toLocaleString(t.locale)).join(' · ');
  const nameOf = (label: string) => { // REQ:FR-73
    const chip = cardChip(label);
    return chip ? t.captureCard(chip) : label;
  };
  return (
    <>
      <Panel title={t.source} about={t.phoneSource} req="FR-1 Choose the source">
        <div className="flex flex-wrap items-end gap-3">
        <Choice
          label={t.camera}
          value={view.test ? AUTOMATIC : (state.capture.camera ?? AUTOMATIC)}
          options={[{ id: AUTOMATIC, name: t.automatic }, ...[...new Set([...view.cameras, state.capture.camera ?? ''])].filter(Boolean).map((c) => ({ id: c, name: nameOf(c) }))]}
          onChange={(name) => {
            void post('settings', { camera: name });
            void startCamera(name, state.capture.area);
          }}
        />
        <Button variant="outline" onPress={() => file.current?.click()}>
          {t.openRecording}
        </Button>
        <input
          ref={file}
          type="file"
          accept="video/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void playFile(f).catch(() => notify({ status: 'danger', title: t.cannotPlay }));
          }}
        />
        {(view.test || view.status === 'elsewhere') && <Button onPress={camera}>{view.test ? t.backToCamera : t.readHere}</Button>}
        </div>
      </Panel>
      {!running && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.capture[view.status]}</Alert.Title>
          </Alert.Content>
        </Alert>
      )}
      <div className="mx-auto w-full overflow-hidden rounded-xl bg-(--score-card) p-3" style={{ maxWidth: 'min(100%, calc(60vh * 16 / 9))' }}>
        <div ref={holder} data-req="FR-16 Video" className="relative aspect-video bg-black">
          {view.phone ? <Outline phone={view.phone} /> : frame ? <Frame area={view.area} /> : view.aim && <Target />}
        </div>
        <div className="pt-1 text-xs text-white/70">
          {nameOf(view.source)} {view.size}
        </div>
      </div>
      {view.test && <Playback step={step} />}
      <Panel
        title={t.picture}
        req="FR-22 Picture position"
        actions={
          <>
            <Button variant="outline" isDisabled={!running} onPress={searchArea}>
              {t.search}
            </Button>
            <ToggleButton isSelected={frame} onChange={setFrame}>
              {t.showFrame}
            </ToggleButton>
          </>
        }
      >
        <Alert status={scores ? 'success' : view.searching ? 'warning' : 'default'}>
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{scores ? t.readNow(scores) : view.searching ? t.searching : t.readNothing}</Alert.Title>
          </Alert.Content>
        </Alert>
        {view.phone ? <PhoneQuality phone={view.phone} /> : view.aim && !frame ? <PhoneSteps /> : <p className="m-0 text-sm">{frame ? t.frameHint : t.pictureText}</p>}
        <Dots />
      </Panel>
      <Panel
        title={t.save}
        req="FR-11 Record, FR-12 Snapshot"
        actions={
          <>
            <Button variant={view.recording ? 'danger' : 'outline'} isDisabled={!running || view.test} onPress={view.recording ? stopRecording : startRecording}>
              {view.recording ? t.stopRecord : t.record}
            </Button>
            <Button variant="outline" isDisabled={!running} onPress={saveSnapshot}>
              {t.snapshot}
            </Button>
          </>
        }
      >
        <p className="m-0 text-sm text-muted">{t.keys}</p>
      </Panel>
    </>
  );
}

/** Good, usable or bad, by the share of pictures that could be read. */
const level = ({ lost, share }: PhoneView) => (lost || share === null ? 'default' : share >= 0.75 ? 'success' : share >= 0.4 ? 'warning' : 'danger');

/** The display as the app found it in the phone picture. REQ:FR-69 */
function Outline({ phone }: { phone: PhoneView }) {
  return (
    <svg viewBox={`0 0 ${phone.width} ${phone.height}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden>
      <polygon points={phone.corners.map((p) => p.join()).join(' ')} fill="none" stroke={`var(--${phone.lost ? 'muted' : level(phone)})`} strokeWidth={3} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Where the display should be, until it is found. REQ:FR-70 */
function Target() {
  const { t } = usePrefs();
  const { videoWidth: width, videoHeight: height } = video;
  const w = width * 0.9;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0 size-full" role="img" aria-label={t.phoneTarget}>
      <rect x={(width - w) / 2} y={(height - w / 4) / 2} width={w} height={w / 4} rx={8} fill="none" stroke="var(--accent)" strokeWidth={3} strokeDasharray="12 8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** REQ:FR-70 */
function PhoneSteps() {
  const { t } = usePrefs();
  return (
    <ol data-req="FR-70 Line up the phone" className="m-0 grid list-decimal gap-1 pl-5 text-sm">
      {t.phoneSteps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

/** REQ:FR-69 */
function PhoneQuality({ phone }: { phone: PhoneView }) {
  const { t } = usePrefs();
  const percent = Math.round((phone.share ?? 0) * 100);
  const num = (n: number) => n.toLocaleString(t.locale);
  return (
    <div data-req="FR-69 Quality of the phone picture" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <strong>{t.phone[level(phone)]}</strong>
        {phone.share !== null && <span className="text-sm tabular-nums">{t.phoneShare(percent)}</span>}
      </div>
      <meter className="h-2 w-full" min={0} max={100} low={40} high={75} optimum={100} value={percent} aria-label={t.phoneShare(percent)} />
      <p className="m-0 text-sm">{phone.lost ? t.phoneLost : t.phoneHints[phone.checks.find((c) => !c.ok)?.id ?? 'fine']}</p>
      <dl className="m-0 grid gap-x-8 text-sm sm:grid-cols-2">
        {phone.checks.map(({ id, ok, value }) => (
          <div key={id} className="flex justify-between gap-3 border-t border-separator py-1.5">
            <dt>
              <span aria-hidden className={ok ? 'text-success' : 'text-warning'}>
                {ok ? '✓' : '!'}
              </span>{' '}
              {t.phoneChecks[id].name}
            </dt>
            <dd className="m-0 tabular-nums">{t.phoneChecks[id].value(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 border-t border-separator py-1.5">
          <dt>{t.phoneTotal}</dt>
          <dd className="m-0 tabular-nums">{t.phoneCount(num(phone.read), num(phone.seen), phone.seen ? Math.round((100 * phone.read) / phone.seen) : 0)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Dots() {
  const { t } = usePrefs();
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const timer = setInterval(() => canvas.current && drawDots(canvas.current), 100);
    return () => clearInterval(timer);
  }, []);
  return <canvas ref={canvas} role="img" aria-label={t.dots} className="aspect-[4] w-full rounded-lg bg-black" />;
}

/** REQ:FR-3 */
function Playback({ step }: { step: (by: number) => void }) {
  const { t } = usePrefs();
  const [now, setNow] = useState({ paused: video.paused, at: 0, length: 0 });
  useEffect(() => {
    const timer = setInterval(() => setNow({ paused: video.paused, at: video.currentTime, length: Number.isFinite(video.duration) ? video.duration : 0 }), 200);
    return () => clearInterval(timer);
  }, []);
  const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <Panel title={t.playback} req="FR-3 Control a recording">
      <div className="flex flex-wrap items-center gap-3">
        <Button onPress={() => void (video.paused ? video.play() : video.pause())}>{now.paused ? t.play : t.pause}</Button>
        <Button variant="tertiary" isIconOnly aria-label={t.frameBack} onPress={() => step(-1)}>
          −1
        </Button>
        <Slider
          aria-label={t.position}
          className="min-w-48 flex-1"
          minValue={0}
          maxValue={Math.max(1, now.length)}
          step={0.1}
          value={now.at}
          onChange={(v) => {
            video.pause();
            video.currentTime = Number(v);
          }}
        >
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
        <Button variant="tertiary" isIconOnly aria-label={t.frameForward} onPress={() => step(1)}>
          +1
        </Button>
        <output className="tabular-nums">
          {time(now.at)} / {time(now.length)}
        </output>
      </div>
    </Panel>
  );
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
function moved([left, top, width, height]: Area, dx: number, dy: number, size: boolean): Area {
  if (size) return [left, top, clamp(width + dx, 0.1, 1 - left), clamp(height + dy, 0.1, 1 - top)];
  return [clamp(left + dx, 0, 1 - width), clamp(top + dy, 0, 1 - height), width, height];
}

/** The frame over the dots: drag it, drag its corner, or use the arrow keys. REQ:FR-22 */
function Frame({ area }: { area: Area }) {
  const { t } = usePrefs();
  const grip = useRef<{ x: number; y: number; area: Area; size: boolean } | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>, done: boolean) => {
    const g = grip.current;
    if (!g) return;
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    if (done) grip.current = null;
    setArea(moved(g.area, (e.clientX - g.x) / box.width, (e.clientY - g.y) / box.height, g.size), false, done);
  };
  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={t.frame}
      className="area-frame absolute cursor-move touch-none"
      style={{ left: `${area[0] * 100}%`, top: `${area[1] * 100}%`, width: `${area[2] * 100}%`, height: `${area[3] * 100}%` }}
      onPointerDown={(e) => {
        if (e.button) return;
        grip.current = { x: e.clientX, y: e.clientY, area, size: e.target !== e.currentTarget };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => move(e, false)}
      onPointerUp={(e) => move(e, true)}
      onPointerCancel={() => (grip.current = null)}
      onKeyDown={(e) => {
        const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!by) return;
        e.preventDefault();
        setArea(moved(area, by[0]! / 1280, by[1]! / 720, e.shiftKey));
      }}
    >
      <i className="absolute -right-3 -bottom-3 size-6 cursor-nwse-resize rounded-full bg-accent" />
    </div>
  );
}
