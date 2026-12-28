import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXTERNAL_ARTS, MOVES } from '$lib/game/simulation/battle/content';
import { DISCIPLES, ENCOUNTERS } from '$lib/game/simulation/battle/squadContent';
import {
	ART_ICON,
	BATTLE_ICON_CELLS,
	BATTLE_PORTRAITS,
	ITEM_ART,
	MOVE_ART,
	WEAPON_LABELS
} from './labels';
import type { IconCell, PortraitCell } from './labels';

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): { width: number; height: number } {
	const header = readFileSync(path);
	return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

const CELLS_PER_SMALL_SHEET = 8;
const PAINTED_BATTLE_ICON_CELLS = 17;

describe('battle portrait and icon atlas mapping', () => {
	it('ships four columns of 512 px cells, with five rows for the battle icons', () => {
		for (const sheet of ['ink-portraits.png', 'ink-portraits-battle.png', 'hud-atlas.png']) {
			expect(pngSize(`static/images/wuxia/${sheet}`), sheet).toEqual({ width: 2048, height: 1024 });
		}
		expect(pngSize('static/images/wuxia/ink-icons-battle.png')).toEqual({
			width: 2048,
			height: 2560
		});
	});

	it('gives every disciple and every authored encounter fighter a portrait', () => {
		const fighterIds = [
			...Object.keys(DISCIPLES),
			...Object.values(ENCOUNTERS).flatMap((encounter) => encounter.enemies.map(({ id }) => id))
		];
		for (const id of fighterIds) {
			expect(BATTLE_PORTRAITS[id], id).toBeDefined();
		}
	});

	it('never shares a cell between different painted characters', () => {
		// One authored look per group on purpose: the Sparring Disciples plus the Sparring Partner
		// over the same painted disciple, and the six gate bandits (four blades and two archers over
		// the painted Gate Bandit).
		const sharedGroups = [
			['practice_palm_1', 'practice_palm_2', 'practice_palm_3', 'tao_partner'],
			[
				'bandit_blade_1',
				'bandit_blade_2',
				'bandit_blade_3',
				'bandit_blade_4',
				'bandit_archer_1',
				'bandit_archer_2'
			]
		];
		for (const [anchor, ...copies] of sharedGroups) {
			for (const id of copies) {
				expect(BATTLE_PORTRAITS[id], id).toEqual(BATTLE_PORTRAITS[anchor]);
			}
		}
		// Exclude only the copies; the anchors stay in the uniqueness check so an unrelated
		// fighter reusing a group's cell still fails.
		const copies = new Set(sharedGroups.flatMap(([, ...rest]) => rest));
		const cells = Object.entries(BATTLE_PORTRAITS)
			.filter(([id]) => !copies.has(id))
			.map(([, cell]: [string, PortraitCell]) => `${cell.atlas}:${cell.index}`);
		expect(new Set(cells).size).toBe(cells.length);
		for (const cell of Object.values(BATTLE_PORTRAITS)) {
			expect(
				Number.isInteger(cell.index) && cell.index >= 0 && cell.index < CELLS_PER_SMALL_SHEET
			).toBe(true);
		}
		// Cell 6 of the village sheet holds the painted Bandit Chief and maps to bandit_chief.
		expect(BATTLE_PORTRAITS.bandit_chief).toEqual({ atlas: 'village', index: 6 });
	});

	it('keeps every art, move and item icon inside its sheet', () => {
		const iconCells: IconCell[] = [
			...Object.values(ART_ICON),
			...Object.values(MOVE_ART),
			...Object.values(ITEM_ART)
		].flatMap((art) => (art.kind === 'atlas' ? [art] : []));
		for (const cell of iconCells) {
			expect(
				Number.isInteger(cell.index) &&
					cell.index >= 0 &&
					cell.index < (cell.atlas === 'battle' ? PAINTED_BATTLE_ICON_CELLS : CELLS_PER_SMALL_SHEET)
			).toBe(true);
		}
	});

	it('keeps the eight painted battle icons distinct and in the authored order', () => {
		expect(Object.values(BATTLE_ICON_CELLS)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(ART_ICON.sect_sword_form).toEqual({ kind: 'atlas', atlas: 'hud', index: 2 });
		expect(ITEM_ART.manual_stone_palm).toEqual({
			kind: 'atlas',
			atlas: 'battle',
			index: BATTLE_ICON_CELLS.manual
		});
	});

	it('gives the arts with no painted icon their own Hanzi medallion', () => {
		expect(ART_ICON.flowing_water_sabre).toEqual({ kind: 'hanzi', hanzi: '刀' });
		expect(ART_ICON.cotton_palm).toEqual({ kind: 'hanzi', hanzi: '绵' });
		expect(ART_ICON.vanguard_spear).toEqual({ kind: 'hanzi', hanzi: '枪' });
		expect(ART_ICON.pine_wind_sword).toEqual({ kind: 'hanzi', hanzi: '松' });
		expect(ART_ICON.breaking_sabre).toEqual({ kind: 'hanzi', hanzi: '阵' });
		expect(ART_ICON.flying_locust_stones).toEqual({ kind: 'hanzi', hanzi: '蝗' });
		expect(ART_ICON.drifting_wind_staff).toEqual({ kind: 'hanzi', hanzi: '风' });
		expect(ART_ICON.wandering_dragon_spear).toEqual({ kind: 'hanzi', hanzi: '龙' });
	});

	it('labels the weapon of every disciple with its own name and glyph', () => {
		const labels = Object.values(DISCIPLES).map(({ weaponId }) => WEAPON_LABELS[weaponId]);
		expect(labels.map(({ name, hanzi }) => `${hanzi} ${name}`)).toEqual([
			'剑 Sword',
			'刀 Sabre',
			'暗 Hidden weapons',
			'棍 Staff',
			'掌 Palm',
			'枪 Spear'
		]);
	});

	it("draws today's authored moves: sword moves keep their cells, other arts use their art icon", () => {
		// MOVE_ART is Partial on purpose (a new move draws no icon rather than wrong art), but
		// every move authored today must be painted.
		for (const moveId of Object.keys(MOVES) as (keyof typeof MOVES)[]) {
			expect(MOVE_ART[moveId], moveId).toBeDefined();
		}
		for (const art of Object.values(EXTERNAL_ARTS)) {
			if (art.id === 'sect_sword_form') continue;
			for (const moveId of Object.values(art.moves)) {
				expect(MOVE_ART[moveId], `${art.id} / ${moveId}`).toBe(ART_ICON[art.id]);
			}
		}
		expect(MOVE_ART.sword_cut).toEqual(ART_ICON.sect_sword_form);
	});
});
