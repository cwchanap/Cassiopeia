import { derivePlayerItemStats } from '../items';
import type { ItemProgress, ItemReward } from '../types';
import {
	deepFreeze,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	LU_PROFILE,
	SECT_HERO_TEMPLATE,
	SECT_TRAINING_YARD_BOARD,
	SENIOR_BROTHER_LU_TEMPLATE
} from './content';
import { movementBudget } from './rules';
import type {
	BattleBoard,
	BattlePillId,
	BattleSetup,
	Cell,
	ExternalArtId,
	Facing,
	FighterSetup,
	FighterTemplate,
	InternalArtId
} from './types';

/** Closed identities for the six playable disciples; the catalog is keyed by the same union. */
export type DiscipleId = 'hero' | 'lu' | 'mei' | 'shi' | 'lan' | 'tao';

/** Closed encounter identities; each descriptor authors one battle in the training yard. */
export type EncounterId = 'first_day_spar' | 'practice_spar';

/** Immutable disciple identity; the saved roster stores only the IDs and equipped arts. */
export type Disciple = {
	readonly id: DiscipleId;
	readonly name: string;
	readonly shortName: string;
	/** Procedural actor / model tint used when the disciple has no authored model. */
	readonly tint: number;
	readonly template: FighterTemplate;
};

/** One persistent roster slot: identity plus the arts the disciple currently fields. */
export type RosterEntry = {
	readonly discipleId: DiscipleId;
	readonly externalArtId: ExternalArtId;
	readonly internalArtId: InternalArtId;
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
	readonly deploy: boolean;
	readonly board: BattleBoard;
	readonly startingCells: readonly Readonly<Cell>[];
	readonly defaultHeroCell: Readonly<Cell>;
	readonly enemies: readonly EncounterEnemy[];
	readonly outcomePolicy: EncounterOutcomePolicy;
};

export const DISCIPLES: Readonly<Record<DiscipleId, Disciple>> = deepFreeze({
	hero: {
		id: 'hero',
		name: 'Initiate',
		shortName: 'You',
		tint: 0xf4eee4,
		template: SECT_HERO_TEMPLATE
	},
	lu: {
		id: 'lu',
		name: 'Senior Brother Lu',
		shortName: 'Lu',
		tint: 0x33413b,
		template: {
			maxHealth: 100,
			power: 9,
			agility: 10,
			externalArtId: 'sect_sword_form',
			internalArtId: 'iron_body'
		}
	},
	mei: {
		id: 'mei',
		name: 'Junior Sister Mei',
		shortName: 'Mei',
		tint: 0x7a5560,
		template: {
			maxHealth: 80,
			power: 9,
			agility: 18,
			externalArtId: 'willow_darts',
			internalArtId: 'flowing_cloud_steps'
		}
	},
	shi: {
		id: 'shi',
		name: 'Brother Shi',
		shortName: 'Shi',
		tint: 0x6e5f49,
		template: {
			maxHealth: 115,
			power: 10,
			agility: 9,
			externalArtId: 'monk_staff',
			internalArtId: 'iron_body'
		}
	},
	lan: {
		id: 'lan',
		name: 'Sister Lan',
		shortName: 'Lan',
		tint: 0x54617a,
		template: {
			maxHealth: 90,
			power: 10,
			agility: 16,
			externalArtId: 'sect_sword_form',
			internalArtId: 'flowing_cloud_steps'
		}
	},
	tao: {
		id: 'tao',
		name: 'Brother Tao',
		shortName: 'Tao',
		tint: 0x6a796c,
		template: {
			maxHealth: 85,
			power: 9,
			agility: 14,
			externalArtId: 'willow_darts',
			internalArtId: 'sect_breathing'
		}
	}
});

/** A fresh save starts with only the hero; quest completion adds the other catalog entries. */
export const DEFAULT_HERO_ROSTER: readonly RosterEntry[] = deepFreeze([
	{
		discipleId: 'hero',
		externalArtId: DISCIPLES.hero.template.externalArtId,
		internalArtId: DISCIPLES.hero.template.internalArtId
	}
]);

/** Every catalog disciple with their starting arts, granted once when the quest ends. */
export const FULL_ROSTER: readonly RosterEntry[] = deepFreeze(
	Object.values(DISCIPLES).map((disciple) => ({
		discipleId: disciple.id,
		externalArtId: disciple.template.externalArtId,
		internalArtId: disciple.template.internalArtId
	}))
);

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
 * category, and the hero always present. Any violation rejects the whole roster.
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
		if (
			!isDiscipleId(discipleId) ||
			!isExternalArtId(externalArtId) ||
			!isInternalArtId(internalArtId) ||
			parsed.has(discipleId)
		) {
			return null;
		}
		parsed.set(discipleId, { discipleId, externalArtId, internalArtId });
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
	}
});

/** Deployed ally cells keyed by disciple; the hero falls back to the encounter default. */
export type EncounterPlacements = Partial<Record<DiscipleId, Cell>>;

/**
 * One roster slot's battle template: catalog stats plus the entry's equipped arts. Equipment is
 * hero-only; companions always field their catalog stats.
 */
export function allyTemplate(entry: RosterEntry, items: ItemProgress): FighterTemplate {
	const disciple = DISCIPLES[entry.discipleId];
	const equipment =
		entry.discipleId === 'hero'
			? derivePlayerItemStats(items)
			: { maxHealthBonus: 0, powerBonus: 0 };
	return {
		...disciple.template,
		externalArtId: entry.externalArtId,
		internalArtId: entry.internalArtId,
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
};

/** Projects one roster slot's next-battle sheet from the same template the setup fields. */
export function projectAllySheet(entry: RosterEntry, items: ItemProgress): AllySheet {
	const template = allyTemplate(entry, items);
	return {
		maxHealth: template.maxHealth,
		maxQi: INTERNAL_ARTS[template.internalArtId].maxQi,
		power: template.power,
		agility: template.agility,
		movement: movementBudget(template)
	};
}

/**
 * Fresh battle setup for one authored encounter. Only deployable encounters read placements;
 * the hero always starts (at the authored default cell when none is given) and companions join
 * in roster order. Hero equipment adds its bonuses; companions use their catalog templates.
 */
export function createEncounterSetup(
	encounterId: EncounterId,
	placements: EncounterPlacements,
	roster: readonly RosterEntry[],
	items: ItemProgress
): BattleSetup {
	const encounter = ENCOUNTERS[encounterId];
	const deployed = encounter.deploy ? placements : {};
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
			template: allyTemplate(entry, items),
			cell: { x: cell.x, z: cell.z },
			facing: 'E'
		});
	}

	for (const enemy of encounter.enemies) {
		fighters.push({
			id: enemy.id,
			side: 'enemy',
			template: enemy.template,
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
