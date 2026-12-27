import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as battle from '$lib/game/simulation/battle';
import { ITEM_CATALOG } from '$lib/game/simulation/items';
import * as village from '$lib/game/simulation/villageContent';
import * as labels from '$lib/hud/labels';
import worldLayout from '$lib/game/world-layout.json';
import { CATALOG } from './catalog';
import { DIALOGUE } from './catalog/dialogue';
import { CONTENT } from './catalog/content';
import { UI } from './catalog/ui';
import { LOCALES } from './translate';

const SRC = resolve(import.meta.dirname, '../..');
const FONTS = resolve(SRC, '../static/fonts/wuxia');
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;

function literals(code: string): string[] {
	return [...code.matchAll(LITERAL)].map((match) =>
		(match[1] ?? match[2]).replaceAll(/\\(.)/g, '$1')
	);
}

/** The argument text of every `t(…)` and `msg(…)` call. */
function calls(code: string): string[] {
	return [...code.matchAll(/\b(?:t|msg)\(/g)].map((match) => {
		const start = match.index + match[0].length;
		let end = start;
		for (let depth = 1; depth > 0; end += 1) {
			if (code[end] === '(') depth += 1;
			if (code[end] === ')') depth -= 1;
		}
		return code.slice(start, end - 1);
	});
}

function sources(directory: string, extension: string): string[] {
	return readdirSync(resolve(SRC, directory))
		.filter((name) => name.endsWith(extension) && !name.includes('.spec.'))
		.map((name) => readFileSync(resolve(SRC, directory, name), 'utf-8').split('\n<style')[0]);
}

/** Every string under a display-text key of authored content, however deeply it is nested. */
const TEXT_KEYS = new Set([
	'name',
	'shortName',
	'description',
	'title',
	'instruction',
	'objective',
	'retryLabel',
	'replayLabel',
	'hanzi',
	'lines',
	'questLines',
	'practiceLines',
	'ambientLines'
]);

function authoredText(value: unknown, isText = false, seen = new Set<unknown>()): string[] {
	if (typeof value === 'string') return isText ? [value] : [];
	if (typeof value !== 'object' || value === null || seen.has(value)) return [];
	seen.add(value);
	return Object.entries(value).flatMap(([key, child]) =>
		authoredText(child, Array.isArray(value) ? isText : TEXT_KEYS.has(key), seen)
	);
}

const missing = (texts: string[]) =>
	[...new Set(texts)].filter((text) => !Object.hasOwn(CATALOG, text)).sort();

describe('translation catalog', () => {
	it('translates every name, line and description in the authored content', () => {
		const texts = authoredText([
			village,
			ITEM_CATALOG,
			battle.DISCIPLES,
			battle.ENCOUNTERS,
			battle.EXTERNAL_ARTS,
			battle.MOVES,
			battle.INTERNAL_ARTS,
			labels.WEAPON_LABELS,
			labels.ART_ICON,
			labels.ITEM_ART,
			worldLayout.regions.map(({ name }) => ({ name }))
		]).concat(Object.values(labels.TERRAIN_LABELS));
		expect(texts.length).toBeGreaterThan(150);
		expect(texts).toContain('The mountain rewards those who keep climbing.');
		expect(missing(texts)).toEqual([]);
	});

	it('translates every message written in the screens and the simulation', () => {
		// Comparisons inside a call, such as `mode === 'facing'`, are not messages.
		const comparison = /[!=]== '[^']*'/g;
		const screens = [...sources('lib/hud', '.svelte'), ...sources('routes', '.svelte')];
		const simulation = sources('lib/game/simulation', '.ts');
		const texts = [
			...[...screens, ...simulation].flatMap(calls),
			// One-word labels that a component's helper returns before `t()` sees them.
			...screens.flatMap((code) => code.match(/'[A-Z][a-z][^'\n]*'/g) ?? []),
			// Simulation prompts and feedback are plain sentences until a component translates them.
			...simulation.flatMap(
				(code) =>
					code.replaceAll(/throw new Error\([^\n]*/g, '').match(/'[A-Z][^'\n]* [^'\n]*'/g) ?? []
			)
		].flatMap((code) => literals(code.replaceAll(comparison, '')));
		// Joiners, key names, and the side argument of `battleFallbackHanzi(…, 'squad')`.
		const notText = ['', ':', 'squad', 'Enter', 'Escape', 'Space', 'Tab'];
		// AI faults are diagnostics for bug reports and stay in English.
		const diagnostics = ['No active fighter'];
		expect(texts).toContain('Move (M) · J/K/L act · Guard (G) · Gather (Q) · Esc');
		expect(missing(texts).filter((text) => ![...notText, ...diagnostics].includes(text))).toEqual(
			[]
		);
	});

	it('keeps the placeholders of the English sentence in every translation', () => {
		const names = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
		for (const [source, { zh, ja }] of Object.entries(CATALOG)) {
			expect(names(zh), source).toEqual(names(source));
			expect(names(ja), source).toEqual(names(source));
		}
	});

	it('holds each source text once', () => {
		const parts = [DIALOGUE, CONTENT, UI].flatMap((part) => Object.keys(part));
		expect(parts.length).toBe(Object.keys(CATALOG).length);
	});
});

describe.each([
	{ locale: 'zh', font: 'LXGWWenKaiTC-zh.woff2' },
	{ locale: 'ja', font: 'KleeOne-ja.woff2' }
] as const)('$locale font subset', ({ locale, font }) => {
	it('covers every glyph its language draws, bound to the shipped file', () => {
		const covered = new Set(
			readFileSync(resolve(FONTS, `${locale}-subset-coverage.txt`), 'utf-8')
				.trim()
				.split('\n')
				.map((line) => String.fromCodePoint(parseInt(line.slice(2), 16)))
		);
		const drawn = [
			...Object.values(CATALOG).map((translation) => translation[locale]),
			...LOCALES.map((entry) => entry.name)
		].join('');
		// ASCII and the middle dot come from Cormorant Garamond. A gap here means the subsets need a
		// rebuild with scripts/build_wuxia_fonts.py.
		const gaps = [...new Set(drawn)].filter((ch) => ch > '\x7f' && ch !== '·' && !covered.has(ch));
		expect(gaps).toEqual([]);

		const digest = createHash('sha256')
			.update(readFileSync(resolve(FONTS, font)))
			.digest('hex');
		expect(digest).toBe(readFileSync(resolve(FONTS, `${locale}-subset.sha256`), 'utf-8').trim());
	});
});
