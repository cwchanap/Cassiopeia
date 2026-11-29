import { describe, expect, it } from 'vitest';
import { createStarterItemProgress, normalizeItemProgress } from '../items';
import type { ItemProgress } from '../types';
import {
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	LU_PROFILE,
	MOVES,
	SECT_HERO_TEMPLATE,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_ORIGIN,
	SECT_TRAINING_YARD_POST_CELLS,
	SECT_TRAINING_YARD_TERRAIN,
	SENIOR_BROTHER_LU_TEMPLATE,
	STARTER_BATTLE_TERRAIN,
	createSparSetup,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions
} from './content';
import { TERRAIN_BY_CHAR } from './grid';
import { createBattle, getTurnOrder } from './rules';
import type { ExternalArtId, MoveId, MoveTargeting } from './types';

const EXTERNAL_ART_IDS: ExternalArtId[] = [
	'sect_sword_form',
	'stone_palm',
	'monk_staff',
	'willow_darts'
];

type ExpectedMove = {
	baseDamage: number;
	qiCost: number;
	targeting: MoveTargeting;
	ignoreGuard: boolean;
};

const EXPECTED_MOVES: Record<MoveId, ExpectedMove> = {
	sword_cut: {
		baseDamage: 12,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false
	},
	piercing_thrust: {
		baseDamage: 17,
		qiCost: 25,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false
	},
	cloud_sweep: {
		baseDamage: 24,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false
	},
	palm_strike: {
		baseDamage: 15,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false
	},
	mountain_palm: {
		baseDamage: 23,
		qiCost: 25,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false
	},
	stone_breaker: {
		baseDamage: 36,
		qiCost: 45,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: true
	},
	staff_sweep: {
		baseDamage: 9,
		qiCost: 0,
		targeting: { shape: 'arc' },
		ignoreGuard: false
	},
	crossing_staff: {
		baseDamage: 14,
		qiCost: 25,
		targeting: { shape: 'arc' },
		ignoreGuard: false
	},
	whirling_staff: {
		baseDamage: 21,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false
	},
	dart_toss: {
		baseDamage: 7,
		qiCost: 0,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false
	},
	twin_darts: {
		baseDamage: 12,
		qiCost: 20,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false
	},
	falling_willow: {
		baseDamage: 20,
		qiCost: 40,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false
	}
};

describe('starter external arts', () => {
	it('authors the baseline move values exactly', () => {
		expect(Object.keys(MOVES).sort()).toEqual(Object.keys(EXPECTED_MOVES).sort());
		for (const moveId of Object.keys(EXPECTED_MOVES) as MoveId[]) {
			expect(MOVES[moveId]).toMatchObject({ id: moveId, ...EXPECTED_MOVES[moveId] });
		}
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

	it('marks only Stone Breaker as ignoring Guard', () => {
		expect(MOVES.stone_breaker.ignoreGuard).toBe(true);
		expect(Object.values(MOVES).filter((move) => move.ignoreGuard)).toHaveLength(1);
	});
});

describe('starter internal arts', () => {
	it('authors the baseline internal values with neutral defaults', () => {
		expect(INTERNAL_ARTS).toEqual({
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
			externalArtId: 'sect_sword_form',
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

function bareItemProgress(): ItemProgress {
	return {
		version: 1,
		inventory: {},
		equipment: { weapon: null, robe: null, accessory: null },
		quickSlots: { 1: null, 2: null, 3: null },
		rewardSeed: 1,
		lastReward: null
	};
}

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
		expect(SECT_TRAINING_YARD_POST_CELLS.map((cell) => sectTrainingYardCellCentre(cell))).toEqual([
			{ x: -2.25, z: -5.25 },
			{ x: -0.75, z: -5.25 },
			{ x: 2.25, z: -5.25 }
		]);
	});

	it('places cell centres from the fixed origin and size', () => {
		expect(sectTrainingYardCellCentre({ x: 0, z: 0 })).toEqual({ x: -5.25, z: -5.25 });
		expect(sectTrainingYardCellCentre({ x: 7, z: 7 })).toEqual({ x: 5.25, z: 5.25 });
		expect(sectTrainingYardCellCentre({ x: 2, z: 1 }, ['......', '......'])).toEqual({
			x: -2.25,
			z: -3.75
		});
	});

	it('round-trips every cell centre through the inverse picker and rejects off-board points', () => {
		for (let z = 0; z < 8; z += 1) {
			for (let x = 0; x < 8; x += 1) {
				const centre = sectTrainingYardCellCentre({ x, z });
				expect(sectTrainingYardCellAt(centre)).toEqual({ x, z });
			}
		}

		expect(sectTrainingYardCellAt({ x: -6.01, z: 0 })).toBeNull();
		expect(sectTrainingYardCellAt({ x: 6, z: 0 })).toBeNull();
		expect(sectTrainingYardCellAt({ x: 0, z: -6.01 })).toBeNull();
		expect(sectTrainingYardCellAt({ x: 0, z: 6 })).toBeNull();
	});

	it('validates cells against the terrain-derived bounds', () => {
		expect(sectTrainingYardCellCentre({ x: 2, z: 1 }, ['......', '......'])).toEqual({
			x: -2.25,
			z: -3.75
		});
		expect(() => sectTrainingYardCellCentre({ x: -1, z: 0 })).toThrow();
		expect(() => sectTrainingYardCellCentre({ x: 8, z: 0 })).toThrow();
		expect(() => sectTrainingYardCellCentre({ x: 0.5, z: 0 })).toThrow();
		expect(() => sectTrainingYardCellCentre({ x: 6, z: 0 }, ['......', '......'])).toThrow();
	});
});

describe('first-day spar setup', () => {
	it('uses Aggressor Lu and the proposed facing spawns', () => {
		expect(LU_PROFILE).toEqual({ archetype: 'aggressor' });

		const setup = createSparSetup(createStarterItemProgress());
		const hero = setup.fighters.find((fighter) => fighter.id === setup.heroId);
		const lu = setup.fighters.find((fighter) => fighter.id !== setup.heroId);

		expect(setup.terrain).toBe(SECT_TRAINING_YARD_TERRAIN);
		expect(hero).toMatchObject({ side: 'squad', cell: { x: 1, z: 3 }, facing: 'E' });
		expect(lu).toMatchObject({
			id: 'lu',
			side: 'enemy',
			cell: { x: 5, z: 3 },
			facing: 'W',
			template: SENIOR_BROTHER_LU_TEMPLATE
		});
	});

	it('builds the equipped starter hero from weapon power and robe health', () => {
		const setup = createSparSetup(createStarterItemProgress());
		const hero = setup.fighters.find((fighter) => fighter.id === setup.heroId);

		expect(hero?.template.maxHealth).toBe(SECT_HERO_TEMPLATE.maxHealth + 10);
		expect(hero?.template.power).toBe(SECT_HERO_TEMPLATE.power + 2);
		expect(hero?.template.agility).toBe(SECT_HERO_TEMPLATE.agility);
		expect(setup.squadBag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
	});

	it('keeps base stats and an empty bag without equipment or pills', () => {
		const setup = createSparSetup(bareItemProgress());
		const hero = setup.fighters.find((fighter) => fighter.id === setup.heroId);

		expect(hero?.template.maxHealth).toBe(SECT_HERO_TEMPLATE.maxHealth);
		expect(hero?.template.power).toBe(SECT_HERO_TEMPLATE.power);
		expect(setup.squadBag).toEqual({
			lesser_healing_pill: 0,
			lesser_qi_pill: 0
		});

		const battle = createBattle(setup).state;
		expect(battle.squadBag).toEqual({});
	});

	it('copies the starting pills rather than aliasing the inventory', () => {
		const items = createStarterItemProgress();
		const setup = createSparSetup(items);

		items.inventory.lesser_healing_pill = 0;
		expect(setup.squadBag?.lesser_healing_pill).toBe(3);
	});

	it('turns non-safe in-memory pill counts into an empty bag instead of throwing at entry', () => {
		const items = createStarterItemProgress();
		items.inventory.lesser_healing_pill = 9007199254740992;
		items.inventory.lesser_qi_pill = 2.5;

		const setup = createSparSetup(items);
		expect(setup.squadBag).toEqual({ lesser_healing_pill: 0, lesser_qi_pill: 0 });
		expect(createBattle(setup).state.squadBag).toEqual({});
	});

	it('creates a battle from a normalized malformed save', () => {
		const saved = normalizeItemProgress({
			version: 1,
			inventory: {
				lesser_healing_pill: 9007199254740992,
				lesser_qi_pill: 1,
				training_sword: 1,
				linen_training_robe: 1
			},
			equipment: { weapon: 'training_sword', robe: 'linen_training_robe', accessory: null },
			quickSlots: { 1: 'lesser_healing_pill', 2: 'lesser_qi_pill', 3: null },
			rewardSeed: 7,
			lastReward: null
		});

		const creation = createBattle(createSparSetup(saved));
		expect(creation.state.squadBag).toEqual({ lesser_qi_pill: 1 });
		expect(creation.state.fighters.find((fighter) => fighter.id === 'hero')?.health).toBe(110);
	});

	it('ignores the charm max qi bonus and starts both fighters from their internal art', () => {
		const items = createStarterItemProgress();
		items.inventory.jade_breathing_charm = 1;
		items.equipment.accessory = 'jade_breathing_charm';

		const creation = createBattle(createSparSetup(items));
		const hero = creation.state.fighters.find((fighter) => fighter.id === 'hero');
		const lu = creation.state.fighters.find((fighter) => fighter.id === 'lu');

		expect(hero).toMatchObject({ maxHealth: 110, health: 110, maxQi: 100, qi: 100 });
		expect(lu).toMatchObject({ maxHealth: 100, health: 100, maxQi: 100, qi: 100 });
		expect(getTurnOrder(creation.state)).toMatchObject({ round: 1, activeId: 'hero' });
		expect(creation.state.map).toMatchObject({ width: 8, height: 8 });
		expect(creation.state.squadBag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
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
