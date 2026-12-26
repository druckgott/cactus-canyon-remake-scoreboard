import { Button, Switch } from '@heroui/react';
import { useEffect, useRef, useState } from 'react';
import type { LicensesView } from '../../server/api.ts';
import { useControl } from '../control.ts';
import { CoachCard } from '../components/CoachSettings.tsx';
import { LanguageCard } from '../components/LanguageCard.tsx';
import { Dialog, Panel, Setting } from '../components/Parts.tsx';
import { SoundCard } from '../components/SoundSettings.tsx';
import { isRule, parseLicenses, type LicenseList } from '../licenseText.ts';
import { notify } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';

export function SettingsPage() {
  const { t, cardCurves, setCardCurves } = usePrefs();
  const { state, act, ask } = useControl();
  const [licenses, setLicenses] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const take = async (f: File) => {
    const text = await f.text();
    if ((await ask({ title: t.importTitle, text: t.importAsk, yes: t.replace })) && (await act('import', { text }))) notify({ status: 'success', title: t.importDone });
  };
  return (
    <>
      <LanguageCard />
      <Panel title={t.board} req="FR-47 Curve on the card">
        <Setting label={t.cardCurves}>
          <Switch aria-label={t.cardCurves} isSelected={cardCurves} onChange={setCardCurves}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </Setting>
      </Panel>
      <CoachCard />
      <SoundCard />
      {state.local && (
        <Panel title={t.phones} req="FR-14 Operate with a PIN">
          <p className="m-0">{t.phonesText}</p>
          <ul className="m-0 list-none p-0 font-mono text-lg">
            {state.addresses.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="m-0 text-lg">
            {t.pin}: <b className="font-mono">{state.pin}</b>
          </p>
        </Panel>
      )}
      {state.local && (
        <Panel title={t.assistant} req="FR-71 MCP">
          <p className="m-0">{t.assistantText}</p>
          <p className="m-0 font-mono text-lg">{location.origin}/mcp</p>
          <p className="m-0">{t.assistantClaude}</p>
          <code className="block text-sm break-all select-all">{`claude mcp add --transport http pin-stream ${location.origin}/mcp --header "x-pin: ${state.pin}"`}</code>
        </Panel>
      )}
      {state.local && !state.demo && (
        <Panel
          title={t.demo}
          req="FR-66 Demo"
          actions={
            <Button variant="outline" isDisabled={state.signal || state.test} onPress={() => void act('demo', { on: true })}>
              {t.demoStart}
            </Button>
          }
        >
          <p className="m-0">{t.demoAbout}</p>
          {state.signal && <p className="m-0 text-sm text-muted">{t.errors.demoBusy}</p>}
        </Panel>
      )}
      {state.local && (
        <Panel
          title={t.importTitle}
          req="FR-31 Take over data"
          actions={
            <Button variant="outline" isDisabled={state.test || state.demo} onPress={() => file.current?.click()}>
              {t.importChoose}
            </Button>
          }
        >
          <p className="m-0">{t.importText}</p>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void take(f);
            }}
          />
        </Panel>
      )}
      <Panel
        title={t.about}
        actions={
          <Button variant="outline" onPress={() => setLicenses(true)}>
            {t.showLicenses}
          </Button>
        }
      >
        <p className="m-0">Pin Stream {__APP_VERSION__}</p>
        <p className="m-0">{t.aboutText}</p>
      </Panel>
      {licenses && <Licenses onClose={() => setLicenses(false)} />}
    </>
  );
}

/** REQ:FR-80 */
function Licenses({ onClose }: { onClose: () => void }) {
  const { t } = usePrefs();
  const [list, setList] = useState<LicenseList | null>();
  useEffect(() => {
    fetch('/api/licenses')
      .then((r) => (r.ok ? (r.json() as Promise<LicensesView>) : Promise.reject(new Error(r.statusText))))
      .then(({ text }) => setList(parseLicenses(text)))
      .catch(() => setList(null));
  }, []);
  return (
    <Dialog title={t.licenses} onClose={onClose}>
      {list === undefined && <p>{t.loading}</p>}
      {list === null && <p>{t.errors.licensesMissing}</p>}
      {list?.packages.map((p) => (
        <details key={p.id}>
          <summary className="cursor-pointer">
            <b>{p.id}</b> <span className="text-muted">{p.license}</span>
          </summary>
          <div className="text-xs">
            {p.paragraphs.map((lines, i) => (isRule(lines) ? <hr key={i} /> : <p key={i}>{lines.map((l, n) => <span key={n} className="block">{l}</span>)}</p>))}
          </div>
        </details>
      ))}
    </Dialog>
  );
}
