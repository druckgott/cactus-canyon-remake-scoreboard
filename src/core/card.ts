// USB ids of HDMI capture chips, as Chrome puts them behind a camera's name: "USB2 Video (345f:2130)"
const CHIPS: Record<string, string> = { '345f:2130': 'MS2130', '534d:2109': 'MS2109' };

/** The chip of a known capture card, otherwise null. REQ:FR-73 */
export const cardChip = (label: string): string | null => CHIPS[/\(([\da-f]{4}:[\da-f]{4})\)$/i.exec(label)?.[1]?.toLowerCase() ?? ''] ?? null;

/** Whether a camera is a capture card, chosen before a webcam. REQ:FR-1 */
export const isCard = (label: string): boolean => cardChip(label) !== null || /hdmi|capture|usb\d? video|ms21|grabber/i.test(label);
