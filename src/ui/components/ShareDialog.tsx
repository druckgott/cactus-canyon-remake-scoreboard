import { Button, Spinner } from '@heroui/react';
import { useEffect, useState } from 'react';
import { LINKS, whatsApp } from '../format.ts';
import { notify } from '../notify.ts';
import { picture, type Row } from '../picture.ts';
import { usePrefs } from '../usePrefs.ts';
import { Dialog } from './Parts.tsx';

/** Shows the picture first. What can be done with it depends on the browser: sharing and copying need HTTPS or the computer itself. REQ:FR-19,FR-58 */
export function ShareDialog({ head, rows, onClose }: { head: string; rows: Row[]; onClose: () => void }) {
  const { t } = usePrefs();
  const [made, setMade] = useState<{ file: File; url: string }>();
  useEffect(() => {
    let url = '';
    let gone = false;
    picture(head, rows).then(
      (file) => {
        if (gone) return;
        url = URL.createObjectURL(file);
        setMade({ file, url });
      },
      () => notify({ status: 'danger', title: t.errors.failed }),
    );
    return () => {
      gone = true;
      URL.revokeObjectURL(url);
    };
    // the picture shows the list as it was when the dialog opened
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);
  const files = made && { files: [made.file], text: LINKS.join('\n') };
  const copy = (file: File) => navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]).then(() => notify({ status: 'success', title: t.pictureCopied }), () => notify({ status: 'danger', title: t.errors.failed }));
  return (
    <Dialog
      wide
      title={t.share}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-3">
          {files && navigator.canShare?.(files) && <Button onPress={() => void navigator.share(files).catch(() => {}) /* closed without choosing */}>{t.sharePicture}</Button>}
          {made && 'ClipboardItem' in window && navigator.clipboard && (
            <Button variant="outline" onPress={() => void copy(made.file)}>
              {t.copyPicture}
            </Button>
          )}
          {made && (
            <a className="button button--outline min-h-11" href={made.url} download={made.file.name}>
              {t.savePicture}
            </a>
          )}
          <Button variant="outline" onPress={() => whatsApp([`*${head}*`, ...rows.map((r, i) => `${i + 1}. ${r.name}: ${r.text}`), '', ...LINKS])}>
            {t.whatsAppText}
          </Button>
        </div>
      }
    >
      <p className="m-0">{t.shareHint}</p>
      {made ? <img data-req="FR-58 Share a picture" src={made.url} alt={head} className="mx-auto max-h-[55vh] rounded-lg" /> : <Spinner />}
    </Dialog>
  );
}
