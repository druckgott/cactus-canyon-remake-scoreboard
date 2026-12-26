import { usePrefs } from '../usePrefs.ts';

// The machine in the menu: the HDMI plug reaches for it until its picture arrives, then the display lights up.
// Own drawing, how it moves is in index.css.
export function Connection({ on, phone, collapsed }: { on: boolean; phone: boolean; collapsed: boolean }) {
  const { t } = usePrefs();
  const text = !on ? t.hdmiOff : phone ? t.phoneOn : t.hdmiOn;
  return (
    <div data-req="FR-55 HDMI connection" className="hidden shrink-0 md:block" title={collapsed ? text : undefined}>
      <svg viewBox={collapsed ? '0 0 100 88' : '0 0 208 88'} aria-hidden="true" className={`plug-in w-full ${on ? 'plug-in-on' : ''}`}>
        <defs>
          <linearGradient id="cable">
            <stop offset="0.3" stopColor="#8d8494" />
            <stop offset="1" stopColor="#8d8494" stopOpacity="0" />
          </linearGradient>
        </defs>
        {!collapsed && (
          <g className="plug-in-plug">
            <rect x="96" y="22.5" width="116" height="5" fill="url(#cable)" />
            <rect x="69" y="20" width="10" height="10" rx="1" fill="#cfc8d6" />
            <path d="M79 17h16l6 4v8l-6 4H79z" fill="#4a4252" stroke="#8d8494" />
          </g>
        )}
        <path d="M14 70v16M80 70v16" stroke="#b9b1c0" strokeWidth="3" strokeLinecap="round" />
        <path d="M22 42h50l14 20H8z" fill="#1f5a4c" stroke="#d4a017" strokeWidth="1.5" />
        <g className="plug-in-lamp">
          <circle cx="37" cy="49" r="2.5" />
          <circle cx="57" cy="49" r="2.5" />
          <circle cx="47" cy="54" r="2.5" />
        </g>
        <rect x="6" y="62" width="82" height="12" rx="2" fill="#7a2f1f" stroke="#d4a017" strokeWidth="1.5" />
        <circle cx="47" cy="68" r="2" fill="#ffd66b" />
        <rect x="17" y="3" width="60" height="40" rx="4" fill="#7a2f1f" stroke="#d4a017" strokeWidth="1.5" />
        <circle cx="32" cy="13" r="4" fill="#ffd66b" />
        <path d="M47 20V8M47 15h-4v-3M47 17h4v-4" fill="none" stroke="#6fbf73" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M56 20l3-8h8l3 8z" fill="#c8643c" />
        <rect x="22" y="22" width="50" height="17" rx="1.5" fill="#120a05" />
        <g className="plug-in-dots" fill="#ff9a5c">
          <circle cx="39" cy="30.5" r="2" />
          <circle cx="47" cy="30.5" r="2" />
          <circle cx="55" cy="30.5" r="2" />
        </g>
        <path className="plug-in-check" d="M41 30.5l4.5 4.5L54 26" pathLength="1" />
        <circle className="plug-in-ring" cx="47" cy="30.5" r="13" />
      </svg>
      <div role="status" className={collapsed ? 'sr-only' : 'mt-1 px-1 text-sm leading-snug'}>
        <b className="font-semibold">{text}</b>
        {!on && <p className="m-0 opacity-75 [@media(max-height:740px)]:hidden">{t.noSignalText}</p>}
      </div>
    </div>
  );
}
