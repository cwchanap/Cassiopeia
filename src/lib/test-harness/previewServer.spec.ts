import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PLAYWRIGHT_PORT,
	PREVIEW_HOST,
	previewBaseUrl,
	previewReadyPattern,
	resolvePreviewPort
} from '../../../playwright.preview';

describe('Playwright preview harness configuration', () => {
	it('uses the documented unique default, but treats a blank override as unset', () => {
		expect(DEFAULT_PLAYWRIGHT_PORT).toBe(4175);
		expect(resolvePreviewPort(undefined)).toBe(4175);
		expect(resolvePreviewPort('')).toBe(4175);
		expect(resolvePreviewPort('   ')).toBe(4175);
		expect(resolvePreviewPort(' 4394 ')).toBe(4394);
	});

	it('rejects non-integer and out-of-range overrides instead of binding port 0', () => {
		for (const invalid of ['0', '-1', '65536', '1.5', 'abc', '4175abc']) {
			expect(() => resolvePreviewPort(invalid)).toThrow(/PLAYWRIGHT_PORT/);
		}
	});

	it('derives one loopback URL for both the browser and the preview', () => {
		expect(PREVIEW_HOST).toBe('127.0.0.1');
		expect(previewBaseUrl(4394)).toBe('http://127.0.0.1:4394/');
	});

	it('waits for the launched preview URL, not any listener on the port', () => {
		const pattern = previewReadyPattern(4394);
		expect(pattern.test('  ➜  Local:   http://127.0.0.1:4394/')).toBe(true);
		// Actual Vite output with color escapes around the label and port.
		expect(
			pattern.test(
				'  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://127.0.0.1:\u001b[1m4394\u001b[22m/\u001b[39m'
			)
		).toBe(true);
		expect(pattern.test('  ➜  Local:   http://localhost:4394/')).toBe(false);
		expect(pattern.test('  ➜  Local:   http://127.0.0.1:4395/')).toBe(false);
		// A longer port that begins or ends with the requested digits is a different port.
		expect(pattern.test('  ➜  Local:   http://127.0.0.1:43940/')).toBe(false);
		expect(pattern.test('  ➜  Local:   http://127.0.0.1:14394/')).toBe(false);
		expect(
			pattern.test(
				'  \u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://127.0.0.1:\u001b[1m43940\u001b[22m/\u001b[39m'
			)
		).toBe(false);
	});
});
