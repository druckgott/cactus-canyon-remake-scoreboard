import { Button, Switch } from '@heroui/react';
import { useEffect, useState } from 'react';
import { CHARACTERS, type Character } from '../../core/characters.ts';
import { useControl } from '../control.ts';
import { announce, anyOf, coachAloud, hush, myVoice, sayingsOn, setCoachAloud, setSayings, setVoice, speak, voices } from '../sounds.ts';
import { usePrefs } from '../usePrefs.ts';
import { Choice, Panel, Setting } from './Parts.tsx';

/** Who speaks, and how on this device; the scoreboard only has the switch for the sound. REQ:FR-51 */
export function SoundCard() {
  const { t, lang } = usePrefs();
  const { state, unlocked, act } = useControl();
  const choose = async (character: Character) => {
    if (!(await act('character', { character }))) return;
    hush();
    speak(anyOf(t.characters[character].turn)(state.users[0]?.name ?? t.player(1)), lang);
  };
  return (
    <Panel title={t.soundTitle} req="FR-51 Characters" about={t.characterAbout}>
      <Setting label={t.character}>
        <Choice label={t.character} value={state.character} isDisabled={!unlocked} options={CHARACTERS.map((id) => ({ id, name: t.characters[id].name }))} onChange={(id) => void choose(id as Character)} />
      </Setting>
      <VoicePackage />
      <CoachVoice />
      <Sayings />
      {!state.voice?.ready && <VoiceChoice />}
    </Panel>
  );
}

/** Loads the voices of the characters once for all devices. REQ:FR-52 */
function VoicePackage() {
  const { t } = usePrefs();
  const { state, act } = useControl();
  const { voice, local } = state;
  if (!voice || voice.ready || (!local && voice.percent === undefined)) return null;
  return (
    <Setting req="FR-52 Voices of the characters" label={t.voicePackageLabel} note={t.voicePackageNote}>
      <Button isDisabled={voice.percent !== undefined} onPress={() => void act('voice-package')}>
        {voice.percent === undefined ? t.voicePackage : t.voicePackageLoading(voice.percent)}
      </Button>
    </Setting>
  );
}

/** REQ:FR-34 */
function CoachVoice() {
  const { t, lang } = usePrefs();
  const [on, setOn] = useState(coachAloud());
  return (
    <Setting req="FR-34 Say tips aloud" label={t.tipVoice}>
    <Switch
      aria-label={t.tipVoice}
      isSelected={on}
      onChange={(v) => {
        setOn(v);
        setCoachAloud(v);
        hush();
        if (v) announce(t.voiceSample, lang);
      }}
    >
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
    </Switch>
    </Setting>
  );
}

function Sayings() {
  const { t, lang } = usePrefs();
  const [on, setOn] = useState(sayingsOn());
  return (
    <Setting req="FR-42 Lines before announcements" label={t.sayingsLabel}>
      <Choice
        label={t.sayingsLabel}
        value={on ? 'on' : 'off'}
        options={[
          { id: 'off', name: t.sayingsOff },
          { id: 'on', name: t.sayingsOn },
        ]}
        onChange={(id) => {
          setOn(id === 'on');
          setSayings(id === 'on');
          hush();
          if (id === 'on') announce(t.sayingsSample, lang);
        }}
      />
    </Setting>
  );
}

function VoiceChoice() {
  const { t, lang } = usePrefs();
  const [, update] = useState(0);
  useEffect(() => {
    const loaded = () => update((n) => n + 1);
    speechSynthesis.addEventListener('voiceschanged', loaded);
    return () => speechSynthesis.removeEventListener('voiceschanged', loaded);
  }, []);
  const all = voices(lang);
  if (all.length < 2) return null;
  const name = (v: SpeechSynthesisVoice) => v.name.replace(/^Microsoft | - (German|English).*$/g, '');
  return (
    <Setting req="FR-37 Voice" label={t.voice} note={t.voiceNote}>
        <Choice
          label={t.voice}
          value={myVoice(lang)?.name ?? ''}
          options={all.map((v) => ({ id: v.name, name: v.localService ? name(v) : t.voiceOnline(name(v)) }))}
          onChange={(id) => {
            setVoice(lang, id);
            update((n) => n + 1);
            hush();
            speak(t.voiceSample, lang);
          }}
        />
    </Setting>
  );
}
