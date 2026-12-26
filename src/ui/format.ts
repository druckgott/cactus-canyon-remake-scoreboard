export const signed = (n: number, locale: string) => (n > 0 ? '+' : '') + n.toLocaleString(locale);
export function duration(seconds: number): string {
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${two(seconds % 60)} min`;
  return `${Math.floor(seconds / 3600)}:${two((seconds % 3600) / 60)} h`;
}
/** The evening as people say it; noon keeps it on its day in every time zone. */
export const dayName = (day: string, locale: string) => (day ? new Date(`${day}T12:00`) : new Date()).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
/** Digits with the separators people type; null if there is anything else. */
export function toScore(text: string): number | null {
  const digits = text.replace(/[.,'\s]/g, '');
  return /^\d{1,12}$/.test(digits) ? Number(digits) : null;
}
/** Where all this comes from; goes along with everything that is shared. REQ:FR-58 */
export const LINKS = ['https://github.com/druckgott/cactus-canyon-remake-scoreboard', 'https://cactuscanyonremake.coolpixx.de/'];
/** A plain link works without HTTPS, the browser's own share dialog would not. REQ:FR-19 */
export const whatsApp = (lines: string[]) => window.open(`https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
