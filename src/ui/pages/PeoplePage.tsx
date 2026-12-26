import { Button, Input, Switch } from '@heroui/react';
import { useState } from 'react';
import { useControl } from '../control.ts';
import { Kit, Panel, Swatch } from '../components/Parts.tsx';
import { toScore } from '../format.ts';
import { notify } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';

export function PeoplePage() {
  const { t } = usePrefs();
  const { state, unlocked, act, ask } = useControl();
  const [name, setName] = useState('');
  return (
    <>
      <Panel
        title={t.people}
        about={t.activeAbout}
        req="FR-10 Edit names and high scores,FR-57 Active people"
        actions={
          <Button variant="danger-soft" isDisabled={!unlocked} onPress={() => void ask({ title: t.resetHighscores, text: t.resetAsk, yes: t.delete }).then((yes) => yes && act('reset-highscores'))}>
            {t.resetHighscores}
          </Button>
        }
      >
        <div className="flex flex-col divide-y divide-separator">
          <div aria-hidden="true" className="hidden items-center gap-3 pb-2 text-sm text-muted sm:flex">
            <span className="flex-1 pl-6.5">{t.columns[0]}</span>
            <span className="w-36 text-right">{t.highscore}</span>
            <span className="w-28 text-center">{t.playedWith}</span>
            <span className="w-14">{t.here}</span>
          </div>
          {state.users.map((u, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3 py-2.5">
              <Swatch color={u.color} />
              {/* the key puts in a value changed elsewhere, but never while someone is typing here */}
              <Commit key={`n${u.name}`} label={`${t.name} ${i + 1}`} value={u.name} disabled={!unlocked} className="min-w-32 flex-1" onCommit={(v) => act('user', { user: i, name: v })} />
              <Commit
                key={`h${u.highscore}`}
                label={`${t.highscore} ${i + 1}`}
                value={u.highscore.toLocaleString(t.locale)}
                disabled={!unlocked}
                className="w-36 text-right tabular-nums"
                onCommit={async (v) => {
                  const highscore = toScore(v);
                  if (highscore !== null) return act('user', { user: i, highscore });
                  notify({ status: 'danger', title: t.digitsOnly });
                  return false;
                }}
              />
              <span className="flex w-28 justify-center">
                <Kit kit={u.kit} />
              </span>
              <Switch aria-label={`${t.here}: ${u.name}`} isSelected={state.here.includes(i)} isDisabled={!unlocked} onChange={(here) => void act('user', { user: i, here })} className="sm:w-14">
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <span className="sm:hidden">{t.here}</span>
                </Switch.Content>
              </Switch>
            </div>
          ))}
        </div>
      </Panel>
      {unlocked && (
        <Panel title={t.addPerson} req="FR-30 More than ten people">
          <form
            className="flex flex-wrap gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void act('add-user', { name }).then((ok) => ok && setName(''));
            }}
          >
            <Input variant="secondary" aria-label={t.newPerson} placeholder={t.newPerson} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} className="min-w-56 flex-1" />
            <Button type="submit" isDisabled={!name.trim()}>
              {t.addPerson}
            </Button>
          </form>
        </Panel>
      )}
    </>
  );
}

/** A field that saves when it is left or with Enter, and goes back to the old value if that fails. */
function Commit(props: { label: string; value: string; disabled: boolean; className: string; onCommit: (v: string) => Promise<boolean> }) {
  const [text, setText] = useState(props.value);
  return (
    <Input
      variant="secondary"
      aria-label={props.label}
      maxLength={30}
      disabled={props.disabled}
      className={props.className}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={() => text !== props.value && void props.onCommit(text).then((ok) => !ok && setText(props.value))}
    />
  );
}
