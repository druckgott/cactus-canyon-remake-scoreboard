import { useEffect, useState } from 'react';

interface Mark {
  text: string;
  top: number;
  left: number;
}
/** Requirement numbers on the parts of the page, only with --debug-ids. REQ:FR-17 */
export function DebugIds() {
  const [marks, setMarks] = useState<Mark[]>([]);
  const [open, setOpen] = useState('');
  useEffect(() => {
    const look = () =>
      setMarks(
        [...document.querySelectorAll<HTMLElement>('[data-req]')].flatMap((e) => {
          const r = e.getBoundingClientRect();
          return r.width ? [{ text: e.dataset.req!, top: r.top + scrollY - 9, left: r.right + scrollX - 48 }] : [];
        }),
      );
    look();
    const timer = setInterval(look, 500);
    return () => clearInterval(timer);
  }, []);
  return marks.map((m) => (
    <button key={`${m.text}${m.top}`} type="button" onClick={() => setOpen(open === m.text ? '' : m.text)} className="absolute z-40 rounded bg-sky-900/85 px-1 font-mono text-[11px] text-white" style={{ top: m.top, left: m.left }}>
      {open === m.text ? m.text : m.text.split(' ')[0]}
    </button>
  ));
}
