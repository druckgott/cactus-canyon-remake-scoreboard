import { expect, it } from 'vitest';
import { cardChip, isCard } from '../src/core/card.ts';

// REQ:FR-73, FR-1
it('knows a capture card by its USB id and never guesses a chip', () => {
  expect(cardChip('USB2 Video (345f:2130)')).toBe('MS2130');
  expect(cardChip('Any name (534D:2109)')).toBe('MS2109');
  expect(cardChip('HD Webcam C920 (046d:082d)')).toBeNull();
  expect(cardChip('USB2 Video')).toBeNull();
  expect(isCard('Any name (534d:2109)')).toBe(true);
  expect(isCard('USB2 Video')).toBe(true);
  expect(isCard('HD Webcam C920 (046d:082d)')).toBe(false);
});
