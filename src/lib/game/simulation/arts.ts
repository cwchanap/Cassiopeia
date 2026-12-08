import { EXTERNAL_ARTS, INTERNAL_ARTS } from './battle/content';
import { DISCIPLES } from './battle/squadContent';
import type { DiscipleId, RosterEntry } from './battle/squadContent';
import type {
	ExternalArtDefinition,
	ExternalArtId,
	InternalArtDefinition,
	InternalArtId
} from './battle/types';
import { ITEM_CATALOG } from './items';
import type { ArtId, ItemDefinition, ItemId, ItemProgress } from './types';

/**
 * The persistent slices arts commands read or mutate; GameState satisfies this structurally.
 * Knowledge derives from joined roster starting arts plus learnedArtIds, never equipped slots.
 */
export type ArtsProgress = {
	roster: RosterEntry[];
	learnedArtIds: ArtId[];
	seenArtIds: ArtId[];
	items: ItemProgress;
};

/** Command feedback plus whether the mutation was accepted; rejections change nothing. */
export type ArtsCommandResult = {
	accepted: boolean;
	message: string;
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
 * The sect library: joined disciples' catalog starting arts plus manual-learned arts, deduped and
 * in stable catalog order. Equipped slots never confer knowledge and joining writes nothing.
 */
export function knownArts(
	roster: readonly RosterEntry[],
	learnedArtIds: readonly ArtId[]
): ReadonlySet<ArtId> {
	const known = new Set<ArtId>(learnedArtIds);
	for (const entry of roster) {
		const template = DISCIPLES[entry.discipleId].template;
		known.add(template.externalArtId);
		known.add(template.internalArtId);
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

/** Reads one owned manual: learns its art and consumes exactly one copy. Never equips. */
export function readManual(progress: ArtsProgress, itemId: ItemId): ArtsCommandResult {
	const item: ItemDefinition | undefined = ITEM_CATALOG[itemId];
	if (!item) {
		return reject('Unknown manual');
	}
	if (item.kind !== 'manual' || !item.teachesArtId) {
		return reject(`${item.name} is not a manual`);
	}

	const count = progress.items.inventory[itemId] ?? 0;
	if (!Number.isSafeInteger(count) || count <= 0) {
		return reject(`${item.name} is unavailable`);
	}

	const artId = item.teachesArtId;
	if (knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(`${item.name} teaches an art the sect already knows`);
	}

	if (count > 1) {
		progress.items.inventory[itemId] = count - 1;
	} else {
		delete progress.items.inventory[itemId];
	}
	progress.learnedArtIds.push(artId);
	return accept(`Learned ${artName(artId)}`);
}

/**
 * Equips a known art into its matching slot of a joined disciple, preserving the other slot.
 * The same art is a harmless no-op; unknown arts, unlearned arts and non-members are rejected.
 */
export function equipArt(
	progress: ArtsProgress,
	discipleId: DiscipleId,
	artId: ArtId
): ArtsCommandResult {
	const index = progress.roster.findIndex((entry) => entry.discipleId === discipleId);
	if (index < 0) {
		return reject(`${discipleId} has not joined the sect`);
	}

	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}

	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(`The sect has not learned ${found.definition.name}`);
	}

	const entry = progress.roster[index];
	if (
		found.category === 'external' ? entry.externalArtId === artId : entry.internalArtId === artId
	) {
		return accept(`${found.definition.name} is already equipped`);
	}

	progress.roster[index] =
		found.category === 'external'
			? { ...entry, externalArtId: found.definition.id }
			: { ...entry, internalArtId: found.definition.id };
	return accept(`Equipped ${found.definition.name}`);
}

/** Marks a known art seen so its New badge clears; repeating an inspection changes nothing. */
export function inspectArt(progress: ArtsProgress, artId: ArtId): ArtsCommandResult {
	const found = findArt(artId);
	if (!found) {
		return reject('Unknown art');
	}

	if (!knownArts(progress.roster, progress.learnedArtIds).has(artId)) {
		return reject(`The sect has not learned ${found.definition.name}`);
	}

	if (progress.seenArtIds.includes(artId)) {
		return accept(`${found.definition.name} already inspected`);
	}

	progress.seenArtIds.push(artId);
	return accept(`Inspected ${found.definition.name}`);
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

function accept(message: string): ArtsCommandResult {
	return { accepted: true, message };
}

function reject(message: string): ArtsCommandResult {
	return { accepted: false, message };
}
