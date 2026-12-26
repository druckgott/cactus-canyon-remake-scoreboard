import { expect, test } from 'vitest';
import { isNewer } from '../src/desktop/version.ts';

test('only a higher version is an update', () => {  // REQ:FR-56
  expect(isNewer('v0.4.0', '0.3.4')).toBe(true);
  expect(isNewer('v0.3.10', '0.3.4')).toBe(true);
  expect(isNewer('v0.3.4', '0.3.4')).toBe(false);
  expect(isNewer('v0.3.3', '0.3.4')).toBe(false);
  expect(isNewer('v0.4.0-rc1', '0.4.0')).toBe(false);
});
