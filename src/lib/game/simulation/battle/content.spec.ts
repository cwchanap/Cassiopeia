import { describe, expect, it } from 'vitest';
import { SHRINE_BELL } from '../villageContent';
import layout from '../../world-layout.json';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	BAMBOO_SHRINE_GROVE_TERRAIN,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	LU_PROFILE,
	MOVES,
	SECT_HERO_TEMPLATE,
	SECT_TRAINING_YARD_BOARD,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	SECT_TRAINING_YARD_POST_CELLS,
	SECT_TRAINING_YARD_TERRAIN,
	SENIOR_BROTHER_LU_TEMPLATE,
	STARTER_BATTLE_TERRAIN,
	boardFrame,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions
} from './content';
import { TERRAIN_BY_CHAR, legalAimCells } from './grid';
import { createBattle } from './rules';
import type { Cell, ExternalArtId, MoveId, MoveTargeting } from './types';

const EXTERNAL_ART_IDS: ExternalArtId[] = [
	'sect_sword_form',
	'pine_wind_sword',
	'flowing_water_sabre',
	'breaking_sabre',
	'willow_darts',
	'flying_locust_stones',
	'monk_staff',
	'drifting_wind_staff',
	'stone_palm',
	'cotton_palm',
	'vanguard_spear',
	'wandering_dragon_spear'
];

type ExpectedMove = {
	name: string;
	baseDamage: number;
	qiCost: number;
	targeting: MoveTargeting;
	ignoreGuard: boolean;
	qiDrain: number;
};

const EXPECTED_MOVES: Record<MoveId, ExpectedMove> = {
	needles_on_snow: {
		name: 'Needles on Snow',
		baseDamage: 10,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	wind_through_pines: {
		name: 'Wind Through Pines',
		baseDamage: 16,
		qiCost: 12,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	roar_of_the_pines: {
		name: 'Roar of the Pines',
		baseDamage: 25,
		qiCost: 32,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	split_the_hill: {
		name: 'Split the Hill',
		baseDamage: 13,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cleave_armour: {
		name: 'Cleave Armour',
		baseDamage: 19,
		qiCost: 20,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: true,
		qiDrain: 0
	},
	sweep_the_field: {
		name: 'Sweep the Field',
		baseDamage: 22,
		qiCost: 50,
		targeting: { shape: 'arc' },
		ignoreGuard: true,
		qiDrain: 0
	},
	testing_stone: {
		name: 'Testing Stone',
		baseDamage: 8,
		qiCost: 0,
		targeting: { shape: 'single', range: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	flying_locust: {
		name: 'Flying Locust',
		baseDamage: 13,
		qiCost: 12,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	string_of_stones: {
		name: 'String of Stones',
		baseDamage: 18,
		qiCost: 28,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	part_the_grass: {
		name: 'Part the Grass',
		baseDamage: 9,
		qiCost: 0,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	face_the_wind: {
		name: 'Face the Wind',
		baseDamage: 14,
		qiCost: 15,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	returning_wind: {
		name: 'Returning Wind',
		baseDamage: 18,
		qiCost: 35,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	probe_the_sea: {
		name: 'Probe the Sea',
		baseDamage: 10,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	pierce_the_clouds: {
		name: 'Pierce the Clouds',
		baseDamage: 13,
		qiCost: 18,
		targeting: { shape: 'line', length: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	tail_sweep: {
		name: 'Tail Sweep',
		baseDamage: 18,
		qiCost: 38,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	sword_cut: {
		name: 'Sword Cut',
		baseDamage: 12,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	piercing_thrust: {
		name: 'Piercing Thrust',
		baseDamage: 17,
		qiCost: 25,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cloud_sweep: {
		name: 'Cloud Sweep',
		baseDamage: 24,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	palm_strike: {
		name: 'Palm Strike',
		baseDamage: 15,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	mountain_palm: {
		name: 'Iron Palm',
		baseDamage: 23,
		qiCost: 12,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	stone_breaker: {
		name: 'Stone Breaker',
		baseDamage: 36,
		qiCost: 35,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: true,
		qiDrain: 0
	},
	staff_sweep: {
		name: 'Staff Sweep',
		baseDamage: 9,
		qiCost: 0,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	crossing_staff: {
		name: 'Crossing Staff',
		baseDamage: 14,
		qiCost: 25,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	whirling_staff: {
		name: 'Whirling Staff',
		baseDamage: 21,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	dart_toss: {
		name: 'Dart Toss',
		baseDamage: 7,
		qiCost: 0,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	twin_darts: {
		name: 'Twin Darts',
		baseDamage: 12,
		qiCost: 20,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false,
		qiDrain: 0
	},
	falling_willow: {
		name: 'Falling Willow',
		baseDamage: 20,
		qiCost: 40,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false,
		qiDrain: 0
	},
	drawn_blade: {
		name: 'Drawn Blade',
		baseDamage: 12,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cut_the_stream: {
		name: 'Cut the Stream',
		baseDamage: 15,
		qiCost: 22,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	cross_the_river: {
		name: 'Cross the River',
		baseDamage: 26,
		qiCost: 45,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	brushing_willow: {
		name: 'Brushing Willow',
		baseDamage: 11,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	silk_winding: {
		name: 'Silk Winding',
		baseDamage: 15,
		qiCost: 20,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 20
	},
	melting_snow: {
		name: 'Melting Snow',
		baseDamage: 22,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 20
	},
	lift_the_curtain: {
		name: 'Lift the Curtain',
		baseDamage: 8,
		qiCost: 0,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	long_drive: {
		name: 'Long Drive',
		baseDamage: 13,
		qiCost: 25,
		targeting: { shape: 'line', length: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	break_the_ranks: {
		name: 'Break the Ranks',
		baseDamage: 20,
		qiCost: 45,
		targeting: { shape: 'line', length: 4 },
		ignoreGuard: false,
		qiDrain: 0
	}
};

describe('starter external arts', () => {
	it('authors the baseline move values exactly', () => {
		expect(Object.keys(MOVES).sort()).toEqual(Object.keys(EXPECTED_MOVES).sort());
		for (const moveId of Object.keys(EXPECTED_MOVES) as MoveId[]) {
			expect(MOVES[moveId]).toMatchObject({ id: moveId, ...EXPECTED_MOVES[moveId] });
		}
	});

	it('gives every external art one weapon, a second art listed right after the first', () => {
		expect(Object.values(EXTERNAL_ARTS).map(({ id, weaponId }) => [id, weaponId])).toEqual([
			['sect_sword_form', 'sword'],
			['pine_wind_sword', 'sword'],
			['flowing_water_sabre', 'sabre'],
			['breaking_sabre', 'sabre'],
			['willow_darts', 'hidden_weapons'],
			['flying_locust_stones', 'hidden_weapons'],
			['monk_staff', 'staff'],
			['drifting_wind_staff', 'staff'],
			['stone_palm', 'palm'],
			['cotton_palm', 'palm'],
			['vanguard_spear', 'spear'],
			['wandering_dragon_spear', 'spear']
		]);
	});

	it('gives every external art three distinct moves owned exactly once', () => {
		const owners = new Map<MoveId, ExternalArtId>();

		for (const artId of EXTERNAL_ART_IDS) {
			const art = EXTERNAL_ARTS[artId];
			const slots = [art.moves.basic, art.moves.technique, art.moves.finisher];
			expect(new Set(slots).size).toBe(3);
			for (const moveId of slots) {
				expect(MOVES[moveId].externalArtId).toBe(artId);
				expect(owners.has(moveId)).toBe(false);
				owners.set(moveId, artId);
			}
		}

		expect(owners.size).toBe(Object.keys(MOVES).length);
	});

	it('keeps basics free and orders technique and finisher qi costs', () => {
		for (const artId of EXTERNAL_ART_IDS) {
			const { basic, technique, finisher } = EXTERNAL_ARTS[artId].moves;
			expect(MOVES[basic].qiCost).toBe(0);
			expect(MOVES[technique].qiCost).toBeGreaterThan(MOVES[basic].qiCost);
			expect(MOVES[finisher].qiCost).toBeGreaterThan(MOVES[technique].qiCost);
		}
	});

	it('uses positive integer damage, qi and targeting values', () => {
		for (const move of Object.values(MOVES)) {
			expect(Number.isInteger(move.baseDamage)).toBe(true);
			expect(move.baseDamage).toBeGreaterThan(0);
			expect(Number.isInteger(move.qiCost)).toBe(true);
			expect(move.qiCost).toBeGreaterThanOrEqual(0);

			if (move.targeting.shape === 'single') {
				expect(Number.isInteger(move.targeting.range)).toBe(true);
				expect(move.targeting.range).toBeGreaterThan(0);
			} else if (move.targeting.shape === 'line') {
				expect(Number.isInteger(move.targeting.length)).toBe(true);
				expect(move.targeting.length).toBeGreaterThan(0);
			}
		}
	});

	it('marks only Stone Breaker and the two heavy Breaking Sabre cuts as ignoring Guard', () => {
		expect(
			Object.values(MOVES)
				.filter((move) => move.ignoreGuard)
				.map((move) => move.id)
		).toEqual(['cleave_armour', 'sweep_the_field', 'stone_breaker']);
	});
});

describe('starter internal arts', () => {
	it('authors the baseline internal values with neutral defaults', () => {
		expect(INTERNAL_ARTS).toMatchObject({
			sect_breathing: {
				id: 'sect_breathing',
				name: 'Sect Breathing Method',
				maxQi: 100,
				qiRegen: 10,
				gatherBonus: 10,
				damageTakenPercent: 100,
				moveBonus: 0
			},
			iron_body: {
				id: 'iron_body',
				name: 'Iron Body',
				maxQi: 70,
				qiRegen: 8,
				gatherBonus: 0,
				damageTakenPercent: 80,
				moveBonus: 0
			},
			flowing_cloud_steps: {
				id: 'flowing_cloud_steps',
				name: 'Flowing Cloud Steps',
				maxQi: 90,
				qiRegen: 10,
				gatherBonus: 0,
				damageTakenPercent: 100,
				moveBonus: 1
			},
			still_lake_method: {
				id: 'still_lake_method',
				name: 'Still Lake Method',
				maxQi: 120,
				qiRegen: 12,
				gatherBonus: 15,
				damageTakenPercent: 100,
				moveBonus: 0
			}
		});
	});

	it('keeps internal stats positive integers', () => {
		for (const art of Object.values(INTERNAL_ARTS)) {
			expect(Number.isInteger(art.maxQi)).toBe(true);
			expect(art.maxQi).toBeGreaterThan(0);
			expect(Number.isInteger(art.qiRegen)).toBe(true);
			expect(art.qiRegen).toBeGreaterThan(0);
			expect(art.gatherBonus).toBeGreaterThanOrEqual(0);
			expect(art.damageTakenPercent).toBeGreaterThan(0);
			expect(art.damageTakenPercent).toBeLessThanOrEqual(100);
			expect(art.moveBonus).toBeGreaterThanOrEqual(0);
		}
	});
});

describe('starter fighter templates', () => {
	it('authors the hero and Lu baselines', () => {
		expect(SECT_HERO_TEMPLATE).toEqual({
			maxHealth: 100,
			power: 10,
			agility: 20,
			externalArtId: 'sect_sword_form',
			internalArtId: 'sect_breathing'
		});
		expect(SENIOR_BROTHER_LU_TEMPLATE).toEqual({
			maxHealth: 100,
			power: 9,
			agility: 10,
			externalArtId: 'flowing_water_sabre',
			internalArtId: 'sect_breathing'
		});
	});

	it('only references authored arts and positive integer stats', () => {
		for (const template of [SECT_HERO_TEMPLATE, SENIOR_BROTHER_LU_TEMPLATE]) {
			expect(EXTERNAL_ARTS[template.externalArtId]).toBeDefined();
			expect(INTERNAL_ARTS[template.internalArtId]).toBeDefined();
			for (const stat of [template.maxHealth, template.power, template.agility]) {
				expect(Number.isInteger(stat)).toBe(true);
				expect(stat).toBeGreaterThan(0);
			}
		}
	});
});

describe('starter battle terrain', () => {
	it('is a rectangular 12 x 12 map using every terrain character', () => {
		expect(STARTER_BATTLE_TERRAIN).toHaveLength(12);

		const width = STARTER_BATTLE_TERRAIN[0].length;
		expect(width).toBe(12);
		for (const row of STARTER_BATTLE_TERRAIN) {
			expect(row).toHaveLength(width);
			for (const char of row) {
				expect(TERRAIN_BY_CHAR[char]).toBeDefined();
			}
		}

		const characters = new Set(STARTER_BATTLE_TERRAIN.join('').split(''));
		expect([...characters].sort()).toEqual(['#', '.', 'T', '~'].sort());
	});
});

function cellsWith(char: string): string[] {
	const cells: string[] = [];
	for (const [z, row] of SECT_TRAINING_YARD_TERRAIN.entries()) {
		for (const [x, value] of [...row].entries()) {
			if (value === char) {
				cells.push(`${x},${z}`);
			}
		}
	}
	return cells;
}

describe('sect training yard board', () => {
	it('wraps the authored terrain and origin', () => {
		expect(SECT_TRAINING_YARD_BOARD.terrain).toBe(SECT_TRAINING_YARD_TERRAIN);
		expect(SECT_TRAINING_YARD_BOARD.origin).toBe(SECT_TRAINING_YARD_ORIGIN);
		expect(boardFrame(SECT_TRAINING_YARD_BOARD)).toEqual({
			centre: { x: 0, z: 0 },
			width: 12,
			depth: 12
		});
	});
});

describe('bamboo shrine grove terrain', () => {
	const grove = BAMBOO_SHRINE_GROVE_BOARD;
	const groveTerrain = BAMBOO_SHRINE_GROVE_TERRAIN;
	const columns = groveTerrain[0].length;
	const rows = groveTerrain.length;
	const cellSize = SECT_TRAINING_YARD_CELL_SIZE;

	const cellOf = (point: { x: number; z: number }): Cell => ({
		x: Math.floor((point.x - grove.origin.x) / cellSize),
		z: Math.floor((point.z - grove.origin.z) / cellSize)
	});
	const inGrove = (point: { x: number; z: number }): boolean =>
		point.x >= grove.origin.x &&
		point.x < grove.origin.x + columns * cellSize &&
		point.z >= grove.origin.z &&
		point.z < grove.origin.z + rows * cellSize;
	const charAt = (cell: Cell): string => groveTerrain[cell.z][cell.x];
	const centreOf = (cell: Cell): { x: number; z: number } => ({
		x: grove.origin.x + (cell.x + 0.5) * cellSize,
		z: grove.origin.z + (cell.z + 0.5) * cellSize
	});

	it('is a frozen 10 x 8 board at the shrine lawn origin', () => {
		expect(rows).toBe(8);
		for (const row of groveTerrain) {
			expect(row).toHaveLength(10);
		}
		for (const char of groveTerrain.join('')) {
			expect(TERRAIN_BY_CHAR[char]).toBeDefined();
		}
		expect(grove.origin).toEqual({ x: -52.25, z: -14.75 });
		expect(Object.isFrozen(grove)).toBe(true);
		expect(Object.isFrozen(grove.terrain)).toBe(true);
		expect(Object.isFrozen(grove.origin)).toBe(true);
		expect(boardFrame(grove)).toEqual({
			centre: { x: -44.75, z: -8.75 },
			width: 15,
			depth: 12
		});
	});

	it('marks every grove tree, prop and the shrine bell, and every blocker has that scenery', () => {
		const blockers = new Set<string>();
		// The bell sits exactly on its cell centre; the other scenery stays within a third of a
		// cell of one on every axis, so nothing hides a millimetre from a cell edge.
		const nearCentre = (point: { x: number; z: number }): void => {
			const centre = centreOf(cellOf(point));
			expect(Math.abs(point.x - centre.x)).toBeLessThanOrEqual(cellSize / 3);
			expect(Math.abs(point.z - centre.z)).toBeLessThanOrEqual(cellSize / 3);
		};
		for (const tree of layout.trees) {
			if (!inGrove(tree)) continue;
			expect(charAt(cellOf(tree))).toBe('T');
			nearCentre(tree);
		}
		for (const prop of layout.props) {
			if (!inGrove(prop)) continue;
			expect(charAt(cellOf(prop))).toBe('#');
			blockers.add(`${cellOf(prop).x},${cellOf(prop).z}`);
			nearCentre(prop);
		}
		expect(inGrove(SHRINE_BELL.position)).toBe(true);
		expect(charAt(cellOf(SHRINE_BELL.position))).toBe('#');
		expect(SHRINE_BELL.position).toEqual(centreOf(cellOf(SHRINE_BELL.position)));
		blockers.add(`${cellOf(SHRINE_BELL.position).x},${cellOf(SHRINE_BELL.position).z}`);

		for (const [z, row] of groveTerrain.entries()) {
			for (const [x, char] of [...row].entries()) {
				if (char !== '#') continue;
				expect(blockers.has(`${x},${z}`)).toBe(true);
			}
		}
	});

	it('keeps building footprints off the board', () => {
		for (const building of layout.buildings) {
			// The renderer rotates buildings by quarter turns, so odd turns swap the world extents.
			const oddTurn = Math.abs(building.turn % 2) === 1;
			const halfX = (oddTurn ? building.depth : building.width) / 2;
			const halfZ = (oddTurn ? building.width : building.depth) / 2;
			const overlaps =
				building.x + halfX > grove.origin.x &&
				building.x - halfX < grove.origin.x + columns * cellSize &&
				building.z + halfZ > grove.origin.z &&
				building.z - halfZ < grove.origin.z + rows * cellSize;
			expect(overlaps).toBe(false);
		}
	});

	it('joins the two banks only through the bridge cell', () => {
		const bridge = { x: groveTerrain[4].indexOf('='), z: 4 };
		const enterable = (cell: Cell): boolean => {
			const value = TERRAIN_BY_CHAR[groveTerrain[cell.z]?.[cell.x] ?? ''];
			return value === 'ground' || value === 'bamboo';
		};
		const north: Cell[] = [];
		const south: Cell[] = [];
		for (let z = 0; z < rows; z += 1) {
			for (let x = 0; x < columns; x += 1) {
				if (!enterable({ x, z })) continue;
				(z < 4 ? north : south).push({ x, z });
			}
		}
		const reachableFrom = (start: Cell, blocked: Cell): Set<string> => {
			const seen = new Set([`${start.x},${start.z}`]);
			const queue = [start];
			while (queue.length > 0) {
				const current = queue.shift()!;
				for (const [dx, dz] of [
					[0, -1],
					[1, 0],
					[0, 1],
					[-1, 0]
				] as const) {
					const next = { x: current.x + dx, z: current.z + dz };
					const key = `${next.x},${next.z}`;
					if (seen.has(key) || !enterable(next) || (next.x === blocked.x && next.z === blocked.z)) {
						continue;
					}
					seen.add(key);
					queue.push(next);
				}
			}
			return seen;
		};

		// With the bridge the board is one component, so squad and bandit starts can meet.
		const joined = reachableFrom(north[0], { x: -1, z: -1 });
		for (const start of [...north, ...south]) {
			expect(joined.has(`${start.x},${start.z}`)).toBe(true);
		}
		// Removing it strands every north-bank (squad) cell from every south-bank (bandit) cell.
		for (const start of north) {
			const stranded = reachableFrom(start, bridge);
			for (const target of south) {
				expect(stranded.has(`${target.x},${target.z}`)).toBe(false);
			}
		}
	});

	it('stops a dart ray at a thicket and crosses the stream', () => {
		const battle = createBattle({
			terrain: BAMBOO_SHRINE_GROVE_TERRAIN,
			fighters: [
				{
					id: 'darter',
					side: 'squad',
					template: {
						maxHealth: 10,
						power: 1,
						agility: 1,
						externalArtId: 'willow_darts',
						internalArtId: 'sect_breathing'
					},
					cell: { x: 5, z: 5 },
					facing: 'N'
				},
				{
					id: 'target',
					side: 'enemy',
					template: {
						maxHealth: 10,
						power: 1,
						agility: 1,
						externalArtId: 'sect_sword_form',
						internalArtId: 'sect_breathing'
					},
					cell: { x: 9, z: 0 },
					facing: 'S'
				}
			],
			heroId: 'darter'
		});
		const aims = legalAimCells(battle.state.map, { x: 5, z: 5 }, MOVES.dart_toss.targeting);
		const keys = new Set(aims.map((aim) => `${aim.x},${aim.z}`));
		expect(keys.has('5,4')).toBe(true); // the stream itself is a legal dart aim
		expect(keys.has('5,3')).toBe(true); // the ray crosses the water to the far bank
		expect(keys.has('6,5')).toBe(true);
		expect(keys.has('7,5')).toBe(false); // the east thicket stops the ray
		expect(keys.has('2,5')).toBe(false); // the west thicket stops the ray
	});

	it('round-trips grove cell centres through the inverse picker', () => {
		expect(sectTrainingYardCellCentre({ x: 5, z: 0 }, grove)).toEqual({ x: -44, z: -14 });
		for (let z = 0; z < rows; z += 1) {
			for (let x = 0; x < columns; x += 1) {
				const centre = sectTrainingYardCellCentre({ x, z }, grove);
				expect(sectTrainingYardCellAt(centre, grove)).toEqual({ x, z });
			}
		}
		expect(sectTrainingYardCellAt({ x: -52.26, z: -8 }, grove)).toBeNull();
		expect(sectTrainingYardCellAt({ x: -37.25, z: -8 }, grove)).toBeNull();
	});
});

describe('sect training yard terrain', () => {
	it('is an 8 x 8 yard whose only blockers and cover match the courtyard props', () => {
		expect(SECT_TRAINING_YARD_TERRAIN).toHaveLength(8);
		for (const row of SECT_TRAINING_YARD_TERRAIN) {
			expect(row).toHaveLength(8);
			for (const char of row) {
				expect(TERRAIN_BY_CHAR[char]).toBeDefined();
			}
		}

		// Three snapped training posts on row 0 and the three bamboo cells fully inside the pad.
		expect(cellsWith('#')).toEqual(['2,0', '3,0', '5,0']);
		expect(cellsWith('T')).toEqual(['7,0', '0,1', '0,7']);
	});

	it('freezes the authored yard like the shared content catalogs', () => {
		expect(Object.isFrozen(SECT_TRAINING_YARD_TERRAIN)).toBe(true);
		expect(Object.isFrozen(SECT_TRAINING_YARD_ORIGIN)).toBe(true);
		expect(Object.isFrozen(SECT_TRAINING_YARD_BOARD)).toBe(true);
		expect(Object.isFrozen(SECT_TRAINING_YARD_POST_CELLS)).toBe(true);
		expect(Object.isFrozen(LU_PROFILE)).toBe(true);
	});
});

describe('sect training yard transform', () => {
	it('defines the fixed origin and cell size once and derives the board from terrain', () => {
		expect(SECT_TRAINING_YARD_ORIGIN).toEqual({ x: -6, z: -6 });
		expect(SECT_TRAINING_YARD_CELL_SIZE).toBe(1.5);
		expect(sectTrainingYardDimensions()).toEqual({ columns: 8, rows: 8 });
		expect(sectTrainingYardDimensions(['...', '...'])).toEqual({ columns: 3, rows: 2 });
		expect(() => sectTrainingYardDimensions([])).toThrow();
		expect(() => sectTrainingYardDimensions(['...', '..'])).toThrow();
	});

	it('uses the shared cell-centre calculation for the three post cells', () => {
		expect(SECT_TRAINING_YARD_POST_CELLS).toEqual([
			{ x: 2, z: 0 },
			{ x: 3, z: 0 },
			{ x: 5, z: 0 }
		]);
		expect(
			SECT_TRAINING_YARD_POST_CELLS.map((cell) =>
				sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD)
			)
		).toEqual([
			{ x: -2.25, z: -5.25 },
			{ x: -0.75, z: -5.25 },
			{ x: 2.25, z: -5.25 }
		]);
	});

	it('places cell centres from the fixed origin and size', () => {
		expect(sectTrainingYardCellCentre({ x: 0, z: 0 }, SECT_TRAINING_YARD_BOARD)).toEqual({
			x: -5.25,
			z: -5.25
		});
		expect(sectTrainingYardCellCentre({ x: 7, z: 7 }, SECT_TRAINING_YARD_BOARD)).toEqual({
			x: 5.25,
			z: 5.25
		});
		expect(
			sectTrainingYardCellCentre(
				{ x: 2, z: 1 },
				{
					terrain: ['......', '......'],
					origin: SECT_TRAINING_YARD_ORIGIN
				}
			)
		).toEqual({
			x: -2.25,
			z: -3.75
		});
	});

	it('round-trips every cell centre through the inverse picker and rejects off-board points', () => {
		for (let z = 0; z < 8; z += 1) {
			for (let x = 0; x < 8; x += 1) {
				const centre = sectTrainingYardCellCentre({ x, z }, SECT_TRAINING_YARD_BOARD);
				expect(sectTrainingYardCellAt(centre, SECT_TRAINING_YARD_BOARD)).toEqual({ x, z });
			}
		}

		expect(sectTrainingYardCellAt({ x: -6.01, z: 0 }, SECT_TRAINING_YARD_BOARD)).toBeNull();
		expect(sectTrainingYardCellAt({ x: 6, z: 0 }, SECT_TRAINING_YARD_BOARD)).toBeNull();
		expect(sectTrainingYardCellAt({ x: 0, z: -6.01 }, SECT_TRAINING_YARD_BOARD)).toBeNull();
		expect(sectTrainingYardCellAt({ x: 0, z: 6 }, SECT_TRAINING_YARD_BOARD)).toBeNull();
	});

	it('validates cells against the terrain-derived bounds', () => {
		expect(
			sectTrainingYardCellCentre(
				{ x: 2, z: 1 },
				{
					terrain: ['......', '......'],
					origin: SECT_TRAINING_YARD_ORIGIN
				}
			)
		).toEqual({
			x: -2.25,
			z: -3.75
		});
		expect(() => sectTrainingYardCellCentre({ x: -1, z: 0 }, SECT_TRAINING_YARD_BOARD)).toThrow();
		expect(() => sectTrainingYardCellCentre({ x: 8, z: 0 }, SECT_TRAINING_YARD_BOARD)).toThrow();
		expect(() => sectTrainingYardCellCentre({ x: 0.5, z: 0 }, SECT_TRAINING_YARD_BOARD)).toThrow();
		expect(() =>
			sectTrainingYardCellCentre(
				{ x: 6, z: 0 },
				{
					terrain: ['......', '......'],
					origin: SECT_TRAINING_YARD_ORIGIN
				}
			)
		).toThrow();
	});
});

describe('protected rules catalogs', () => {
	it('freezes the exported catalogs and every nested definition', () => {
		expect(Object.isFrozen(MOVES)).toBe(true);
		expect(Object.isFrozen(EXTERNAL_ARTS)).toBe(true);
		expect(Object.isFrozen(INTERNAL_ARTS)).toBe(true);

		for (const move of Object.values(MOVES)) {
			expect(Object.isFrozen(move)).toBe(true);
			expect(Object.isFrozen(move.targeting)).toBe(true);
		}
		for (const art of Object.values(EXTERNAL_ARTS)) {
			expect(Object.isFrozen(art)).toBe(true);
			expect(Object.isFrozen(art.moves)).toBe(true);
		}
		for (const art of Object.values(INTERNAL_ARTS)) {
			expect(Object.isFrozen(art)).toBe(true);
		}
	});

	it('freezes the starter fighter templates and terrain fixture', () => {
		expect(Object.isFrozen(SECT_HERO_TEMPLATE)).toBe(true);
		expect(Object.isFrozen(SENIOR_BROTHER_LU_TEMPLATE)).toBe(true);
		expect(Object.isFrozen(STARTER_BATTLE_TERRAIN)).toBe(true);
	});

	it('rejects consumer writes so unchanged state keeps its results', () => {
		expect(() => {
			// @ts-expect-error move catalogs are readonly
			MOVES.sword_cut = MOVES.palm_strike;
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error nested move definitions are readonly
			MOVES.sword_cut.qiCost += 1;
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error move-slot records are readonly
			EXTERNAL_ARTS.sect_sword_form.moves.basic = 'palm_strike';
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error internal art definitions are readonly
			INTERNAL_ARTS.iron_body.maxQi = 1;
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error starter fighter templates are readonly
			SECT_HERO_TEMPLATE.maxHealth = 1;
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error starter terrain rows are readonly
			STARTER_BATTLE_TERRAIN[0] = '############';
		}).toThrow(TypeError);

		expect(MOVES.sword_cut).toMatchObject({ id: 'sword_cut', qiCost: 0, baseDamage: 12 });
		expect(EXTERNAL_ARTS.sect_sword_form.moves).toEqual({
			basic: 'sword_cut',
			technique: 'piercing_thrust',
			finisher: 'cloud_sweep'
		});
		expect(INTERNAL_ARTS.iron_body).toMatchObject({ maxQi: 70 });
	});
});
