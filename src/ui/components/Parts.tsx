import { Button, Card, Input, ListBox, Modal, Popover, Select } from '@heroui/react';
import { useState, type ReactNode } from 'react';
import type { AppUpdateView } from '../../server/api.ts';
import type { Question } from '../control.ts';
import { usePrefs } from '../usePrefs.ts';

export const Swatch = ({ color }: { color?: string }) => <span aria-hidden="true" className="inline-block size-3.5 shrink-0 rounded-full border border-current/40" style={{ background: color ?? 'transparent' }} />;

/** Which rules a score was played with; nothing while that is not known. REQ:FR-59 */
export function Kit({ kit }: { kit?: boolean | undefined }) {
  const { t } = usePrefs();
  return kit === undefined ? null : (
    <small data-req="FR-59 Lyman or Extended" className="rounded border border-current/40 px-1.5 text-xs font-normal whitespace-nowrap text-muted">
      {t.kit(kit)}
    </small>
  );
}

/** A “?” that explains what stands before it. */
export function Help({ about, children }: { about: string; children: string }) {
  const { t } = usePrefs();
  return (
    <span data-req="FR-43 Explanations" className="font-sans">
      <Popover>
        <Button variant="ghost" isIconOnly aria-label={t.explainWhat(about)} className="-my-2 size-11 text-muted">
          <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-full border border-current text-sm font-bold">
            ?
          </span>
        </Button>
        <Popover.Content className="max-w-88">
          <Popover.Dialog className="text-sm whitespace-normal">{children}</Popover.Dialog>
        </Popover.Content>
      </Popover>
    </span>
  );
}

export function Panel({ title, about, req, actions, children }: { title: string; about?: string; req?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card data-req={req}>
      <Card.Header>
        <Card.Title className="flex items-center">
          {title}
          {about && <Help about={title}>{about}</Help>}
        </Card.Title>
      </Card.Header>
      <Card.Content className="flex flex-col gap-4">
        {children}
      </Card.Content>
      {actions && <Card.Footer className="flex flex-wrap justify-end gap-3">{actions}</Card.Footer>}
    </Card>
  );
}

/** One setting: what it is on the left, its control on the right, a line between two of them. */
export function Setting({ label, note, req, children }: { label: string; note?: string; req?: string; children: ReactNode }) {
  return (
    <div data-req={req} className="flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-separator pt-4 first:border-t-0 first:pt-0">
      <div className="min-w-56 flex-1">
        <div className="font-medium">{label}</div>
        {note && <p className="m-0 text-sm text-muted">{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function Choice(props: { label: string; value: string; options: { id: string; name: string }[]; onChange: (id: string) => void; isDisabled?: boolean; className?: string }) {
  return (
    <Select variant="secondary" aria-label={props.label} className={props.className ?? 'w-80 max-w-full'} selectedKey={props.value} isDisabled={props.isDisabled} onSelectionChange={(k) => k !== null && props.onChange(String(k))}>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className="field-list">
        <ListBox>
          {props.options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.name}>
              {o.name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export function Dialog({ title, wide, onClose, children, footer }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className={wide ? 'sm:max-w-3xl' : ''}>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="western text-xl">{title}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-3">{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function Confirm({ question, onAnswer }: { question: Question; onAnswer: (yes: boolean) => void }) {
  const { t } = usePrefs();
  return (
    <Dialog
      title={question.title}
      onClose={() => onAnswer(false)}
      footer={
        <>
          <Button variant="tertiary" onPress={() => onAnswer(false)}>
            {t.cancel}
          </Button>
          <Button variant="danger" onPress={() => onAnswer(true)}>
            {question.yes}
          </Button>
        </>
      }
    >
      <p className="m-0">{question.text}</p>
    </Dialog>
  );
}

/** A newer version, under the app's name in the menu. Nothing happens without a click. */
export function AppUpdate({ update: u, collapsed, onInstall }: { update: AppUpdateView; collapsed: boolean; onInstall: () => void }) {
  const { t } = usePrefs();
  const busy = u.percent !== undefined || !!u.restarting;
  const text = u.restarting ? t.updateRestarting : u.percent !== undefined ? t.updateLoading(u.percent) : t.updateFound(u.version);
  const action = u.installable ? t.updateInstall : t.updateDownload;
  return (
    <div data-req="FR-56 Update" className={`flex shrink-0 items-center gap-2 rounded-md bg-black/25 p-2 text-sm md:mt-2 md:flex-col md:items-stretch ${collapsed ? 'md:p-1' : ''}`}>
      <span role="status" className={`hidden ${collapsed ? '' : 'md:inline'}`}>
        {text}
      </span>
      <Button size="sm" isDisabled={busy} aria-label={`${text}: ${action}`} className={`md:w-full ${collapsed ? 'md:min-w-0 md:px-0' : ''}`} onPress={() => (u.installable ? onInstall() : window.open(u.url, '_blank', 'noreferrer'))}>
        ⬇ <span className={collapsed ? 'md:hidden' : ''}>{action}</span>
      </Button>
    </div>
  );
}

/** When the app last looked for a newer version, and looking again. REQ:FR-56 */
export function UpdateCheck({ at, busy, collapsed, onCheck }: { at?: number; busy: boolean; collapsed: boolean; onCheck: () => Promise<void> }) {
  const { t } = usePrefs();
  const [looking, setLooking] = useState(false);
  const last = at ? [t.updateChecked, new Date(at).toLocaleString(t.locale, { dateStyle: 'medium', timeStyle: 'short' })] : [t.updateNotChecked];
  return (
    <div data-req="FR-56 Update" title={collapsed ? `${t.updateCheck}. ${last.join(' ')}` : undefined} className={`mt-1 hidden flex-col gap-2 rounded-md bg-black/25 text-sm md:flex ${collapsed ? 'p-1' : 'p-2'}`}>
      {!collapsed && <span className="whitespace-pre-line opacity-75">{last.join('\n')}</span>}
      <Button
        size="sm"
        variant="outline"
        isDisabled={busy || looking}
        aria-label={t.updateCheck}
        className={`w-full ${collapsed ? 'min-w-0 px-0' : ''}`}
        onPress={() => {
          setLooking(true);
          void onCheck().finally(() => setLooking(false));
        }}
      >
        ⟳ {!collapsed && t.updateCheck}
      </Button>
    </div>
  );
}

/** REQ:FR-14 */
export function PinDialog({ onPin, onClose }: { onPin: (pin: string) => void; onClose: () => void }) {
  const { t } = usePrefs();
  const [pin, setPin] = useState('');
  return (
    <Dialog title={t.unlock} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onPin(pin.trim());
        }}
      >
        <p className="m-0">{t.pinText}</p>
        <div className="flex gap-3">
          <Input variant="secondary" autoFocus aria-label={t.pin} inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} className="w-40" />
          <Button type="submit" isDisabled={!pin.trim()}>
            {t.unlock}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
