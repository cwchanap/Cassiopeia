import { describe, expect, it } from 'vitest';
import { createStarterItemProgress, normalizeItemProgress } from '../items';
import type { ItemProgress } from '../types';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	LU_PROFILE,
	SECT_HERO_TEMPLATE,
	SECT_TRAINING_YARD_BOARD,
	SECT_TRAINING_YARD_TERRAIN,
	SENIOR_BROTHER_LU_TEMPLATE
} from './content';
import { createBattle, getTurnOrder, movementBudget } from './rules';
import {
	DEFAULT_HERO_ROSTER,
	DISCIPLES,
	ENCOUNTERS,
	FULL_ROSTER,
	allyTemplate,
	cloneRoster,
	createEncounterSetup,
	joinDisciple,
	projectAllySheet,
	type DiscipleId,
	type EncounterPlacements,
	type RosterEntry
} from './squadContent';
import type { BattleAiProfile, BattleSetup, Cell, FighterTemplate, InternalArtId } from './types';

const DISCIPLE_IDS: DiscipleId[] = ['hero', 'lu', 'mei', 'shi', 'lan', 'tao'];

const PRACTICE_CELLS: readonly Cell[] = [
	{ x: 1, z: 2 },
	{ x: 1, z: 3 },
	{ x: 1, z: 4 },
	{ x: 2, z: 2 },
	{ x: 2, z: 3 },
	{ x: 2, z: 4 }
];

const DEFAULT_HERO_CELL: Cell = { x: 1, z: 3 };

function fullRoster(): RosterEntry[] {
	return DISCIPLE_IDS.map((discipleId) => {
		const { template } = DISCIPLES[discipleId];
		return {
			discipleId,
			externalArtId: template.externalArtId,
			internalArtId: template.internalArtId
		};
	});
}

function placementsFor(size: number, heroCell: Cell = DEFAULT_HERO_CELL): EncounterPlacements {
	const placements: EncounterPlacements = { hero: { ...heroCell } };
	const companionCells = PRACTICE_CELLS.filter((cell) => cellKey(cell) !== cellKey(heroCell));
	fullRoster()
		.slice(1, size)
		.forEach((entry, index) => {
			placements[entry.discipleId] = { ...companionCells[index] };
		});
	return placements;
}

function practiceSetup(
	size: number,
	items = createStarterItemProgress(),
	heroCell?: Cell
): BattleSetup {
	return createEncounterSetup('practice_spar', placementsFor(size, heroCell), fullRoster(), items);
}

function soloSetup(items = createStarterItemProgress()): BattleSetup {
	return createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, items);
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

function cellKey(cell: Cell): string {
	return `${cell.x},${cell.z}`;
}

function yardChar(cell: Cell): string | undefined {
	return SECT_TRAINING_YARD_TERRAIN[cell.z]?.[cell.x];
}

const EXPECTED_DISCIPLES: Array<{
	id: DiscipleId;
	name: string;
	shortName: string;
	template: FighterTemplate;
}> = [
	{
		id: 'hero',
		name: 'Initiate',
		shortName: 'You',
		template: {
			maxHealth: 100,
			power: 10,
			agility: 20,
			externalArtId: 'sect_sword_form',
			internalArtId: 'sect_breathing'
		}
	},
	{
		id: 'lu',
		name: 'Senior Brother Lu',
		shortName: 'Lu',
		template: {
			maxHealth: 100,
			power: 9,
			agility: 10,
			externalArtId: 'flowing_water_sabre',
			internalArtId: 'iron_body'
		}
	},
	{
		id: 'mei',
		name: 'Junior Sister Mei',
		shortName: 'Mei',
		template: {
			maxHealth: 80,
			power: 9,
			agility: 18,
			externalArtId: 'willow_darts',
			internalArtId: 'flowing_cloud_steps'
		}
	},
	{
		id: 'shi',
		name: 'Brother Shi',
		shortName: 'Shi',
		template: {
			maxHealth: 115,
			power: 10,
			agility: 9,
			externalArtId: 'monk_staff',
			internalArtId: 'iron_body'
		}
	},
	{
		id: 'lan',
		name: 'Sister Lan',
		shortName: 'Lan',
		template: {
			maxHealth: 90,
			power: 10,
			agility: 16,
			externalArtId: 'cotton_palm',
			internalArtId: 'flowing_cloud_steps'
		}
	},
	{
		id: 'tao',
		name: 'Brother Tao',
		shortName: 'Tao',
		template: {
			maxHealth: 85,
			power: 9,
			agility: 14,
			externalArtId: 'vanguard_spear',
			internalArtId: 'sect_breathing'
		}
	}
];

describe('disciple roster catalog', () => {
	it('authors exactly the six distinct closed disciple IDs', () => {
		expect(Object.keys(DISCIPLES)).toEqual(DISCIPLE_IDS);
		expect(new Set(DISCIPLE_IDS).size).toBe(6);
		expect(Object.values(DISCIPLES).map((disciple) => disciple.id)).toEqual(DISCIPLE_IDS);

		for (const disciple of Object.values(DISCIPLES)) {
			expect(Number.isInteger(disciple.tint)).toBe(true);
			expect(disciple.tint).toBeGreaterThan(0);
		}
		expect(new Set(Object.values(DISCIPLES).map((disciple) => disciple.tint)).size).toBe(6);
	});

	it('starts every disciple with the expected name, arts and base stats', () => {
		for (const expected of EXPECTED_DISCIPLES) {
			expect(DISCIPLES[expected.id]).toMatchObject({
				id: expected.id,
				name: expected.name,
				shortName: expected.shortName,
				template: expected.template
			});
		}
	});

	it('never grants a disciple Stone Palm as a starting art', () => {
		for (const disciple of Object.values(DISCIPLES)) {
			expect(disciple.template.externalArtId).not.toBe('stone_palm');
		}
	});

	it('starts a fresh roster with just the hero and its catalog arts', () => {
		expect(DEFAULT_HERO_ROSTER).toEqual([
			{
				discipleId: 'hero',
				externalArtId: 'sect_sword_form',
				internalArtId: 'sect_breathing'
			}
		]);
		expect(Object.isFrozen(DEFAULT_HERO_ROSTER)).toBe(true);
		expect(Object.isFrozen(DEFAULT_HERO_ROSTER[0])).toBe(true);
	});

	it('falls back to a fresh hero roster copy when cloning malformed in-memory data', () => {
		const cloned = cloneRoster([
			{
				discipleId: 'hero',
				externalArtId: 'not_an_art' as RosterEntry['externalArtId'],
				internalArtId: 'sect_breathing'
			}
		]);

		expect(cloned).toEqual(DEFAULT_HERO_ROSTER);
		expect(cloned).not.toBe(DEFAULT_HERO_ROSTER);
		expect(cloned[0]).not.toBe(DEFAULT_HERO_ROSTER[0]);
	});
});

describe('authored encounters', () => {
	it('authors exactly the five encounters with their policies', () => {
		expect(Object.keys(ENCOUNTERS)).toEqual([
			'first_day_spar',
			'practice_spar',
			'shi_spar',
			'tao_pair_spar',
			'bandits_at_the_gate'
		]);

		expect(ENCOUNTERS.first_day_spar).toMatchObject({
			id: 'first_day_spar',
			deploy: false,
			name: 'First-Day Spar',
			objective: 'Win the spar',
			retryLabel: 'Retry',
			replayLabel: 'Spar again',
			outcomePolicy: { grantsQuestReward: true }
		});
		expect(ENCOUNTERS.practice_spar).toMatchObject({
			id: 'practice_spar',
			deploy: true,
			name: 'Squad Practice',
			retryLabel: 'Retry',
			replayLabel: 'Practice again',
			outcomePolicy: { grantsQuestReward: false }
		});
		expect(ENCOUNTERS.first_day_spar.objective).not.toBe(ENCOUNTERS.practice_spar.objective);

		// The three errand battles never pay the first-day quest reward.
		for (const id of ['shi_spar', 'tao_pair_spar', 'bandits_at_the_gate'] as const) {
			expect(ENCOUNTERS[id].outcomePolicy.grantsQuestReward).toBe(false);
		}
	});

	it('marks the spars with the spar glyph and the bandit battle with the enemy glyph', () => {
		for (const id of ['first_day_spar', 'practice_spar', 'shi_spar', 'tao_pair_spar'] as const) {
			expect(ENCOUNTERS[id].hanzi).toBe('切磋');
		}
		expect(ENCOUNTERS.bandits_at_the_gate.hanzi).toBe('敌');
	});

	it('pays the Stone Palm manual once on the first practice win only', () => {
		expect(ENCOUNTERS.first_day_spar.outcomePolicy.firstWinRewards).toBeUndefined();

		const rewards = ENCOUNTERS.practice_spar.outcomePolicy.firstWinRewards;
		expect(rewards).toEqual([{ itemId: 'manual_stone_palm', count: 1 }]);
		expect(Object.isFrozen(rewards)).toBe(true);
		expect(Object.isFrozen(rewards?.[0])).toBe(true);
	});

	it('keeps the solo Lu opponent and its exact original stats and order', () => {
		const solo = ENCOUNTERS.first_day_spar;

		expect(solo.board).toBe(SECT_TRAINING_YARD_BOARD);
		expect(solo.startingCells).toEqual([{ x: 1, z: 3 }]);
		expect(solo.defaultHeroCell).toEqual({ x: 1, z: 3 });
		expect(solo.enemies).toHaveLength(1);
		expect(solo.enemies[0]).toEqual({
			id: 'lu',
			name: 'Senior Brother Lu',
			shortName: 'Lu',
			template: SENIOR_BROTHER_LU_TEMPLATE,
			cell: { x: 5, z: 3 },
			facing: 'W',
			profile: LU_PROFILE,
			tint: 0x33413b
		});
		expect(solo.enemies[0].template.internalArtId).toBe('sect_breathing');
	});

	it('authors the five practice enemies with the expected arts, spawns and profiles', () => {
		const practice = ENCOUNTERS.practice_spar;
		const expected: Array<{
			id: string;
			name: string;
			shortName: string;
			template: FighterTemplate;
			cell: Cell;
			profile: BattleAiProfile;
		}> = [
			{
				id: 'practice_senior',
				name: 'Senior Disciple',
				shortName: 'Senior',
				template: {
					maxHealth: 100,
					power: 9,
					agility: 10,
					externalArtId: 'monk_staff',
					internalArtId: 'iron_body'
				},
				cell: { x: 6, z: 3 },
				profile: { archetype: 'guardian', post: { x: 6, z: 3 } }
			},
			{
				id: 'practice_palm_1',
				name: 'Sparring Disciple',
				shortName: 'Palm 1',
				template: {
					maxHealth: 75,
					power: 8,
					agility: 12,
					externalArtId: 'stone_palm',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 5, z: 2 },
				profile: { archetype: 'aggressor' }
			},
			{
				id: 'practice_palm_2',
				name: 'Sparring Disciple',
				shortName: 'Palm 2',
				template: {
					maxHealth: 75,
					power: 8,
					agility: 12,
					externalArtId: 'stone_palm',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 5, z: 3 },
				profile: { archetype: 'aggressor' }
			},
			{
				id: 'practice_palm_3',
				name: 'Sparring Disciple',
				shortName: 'Palm 3',
				template: {
					maxHealth: 75,
					power: 8,
					agility: 12,
					externalArtId: 'stone_palm',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 5, z: 4 },
				profile: { archetype: 'aggressor' }
			},
			{
				id: 'practice_darts',
				name: 'Dart Thrower',
				shortName: 'Darts',
				template: {
					maxHealth: 70,
					power: 8,
					agility: 15,
					externalArtId: 'willow_darts',
					internalArtId: 'flowing_cloud_steps'
				},
				cell: { x: 6, z: 4 },
				profile: { archetype: 'marksman' }
			}
		];

		expect(practice.board).toBe(SECT_TRAINING_YARD_BOARD);
		expect(practice.enemies).toHaveLength(expected.length);
		const engineProfiles: BattleAiProfile[] = practice.enemies.map((enemy) => enemy.profile);
		expect(engineProfiles).toHaveLength(expected.length);
		expected.forEach((row, index) => {
			expect(practice.enemies[index]).toMatchObject({ ...row, facing: 'W' });
		});
	});

	it('keeps unique standable spawns and pins the guardian to its spawn cell', () => {
		const practice = ENCOUNTERS.practice_spar;
		const cells = practice.startingCells.map(cellKey);
		const enemyCells = practice.enemies.map((enemy) => cellKey(enemy.cell));

		expect(practice.startingCells).toHaveLength(6);
		expect(new Set(cells).size).toBe(cells.length);
		expect(new Set(enemyCells).size).toBe(enemyCells.length);
		expect(practice.defaultHeroCell).toEqual({ x: 1, z: 3 });
		expect(cells).toContain(cellKey(practice.defaultHeroCell));
		expect(enemyCells.some((cell) => cells.includes(cell))).toBe(false);

		for (const cell of [
			...practice.startingCells,
			...practice.enemies.map((enemy) => enemy.cell)
		]) {
			expect(yardChar(cell)).toBe('.');
		}

		const guardian = practice.enemies.find((enemy) => enemy.profile.archetype === 'guardian');
		expect(guardian?.id).toBe('practice_senior');
		expect(guardian?.profile).toEqual({
			archetype: 'guardian',
			post: { ...guardian!.cell }
		});
	});

	it('freezes the roster, encounters and every nested authored value', () => {
		expect(Object.isFrozen(DISCIPLES)).toBe(true);
		expect(Object.isFrozen(DISCIPLES.hero)).toBe(true);
		expect(Object.isFrozen(DISCIPLES.hero.template)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.board)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.startingCells)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.startingCells[0])).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.enemies)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.enemies[0])).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.first_day_spar.enemies[0].profile)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.practice_spar.enemies[0].profile)).toBe(true);
		expect(Object.isFrozen(ENCOUNTERS.practice_spar.outcomePolicy)).toBe(true);

		expect(() => {
			// @ts-expect-error catalog identities are readonly
			DISCIPLES.hero.name = 'Someone Else';
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error catalog cells are readonly
			ENCOUNTERS.practice_spar.defaultHeroCell.x = 0;
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error enemy spawn cells are readonly
			ENCOUNTERS.practice_spar.enemies[0].cell.x = 0;
		}).toThrow(TypeError);
		expect(() => {
			const guardian = ENCOUNTERS.practice_spar.enemies[0];
			if (guardian.profile.archetype === 'guardian') {
				// @ts-expect-error guardian posts are readonly
				guardian.profile.post.x = 0;
			}
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error encounter slots are readonly
			ENCOUNTERS.practice_spar.startingCells.push({ x: 0, z: 0 });
		}).toThrow(TypeError);
		expect(() => {
			// @ts-expect-error the default roster is readonly
			DEFAULT_HERO_ROSTER.push(DEFAULT_HERO_ROSTER[0]);
		}).toThrow(TypeError);
	});
});

describe('recruitment errand encounters', () => {
	function groveChar(cell: Cell): string | undefined {
		return BAMBOO_SHRINE_GROVE_BOARD.terrain[cell.z]?.[cell.x];
	}

	function bareItems(): ItemProgress {
		return {
			version: 1,
			inventory: {},
			equipment: { weapon: null, robe: null, accessory: null },
			quickSlots: { 1: null, 2: null, 3: null },
			rewardSeed: 1,
			lastReward: null
		};
	}

	const BANDIT_PLACEMENTS: EncounterPlacements = {
		hero: { x: 4, z: 1 },
		lu: { x: 3, z: 1 },
		mei: { x: 5, z: 1 },
		shi: { x: 6, z: 1 },
		tao: { x: 4, z: 2 }
	};

	it('authors the Shi solo spar with the catalog template and aggressor drive', () => {
		const spar = ENCOUNTERS.shi_spar;
		expect(spar.board).toBe(SECT_TRAINING_YARD_BOARD);
		expect(spar.deploy).toBe(false);
		expect(spar.startingCells).toEqual([{ x: 1, z: 3 }]);
		expect(spar.defaultHeroCell).toEqual({ x: 1, z: 3 });
		expect(spar.fixedAllies).toBeUndefined();
		expect(spar.enemies).toEqual([
			{
				id: 'shi',
				name: 'Brother Shi',
				shortName: 'Shi',
				template: DISCIPLES.shi.template,
				cell: { x: 5, z: 3 },
				facing: 'W',
				profile: { archetype: 'aggressor' },
				tint: DISCIPLES.shi.tint
			}
		]);
	});

	it('fields Lu beside the hero in the Tao pair spar against Tao and his partner', () => {
		const spar = ENCOUNTERS.tao_pair_spar;
		expect(spar.board).toBe(SECT_TRAINING_YARD_BOARD);
		expect(spar.deploy).toBe(false);
		expect(spar.fixedAllies).toEqual({ lu: { x: 1, z: 4 } });
		expect(spar.enemies.map((enemy) => enemy.id)).toEqual(['tao', 'tao_partner']);
		expect(spar.enemies[0]).toMatchObject({
			template: DISCIPLES.tao.template,
			cell: { x: 6, z: 3 },
			facing: 'W',
			profile: { archetype: 'marksman' },
			tint: DISCIPLES.tao.tint
		});
		expect(spar.enemies[1]).toMatchObject({
			name: 'Sparring Partner',
			shortName: 'Partner',
			template: {
				maxHealth: 75,
				power: 8,
				agility: 12,
				externalArtId: 'stone_palm',
				internalArtId: 'sect_breathing'
			},
			cell: { x: 5, z: 4 },
			facing: 'W',
			profile: { archetype: 'aggressor' }
		});
	});

	it('authors the seven bandits: one guardian palm, four aggressor swords, two marksman darts', () => {
		const bandits = ENCOUNTERS.bandits_at_the_gate;
		expect(bandits.board).toBe(BAMBOO_SHRINE_GROVE_BOARD);
		expect(bandits.name).toBe('Bandits at the Gate');
		expect(bandits.objective).toBe('Drive the bandits from the shrine grove');
		expect(bandits.retryLabel).toBe('Retry');
		expect(bandits.replayLabel).toBe('Fight again');
		expect(bandits.deploy).toBe(true);
		expect(bandits.enemies).toHaveLength(7);

		const chief = bandits.enemies.find((enemy) => enemy.id === 'bandit_chief');
		expect(chief).toMatchObject({
			name: 'Bandit Chief',
			shortName: 'Chief',
			template: {
				maxHealth: 130,
				power: 10,
				agility: 11,
				externalArtId: 'stone_palm',
				internalArtId: 'iron_body'
			},
			cell: { x: 6, z: 6 },
			facing: 'N',
			profile: { archetype: 'guardian', post: { x: 6, z: 6 } }
		});

		const blades = bandits.enemies.filter((enemy) => enemy.profile.archetype === 'aggressor');
		expect(blades.map((enemy) => enemy.id)).toEqual([
			'bandit_blade_1',
			'bandit_blade_2',
			'bandit_blade_3',
			'bandit_blade_4'
		]);
		expect(blades.map((enemy) => enemy.cell)).toEqual([
			{ x: 3, z: 5 },
			{ x: 5, z: 5 },
			{ x: 4, z: 6 },
			{ x: 8, z: 6 }
		]);
		for (const blade of blades) {
			expect(blade).toMatchObject({
				name: 'Bandit Blade',
				facing: 'N',
				template: {
					maxHealth: 85,
					power: 9,
					agility: 12,
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				}
			});
		}

		const archers = bandits.enemies.filter((enemy) => enemy.profile.archetype === 'marksman');
		expect(archers.map((enemy) => enemy.id)).toEqual(['bandit_archer_1', 'bandit_archer_2']);
		expect(archers.map((enemy) => enemy.cell)).toEqual([
			{ x: 1, z: 6 },
			{ x: 9, z: 5 }
		]);
		for (const archer of archers) {
			expect(archer).toMatchObject({
				name: 'Bandit Archer',
				facing: 'N',
				template: {
					maxHealth: 70,
					power: 8,
					agility: 15,
					externalArtId: 'willow_darts',
					internalArtId: 'flowing_cloud_steps'
				}
			});
		}

		expect(new Set(bandits.enemies.map((enemy) => enemy.tint)).size).toBe(7);
		for (const tint of bandits.enemies.map((enemy) => enemy.tint)) {
			expect(Number.isInteger(tint)).toBe(true);
			expect(tint).toBeGreaterThan(0);
		}
	});

	it('keeps the squad on the shrine bank, the bandits on the far bank and one crossing', () => {
		const bandits = ENCOUNTERS.bandits_at_the_gate;
		expect(bandits.startingCells).toHaveLength(6);
		expect(bandits.defaultHeroCell).toEqual({ x: 4, z: 1 });
		for (const cell of bandits.startingCells) {
			expect(cell.z).toBeLessThanOrEqual(3);
			expect(groveChar(cell)).toBe('.');
		}
		for (const enemy of bandits.enemies) {
			expect(enemy.cell.z).toBeGreaterThanOrEqual(5);
			expect(enemy.cell.z).toBeLessThanOrEqual(7);
			expect(groveChar(enemy.cell)).toBe('.');
		}

		// The stream row leaves exactly one enterable crossing between the banks.
		const crossings = [...BAMBOO_SHRINE_GROVE_BOARD.terrain[4]].flatMap((char, x) =>
			char !== '~' ? [x] : []
		);
		expect(crossings).toEqual([6]);
		expect(BAMBOO_SHRINE_GROVE_BOARD.terrain[4][6]).toBe('=');
	});

	it('pays the bandit first-win rewards once and no other errand reward', () => {
		const rewards = ENCOUNTERS.bandits_at_the_gate.outcomePolicy.firstWinRewards;
		expect(rewards).toEqual([
			{ itemId: 'jade_coin', count: 50 },
			{ itemId: 'lesser_healing_pill', count: 2 },
			{ itemId: 'lesser_qi_pill', count: 2 },
			{ itemId: 'manual_still_lake', count: 1 }
		]);
		expect(Object.isFrozen(rewards)).toBe(true);
		for (const id of ['shi_spar', 'tao_pair_spar'] as const) {
			expect(ENCOUNTERS[id].outcomePolicy.firstWinRewards).toBeUndefined();
		}
	});

	it('creates a legal battle for each new encounter from the full roster', () => {
		const solo = createBattle(createEncounterSetup('shi_spar', {}, FULL_ROSTER, bareItems())).state;
		expect(solo.fighters.map((fighter) => fighter.id)).toEqual(['hero', 'shi']);
		expect(solo.map).toMatchObject({ width: 8, height: 8 });

		const pair = createBattle(
			createEncounterSetup('tao_pair_spar', {}, FULL_ROSTER, bareItems())
		).state;
		expect(pair.fighters.map((fighter) => fighter.id)).toEqual([
			'hero',
			'lu',
			'tao',
			'tao_partner'
		]);

		const bandits = createBattle(
			createEncounterSetup('bandits_at_the_gate', BANDIT_PLACEMENTS, FULL_ROSTER, bareItems())
		).state;
		expect(bandits.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(5);
		expect(bandits.fighters.filter((fighter) => fighter.side === 'enemy')).toHaveLength(7);
		expect(bandits.map).toMatchObject({ width: 10, height: 8 });
		expect(getTurnOrder(bandits).activeId).toBe('hero');
	});

	it('fields the pair spar squad from fixedAllies and ignores the passed placements', () => {
		const setup = createEncounterSetup(
			'tao_pair_spar',
			{ hero: { x: 2, z: 2 }, mei: { x: 3, z: 3 }, shi: { x: 4, z: 4 } },
			fullRoster(),
			createStarterItemProgress()
		);
		expect(setup.fighters.filter((fighter) => fighter.side === 'squad')).toEqual([
			{
				id: 'hero',
				side: 'squad',
				template: {
					...SECT_HERO_TEMPLATE,
					maxHealth: SECT_HERO_TEMPLATE.maxHealth + 10,
					power: SECT_HERO_TEMPLATE.power + 2
				},
				cell: { x: 1, z: 3 },
				facing: 'E'
			},
			{
				id: 'lu',
				side: 'squad',
				template: DISCIPLES.lu.template,
				cell: { x: 1, z: 4 },
				facing: 'E'
			}
		]);
		expect(setup.fighters.filter((fighter) => fighter.side === 'enemy').map((f) => f.id)).toEqual([
			'tao',
			'tao_partner'
		]);
	});
});

describe('joinDisciple', () => {
	it('joins a disciple with their catalog arts in catalog order', () => {
		const joined = joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'mei');
		expect(joined.map((entry) => entry.discipleId)).toEqual(['hero', 'mei']);
		expect(joined[1]).toEqual({
			discipleId: 'mei',
			externalArtId: 'willow_darts',
			internalArtId: 'flowing_cloud_steps'
		});
	});

	it('keeps existing slots untouched and inserts before the first later catalog entry', () => {
		const roster = cloneRoster(FULL_ROSTER).filter(
			(entry) =>
				entry.discipleId === 'hero' || entry.discipleId === 'lu' || entry.discipleId === 'tao'
		);
		const joined = joinDisciple(roster, 'shi');

		expect(joined.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'shi', 'tao']);
		expect(joined.slice(0, 2)).toEqual(roster.slice(0, 2));
		expect(joined[2]).toEqual({
			discipleId: 'shi',
			externalArtId: 'monk_staff',
			internalArtId: 'iron_body'
		});
		// Pure: the input roster keeps its own order and length.
		expect(roster.map((entry) => entry.discipleId)).toEqual(['hero', 'lu', 'tao']);
	});

	it('appends a disciple later than every joined slot at the end', () => {
		const joined = joinDisciple(cloneRoster(DEFAULT_HERO_ROSTER), 'tao');
		expect(joined.map((entry) => entry.discipleId)).toEqual(['hero', 'tao']);
	});

	it('is idempotent and never mutates or aliases the input roster', () => {
		const roster = cloneRoster(DEFAULT_HERO_ROSTER);
		const once = joinDisciple(roster, 'lu');
		const twice = joinDisciple(once, 'lu');

		expect(twice).toEqual(once);
		expect(twice.map((entry) => entry.discipleId)).toEqual(['hero', 'lu']);
		expect(twice).not.toBe(once);
		expect(twice[0]).not.toBe(once[0]);
		expect(roster.map((entry) => entry.discipleId)).toEqual(['hero']);
	});
});

describe('encounter setup builder', () => {
	it('builds the exact original solo setup in the original fighter order', () => {
		const setup = soloSetup();

		expect(setup).toEqual({
			terrain: SECT_TRAINING_YARD_TERRAIN,
			fighters: [
				{
					id: 'hero',
					side: 'squad',
					template: {
						...SECT_HERO_TEMPLATE,
						maxHealth: SECT_HERO_TEMPLATE.maxHealth + 10,
						power: SECT_HERO_TEMPLATE.power + 2
					},
					cell: { x: 1, z: 3 },
					facing: 'E'
				},
				{
					id: 'lu',
					side: 'enemy',
					template: SENIOR_BROTHER_LU_TEMPLATE,
					cell: { x: 5, z: 3 },
					facing: 'W'
				}
			],
			heroId: 'hero',
			squadBag: { lesser_healing_pill: 3, lesser_qi_pill: 2 }
		});
		expect(setup.fighters.map((fighter) => fighter.id)).toEqual(['hero', 'lu']);
	});

	it('ignores placements and extra roster members for the non-deployable solo spar', () => {
		const setup = createEncounterSetup(
			'first_day_spar',
			{ hero: { x: 4, z: 4 }, lu: { x: 1, z: 2 }, mei: { x: 2, z: 2 } },
			fullRoster(),
			createStarterItemProgress()
		);

		expect(setup.fighters.map((fighter) => fighter.id)).toEqual(['hero', 'lu']);
		expect(setup.fighters[0].cell).toEqual({ x: 1, z: 3 });
	});

	it('starts the solo battle with the original resources and turn order', () => {
		const battle = createBattle(soloSetup()).state;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero');
		const lu = battle.fighters.find((fighter) => fighter.id === 'lu');

		expect(hero).toMatchObject({
			side: 'squad',
			maxHealth: 110,
			health: 110,
			maxQi: 100,
			qi: 100,
			cell: { x: 1, z: 3 },
			facing: 'E'
		});
		expect(lu).toMatchObject({
			side: 'enemy',
			maxHealth: 100,
			health: 100,
			maxQi: 100,
			qi: 100,
			cell: { x: 5, z: 3 },
			facing: 'W'
		});
		expect(getTurnOrder(battle)).toMatchObject({ round: 1, activeId: 'hero' });
		expect(battle.map).toMatchObject({ width: 8, height: 8 });
		expect(battle.squadBag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
	});

	it('creates a battle for every authored encounter at every legal squad size', () => {
		const solo = createBattle(soloSetup()).state;
		expect(solo.fighters).toHaveLength(2);

		const startingCells = ENCOUNTERS.practice_spar.startingCells.map(cellKey);
		expect(startingCells).toEqual(['1,2', '1,3', '1,4', '2,2', '2,3', '2,4']);
		const roster = fullRoster();

		for (let size = 1; size <= 5; size += 1) {
			// One size commits the hero away from its default; the rest keep the default slot.
			const heroCell = size === 4 ? { x: 2, z: 4 } : DEFAULT_HERO_CELL;
			const setup = practiceSetup(size, createStarterItemProgress(), heroCell);
			const battle = createBattle(setup).state;
			const allies = setup.fighters.filter((fighter) => fighter.side === 'squad');
			const enemyIds = setup.fighters
				.filter((fighter) => fighter.side === 'enemy')
				.map((fighter) => fighter.id);
			const expectedIds = roster.slice(0, size).map((entry) => entry.discipleId);
			const placedCells = allies.map((fighter) => cellKey(fighter.cell));

			expect(allies.map((fighter) => fighter.id)).toEqual(expectedIds);
			for (const reserve of roster.slice(size)) {
				expect(allies.some((fighter) => fighter.id === reserve.discipleId)).toBe(false);
			}
			expect(enemyIds).toEqual(ENCOUNTERS.practice_spar.enemies.map((enemy) => enemy.id));
			expect(allies[0]).toMatchObject({ id: 'hero', cell: heroCell, facing: 'E' });
			expect(new Set(placedCells).size).toBe(size);
			for (const cell of placedCells) {
				expect(startingCells).toContain(cell);
			}
			expect(allies.every((fighter) => fighter.facing === 'E')).toBe(true);
			expect(
				setup.fighters
					.filter((fighter) => fighter.side === 'enemy')
					.every((fighter) => fighter.facing === 'W')
			).toBe(true);
			expect(battle.fighters).toHaveLength(size + 5);
			expect(getTurnOrder(battle).order).toHaveLength(size + 5);
		}
	});

	it('applies hero equipment bonuses only to the hero and derives qi from the arts', () => {
		const items = createStarterItemProgress();
		items.inventory.jade_breathing_charm = 1;
		items.equipment.accessory = 'jade_breathing_charm';

		const setup = practiceSetup(5, items);
		const hero = setup.fighters.find((fighter) => fighter.id === 'hero')!;
		expect(hero.template).toMatchObject({ maxHealth: 110, power: 12, agility: 20 });

		for (const entry of fullRoster().slice(1, 5)) {
			const fighter = setup.fighters.find((setupFighter) => setupFighter.id === entry.discipleId);
			expect(fighter?.template).toEqual(DISCIPLES[entry.discipleId].template);
		}

		const battle = createBattle(setup).state;
		const battleHero = battle.fighters.find((fighter) => fighter.id === 'hero');
		const mei = battle.fighters.find((fighter) => fighter.id === 'mei');
		const lu = battle.fighters.find((fighter) => fighter.id === 'lu');

		expect(battleHero).toMatchObject({ maxHealth: 110, health: 110, maxQi: 100, qi: 100 });
		expect(mei).toMatchObject({ maxHealth: 80, health: 80, maxQi: 90, qi: 90 });
		expect(lu).toMatchObject({ maxHealth: 100, health: 100, maxQi: 70, qi: 70 });
	});

	it('keeps base hero stats without equipment and never leaks bonuses to companions', () => {
		const setup = practiceSetup(5, bareItemProgress());
		const hero = setup.fighters.find((fighter) => fighter.id === 'hero');
		const mei = setup.fighters.find((fighter) => fighter.id === 'mei');

		expect(hero?.template).toMatchObject({ maxHealth: 100, power: 10 });
		expect(mei?.template).toMatchObject({ maxHealth: 80, power: 9 });
		expect(setup.squadBag).toEqual({ lesser_healing_pill: 0, lesser_qi_pill: 0 });
	});

	it('fields the arts the roster entry owns rather than re-reading catalog defaults', () => {
		const roster: RosterEntry[] = [
			{
				discipleId: 'hero',
				externalArtId: 'willow_darts',
				internalArtId: 'flowing_cloud_steps'
			}
		];

		const setup = createEncounterSetup('first_day_spar', {}, roster, createStarterItemProgress());
		expect(setup.fighters[0].template).toMatchObject({
			externalArtId: 'willow_darts',
			internalArtId: 'flowing_cloud_steps'
		});
		expect(createBattle(setup).state.fighters[0]).toMatchObject({ maxQi: 90, qi: 90 });
	});

	it('copies starting pills instead of aliasing the inventory', () => {
		const items = createStarterItemProgress();
		const setup = practiceSetup(5, items);

		items.inventory.lesser_healing_pill = 0;
		expect(setup.squadBag?.lesser_healing_pill).toBe(3);
	});

	it('turns non-safe in-memory pill counts into an empty bag instead of throwing at entry', () => {
		const items = createStarterItemProgress();
		items.inventory.lesser_healing_pill = 9007199254740992;
		items.inventory.lesser_qi_pill = 2.5;

		const setup = practiceSetup(5, items);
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

		const creation = createBattle(soloSetup(saved));
		expect(creation.state.squadBag).toEqual({ lesser_qi_pill: 1 });
		expect(creation.state.fighters.find((fighter) => fighter.id === 'hero')?.health).toBe(110);
	});

	it('does not carry resources or spawn cells between setups', () => {
		const items = createStarterItemProgress();
		const first = createBattle(practiceSetup(5, items)).state;
		first.fighters[0].health = 1;
		first.fighters[0].qi = 0;
		first.fighters[0].cell = { x: 7, z: 7 };

		const second = createBattle(practiceSetup(5, items)).state;
		expect(second.fighters[0]).toMatchObject({
			health: second.fighters[0].maxHealth,
			qi: second.fighters[0].maxQi,
			cell: { x: 1, z: 3 }
		});

		const setup = practiceSetup(5, items);
		setup.fighters[0].cell.x = 7;
		setup.fighters.find((fighter) => fighter.id === 'practice_senior')!.cell.x = 0;
		expect(ENCOUNTERS.practice_spar.defaultHeroCell).toEqual({ x: 1, z: 3 });
		expect(ENCOUNTERS.practice_spar.enemies[0].cell).toEqual({ x: 6, z: 3 });
	});
});

describe('ally template and projected sheets', () => {
	const INTERNAL_ART_IDS: readonly InternalArtId[] = [
		'sect_breathing',
		'iron_body',
		'flowing_cloud_steps'
	];

	function charmedItems(): ItemProgress {
		const items = createStarterItemProgress();
		items.inventory.jade_breathing_charm = 1;
		items.equipment.accessory = 'jade_breathing_charm';
		return items;
	}

	const VARIANTS: ReadonlyArray<{ name: string; items: () => ItemProgress }> = [
		{ name: 'starter equipment', items: createStarterItemProgress },
		{ name: 'bare', items: bareItemProgress },
		{ name: 'jade charm', items: charmedItems }
	];

	it('derives hero templates with equipment and companions without', () => {
		const starter = createStarterItemProgress();
		const hero = allyTemplate(DEFAULT_HERO_ROSTER[0], starter);
		expect(hero).toMatchObject({ maxHealth: 110, power: 12 });
		expect(hero).not.toBe(DISCIPLES.hero.template);

		const bareHero = allyTemplate(DEFAULT_HERO_ROSTER[0], bareItemProgress());
		expect(bareHero).toMatchObject({ maxHealth: 100, power: 10 });

		for (const entry of fullRoster().slice(1)) {
			expect(allyTemplate(entry, starter)).toEqual({
				...DISCIPLES[entry.discipleId].template,
				externalArtId: entry.externalArtId,
				internalArtId: entry.internalArtId
			});
		}
	});

	it('projects every joined disciple and internal art to the next battle sheet', () => {
		for (const variant of VARIANTS) {
			const items = variant.items();
			for (const discipleId of DISCIPLE_IDS) {
				for (const internalArtId of INTERNAL_ART_IDS) {
					const roster = fullRoster();
					const index = roster.findIndex((entry) => entry.discipleId === discipleId);
					const entry: RosterEntry = { ...roster[index], internalArtId };
					roster[index] = entry;

					const setup = createEncounterSetup('practice_spar', placementsFor(6), roster, items);
					const battle = createBattle(setup).state;
					const fighter = battle.fighters.find((candidate) => candidate.id === discipleId)!;
					const label = `${variant.name} ${discipleId} ${internalArtId}`;

					expect(
						setup.fighters.find((placed) => placed.id === discipleId)?.template,
						label
					).toEqual(allyTemplate(entry, items));
					expect(projectAllySheet(entry, items), label).toEqual({
						maxHealth: fighter.maxHealth,
						maxQi: fighter.maxQi,
						power: fighter.power,
						agility: fighter.agility,
						movement: movementBudget(fighter),
						passives: fighter.passives
					});
				}
			}
		}
	});
});

describe('headless enemy-count coverage', () => {
	it.each([4, 5, 6, 7])('creates a legal battle with %i enemies', (enemyCount) => {
		const base = practiceSetup(1);
		const enemyCells: readonly Cell[] = [
			{ x: 5, z: 2 },
			{ x: 5, z: 3 },
			{ x: 5, z: 4 },
			{ x: 6, z: 2 },
			{ x: 6, z: 3 },
			{ x: 6, z: 4 },
			{ x: 4, z: 3 }
		];
		const template = ENCOUNTERS.practice_spar.enemies[0].template;
		const setup: BattleSetup = {
			...base,
			fighters: [
				...base.fighters.filter((fighter) => fighter.side === 'squad'),
				...enemyCells.slice(0, enemyCount).map((cell, index) => ({
					id: `fixture_enemy_${index + 1}`,
					side: 'enemy' as const,
					template,
					cell: { ...cell },
					facing: 'W' as const
				}))
			]
		};

		const battle = createBattle(setup).state;
		expect(battle.fighters.filter((fighter) => fighter.side === 'enemy')).toHaveLength(enemyCount);
		expect(getTurnOrder(battle).order).toHaveLength(enemyCount + 1);
	});
});
