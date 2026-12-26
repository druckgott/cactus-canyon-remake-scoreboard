// A list as a picture in the look of the app: the desert of the page, the dark score card and where all this comes from. REQ:FR-58
import { LINKS } from './format.ts';

export interface Row {
  name: string;
  text: string;
  color?: string;
  note?: string;
}

const W = 1080;
const PAD = 48;
const LINE = 76;

/** The desert as it stands on the page right now, as a drawing of its own without the page's styles. */
async function desert(): Promise<HTMLImageElement | null> {
  const svg = document.querySelector<SVGElement>('.scene svg');
  if (!svg) return null;
  const style = getComputedStyle(svg);
  const copy = svg.cloneNode(true) as SVGElement;
  const hidden = document.documentElement.dataset.theme === 'saloon' ? '.scene-day' : '.scene-night';
  copy.querySelectorAll(`${hidden}, .scene-weed, .scene-puff`).forEach((e) => e.remove());
  copy.querySelectorAll('.scene-lamp-r, .scene-lamp-g').forEach((e) => e.setAttribute('fill', style.getPropertyValue('--scene-iron')));
  copy.setAttribute('viewBox', `0 0 ${svg.clientWidth} ${svg.clientHeight}`);
  const text = new XMLSerializer().serializeToString(copy).replace(/var\((--[\w-]+)\)/g, (_, name: string) => style.getPropertyValue(name).trim());
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
  await image.decode();
  return image;
}

export async function picture(head: string, rows: Row[]): Promise<File> {
  const [scene] = await Promise.all([desert(), document.fonts.load('56px Rye'), document.fonts.load('700 40px "Inter Variable"')]);
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const canvas = document.createElement('canvas');
  const card = { y: 210, h: rows.length * LINE + 2 * 28 };
  canvas.width = W;
  canvas.height = card.y + card.h + 330;
  const c = canvas.getContext('2d')!;
  c.fillStyle = color('--background');
  c.fillRect(0, 0, W, canvas.height);
  if (scene) {
    const s = Math.max(W / scene.width, canvas.height / scene.height);
    c.drawImage(scene, 0, canvas.height - scene.height * s, scene.width * s, scene.height * s);
  }
  c.textBaseline = 'middle';
  const write = (text: string, x: number, y: number, font: string, fill: string | CanvasGradient, width: number, align: CanvasTextAlign = 'left') => {
    c.font = font;
    c.fillStyle = fill;
    c.textAlign = align;
    c.fillText(text, x, y, width);
  };
  const box = (y: number, h: number) => {
    c.beginPath();
    c.roundRect(PAD, y, W - 2 * PAD, h, 28);
    c.fillStyle = color('--score-card');
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = color('--score-line');
    c.stroke();
  };
  const [light, dim, hot] = [color('--score-text'), color('--score-dim'), color('--hot')];

  c.fillStyle = color('--side');
  c.fillRect(0, 0, W, 170);
  const gold = c.createLinearGradient(0, 30, 0, 90);
  gold.addColorStop(0, '#ffe88a');
  gold.addColorStop(1, '#e0701c');
  write('Pin Stream', PAD, 62, '400 56px Rye', gold, W - 2 * PAD);
  write(head, PAD, 126, '400 36px Rye', color('--side-fg'), W - 2 * PAD);

  box(card.y, card.h);
  rows.forEach((r, i) => {
    const y = card.y + 28 + LINE * (i + 0.5);
    const font = `${i ? 700 : 800} 40px "Inter Variable", sans-serif`;
    c.font = font;
    const right = Math.min(c.measureText(r.text).width, 560);
    const fire = c.createLinearGradient(0, y - 20, 0, y + 20);
    fire.addColorStop(0, '#c77dff');
    fire.addColorStop(1, hot);
    write(r.text, W - PAD - 32, y, font, i ? light : fire, 560, 'right');
    write(`${i + 1}.`, PAD + 78, y, font, dim, 60, 'right');
    if (r.color) {
      c.beginPath();
      c.arc(PAD + 108, y, 13, 0, 7);
      c.fillStyle = r.color;
      c.fill();
    }
    const left = PAD + (r.color ? 136 : 96);
    const room = W - PAD - 32 - right - 24 - left;
    const note = r.note ? 150 : 0;
    write(r.name, left, y, font, light, room - note);
    c.font = font;
    if (r.note) write(r.note, left + Math.min(c.measureText(r.name).width, room - note) + 16, y + 4, '500 26px "Inter Variable", sans-serif', dim, note);
  });

  const foot = card.y + card.h + 28;
  box(foot, 128);
  LINKS.forEach((link, i) => write(link.replace(/^https:\/\/|\/$/g, ''), W / 2, foot + 42 + i * 46, '600 30px "Inter Variable", sans-serif', i ? light : hot, W - 2 * PAD - 40, 'center'));

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('No picture.');
  return new File([blob], 'pin-stream.png', { type: 'image/png' });
}
