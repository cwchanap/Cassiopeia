import { EXTERNAL_ARTS, INTERNAL_ARTS, MASTERY_LEVELS, MOVES } from './content';
import type {
	ExternalArtId,
	InternalArtId,
	InternalArtNumbers,
	MasteryLevel,
	MasteryLevelDefinition,
	MoveSlot,
	ResolvedMove
} from './types';

/** The sect's level in each art; an art without an entry is at level 1. */
export type ArtMastery = Readonly<Partial<Record<ExternalArtId | InternalArtId, MasteryLevel>>>;

export function masteryLevel(
	mastery: ArtMastery | undefined,
	artId: ExternalArtId | InternalArtId
): MasteryLevel {
	return mastery?.[artId] ?? 1;
}

export function levelDefinition(level: MasteryLevel): MasteryLevelDefinition {
	return MASTERY_LEVELS[level - 1];
}

/** The art's own milestone effects reached at this level, in the order they were reached. */
function reachedEffects<Effect>(
	art: { readonly master: Effect; readonly perfected: Effect },
	level: MasteryLevel
): Effect[] {
	return MASTERY_LEVELS.slice(0, level).flatMap(({ milestone }) =>
		milestone?.effect ? [art[milestone.effect]] : []
	);
}

/** The three moves of an external art as someone at this level performs them. */
export function resolveArtMoves(
	artId: ExternalArtId,
	level: MasteryLevel
): Record<MoveSlot, ResolvedMove> {
	const art = EXTERNAL_ARTS[artId];
	const effects = reachedEffects(art, level);
	const resolve = (slot: MoveSlot): ResolvedMove =>
		Object.assign(
			{
				...MOVES[art.moves[slot]],
				masteryPercent: levelDefinition(level).damagePercent,
				qiReturnPercent: 0
			},
			...effects.map(({ moves }) => moves[slot])
		);
	return {
		basic: resolve('basic'),
		technique: resolve('technique'),
		finisher: resolve('finisher')
	};
}

/** What an internal art gives at this level. */
export function resolveArtNumbers(artId: InternalArtId, level: MasteryLevel): InternalArtNumbers {
	const art = INTERNAL_ARTS[artId];
	const { maxQi, qiRegen } = levelDefinition(level);
	const numbers = {
		maxQi: art.maxQi + maxQi,
		qiRegen: art.qiRegen + qiRegen,
		gatherBonus: art.gatherBonus,
		damageTakenPercent: art.damageTakenPercent,
		moveBonus: art.moveBonus,
		rearHitsAsSide: false
	};
	for (const { bonus } of reachedEffects(art, level)) {
		numbers.qiRegen += bonus.qiRegen ?? 0;
		numbers.gatherBonus += bonus.gatherBonus ?? 0;
		numbers.damageTakenPercent += bonus.damageTakenPercent ?? 0;
		numbers.moveBonus += bonus.moveBonus ?? 0;
		numbers.rearHitsAsSide ||= bonus.rearHitsAsSide ?? false;
	}
	return numbers;
}

/** Save-boundary parser: catalog arts at one of the ten levels; anything else is refused. */
export function parseArtMastery(raw: unknown): ArtMastery | null {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return null;
	}
	const valid = Object.entries(raw).every(
		([artId, level]) =>
			(Object.hasOwn(EXTERNAL_ARTS, artId) || Object.hasOwn(INTERNAL_ARTS, artId)) &&
			MASTERY_LEVELS.some((definition) => definition.level === level)
	);
	return valid ? ({ ...raw } as ArtMastery) : null;
}
