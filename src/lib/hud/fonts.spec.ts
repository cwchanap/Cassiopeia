import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENCOUNTERS, MASTERY_STAGES, MERIDIANS } from '$lib/game/simulation/battle';
import { QUEST_LINES, QUEST_STEPS } from '$lib/game/simulation/villageContent';
import worldLayout from '$lib/game/world-layout.json';
import {
	ART_ICON,
	BATTLE_FIGHTER_FALLBACK_HANZI,
	BATTLE_HANZI_LABELS,
	DEPLOYMENT_HANZI_LABELS,
	HUD_HANZI_LABELS,
	ITEM_ART,
	REGION_TITLES,
	VILLAGER_TITLES,
	WEAPON_LABELS
} from './labels';

const FONTS_DIR = resolve(import.meta.dirname, '../../../static/fonts/wuxia');
const CJK = /[㐀-鿿]/g;

function cjkChars(text: string): string[] {
	return [...new Set(text.match(CJK) ?? [])];
}

const manifest = cjkChars(
	readFileSync(resolve(FONTS_DIR, 'hanzi-glyphs.txt'), 'utf-8').replaceAll(/\s/g, '')
);
const coverage = new Set(
	readFileSync(resolve(FONTS_DIR, 'hanzi-subset-coverage.txt'), 'utf-8')
		.trim()
		.split('\n')
		.map((line) => String.fromCodePoint(parseInt(line.slice(2), 16)))
);

describe('wuxia hanzi font subset', () => {
	it.each(['MaShanZheng-hanzi.woff2', 'CormorantGaramond.woff2'])(
		'ships %s as a real WOFF2 binary, not a TrueType file or dump',
		(name) => {
			const bytes = readFileSync(resolve(FONTS_DIR, name));
			expect(bytes.length).toBeGreaterThan(1024);
			expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');
		}
	);

	it('binds the committed coverage dump to the shipped woff2 binary', () => {
		const expected = readFileSync(resolve(FONTS_DIR, 'hanzi-subset.sha256'), 'utf-8').trim();
		const actual = createHash('sha256')
			.update(readFileSync(resolve(FONTS_DIR, 'MaShanZheng-hanzi.woff2')))
			.digest('hex');
		expect(actual).toBe(expected);
	});

	it('covers every CJK glyph in authored quest titles', () => {
		const needed = QUEST_STEPS.flatMap((step) => cjkChars(step.title));
		expect(needed.length).toBeGreaterThan(0);
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers the mockup battle glyphs missing from the HPA-792 subset', () => {
		for (const ch of '胜守蓄背侧') {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every fixed HUD hanzi label', () => {
		const needed = [
			...Object.values(HUD_HANZI_LABELS),
			...Object.values(VILLAGER_TITLES),
			...Object.values(DEPLOYMENT_HANZI_LABELS)
		].flatMap(cjkChars);
		expect(needed.length).toBeGreaterThan(0);
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers the deployment banner and companion-medallion glyphs', () => {
		for (const ch of '布阵梅石岚陶') {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every item art Hanzi medallion and the manual fallback glyph', () => {
		// Manuals have painted art now; 秘 stays the medallion for an item that has none yet.
		const needed = [
			...cjkChars(HUD_HANZI_LABELS.manual),
			...Object.values(ITEM_ART)
				.filter((itemArt) => itemArt.kind === 'hanzi')
				.flatMap((itemArt) => cjkChars(itemArt.hanzi))
		];
		expect(needed).toContain(HUD_HANZI_LABELS.manual);
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every meridian, acupoint and scroll tab label', () => {
		const needed = [
			HUD_HANZI_LABELS.arts,
			HUD_HANZI_LABELS.meridians,
			HUD_HANZI_LABELS.cultivation,
			HUD_HANZI_LABELS.cultivationSeal,
			...Object.values(MERIDIANS).flatMap(({ hanzi, points }) => [
				hanzi,
				...points.map((point) => point.hanzi)
			])
		].flatMap(cjkChars);
		expect(needed).toContain('膻');
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every mastery stage', () => {
		for (const ch of MASTERY_STAGES.flatMap(({ hanzi }) => cjkChars(hanzi))) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every weapon badge and art Hanzi medallion', () => {
		const needed = [
			...Object.values(WEAPON_LABELS).map((weapon) => weapon.hanzi),
			...Object.values(ART_ICON).flatMap((art) => (art.kind === 'hanzi' ? [art.hanzi] : []))
		];
		expect([...new Set(needed)].sort()).toEqual([...'剑刀暗棍掌枪绵松阵蝗风龙'].sort());
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every quest-line step title, encounter glyph and the coin medallion', () => {
		const needed = [
			...QUEST_LINES.flatMap((line) => line.steps.flatMap((step) => cjkChars(step.title))),
			...Object.values(ENCOUNTERS).flatMap((encounter) => cjkChars(encounter.hanzi)),
			...cjkChars(ITEM_ART.jade_coin.kind === 'hanzi' ? ITEM_ART.jade_coin.hanzi : '')
		];
		expect(needed).toContain('敌');
		expect(needed).toContain('玉');
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers every battle hanzi label and fighter fallback glyph', () => {
		const needed = [
			...Object.values(BATTLE_HANZI_LABELS),
			...Object.values(BATTLE_FIGHTER_FALLBACK_HANZI)
		].flatMap(cjkChars);
		expect(needed.length).toBeGreaterThan(0);
		for (const ch of needed) {
			expect(manifest, `manifest missing ${ch}`).toContain(ch);
			expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
		}
	});

	it('covers the Chinese display title of every named world region', () => {
		const names = (worldLayout.regions as { name: string }[]).map((region) => region.name);
		expect(names.length).toBeGreaterThan(0);
		for (const name of names) {
			const title = REGION_TITLES[name];
			expect(title, `missing Chinese title for region ${name}`).toBeTruthy();
			for (const ch of cjkChars(title)) {
				expect(manifest, `manifest missing ${ch}`).toContain(ch);
				expect(coverage.has(ch), `subset font missing ${ch}`).toBe(true);
			}
		}
	});

	it('keeps the manifest and subset in sync', () => {
		for (const ch of manifest) {
			expect(coverage.has(ch), `subset font missing manifest glyph ${ch}`).toBe(true);
		}
	});
});
