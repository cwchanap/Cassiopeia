import { derivePlayerItemStats } from '../items';
import type { ItemProgress, ItemReward } from '../types';
import {
	deepFreeze,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	LU_PROFILE,
	BAMBOO_SHRINE_GROVE_BOARD,
	SECT_HERO_TEMPLATE,
	SECT_TRAINING_YARD_BOARD,
	SENIOR_BROTHER_LU_TEMPLATE
} from './content';
import { resolveFighter } from './fighter';
import type { ArtMastery } from './mastery';
import { parseOpenPoints, type OpenPoints } from './meridians';
import { gradedTemplate, type PracticeGradeId } from './practiceGrades';
import { movementBudget } from './rules';
import type {
	BattleBoard,
	BattlePillId,
	BattleSetup,
	Cell,
	ExternalArtId,
	Facing,
	FighterPassives,
	FighterSetup,
	FighterTemplate,
	InternalArtId,
	WeaponId
} from './types';

/** Closed identities for the six playable disciples; the catalog is keyed by the same union. */
export type DiscipleId = 'hero' | 'lu' | 'mei' | 'shi' | 'lan' | 'tao';

/** Closed encounter identities; each descriptor authors one battle on its authored board. */
export type EncounterId =
	| 'first_day_spar'
	| 'practice_spar'
	| 'shi_spar'
	| 'tao_pair_spar'
	| 'bandits_at_the_gate';

/** Immutable disciple identity; the saved roster stores only the IDs, equipped arts and open points. */
export type Disciple = {
	readonly id: DiscipleId;
	readonly name: string;
	readonly shortName: string;
	/** Procedural actor / model tint used when the disciple has no authored model. */
	readonly tint: number;
	/** Lifelong discipline: the only external arts this disciple can use are of this weapon. */
	readonly weaponId: WeaponId;
	readonly template: FighterTemplate;
	/** A second art the sect knows from the day this disciple joins; never equipped for them. */
	readonly secondArtId?: ExternalArtId;
};

/** One persistent roster slot: identity, the arts currently fielded and the opened acupoints. */
export type RosterEntry = {
	readonly discipleId: DiscipleId;
	readonly externalArtId: ExternalArtId;
	readonly internalArtId: InternalArtId;
	/** Absent while no point is open. */
	readonly openPoints?: OpenPoints;
};

/** Authored AI profile with a read-only post; assignable to the engine's BattleAiProfile. */
export type EncounterAiProfile =
	| { readonly archetype: 'aggressor' | 'marksman' }
	| { readonly archetype: 'guardian'; readonly post: Readonly<Cell> };

/** Authors one fixed opponent: identity, spawn, AI profile and model tint. */
export type EncounterEnemy = {
	readonly id: string;
	readonly name: string;
	readonly shortName: string;
	readonly template: FighterTemplate;
	readonly cell: Readonly<Cell>;
	readonly facing: Facing;
	readonly profile: EncounterAiProfile;
	readonly tint: number;
};

/** How a winning finalization treats the encounter. Pills always reconcile on victory. */
export type EncounterOutcomePolicy = {
	/** The first win pays the matching quest step's reward and advances that step. */
	readonly grantsQuestReward: boolean;
	/** Extra rewards paid once when this encounter is first won; session-only otherwise. */
	readonly firstWinRewards?: readonly ItemReward[];
};

/** One authored encounter: its board, deployable slots, fixed enemies and result copy. */
export type Encounter = {
	readonly id: EncounterId;
	readonly name: string;
	readonly objective: string;
	readonly retryLabel: string;
	readonly replayLabel: string;
	/** Single-glyph battle chrome label; 切磋 marks a spar and 敌 a hostile battle. */
	readonly hanzi: string;
	readonly deploy: boolean;
	readonly board: BattleBoard;
	readonly startingCells: readonly Readonly<Cell>[];
	readonly defaultHeroCell: Readonly<Cell>;
	/** Roster members a non-deploy encounter fields beside the hero; a deploy encounter ignores it. */
	readonly fixedAllies?: EncounterPlacements;
	readonly enemies: readonly EncounterEnemy[];
	readonly outcomePolicy: EncounterOutcomePolicy;
};

export const DISCIPLES: Readonly<Record<DiscipleId, Disciple>> = deepFreeze({
	hero: {
		id: 'hero',
		name: 'Initiate',
		shortName: 'You',
		tint: 0xf4eee4,
		weaponId: 'sword',
		template: SECT_HERO_TEMPLATE,
		secondArtId: 'pine_wind_sword'
	},
	lu: {
		id: 'lu',
		name: 'Senior Brother Lu',
		shortName: 'Lu',
		tint: 0x33413b,
		weaponId: 'sabre',
		template: {
			maxHealth: 100,
			power: 9,
			agility: 10,
			externalArtId: 'flowing_water_sabre',
			internalArtId: 'iron_body'
		},
		secondArtId: 'breaking_sabre'
	},
	mei: {
		id: 'mei',
		name: 'Junior Sister Mei',
		shortName: 'Mei',
		tint: 0x7a5560,
		weaponId: 'hidden_weapons',
		template: {
			maxHealth: 80,
			power: 9,
			agility: 18,
			externalArtId: 'willow_darts',
			internalArtId: 'flowing_cloud_steps'
		},
		secondArtId: 'flying_locust_stones'
	},
	shi: {
		id: 'shi',
		name: 'Brother Shi',
		shortName: 'Shi',
		tint: 0x6e5f49,
		weaponId: 'staff',
		template: {
			maxHealth: 115,
			power: 10,
			agility: 9,
			externalArtId: 'monk_staff',
			internalArtId: 'iron_body'
		},
		secondArtId: 'drifting_wind_staff'
	},
	lan: {
		id: 'lan',
		name: 'Sister Lan',
		shortName: 'Lan',
		tint: 0x54617a,
		weaponId: 'palm',
		template: {
			maxHealth: 90,
			power: 10,
			agility: 16,
			externalArtId: 'cotton_palm',
			internalArtId: 'flowing_cloud_steps'
		}
	},
	tao: {
		id: 'tao',
		name: 'Brother Tao',
		shortName: 'Tao',
		tint: 0x6a796c,
		weaponId: 'spear',
		template: {
			maxHealth: 85,
			power: 9,
			agility: 14,
			externalArtId: 'vanguard_spear',
			internalArtId: 'sect_breathing'
		},
		secondArtId: 'wandering_dragon_spear'
	}
});

/** The one rule for who can use an external art; equipping and saved rosters both ask it. */
export function canUseArt(discipleId: DiscipleId, artId: ExternalArtId): boolean {
	return DISCIPLES[discipleId].weaponId === EXTERNAL_ARTS[artId].weaponId;
}

/** A fresh save starts with only the hero; quest completion adds the other catalog entries. */
export const DEFAULT_HERO_ROSTER: readonly RosterEntry[] = deepFreeze([
	{
		discipleId: 'hero',
		externalArtId: DISCIPLES.hero.template.externalArtId,
		internalArtId: DISCIPLES.hero.template.internalArtId
	}
]);

/** Every catalog disciple with their starting arts; `FULL_ROSTER` itself is a test seed —
 * production joins happen one disciple at a time through `joinDisciple`. */
export const FULL_ROSTER: readonly RosterEntry[] = deepFreeze(
	Object.values(DISCIPLES).map((disciple) => ({
		discipleId: disciple.id,
		externalArtId: disciple.template.externalArtId,
		internalArtId: disciple.template.internalArtId
	}))
);

/**
 * Pure recruitment: joins one catalog disciple with their starting arts, keeping the roster in
 * catalog order and never touching the input. An already-joined disciple returns an unchanged
 * copy. This is the single join rule: there is no automatic grant anywhere else.
 */
export function joinDisciple(
	roster: readonly RosterEntry[],
	discipleId: DiscipleId
): RosterEntry[] {
	if (roster.some((entry) => entry.discipleId === discipleId)) {
		return copyRoster(roster);
	}
	const template = DISCIPLES[discipleId].template;
	const entry: RosterEntry = {
		discipleId,
		externalArtId: template.externalArtId,
		internalArtId: template.internalArtId
	};
	const catalogOrder = Object.keys(DISCIPLES) as DiscipleId[];
	const joined = copyRoster(roster);
	const firstLater = joined.findIndex(
		(existing) => catalogOrder.indexOf(existing.discipleId) > catalogOrder.indexOf(discipleId)
	);
	if (firstLater === -1) {
		joined.push(entry);
	} else {
		joined.splice(firstLater, 0, entry);
	}
	return joined;
}

/**
 * Copies a roster through the same parser as the save boundary: catalog order, fresh entries
 * with known fields only. Invalid in-memory data falls back to the fresh hero roster like item
 * progress does. Parsing runs on the live objects, so no serialization hook can alter an entry.
 */
export function cloneRoster(roster: readonly RosterEntry[]): RosterEntry[] {
	return parseRoster(roster) ?? copyRoster(DEFAULT_HERO_ROSTER);
}

function copyRoster(roster: readonly RosterEntry[]): RosterEntry[] {
	return roster.map((entry) => ({ ...entry }));
}

/**
 * Save-boundary parser: known unique disciple IDs in catalog order, known arts in their own
 * category, external arts of the disciple's own weapon, possible open points, and the hero always
 * present. Any violation rejects the whole roster.
 */
export function parseRoster(raw: unknown): RosterEntry[] | null {
	if (!Array.isArray(raw) || raw.length === 0) {
		return null;
	}

	const parsed = new Map<DiscipleId, RosterEntry>();
	for (const slot of raw) {
		if (!isRecord(slot)) {
			return null;
		}
		const { discipleId, externalArtId, internalArtId } = slot;
		const openPoints = slot.openPoints === undefined ? {} : parseOpenPoints(slot.openPoints);
		if (
			!isDiscipleId(discipleId) ||
			!isExternalArtId(externalArtId) ||
			!isInternalArtId(internalArtId) ||
			!canUseArt(discipleId, externalArtId) ||
			!openPoints ||
			parsed.has(discipleId)
		) {
			return null;
		}
		parsed.set(discipleId, {
			discipleId,
			externalArtId,
			internalArtId,
			...(Object.keys(openPoints).length > 0 && { openPoints })
		});
	}

	if (!parsed.has('hero')) {
		return null;
	}
	const ordered: RosterEntry[] = [];
	for (const disciple of Object.values(DISCIPLES)) {
		const entry = parsed.get(disciple.id);
		if (entry) {
			ordered.push(entry);
		}
	}
	return ordered;
}

function isDiscipleId(value: unknown): value is DiscipleId {
	return typeof value === 'string' && hasOwn(DISCIPLES, value);
}

function isExternalArtId(value: unknown): value is ExternalArtId {
	return typeof value === 'string' && hasOwn(EXTERNAL_ARTS, value);
}

function isInternalArtId(value: unknown): value is InternalArtId {
	return typeof value === 'string' && hasOwn(INTERNAL_ARTS, value);
}

function hasOwn(catalog: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(catalog, key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const PRACTICE_STARTING_CELLS: readonly Readonly<Cell>[] = [
	{ x: 1, z: 2 },
	{ x: 1, z: 3 },
	{ x: 1, z: 4 },
	{ x: 2, z: 2 },
	{ x: 2, z: 3 },
	{ x: 2, z: 4 }
];

export const ENCOUNTERS: Readonly<Record<EncounterId, Encounter>> = deepFreeze({
	first_day_spar: {
		id: 'first_day_spar',
		name: 'First-Day Spar',
		objective: 'Win the spar',
		retryLabel: 'Retry',
		replayLabel: 'Spar again',
		deploy: false,
		board: SECT_TRAINING_YARD_BOARD,
		startingCells: [{ x: 1, z: 3 }],
		defaultHeroCell: { x: 1, z: 3 },
		hanzi: '切磋',
		enemies: [
			{
				id: 'lu',
				name: 'Senior Brother Lu',
				shortName: 'Lu',
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: { x: 5, z: 3 },
				facing: 'W',
				profile: LU_PROFILE,
				tint: 0x33413b
			}
		],
		outcomePolicy: { grantsQuestReward: true }
	},
	practice_spar: {
		id: 'practice_spar',
		name: 'Squad Practice',
		objective: 'Win the squad practice',
		retryLabel: 'Retry',
		replayLabel: 'Practice again',
		deploy: true,
		board: SECT_TRAINING_YARD_BOARD,
		startingCells: PRACTICE_STARTING_CELLS,
		defaultHeroCell: { x: 1, z: 3 },
		hanzi: '切磋',
		enemies: [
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
				facing: 'W',
				profile: { archetype: 'guardian', post: { x: 6, z: 3 } },
				tint: 0x8c3f36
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
				facing: 'W',
				profile: { archetype: 'aggressor' },
				tint: 0x9a5a36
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
				facing: 'W',
				profile: { archetype: 'aggressor' },
				tint: 0x8a4f3f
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
				facing: 'W',
				profile: { archetype: 'aggressor' },
				tint: 0x7d4436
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
				facing: 'W',
				profile: { archetype: 'marksman' },
				tint: 0x4f6470
			}
		],
		outcomePolicy: {
			grantsQuestReward: false,
			firstWinRewards: [{ itemId: 'manual_stone_palm', count: 1 }]
		}
	},
	shi_spar: {
		id: 'shi_spar',
		name: 'Shi Spar',
		objective: 'Win the spar',
		retryLabel: 'Retry',
		replayLabel: 'Spar again',
		deploy: false,
		board: SECT_TRAINING_YARD_BOARD,
		startingCells: [{ x: 1, z: 3 }],
		defaultHeroCell: { x: 1, z: 3 },
		hanzi: '切磋',
		enemies: [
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
		],
		outcomePolicy: { grantsQuestReward: false }
	},
	tao_pair_spar: {
		id: 'tao_pair_spar',
		name: 'Tao Pair Spar',
		objective: 'Win the pair spar',
		retryLabel: 'Retry',
		replayLabel: 'Spar again',
		deploy: false,
		board: SECT_TRAINING_YARD_BOARD,
		startingCells: [
			{ x: 1, z: 3 },
			{ x: 1, z: 4 }
		],
		defaultHeroCell: { x: 1, z: 3 },
		fixedAllies: { lu: { x: 1, z: 4 } },
		hanzi: '切磋',
		enemies: [
			{
				id: 'tao',
				name: 'Brother Tao',
				shortName: 'Tao',
				template: DISCIPLES.tao.template,
				cell: { x: 6, z: 3 },
				facing: 'W',
				profile: { archetype: 'marksman' },
				tint: DISCIPLES.tao.tint
			},
			{
				id: 'tao_partner',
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
				profile: { archetype: 'aggressor' },
				tint: 0x9c6b4a
			}
		],
		outcomePolicy: { grantsQuestReward: false }
	},
	bandits_at_the_gate: {
		id: 'bandits_at_the_gate',
		name: 'Bandits at the Gate',
		objective: 'Drive the bandits from the shrine grove',
		retryLabel: 'Retry',
		replayLabel: 'Fight again',
		deploy: true,
		board: BAMBOO_SHRINE_GROVE_BOARD,
		startingCells: [
			{ x: 3, z: 1 },
			{ x: 4, z: 1 },
			{ x: 5, z: 1 },
			{ x: 6, z: 1 },
			{ x: 4, z: 2 },
			{ x: 5, z: 2 }
		],
		defaultHeroCell: { x: 4, z: 1 },
		hanzi: '敌',
		enemies: [
			{
				id: 'bandit_chief',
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
				profile: { archetype: 'guardian', post: { x: 6, z: 6 } },
				tint: 0x5a2f2a
			},
			{
				id: 'bandit_blade_1',
				name: 'Bandit Blade',
				shortName: 'Blade 1',
				template: {
					maxHealth: 85,
					power: 9,
					agility: 12,
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 3, z: 5 },
				facing: 'N',
				profile: { archetype: 'aggressor' },
				tint: 0x8c4a3a
			},
			{
				id: 'bandit_blade_2',
				name: 'Bandit Blade',
				shortName: 'Blade 2',
				template: {
					maxHealth: 85,
					power: 9,
					agility: 12,
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 5, z: 5 },
				facing: 'N',
				profile: { archetype: 'aggressor' },
				tint: 0x7a4034
			},
			{
				id: 'bandit_blade_3',
				name: 'Bandit Blade',
				shortName: 'Blade 3',
				template: {
					maxHealth: 85,
					power: 9,
					agility: 12,
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 4, z: 6 },
				facing: 'N',
				profile: { archetype: 'aggressor' },
				tint: 0x96543c
			},
			{
				id: 'bandit_blade_4',
				name: 'Bandit Blade',
				shortName: 'Blade 4',
				template: {
					maxHealth: 85,
					power: 9,
					agility: 12,
					externalArtId: 'sect_sword_form',
					internalArtId: 'sect_breathing'
				},
				cell: { x: 8, z: 6 },
				facing: 'N',
				profile: { archetype: 'aggressor' },
				tint: 0x6b3a30
			},
			{
				id: 'bandit_archer_1',
				name: 'Bandit Archer',
				shortName: 'Archer 1',
				template: {
					maxHealth: 70,
					power: 8,
					agility: 15,
					externalArtId: 'willow_darts',
					internalArtId: 'flowing_cloud_steps'
				},
				cell: { x: 1, z: 6 },
				facing: 'N',
				profile: { archetype: 'marksman' },
				tint: 0x4e5d3a
			},
			{
				id: 'bandit_archer_2',
				name: 'Bandit Archer',
				shortName: 'Archer 2',
				template: {
					maxHealth: 70,
					power: 8,
					agility: 15,
					externalArtId: 'willow_darts',
					internalArtId: 'flowing_cloud_steps'
				},
				cell: { x: 9, z: 5 },
				facing: 'N',
				profile: { archetype: 'marksman' },
				tint: 0x5f6e4c
			}
		],
		outcomePolicy: {
			grantsQuestReward: false,
			firstWinRewards: [
				{ itemId: 'jade_coin', count: 50 },
				{ itemId: 'lesser_healing_pill', count: 2 },
				{ itemId: 'lesser_qi_pill', count: 2 },
				{ itemId: 'manual_still_lake', count: 1 }
			]
		}
	}
});

/** Deployed ally cells keyed by disciple; the hero falls back to the encounter default. */
export type EncounterPlacements = Partial<Record<DiscipleId, Cell>>;

/**
 * One roster slot's battle template: catalog stats plus the entry's arts and points. Equipment is
 * hero-only; companions always field their catalog stats.
 */
export function allyTemplate(
	entry: RosterEntry,
	items: ItemProgress,
	mastery?: ArtMastery
): FighterTemplate {
	const disciple = DISCIPLES[entry.discipleId];
	const equipment =
		entry.discipleId === 'hero'
			? derivePlayerItemStats(items)
			: { maxHealthBonus: 0, powerBonus: 0 };
	return {
		...disciple.template,
		externalArtId: entry.externalArtId,
		internalArtId: entry.internalArtId,
		openPoints: entry.openPoints,
		mastery,
		maxHealth: disciple.template.maxHealth + equipment.maxHealthBonus,
		power: disciple.template.power + equipment.powerBonus
	};
}

/** The exact numbers a preview sheet shows, before any battle exists. */
export type AllySheet = {
	readonly maxHealth: number;
	readonly maxQi: number;
	readonly power: number;
	readonly agility: number;
	readonly movement: number;
	readonly passives: Readonly<FighterPassives>;
};

/** Projects one roster slot's next-battle sheet from the same template the setup fields. */
export function projectAllySheet(
	entry: RosterEntry,
	items: ItemProgress,
	mastery?: ArtMastery
): AllySheet {
	const fighter = resolveFighter(allyTemplate(entry, items, mastery));
	return {
		maxHealth: fighter.maxHealth,
		maxQi: fighter.maxQi,
		power: fighter.power,
		agility: fighter.agility,
		movement: movementBudget(fighter),
		passives: fighter.passives
	};
}

/**
 * Fresh battle setup for one authored encounter. Only deployable encounters read placements;
 * the hero always starts (at the authored default cell when none is given) and companions join
 * in roster order. Hero equipment adds its bonuses, companions use their catalog templates, the
 * sect's mastery serves the squad only and the practice grade the opponents only.
 */
export function createEncounterSetup(
	encounterId: EncounterId,
	placements: EncounterPlacements,
	roster: readonly RosterEntry[],
	items: ItemProgress,
	mastery?: ArtMastery,
	grade: PracticeGradeId = 1
): BattleSetup {
	const encounter = ENCOUNTERS[encounterId];
	const deployed = encounter.deploy ? placements : (encounter.fixedAllies ?? {});
	const squadBag: Partial<Record<BattlePillId, number>> = {
		lesser_healing_pill: safePillCount(items.inventory.lesser_healing_pill),
		lesser_qi_pill: safePillCount(items.inventory.lesser_qi_pill)
	};
	const fighters: FighterSetup[] = [];

	for (const entry of roster) {
		const cell =
			entry.discipleId === 'hero'
				? (deployed.hero ?? encounter.defaultHeroCell)
				: deployed[entry.discipleId];
		if (!cell) {
			continue;
		}

		fighters.push({
			id: entry.discipleId,
			side: 'squad',
			template: allyTemplate(entry, items, mastery),
			cell: { x: cell.x, z: cell.z },
			facing: 'E'
		});
	}

	for (const enemy of encounter.enemies) {
		fighters.push({
			id: enemy.id,
			side: 'enemy',
			template: gradedTemplate(enemy.template, grade),
			cell: { x: enemy.cell.x, z: enemy.cell.z },
			facing: enemy.facing
		});
	}

	return {
		terrain: encounter.board.terrain,
		fighters,
		heroId: 'hero',
		squadBag
	};
}

/** A malformed in-memory count must not crash live battle entry; the save boundary drops it too. */
function safePillCount(count: number | undefined): number {
	return typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 0;
}
