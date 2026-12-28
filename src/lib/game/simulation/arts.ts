import { msg, type Message } from '$lib/i18n/message';
import { EXTERNAL_ARTS, INTERNAL_ARTS, MOVES } from './battle/content';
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
	MoveDefinition,
	MoveId,
	MoveSlot,
	MoveTargeting
} from './battle/types';
import { accept, reject, type CommandResult } from './commandResult';
import { ITEM_CATALOG } from './items';
import { MOVE_DIAGRAMS } from './moveDiagrams';
import type {
	ArtId,
	HudArtsCard,
	HudArtsExternalEntry,
	HudArtsInternalEntry,
	HudArtsMoveCard,
	HudArtsPassive,
	HudArtsPractitioner,
	HudArtsSheet,
	HudArtsSnapshot,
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
	roster: readonly RosterEntry[],
	items: ItemProgress,
	known: ReadonlySet<ArtId>,
	seenArtIds: readonly ArtId[],
	cultivation: number
): HudArtsSnapshot {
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
			sheet: sheetFor(entry, items),
			internalSheets: knownInternalIds.map((artId) => ({
				artId,
				name: INTERNAL_ARTS[artId].name,
				sheet: sheetFor({ ...entry, internalArtId: artId }, items)
			})),
			meridians: Object.values(MERIDIANS).map((meridian) => meridianFor(entry, items, meridian)),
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
			external.push({
				artId: art.id,
				name: art.name,
				description: ART_DESCRIPTIONS[art.id],
				isNew: isNewArt(art.id, known, seenArtIds),
				weaponId: art.weaponId,
				user: userOf(art.id),
				moves: MOVE_SLOTS.map((slot) => moveCard(slot, art.moves[slot]))
			});
		} else if (hasOwn(INTERNAL_ARTS, artId)) {
			const art = INTERNAL_ARTS[artId as InternalArtId];
			internal.push({
				artId: art.id,
				name: art.name,
				description: ART_DESCRIPTIONS[art.id],
				isNew: isNewArt(art.id, known, seenArtIds),
				practitioners: practitionersFor(roster, art.id),
				passive: passiveOf(art)
			});
		}
	}

	return { cultivation, roster: cards, library: { external, internal } };
}

const MOVE_SLOTS: readonly MoveSlot[] = ['basic', 'technique', 'finisher'];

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

function sheetFor(entry: RosterEntry, items: ItemProgress): HudArtsSheet {
	const { passives, ...stats } = projectAllySheet(entry, items);
	const { qiRegen, gatherBonus, damageTakenPercent, moveBonus } = passives;
	return { ...stats, qiRegen, gatherBonus, damageTakenPercent, moveBonus };
}

function meridianFor(entry: RosterEntry, items: ItemProgress, meridian: Meridian): HudMeridian {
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
				? sheetFor({ ...entry, openPoints: { ...entry.openPoints, [id]: openCount + 1 } }, items)
				: null
	};
}

function passiveOf(art: InternalArtDefinition): HudArtsPassive {
	return {
		maxQi: art.maxQi,
		qiRegen: art.qiRegen,
		gatherBonus: art.gatherBonus,
		damageTakenPercent: art.damageTakenPercent,
		moveBonus: art.moveBonus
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

function moveCard(slot: MoveSlot, moveId: MoveId): HudArtsMoveCard {
	const move = MOVES[moveId];
	return {
		slot,
		moveId,
		name: move.name,
		qiCost: move.qiCost,
		baseDamage: move.baseDamage,
		targeting: move.targeting,
		ignoreGuard: move.ignoreGuard,
		qiDrain: move.qiDrain,
		description: describeMove(move),
		diagram: MOVE_DIAGRAMS[moveId]
	};
}

function describeMove(move: MoveDefinition): Message {
	return msg('{targeting}; {damage}; {cost}; {guard}{drain}', {
		targeting: targetingText(move.targeting),
		damage: msg('{amount} base damage, actual varies with combat modifiers', {
			amount: move.baseDamage
		}),
		cost: move.qiCost === 0 ? 'no qi' : msg('{amount} qi', { amount: move.qiCost }),
		guard: move.ignoreGuard ? 'ignores Guard' : 'Guard applies',
		drain:
			move.qiDrain === 0
				? ''
				: msg('; drains {amount} qi from each target', { amount: move.qiDrain })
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

/** Marks a known art seen so its New badge clears; a repeat stays silent and writes nothing. */
export function inspectArt(progress: ArtsProgress, artId: ArtId): CommandResult {
	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}

	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(msg('The sect has not learned {art}', { art: found.definition.name }));
	}

	if (progress.seenArtIds.includes(artId)) {
		return accept('');
	}

	progress.seenArtIds.push(artId);
	return accept(msg('Inspected {art}', { art: found.definition.name }));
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
