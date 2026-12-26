import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Phones open the page over http, where browsers leave out crypto.randomUUID: the whole page stays empty. REQ:FR-14
test('nothing runs crypto.randomUUID while the page loads', () => {
  const atLoad = globSync('src/ui/**/*.{ts,tsx}').filter((f) => /^\S.*crypto\.(randomUUID|subtle)/m.test(readFileSync(f, 'utf8')));
  expect(atLoad).toEqual([]);
});
