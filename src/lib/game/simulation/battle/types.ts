import type { ItemId } from '../types';
import type { ArtMastery } from './mastery';
import type { OpenPoints } from './meridians';

/**
 * The two consumables the shared battle bag can hold. The effects themselves are read from
 * ITEM_CATALOG; battle state only tracks how many of each pill remain.
 */
export type BattlePillId = Extract<ItemId, 'lesser_healing_pill' | 'lesser_qi_pill'>;

/** Integer square-grid coordinate. N is z - 1, E is x + 1. */
export type Cell = { x: number; z: number };

/** Authored battlefield: terrain rows plus the fixed world transform of its lower corner. */
export type BattleBoard = {
	readonly terrain: readonly string[];
	readonly origin: Readonly<Cell>;
};

export type Terrain = 'ground' | 'obstacle' | 'water' | 'bamboo';

export type Facing = 'N' | 'E' | 'S' | 'W';

export type BattleSide = 'squad' | 'enemy';

export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

export type AiArchetypeId = 'aggressor' | 'marksman' | 'guardian';

export type BattleAiProfile =
	| { archetype: 'aggressor' | 'marksman' }
	| { archetype: 'guardian'; post: Cell };

/** Integer per-archetype feature weights for the deterministic single-turn battle planner. */
export type AiArchetypeWeights = {
	readonly weakTarget: number;
	readonly flank: number;
	readonly counterLoss: number;
	readonly gatherQi: number;
	readonly guard: number;
	readonly bamboo: number;
	readonly threatCount: number;
	readonly rearThreat: number;
	readonly currentExposure: number;
	readonly rangeDeviation: number;
	readonly adjacentHostile: number;
	readonly postDistance: number;
	/** Preferred walking distance in cardinal steps; this is a range value, not a score weight. */
	readonly preferredRange: number;
};

/** Parsed battlefield. Rows are indexed by z, columns by x; both dimensions are derived. */
export type BattleMap = {
	width: number;
	height: number;
	terrain: Terrain[][];
};

/** The six weapon disciplines. A disciple keeps one for good and only learns its external arts. */
export type WeaponId = 'sword' | 'sabre' | 'hidden_weapons' | 'staff' | 'palm' | 'spear';

export type ExternalArtId =
	| 'sect_sword_form'
	| 'pine_wind_sword'
	| 'flowing_water_sabre'
	| 'breaking_sabre'
	| 'willow_darts'
	| 'flying_locust_stones'
	| 'monk_staff'
	| 'drifting_wind_staff'
	| 'stone_palm'
	| 'cotton_palm'
	| 'vanguard_spear'
	| 'wandering_dragon_spear';

export type InternalArtId =
	| 'sect_breathing'
	| 'iron_body'
	| 'flowing_cloud_steps'
	| 'still_lake_method';

export type MoveId =
	| 'sword_cut'
	| 'piercing_thrust'
	| 'cloud_sweep'
	| 'needles_on_snow'
	| 'wind_through_pines'
	| 'roar_of_the_pines'
	| 'drawn_blade'
	| 'cut_the_stream'
	| 'cross_the_river'
	| 'split_the_hill'
	| 'cleave_armour'
	| 'sweep_the_field'
	| 'dart_toss'
	| 'twin_darts'
	| 'falling_willow'
	| 'testing_stone'
	| 'flying_locust'
	| 'string_of_stones'
	| 'staff_sweep'
	| 'crossing_staff'
	| 'whirling_staff'
	| 'part_the_grass'
	| 'face_the_wind'
	| 'returning_wind'
	| 'palm_strike'
	| 'mountain_palm'
	| 'stone_breaker'
	| 'brushing_willow'
	| 'silk_winding'
	| 'melting_snow'
	| 'lift_the_curtain'
	| 'long_drive'
	| 'break_the_ranks'
	| 'probe_the_sea'
	| 'pierce_the_clouds'
	| 'tail_sweep';

export type MoveSlot = 'basic' | 'technique' | 'finisher';

export type MoveTargeting =
	| { readonly shape: 'single'; readonly range: number }
	| { readonly shape: 'line'; readonly length: number }
	| { readonly shape: 'arc' };

export type MoveDefinition = {
	readonly id: MoveId;
	readonly name: string;
	readonly externalArtId: ExternalArtId;
	readonly baseDamage: number;
	readonly qiCost: number;
	readonly targeting: MoveTargeting;
	readonly ignoreGuard: boolean;
	/** Qi each target hit loses, Guard or not. */
	readonly qiDrain: number;
};

/** A move as one fighter performs it: the authored move at that fighter's mastery of the art. */
export type ResolvedMove = MoveDefinition & {
	/** One more damage factor: 100 at level 1, more at every level after it. */
	readonly masteryPercent: number;
	/** The part of the drained qi that goes to the attacker. */
	readonly qiReturnPercent: number;
};

/** From 1, where every art starts, to 10. */
export type MasteryLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type MasteryLevelDefinition = {
	readonly level: MasteryLevel;
	/** The cultivation that raises an art here from the level before. */
	readonly cost: number;
	/** The damage factor of an external art's three moves. */
	readonly damagePercent: number;
	/** Added to an internal art. */
	readonly maxQi: number;
	readonly qiRegen: number;
	/** The four named levels; the six between them only raise numbers. */
	readonly milestone: {
		readonly name: string;
		readonly hanzi: string;
		/** Which of the art's own effects starts here. */
		readonly effect: 'master' | 'perfected' | null;
	} | null;
};

/** What a milestone adds to an external art: the new values of the moves it changes. */
export type ExternalArtEffect = {
	readonly description: string;
	readonly moves: Readonly<
		Partial<
			Record<
				MoveSlot,
				Partial<Pick<ResolvedMove, 'qiCost' | 'targeting' | 'ignoreGuard' | 'qiReturnPercent'>>
			>
		>
	>;
};

export type ExternalArtDefinition = {
	readonly id: ExternalArtId;
	readonly name: string;
	readonly weaponId: WeaponId;
	readonly moves: Readonly<Record<MoveSlot, MoveId>>;
	readonly master: ExternalArtEffect;
	readonly perfected: ExternalArtEffect;
};

/** The numbers an internal art gives whoever equips it. */
export type InternalArtNumbers = {
	readonly maxQi: number;
	readonly qiRegen: number;
	readonly gatherBonus: number;
	readonly damageTakenPercent: number;
	readonly moveBonus: number;
	/** Hits from behind count as hits from the side. */
	readonly rearHitsAsSide: boolean;
};

/** What a milestone adds to an internal art's numbers, on top of what every level gives. */
export type InternalArtEffect = {
	readonly description: string;
	readonly bonus: Partial<Omit<InternalArtNumbers, 'maxQi'>>;
};

export type InternalArtDefinition = Omit<InternalArtNumbers, 'rearHitsAsSide'> & {
	readonly id: InternalArtId;
	readonly name: string;
	readonly master: InternalArtEffect;
	readonly perfected: InternalArtEffect;
};

export type FighterTemplate = {
	readonly maxHealth: number;
	readonly power: number;
	readonly agility: number;
	readonly externalArtId: ExternalArtId;
	readonly internalArtId: InternalArtId;
	/** Opened acupoints; opponents have none. */
	readonly openPoints?: OpenPoints;
	/** The sect's mastery, or the practice grade's art level for opponents; level 1 without it. */
	readonly mastery?: ArtMastery;
};

/** One fighter's resolved passive numbers: its internal art plus its whole meridians. */
export type FighterPassives = {
	qiRegen: number;
	gatherBonus: number;
	damageTakenPercent: number;
	moveBonus: number;
	/** Hits from behind count as hits from the side. */
	rearHitsAsSide: boolean;
	/** Strength of a Guard counter. */
	counterPercent: number;
};

export type FighterSetup = {
	id: string;
	side: BattleSide;
	template: FighterTemplate;
	cell: Cell;
	facing: Facing;
};

export type BattleSetup = {
	/** Terrain rows indexed by z, columns by x. Characters: . ground, # obstacle, ~ water, T bamboo. */
	terrain: readonly string[];
	fighters: FighterSetup[];
	heroId: string;
	/** Starting shared squad pills. Absent or zero means none. */
	squadBag?: Partial<Record<BattlePillId, number>>;
};

export type BattleFighter = {
	id: string;
	side: BattleSide;
	maxHealth: number;
	health: number;
	maxQi: number;
	qi: number;
	power: number;
	agility: number;
	externalArtId: ExternalArtId;
	internalArtId: InternalArtId;
	/** This fighter's own moves and passives; two fighters with one art may differ. */
	moves: Record<MoveSlot, ResolvedMove>;
	passives: FighterPassives;
	cell: Cell;
	facing: Facing;
	guarding: boolean;
};

export type BattleState = {
	map: BattleMap;
	fighters: BattleFighter[];
	heroId: string;
	squadBag: Partial<Record<BattlePillId, number>>;
	round: number;
	/** This round's initiative snapshot, including fighters defeated after it started. */
	turnOrder: string[];
	turnIndex: number;
	hasMoved: boolean;
	hasActed: boolean;
	outcome: BattleOutcome;
};

/** Result of battle construction: the initial state and its round/turn-start events. */
export type BattleCreation = {
	state: BattleState;
	events: BattleEvent[];
};

/** Living initiative for the current round plus the next round recomputed from survivors. */
export type BattleTurnOrder = {
	round: number;
	/** The living active fighter, or null once the battle has ended. */
	activeId: string | null;
	/** This round's snapshot restricted to living fighters; terminal states keep the final snapshot. */
	order: string[];
	/** Living fighters in `order` that already took their action this round. */
	actedIds: string[];
	/** Initiative order for the next round from currently living fighters; empty when terminal. */
	nextRound: string[];
};

export type ReachableCell = {
	cell: Cell;
	cost: number;
	/** The complete path from the origin to the destination, both included. */
	path: Cell[];
};

export type BattleMoveTarget = {
	aim: Cell;
	/** Affected cells in stable pattern order. */
	cells: Cell[];
	/** Living hostile fighters in `cells`, in pattern order. */
	targetIds: string[];
};

export type BattleCommand =
	| { type: 'move'; actorId: string; cell: Cell }
	| { type: 'useMove'; actorId: string; moveId: MoveId; aim: Cell }
	| { type: 'useItem'; actorId: string; pillId: BattlePillId; targetId: string }
	| { type: 'guard'; actorId: string }
	| { type: 'gatherQi'; actorId: string }
	| { type: 'endTurn'; actorId: string; facing: Facing };

export type BattleRejectionReason =
	| 'terminal'
	| 'invalidCommand'
	| 'wrongActor'
	| 'wrongPhase'
	| 'invalidCell'
	| 'invalidFacing'
	| 'unreachable'
	| 'invalidAim'
	| 'moveNotOwned'
	| 'insufficientQi'
	| 'invalidItem'
	| 'invalidTarget'
	| 'resourceFull';

export type BattleCommandResult =
	| { accepted: true; state: BattleState; events: BattleEvent[] }
	| { accepted: false; reason: BattleRejectionReason };

export type BattleEvent =
	| { type: 'roundStarted'; round: number; order: string[] }
	| { type: 'turnStarted'; actorId: string; qiBefore: number; qiAfter: number }
	| { type: 'moved'; actorId: string; path: Cell[] }
	| {
			type: 'attacked';
			actorId: string;
			moveId: MoveId;
			aim: Cell;
			cells: Cell[];
			qiBefore: number;
			qiAfter: number;
	  }
	| {
			type: 'damaged';
			sourceId: string;
			targetId: string;
			calculated: number;
			applied: number;
			facingPercent: number;
			coverPercent: number;
			guardPercent: number;
			passivePercent: number;
			attackPercent: number;
			masteryPercent: number;
			healthBefore: number;
			healthAfter: number;
			/** The target's qi around this hit; equal unless the move drains. */
			qiBefore: number;
			qiAfter: number;
			/** Drained qi the attacker gained. */
			qiReturned: number;
	  }
	| { type: 'guarded'; actorId: string }
	| { type: 'qiGathered'; actorId: string; qiBefore: number; qiAfter: number }
	| {
			type: 'itemUsed';
			actorId: string;
			targetId: string;
			pillId: BattlePillId;
			resource: 'health' | 'qi';
			/** Actual resource restored after clamping. */
			amount: number;
			resourceBefore: number;
			resourceAfter: number;
			/** Remaining count of this pill in the shared bag after the use. */
			bagCount: number;
	  }
	| {
			type: 'countered';
			/** The guarding defender striking back. */
			actorId: string;
			/** The original attacker receiving the counter. */
			targetId: string;
			moveId: MoveId;
	  }
	| { type: 'defeated'; fighterId: string }
	| { type: 'turnEnded'; actorId: string; facingBefore: Facing; facingAfter: Facing }
	| { type: 'battleEnded'; outcome: Exclude<BattleOutcome, 'ongoing'> };

export type BattleForecastHit = {
	sourceId: string;
	targetId: string;
	moveId: MoveId;
	calculated: number;
	applied: number;
	facingPercent: number;
	coverPercent: number;
	guardPercent: number;
	passivePercent: number;
	attackPercent: number;
	masteryPercent: number;
	healthBefore: number;
	healthAfter: number;
	qiBefore: number;
	qiAfter: number;
	qiReturned: number;
	defeated: boolean;
};

export type BattleForecast = {
	actorId: string;
	moveId: MoveId;
	aim: Cell;
	/** Qi the attack event debited, excluding any later turn-start regeneration. */
	qiCost: number;
	qiBefore: number;
	/** The actor's qi after the whole attack, with any drained qi it gained. */
	qiAfter: number;
	/** Primary hits in resolution order. */
	hits: BattleForecastHit[];
	/** Counters in resolution order. */
	counters: BattleForecastHit[];
	actorHealthAfter: number;
	actorDefeated: boolean;
	outcome: BattleOutcome;
	/** null when the battle ends on this action. */
	activeFighterId: string | null;
	round: number;
};

export type BattleForecastResult =
	| { accepted: true; forecast: BattleForecast }
	| { accepted: false; reason: BattleRejectionReason };
