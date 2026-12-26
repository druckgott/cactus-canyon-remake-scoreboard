import { useEffect, useRef } from 'react';
import type { Character } from '../../core/characters.ts';
import type { Cheer } from '../../core/game.ts';
import { anyOf, fanfare, say } from '../sounds.ts';
import { usePrefs } from '../usePrefs.ts';

const LASTS = 7500;

/** Fireworks for a new best of the day and for the winner. REQ:FR-20,FR-25 */
export function Celebration({ cheer, character, onEnd }: { cheer: Cheer; character: Character; onEnd: () => void }) {
  const { t, lang } = usePrefs();
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ t, lang, character, onEnd });
  useEffect(() => {
    latest.current = { t, lang, character, onEnd };
  });
  useEffect(() => {
    const { t, lang, character } = latest.current;
    fanfare();
    const speech = setTimeout(() => say(anyOf(t.characters[character][cheer.kind === 'win' ? 'win' : 'best'])(cheer.name), lang), 2200);
    const end = setTimeout(() => latest.current.onEnd(), LASTS);
    let frame = 0;
    const c = canvas.current!;
    const g = c.getContext('2d');
    if (g && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(c, { width: innerWidth, height: innerHeight });
      const started = performance.now();
      let sparks: { x: number; y: number; dx: number; dy: number; life: number; hue: number }[] = [];
      let next = 0;
      const power = Math.max(9, Math.max(c.width, c.height) / 130); // the explosions grow with the screen
      const size = power / 2;
      const draw = (now: number) => {
        if (now > next && now - started < LASTS - 1500) {
          next = now + 350;
          const x = c.width * (0.15 + Math.random() * 0.7);
          const y = c.height * (0.1 + Math.random() * 0.5);
          const hue = Math.random() * 360;
          for (let i = 0; i < 170; i++) {
            const a = Math.random() * 2 * Math.PI;
            const v = Math.sqrt(Math.random()) * power; // the root fills the circle evenly
            sparks.push({ x, y, dx: Math.cos(a) * v, dy: Math.sin(a) * v, life: 1, hue });
          }
        }
        g.clearRect(0, 0, c.width, c.height);
        sparks = sparks.filter((s) => (s.life -= 0.013) > 0);
        for (const s of sparks) {
          s.x += s.dx;
          s.y += s.dy += 0.06;
          s.dx *= 0.985;
          g.fillStyle = `hsl(${s.hue} 100% 65% / ${s.life})`;
          g.fillRect(s.x, s.y, size, size);
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }
    return () => {
      clearTimeout(speech);
      clearTimeout(end);
      cancelAnimationFrame(frame);
    };
  }, [cheer]);
  return (
    <div role="alert" className="pointer-events-none fixed inset-0 z-50 grid place-content-center bg-black/80 text-center text-white">
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      <p className="relative m-0 text-2xl">{cheer.kind === 'win' ? t.won : t.dayBest}</p>
      <strong className="brand relative text-[clamp(3rem,12vw,10rem)] break-words">{cheer.name}</strong>
      <p className="relative m-0 text-3xl tabular-nums">{cheer.score.toLocaleString(t.locale)}</p>
    </div>
  );
}
