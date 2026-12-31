import { msg, type Message } from '$lib/i18n/message';
import { EXTERNAL_ARTS, INTERNAL_ARTS, MASTERY_LEVELS } from './battle/content';
import { levelDefinition, masteryLevel, resolveArtMoves } from './battle/mastery';
import type { ArtMastery } from './battle/mastery';
import {
	MERIDIANS,
	MERIDIAN_POINT_COSTS,
	openPointCount,
	spentCultivation
} from './battle/meridians';
import type { Meridian } from './battle/meridians';
import { canUseArt, DISCIPLES, projectAllySheet } from './battle/squadContent';
import type { DiscipleId, RosterEntry } from './battle/squadContent';
import type {
	ExternalArtDefinition,
	ExternalArtId,
	InternalArtDefinition,
	InternalArtId,
	MasteryLevel,
	MasteryLevelDefinition,
	MoveSlot,
	MoveTargeting,
	ResolvedMove
} from './battle/types';
import { accept, reject, type CommandResult } from './commandResult';
import { ITEM_CATALOG } from './items';
import { createMoveDiagram } from './moveDiagrams';
import type {
	ArtId,
	HudArtsCard,
	HudArtsExternalEntry,
	HudArtsInternalEntry,
	HudArtsMoveCard,
	HudArtsPractitioner,
	HudArtsSheet,
	HudArtsSnapshot,
	HudMasteryLevel,
	HudMeridian,
	ItemDefinition,
	ItemId,
	ItemProgress
} from './types';

/**
 * The persistent slices arts commands read or mutate; GameState satisfies this structurally.
 * Knowledge derives from joined disciples' catalog arts plus learnedArtIds, never equipped slots.
 */
export type ArtsProgress = {
	roster: RosterEntry[];
	learnedArtIds: ArtId[];
	seenArtIds: ArtId[];
	items: ItemProgress;
};

/** Raising an art also spends the shared pool. */
export type MasteryProgress = ArtsProgress & {
	cultivation: number;
	artMastery: ArtMastery;
};

type CatalogArt =
	| { readonly category: 'external'; readonly definition: ExternalArtDefinition }
	| { readonly category: 'internal'; readonly definition: InternalArtDefinition };

/** Every catalog art in stable catalog order; saves normalize art arrays against this list. */
export const CATALOG_ART_IDS: readonly ArtId[] = [
	...(Object.keys(EXTERNAL_ARTS) as ExternalArtId[]),
	...(Object.keys(INTERNAL_ARTS) as InternalArtId[])
];

/**
 * The sect library: joined disciples' catalog starting and second arts plus manual-learned arts,
 * deduped and in stable catalog order. Equipped slots never confer knowledge and joining writes
 * nothing.
 */
export function knownArts(
	roster: readonly RosterEntry[],
	learnedArtIds: readonly ArtId[]
): ReadonlySet<ArtId> {
	const known = new Set<ArtId>(learnedArtIds);
	for (const entry of roster) {
		const { template, secondArtId } = DISCIPLES[entry.discipleId];
		known.add(template.externalArtId);
		known.add(template.internalArtId);
		if (secondArtId) {
			known.add(secondArtId);
		}
	}

	const ordered = new Set<ArtId>();
	for (const artId of CATALOG_ART_IDS) {
		if (known.has(artId)) {
			ordered.add(artId);
		}
	}
	return ordered;
}

/** New is known and not yet inspected; joining or learning alone never marks an art seen. */
export function isNewArt(
	artId: ArtId,
	known: ReadonlySet<ArtId>,
	seenArtIds: readonly ArtId[]
): boolean {
	return known.has(artId) && !seenArtIds.includes(artId);
}

/**
 * The arts scroll read model: joined cards with current and candidate sheets, plus the known
 * library, its practitioners and the meridian charts. Pure projection; every value is copied
 * from the catalogs.
 */
export function createHudArtsSnapshot(
	{ roster, items, seenArtIds, cultivation, artMastery }: Readonly<MasteryProgress>,
	known: ReadonlySet<ArtId>
): HudArtsSnapshot {
	const sheetFor = (entry: RosterEntry) => sheetOf(entry, items, artMastery);
	const knownInternalIds = CATALOG_ART_IDS.filter(
		(artId): artId is InternalArtId => known.has(artId) && hasOwn(INTERNAL_ARTS, artId)
	);
	const cards: HudArtsCard[] = roster.map((entry) => {
		const disciple = DISCIPLES[entry.discipleId];
		return {
			discipleId: entry.discipleId,
			name: disciple.name,
			shortName: disciple.shortName,
			weaponId: disciple.weaponId,
			externalArtId: entry.externalArtId,
			externalArtName: EXTERNAL_ARTS[entry.externalArtId].name,
			internalArtId: entry.internalArtId,
			internalArtName: INTERNAL_ARTS[entry.internalArtId].name,
			sheet: sheetFor(entry),
			internalSheets: knownInternalIds.map((artId) => ({
				artId,
				name: INTERNAL_ARTS[artId].name,
				sheet: sheetFor({ ...entry, internalArtId: artId })
			})),
			meridians: Object.values(MERIDIANS).map((meridian) => meridianFor(entry, meridian, sheetFor)),
			cultivationSpent: spentCultivation(entry.openPoints)
		};
	});

	const external: HudArtsExternalEntry[] = [];
	const internal: HudArtsInternalEntry[] = [];
	for (const artId of CATALOG_ART_IDS) {
		if (!known.has(artId)) {
			continue;
		}
		if (hasOwn(EXTERNAL_ARTS, artId)) {
			const art = EXTERNAL_ARTS[artId as ExternalArtId];
			const level = masteryLevel(artMastery, art.id);
			const moves = resolveArtMoves(art.id, level);
			const nextMoves = resolveArtMoves(art.id, nextMilestoneLevel(level));
			external.push({
				artId: art.id,
				name: art.name,
				description: ART_DESCRIPTIONS[art.id],
				isNew: isNewArt(art.id, known, seenArtIds),
				weaponId: art.weaponId,
				user: userOf(art.id),
				level,
				levels: levelsOf(level, art, externalGain, externalTotal),
				moves: MOVE_SLOTS.map((slot) => moveCard(slot, moves[slot], nextMoves[slot]))
			});
		} else if (hasOwn(INTERNAL_ARTS, artId)) {
			const art = INTERNAL_ARTS[artId as InternalArtId];
			const level = masteryLevel(artMastery, art.id);
			internal.push({
				artId: art.id,
				name: art.name,
				description: ART_DESCRIPTIONS[art.id],
				isNew: isNewArt(art.id, known, seenArtIds),
				practitioners: practitionersFor(roster, art.id),
				level,
				levels: levelsOf(level, art, internalGain, internalTotal)
			});
		}
	}

	return { cultivation, roster: cards, library: { external, internal } };
}

const MOVE_SLOTS: readonly MoveSlot[] = ['basic', 'technique', 'finisher'];

/** The next named level, whose effect the scroll shows ahead of time; the last level is its own. */
function nextMilestoneLevel(level: MasteryLevel): MasteryLevel {
	return MASTERY_LEVELS.find((next) => next.level > level && next.milestone)?.level ?? level;
}

type LevelText = (definition: MasteryLevelDefinition) => Message;

function externalGain({ level, damagePercent }: MasteryLevelDefinition): Message {
	if (level === 1) {
		return 'All three moves, as written in the manual';
	}
	const before = MASTERY_LEVELS[level - 2];
	return msg('Damage +{percent}%', { percent: damagePercent - before.damagePercent });
}

function externalTotal({ damagePercent }: MasteryLevelDefinition): Message {
	return msg('Every move deals {percent}% more damage', { percent: damagePercent - 100 });
}

function internalGain({ level, maxQi, qiRegen }: MasteryLevelDefinition): Message {
	if (level === 1) {
		return 'The breathing, as written in the manual';
	}
	const before = MASTERY_LEVELS[level - 2];
	return qiText(maxQi - before.maxQi, qiRegen - before.qiRegen);
}

function internalTotal({ maxQi, qiRegen }: MasteryLevelDefinition): Message {
	return qiText(maxQi, qiRegen);
}

function qiText(maxQi: number, qiRegen: number): Message {
	return qiRegen === 0
		? msg('Max qi +{maxQi}', { maxQi })
		: msg('Max qi +{maxQi}, qi regen +{qiRegen}', { maxQi, qiRegen });
}

/** What each level adds, and at a milestone the art's own effect, or the total without one. */
function levelsOf(
	reached: MasteryLevel,
	art: ExternalArtDefinition | InternalArtDefinition,
	gainOf: LevelText,
	totalOf: LevelText
): HudMasteryLevel[] {
	return MASTERY_LEVELS.map((definition) => {
		const { level, cost, milestone } = definition;
		return {
			level,
			cost,
			gain: gainOf(definition),
			milestone: milestone && {
				name: milestone.name,
				hanzi: milestone.hanzi,
				effect: milestone.effect
					? art[milestone.effect].description
					: level === 1
						? null
						: totalOf(definition)
			},
			status: level <= reached ? 'reached' : level === reached + 1 ? 'next' : 'locked'
		};
	});
}

/** Authored scroll copy; combat behavior stays in the engine definitions. */
const ART_DESCRIPTIONS: Readonly<Record<ArtId, string>> = {
	sect_sword_form: 'Balanced jian forms: measured cuts, precise thrusts and a sweeping finish.',
	pine_wind_sword: 'Quick, straight cuts that spend little qi and never sweep.',
	flowing_water_sabre: 'Flowing cuts that sweep the front and end in one heavy blow along a line.',
	breaking_sabre: 'Heavy cuts that go straight through Guard.',
	willow_darts: 'Thrown darts that strike from range and finish with a falling volley.',
	flying_locust_stones: 'Thrown stones with a shorter reach than darts, for very little qi.',
	monk_staff: 'Long staff sweeps that control a wide arc and end in a whirling blow.',
	drifting_wind_staff: 'Straight thrusts that save qi for one wide sweep at the end.',
	stone_palm: 'Iron palm strikes that trade reach for crushing force and break through Guard.',
	cotton_palm: 'Soft palms that drain the qi of every foe they hit.',
	vanguard_spear: 'Long thrusts that run through a whole line of foes.',
	wandering_dragon_spear:
		'A long thrust and a wide tail sweep, for less qi than the Vanguard Spear.',
	sect_breathing: 'Foundational breathing that deepens the qi pool and gathers steadily.',
	iron_body: 'Hardened breath that softens blows, trading qi capacity for resilience.',
	flowing_cloud_steps: 'Lightfoot breathing that quickens the feet and adds one step of movement.',
	still_lake_method: 'Lake-still breathing that deepens the qi pool and gathers quickly.'
};

function sheetOf(entry: RosterEntry, items: ItemProgress, mastery: ArtMastery): HudArtsSheet {
	const { passives, ...stats } = projectAllySheet(entry, items, mastery);
	const { qiRegen, gatherBonus, damageTakenPercent, moveBonus } = passives;
	return { ...stats, qiRegen, gatherBonus, damageTakenPercent, moveBonus };
}

function meridianFor(
	entry: RosterEntry,
	meridian: Meridian,
	sheetFor: (entry: RosterEntry) => HudArtsSheet
): HudMeridian {
	const { id, name, hanzi, stat, description, points } = meridian;
	const openCount = openPointCount(entry.openPoints, id);
	return {
		id,
		name,
		hanzi,
		stat,
		description,
		openCount,
		points: points.map((point, index) => ({
			...point,
			cost: MERIDIAN_POINT_COSTS[index],
			status: index < openCount ? 'open' : index === openCount ? 'next' : 'locked'
		})),
		nextSheet:
			openCount < points.length
				? sheetFor({ ...entry, openPoints: { ...entry.openPoints, [id]: openCount + 1 } })
				: null
	};
}

function practitionersFor(
	roster: readonly RosterEntry[],
	artId: InternalArtId
): HudArtsPractitioner[] {
	return roster
		.filter((entry) => entry.internalArtId === artId)
		.map((entry) => ({ discipleId: entry.discipleId, name: DISCIPLES[entry.discipleId].name }));
}

/** Every weapon belongs to exactly one disciple, so every external art has exactly one user. */
function userOf(artId: ExternalArtId): HudArtsPractitioner {
	const { id, name } = Object.values(DISCIPLES).find((disciple) => canUseArt(disciple.id, artId))!;
	return { discipleId: id, name };
}

function moveCard(slot: MoveSlot, move: ResolvedMove, next: ResolvedMove): HudArtsMoveCard {
	return {
		slot,
		moveId: move.id,
		name: move.name,
		qiCost: move.qiCost,
		baseDamage: move.baseDamage,
		damageBonusPercent: move.masteryPercent - 100,
		targeting: move.targeting,
		ignoreGuard: move.ignoreGuard,
		qiDrain: move.qiDrain,
		qiReturnPercent: move.qiReturnPercent,
		description: describeMove(move),
		diagram: createMoveDiagram(move.targeting, next.targeting)
	};
}

function describeMove(move: ResolvedMove): Message {
	return msg('{targeting}; {damage}; {cost}; {guard}{drain}', {
		targeting: targetingText(move.targeting),
		damage:
			move.masteryPercent === 100
				? msg('{amount} base damage, actual varies with combat modifiers', {
						amount: move.baseDamage
					})
				: msg('{amount} base damage +{percent}%, actual varies with combat modifiers', {
						amount: move.baseDamage,
						percent: move.masteryPercent - 100
					}),
		cost: move.qiCost === 0 ? 'no qi' : msg('{amount} qi', { amount: move.qiCost }),
		guard: move.ignoreGuard ? 'ignores Guard' : 'Guard applies',
		drain:
			move.qiDrain === 0
				? ''
				: move.qiReturnPercent === 0
					? msg('; drains {amount} qi from each target', { amount: move.qiDrain })
					: msg('; drains {amount} qi from each target and gains {percent}% of it', {
							amount: move.qiDrain,
							percent: move.qiReturnPercent
						})
	});
}

function targetingText(targeting: MoveTargeting): Message {
	switch (targeting.shape) {
		case 'single':
			return msg('Single target, range {range}', { range: targeting.range });
		case 'line':
			return msg('Line of {length}', { length: targeting.length });
		case 'arc':
			return 'Arc around the aim';
	}
}

/** Reads one owned manual: learns its art and consumes exactly one copy. Never equips. */
export function readManual(progress: ArtsProgress, itemId: ItemId): CommandResult {
	const item: ItemDefinition | undefined = ITEM_CATALOG[itemId];
	if (!item) {
		return reject('Unknown manual');
	}
	if (item.kind !== 'manual' || !item.teachesArtId) {
		return reject(msg('{item} is not a manual', { item: item.name }));
	}

	const count = progress.items.inventory[itemId] ?? 0;
	if (!Number.isSafeInteger(count) || count <= 0) {
		return reject(msg('{item} is unavailable', { item: item.name }));
	}

	const artId = item.teachesArtId;
	if (knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(msg('{item} teaches an art the sect already knows', { item: item.name }));
	}

	if (count > 1) {
		progress.items.inventory[itemId] = count - 1;
	} else {
		delete progress.items.inventory[itemId];
	}
	progress.learnedArtIds.push(artId);
	return accept(msg('Learned {art}', { art: artName(artId) }));
}

/**
 * Equips a known art into its matching slot of a joined disciple, preserving the other slot.
 * The same art is a harmless no-op; unknown arts, unlearned arts, external arts of another weapon
 * and non-members are rejected.
 */
export function equipArt(
	progress: ArtsProgress,
	discipleId: DiscipleId,
	artId: ArtId
): CommandResult {
	const index = progress.roster.findIndex((entry) => entry.discipleId === discipleId);
	if (index < 0) {
		return reject(
			msg('{name} has not joined the sect', { name: DISCIPLES[discipleId]?.name ?? discipleId })
		);
	}

	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}

	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(msg('The sect has not learned {art}', { art: found.definition.name }));
	}

	if (found.category === 'external' && !canUseArt(discipleId, found.definition.id)) {
		return reject(
			msg('Only {name} can use {art}', {
				name: userOf(found.definition.id).name,
				art: found.definition.name
			})
		);
	}

	const entry = progress.roster[index];
	if (
		found.category === 'external' ? entry.externalArtId === artId : entry.internalArtId === artId
	) {
		return accept(msg('{art} is already equipped', { art: found.definition.name }));
	}

	progress.roster[index] =
		found.category === 'external'
			? { ...entry, externalArtId: found.definition.id }
			: { ...entry, internalArtId: found.definition.id };
	return accept(msg('Equipped {item}', { item: found.definition.name }));
}

/**
 * Raises a known art to its next level for the whole sect; nobody has to equip it. Naming the
 * level keeps a repeated click from buying the one after it.
 */
export function raiseArt(
	progress: MasteryProgress,
	artId: ArtId,
	level: MasteryLevel
): CommandResult {
	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}
	const art = found.definition.name;
	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(msg('The sect has not learned {art}', { art }));
	}

	const current = masteryLevel(progress.artMastery, artId);
	if (level <= current) {
		return reject(msg('{art} is already at level {level}', { art, level: current }));
	}
	if (level > current + 1) {
		return reject(msg('Raise {art} to level {level} first', { art, level: current + 1 }));
	}
	const { cost, milestone } = levelDefinition(level);
	if (progress.cultivation < cost) {
		return reject(msg('Level {level} needs {cost} cultivation', { level, cost }));
	}

	progress.cultivation -= cost;
	progress.artMastery = { ...progress.artMastery, [artId]: level };
	markSeen(progress, artId);
	return accept(
		milestone
			? msg('The sect raised {art} to level {level}, {milestone}', {
					art,
					level,
					milestone: milestone.name
				})
			: msg('The sect raised {art} to level {level}', { art, level })
	);
}

/** Marks a known art seen so its New badge clears; a repeat stays silent and writes nothing. */
export function inspectArt(progress: ArtsProgress, artId: ArtId): CommandResult {
	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}

	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(msg('The sect has not learned {art}', { art: found.definition.name }));
	}

	return accept(
		markSeen(progress, artId) ? msg('Inspected {art}', { art: found.definition.name }) : ''
	);
}

/** Returns false, and writes nothing, when the art was already seen. */
function markSeen(progress: ArtsProgress, artId: ArtId): boolean {
	if (progress.seenArtIds.includes(artId)) {
		return false;
	}
	progress.seenArtIds.push(artId);
	return true;
}

function findArt(artId: ArtId): CatalogArt | null {
	if (hasOwn(EXTERNAL_ARTS, artId)) {
		return { category: 'external', definition: EXTERNAL_ARTS[artId as ExternalArtId] };
	}
	if (hasOwn(INTERNAL_ARTS, artId)) {
		return { category: 'internal', definition: INTERNAL_ARTS[artId as InternalArtId] };
	}
	return null;
}

function artName(artId: ArtId): string {
	return findArt(artId)?.definition.name ?? artId;
}

function hasOwn(catalog: object, key: string): boolean {
	return Object.prototype.hasOwnProperty.call(catalog, key);
}
