import { useState, type PointerEvent } from 'react';
import { usePrefs } from '../usePrefs.ts';

/** One value of a person, game by game through the evening. Every curve has its own height. REQ:FR-38 */
export function Curve({ title, name, color, list, games, show }: { title: string; name: string; color: string; list: { game: number; value: number }[]; games: number; show: (n: number) => string }) {
  const { t } = usePrefs();
  const [picked, setPicked] = useState<number | null>(null);
  const at = Math.min(picked ?? list.length - 1, list.length - 1); // the last game until someone points at another one
  const top = Math.max(1, ...list.map((p) => p.value));
  const x = (i: number) => (games > 1 ? 8 + ((list[i]!.game - 1) / (games - 1)) * 284 : 150);
  const y = (i: number) => 72 - (list[i]!.value / top) * 62;
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const to = ((e.clientX - box.left) / box.width) * 300;
    setPicked(list.reduce((best, _, i) => (Math.abs(x(i) - to) < Math.abs(x(best) - to) ? i : best), 0));
  };
  return (
    <div>
      <div className="flex flex-wrap justify-between gap-x-3">
        <span className="text-sm text-muted tabular-nums">{title}</span>
        <span className="text-sm text-muted tabular-nums">
          {t.gameNumber(list[at]!.game)}: {show(list[at]!.value)}
        </span>
      </div>
      <svg
        viewBox="0 0 300 80"
        role="img"
        tabIndex={0}
        aria-label={`${title}, ${name}: ${list.map((p) => `${t.gameNumber(p.game)} ${show(p.value)}`).join(', ')}`}
        className="block w-full cursor-crosshair touch-pan-y"
        onPointerMove={point}
        onPointerDown={point}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          setPicked(Math.max(0, Math.min(list.length - 1, at + step)));
        }}
      >
        <line x1="0" x2="300" y1="72" y2="72" stroke="currentColor" opacity="0.3" />
        <line x1={x(at)} x2={x(at)} y1="4" y2="72" stroke="currentColor" opacity="0.5" />
        <polyline points={list.map((_, i) => `${x(i)},${y(i)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {list.map((p, i) => (
          <circle key={p.game} cx={x(i)} cy={y(i)} r={i === at ? 7 : 5} fill={color} stroke="var(--surface)" strokeWidth="2" />
        ))}
      </svg>
      <div className="flex justify-between">
        <span className="text-sm text-muted tabular-nums">{t.gameNumber(1)}</span>
        {games > 1 && <span className="text-sm text-muted tabular-nums">{t.gameNumber(games)}</span>}
      </div>
    </div>
  );
}
