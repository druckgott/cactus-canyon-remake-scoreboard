import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { StateView } from '../../server/api.ts';

// The desert behind every page: a train runs along with the balls of a game and stops with a puff of steam at its
// end; between games a tumbleweed rolls by now and then. Own drawing, decoration only. REQ:FR-44

type Mode = 'idle' | 'running' | 'done';
const GROUND = 96; // px of sand under the rail
const BEAM = 210; // front end of the night light
const BALLS = 3;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Puff {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  big: boolean;
}

export function Scene({ state, left }: { state: StateView; left: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [mode, setMode] = useState<Mode>('idle');
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const nextId = useRef(0);

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // derived while rendering: the end of a game stays visible until the next one
  if (state.running && mode !== 'running') setMode('running');
  if (!state.running && mode === 'running') setMode('done');
  const p = mode === 'idle' ? 0 : mode === 'done' ? 1 : Math.min(BALLS, state.ball ?? 1) / (BALLS + 1);

  const { w, h } = size;
  const s = Math.min(1.7, Math.max(0.8, w / 1000));
  const g = h - GROUND; // top of the rail
  const sx = w - 22 * s; // signal
  const x = 6 * s + Math.max(0, sx - (BEAM - 5) * s - 6 * s) * p;
  const pos = useRef({ x, g, s });
  useEffect(() => {
    pos.current = { x, g, s };
  });

  const puff = (big: boolean) => {
    if (still()) return;
    const { x, g, s } = pos.current;
    const id = nextId.current++;
    setPuffs((all) => [
      ...all.slice(-40),
      {
        id,
        x: x + 126 * s,
        y: g - 44 * s,
        dx: (big ? -20 + Math.random() * 40 : -26 - Math.random() * 14) * s,
        dy: (big ? -46 : -34 - Math.random() * 10) * s,
        big,
      },
    ]);
  };
  useEffect(() => {
    if (mode === 'running') {
      const t = setInterval(() => puff(false), 900);
      return () => clearInterval(t);
    }
    if (mode === 'idle') return;
    // a puff of steam once the train has stopped
    const timers = Array.from({ length: 7 }, (_, i) => setTimeout(() => puff(true), 450 + i * 90));
    return () => timers.forEach(clearTimeout);
  }, [mode]);

  const stars = Array.from({ length: Math.round(w / 22) }, (_, i) => ({ x: (i * 97) % Math.max(w, 1), y: (i * 53) % Math.max(20, g - 70), r: i % 3 ? 0.8 : 1.4, d: (i % 7) * 0.4 }));
  const mesa = (hgt: number, off: number) => {
    let d = `M0 ${g}`;
    for (let mx = 0; mx <= w + 60; mx += 60) d += ` L${mx} ${g - hgt - ((mx * 7 + off) % 23)} L${mx + 30} ${g - hgt * 0.7 - ((mx * 3 + off) % 17)}`;
    return `${d} L${w} ${g} Z`;
  };
  const sleepers: number[] = [];
  for (let sl = 0; sl < w; sl += 10 * s) sleepers.push(sl);
  const sunY = Math.max(20, g * 0.35);

  return (
    <div ref={box} aria-hidden="true" className="scene pointer-events-none fixed inset-y-0 right-0 left-0 -z-10 md:left-(--scene-left)" style={{ '--scene-left': left, maxWidth: 'none' } as CSSProperties}>
      {w > 0 && (
        <svg width={w} height={h} className={`block scene-${mode}`}>
          <defs>
            <linearGradient id="scene-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--scene-sky1)" />
              <stop offset="1" stopColor="var(--scene-sky2)" />
            </linearGradient>
          </defs>
          <rect width={w} height={h} fill="url(#scene-sky)" />
          <g className="scene-night">
            {stars.map((st, i) => (
              <circle key={i} className="scene-star" cx={st.x} cy={st.y} r={st.r} fill="white" style={{ animationDelay: `${st.d}s` }} />
            ))}
            <circle cx={w * 0.78} cy={sunY} r={11 * s} fill="oklch(0.95 0.03 90)" />
            <circle cx={w * 0.78 + 5 * s} cy={sunY - 3 * s} r={10 * s} fill="var(--scene-sky1)" />
          </g>
          <g className="scene-day">
            <circle cx={w * 0.78} cy={sunY} r={16 * s} fill="oklch(0.95 0.12 95)" opacity={0.9} />
            <circle cx={w * 0.78} cy={sunY} r={28 * s} fill="oklch(0.95 0.12 95)" opacity={0.2} />
          </g>
          <path d={mesa(46 * s, 5)} fill="var(--scene-mesa2)" />
          <path d={mesa(26 * s, 11)} fill="var(--scene-mesa)" />
          <rect y={g} width={w} height={h - g} fill="var(--scene-ground)" />
          {[0.12, 0.3, 0.58, 0.83].map((f, i) => (
            <Cactus key={f} x={w * f} y={g - 3 * s} s={s * (i % 2 ? 0.8 : 1.05)} />
          ))}
          {sleepers.map((sl) => (
            <rect key={sl} x={sl} y={g + 1} width={6 * s} height={3 * s} fill="var(--scene-sleeper)" />
          ))}
          <rect y={g - 1} width={w} height={2} fill="var(--scene-rail)" />
          <g transform={`translate(${sx},${g}) scale(${s})`}>
            <rect x={-1.5} y={-50} width={3} height={50} fill="var(--scene-iron)" />
            <rect x={-6} y={-62} width={12} height={22} rx={3} fill="var(--scene-iron)" />
            <circle className="scene-lamp-r" cx={0} cy={-56} r={3.5} />
            <circle className="scene-lamp-g" cx={0} cy={-46} r={3.5} />
          </g>
          <g className="scene-weed" style={{ '--w': w } as React.CSSProperties}>
            <g className="scene-hop">
              <g className="scene-spin" transform={`translate(0,${g - 10 * s})`} fill="none" stroke="var(--scene-weed)" strokeWidth={1.3}>
                <circle r={9 * s} />
                <path d={`M${-7 * s} ${-3 * s} Q0 ${-9 * s} ${7 * s} ${2 * s} M${-5 * s} ${5 * s} Q${2 * s} ${-4 * s} ${6 * s} ${-6 * s} M${-8 * s} ${s} Q${-s} ${7 * s} ${5 * s} ${6 * s}`} />
              </g>
            </g>
          </g>
          <g>
            {puffs.map((pf) => (
              <circle
                key={pf.id}
                className={`scene-puff ${pf.big ? 'scene-puff-big' : ''}`}
                cx={pf.x}
                cy={pf.y}
                r={(pf.big ? 5 : 3.5) * s}
                fill="var(--scene-smoke)"
                style={{ '--dx': `${pf.dx}px`, '--dy': `${pf.dy}px`, '--s': pf.big ? 4 : 3 } as React.CSSProperties}
                onAnimationEnd={() => setPuffs((all) => all.filter((o) => o.id !== pf.id))}
              />
            ))}
          </g>
          <g className="scene-train" style={{ transform: `translate(${x}px, ${g}px) scale(${s})` }}>
            <Train />
          </g>
        </svg>
      )}
    </div>
  );
}

function Cactus({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`} fill="var(--scene-cactus)">
      <rect x={-5} y={-48} width={10} height={48} rx={5} />
      <rect x={-17} y={-34} width={8} height={18} rx={4} />
      <rect x={-17} y={-20} width={16} height={7} rx={3.5} />
      <rect x={9} y={-40} width={8} height={20} rx={4} />
      <rect x={1} y={-26} width={16} height={7} rx={3.5} />
    </g>
  );
}

function Wheel({ x, r }: { x: number; r: number }) {
  return (
    <g className="scene-wheel">
      <circle cx={x} cy={-r} r={r} fill="var(--scene-iron)" stroke="var(--scene-brass)" strokeWidth={1.2} />
      <line x1={x - r + 1} y1={-r} x2={x + r - 1} y2={-r} stroke="var(--scene-brass)" />
      <line x1={x} y1={-2 * r + 1} x2={x} y2={-1} stroke="var(--scene-brass)" />
    </g>
  );
}

// car, tender and engine facing right; y = 0 is the top of the rail
function Train() {
  return (
    <>
      <g className="scene-car">
        <rect x={0} y={-27} width={40} height={18} rx={2} fill="var(--scene-car)" />
        <rect x={-2} y={-31} width={44} height={4} rx={1} fill="var(--scene-iron)" />
        {[5, 16, 27].map((wx) => (
          <rect key={wx} x={wx} y={-23} width={7} height={6} fill="var(--scene-window)" />
        ))}
        <line x1={40} y1={-8} x2={46} y2={-8} stroke="var(--scene-iron)" strokeWidth={2} />
        <Wheel x={8} r={5} />
        <Wheel x={32} r={5} />
      </g>
      <g className="scene-tender">
        <rect x={45} y={-24} width={30} height={15} rx={2} fill="var(--scene-iron)" />
        <path d="M47 -24 l4 -5 h18 l4 5z" fill="oklch(0.2 0 0)" />
        <line x1={75} y1={-8} x2={79} y2={-8} stroke="var(--scene-iron)" strokeWidth={2} />
        <Wheel x={52} r={5} />
        <Wheel x={68} r={5} />
      </g>
      <g className="scene-loco">
        <rect x={78} y={-35} width={20} height={26} fill="var(--scene-iron)" />
        <rect x={76} y={-38} width={24} height={4} rx={1} fill="var(--scene-car)" />
        <rect x={82} y={-31} width={10} height={8} fill="var(--scene-window)" />
        <rect x={97} y={-27} width={36} height={17} rx={3} fill="var(--scene-iron)" />
        <line x1={100} y1={-27} x2={100} y2={-10} stroke="var(--scene-brass)" strokeWidth={1.5} />
        <line x1={116} y1={-27} x2={116} y2={-10} stroke="var(--scene-brass)" strokeWidth={1.5} />
        <circle cx={110} cy={-27} r={4} fill="var(--scene-brass)" />
        <path d="M121 -43 h11 l-3 8 v8 h-5 v-8z" fill="var(--scene-iron)" />
        <path className="scene-night scene-beam" d={`M136 -22 L${BEAM} -36 L${BEAM} -4z`} fill="var(--scene-window)" />
        <circle cx={134} cy={-22} r={3} fill="var(--scene-brass)" />
        <rect x={78} y={-11} width={57} height={3} fill="var(--scene-iron)" />
        <path d="M133 -10 l9 10 h-9z" fill="var(--scene-car)" />
        <Wheel x={124} r={4} />
        <Wheel x={88} r={8} />
        <Wheel x={106} r={8} />
        <line x1={88} y1={-6} x2={106} y2={-6} stroke="var(--scene-brass)" strokeWidth={2} />
      </g>
    </>
  );
}
