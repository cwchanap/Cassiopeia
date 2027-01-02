import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTS_DIR = resolve(import.meta.dirname, '../../../static/fonts/wuxia');

// `src/lib/i18n/catalog.spec.ts` checks which glyphs the two language fonts hold.
describe('wuxia fonts', () => {
	it.each(['CormorantGaramond.woff2', 'LXGWWenKaiTC-zh.woff2', 'KleeOne-ja.woff2'])(
		'ships %s as a real WOFF2 binary, not a TrueType file or dump',
		(name) => {
			const bytes = readFileSync(resolve(FONTS_DIR, name));
			expect(bytes.length).toBeGreaterThan(1024);
			expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');
		}
	);
});
