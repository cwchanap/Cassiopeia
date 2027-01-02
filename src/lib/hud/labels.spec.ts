import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXTERNAL_ARTS } from '$lib/game/simulation/battle/content';
import { DISCIPLES, ENCOUNTERS } from '$lib/game/simulation/battle/squadContent';
import {
	ART_ICON,
	BATTLE_ICON_CELLS,
	BATTLE_PORTRAITS,
	ITEM_ART,
	MOVE_ART,
	WEAPON_LABELS
} from './labels';
import type { AtlasArt, IconCell, PortraitCell } from './labels';

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): { width: number; height: number } {
	const header = readFileSync(path);
	return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

const CELLS_PER_SMALL_SHEET = 8;
const PAINTED_ICON_CELLS = { hud: CELLS_PER_SMALL_SHEET, battle: 17, arts: 42 };

describe('battle portrait and icon atlas mapping', () => {
	it('ships four columns of 512 px cells, with five rows for the battle icons', () => {
		for (const sheet of ['ink-portraits.png', 'ink-portraits-battle.png', 'hud-atlas.png']) {
			expect(pngSize(`static/images/wuxia/${sheet}`), sheet).toEqual({ width: 2048, height: 1024 });
		}
		expect(pngSize('static/images/wuxia/ink-icons-battle.png')).toEqual({
			width: 2048,
			height: 2560
		});
		// The arts and moves sheet: four columns and eleven rows of 256 px cells.
		expect(pngSize('static/images/wuxia/ink-icons-arts.png')).toEqual({
			width: 1024,
			height: 2816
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
					cell.index < PAINTED_ICON_CELLS[cell.atlas]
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

	it('never shares a picture between two arts or between two moves', () => {
		const cells = (arts: AtlasArt[]) => arts.map(({ atlas, index }) => `${atlas}:${index}`);
		const arts = cells(Object.values(ART_ICON));
		const moves = cells(Object.values(MOVE_ART));
		expect(new Set(arts).size).toBe(arts.length);
		expect(new Set(moves).size).toBe(moves.length);
		// Only Sword Cut repeats the picture of its art.
		expect(moves.filter((cell) => arts.includes(cell))).toEqual(cells([ART_ICON.sect_sword_form]));
	});

	it('keeps the arts sheet in the order of the build script', () => {
		expect(ART_ICON.pine_wind_sword.index).toBe(0);
		expect(ART_ICON.still_lake_method.index).toBe(8);
		// The moves follow, art by art: basic, technique, finisher.
		const painted = Object.values(EXTERNAL_ARTS).filter(({ id }) => id !== 'sect_sword_form');
		const inOrder = painted.flatMap(({ moves }) => [moves.basic, moves.technique, moves.finisher]);
		expect(inOrder.map((id) => MOVE_ART[id].index)).toEqual(inOrder.map((_, i) => 9 + i));
	});

	it('labels the weapon of every disciple with its own name and icon', () => {
		const labels = Object.values(DISCIPLES).map(({ weaponId }) => WEAPON_LABELS[weaponId]);
		expect(labels.map(({ name, icon }) => `${icon}: ${name}`)).toEqual([
			'sword: Sword',
			'sabre: Sabre',
			'dart: Hidden weapons',
			'staff: Staff',
			'palm: Palm',
			'spear: Spear'
		]);
	});
});
