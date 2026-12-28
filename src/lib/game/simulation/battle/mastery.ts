import {
	ADEPT_DAMAGE_PERCENT,
	ADEPT_INTERNAL_BONUS,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	MASTERY_STAGES,
	MOVES
} from './content';
import type {
	ExternalArtId,
	InternalArtId,
	InternalArtNumbers,
	MoveSlot,
	ResolvedMove
} from './types';

/** Novice, Adept or Master. */
export type MasteryStage = 0 | 1 | 2;

/** The sect's stage in each art; an art without an entry is at Novice. */
export type ArtMastery = Readonly<Partial<Record<ExternalArtId | InternalArtId, MasteryStage>>>;

export function masteryStage(
	mastery: ArtMastery | undefined,
	artId: ExternalArtId | InternalArtId
): MasteryStage {
	return mastery?.[artId] ?? 0;
}

/** The three moves of an external art as someone at this stage performs them. */
export function resolveArtMoves(
	artId: ExternalArtId,
	stage: MasteryStage
): Record<MoveSlot, ResolvedMove> {
	const { moves, master } = EXTERNAL_ARTS[artId];
	const resolve = (slot: MoveSlot): ResolvedMove => ({
		...MOVES[moves[slot]],
		masteryPercent: stage >= 1 ? ADEPT_DAMAGE_PERCENT : 100,
		qiReturnPercent: 0,
		...(stage === 2 && master.moves[slot])
	});
	return {
		basic: resolve('basic'),
		technique: resolve('technique'),
		finisher: resolve('finisher')
	};
}

/** What an internal art gives at this stage. */
export function resolveArtNumbers(artId: InternalArtId, stage: MasteryStage): InternalArtNumbers {
	const { maxQi, qiRegen, gatherBonus, damageTakenPercent, moveBonus, master } =
		INTERNAL_ARTS[artId];
	const adept = stage >= 1 ? ADEPT_INTERNAL_BONUS : { maxQi: 0, qiRegen: 0 };
	const bonus = stage === 2 ? master.bonus : {};
	return {
		maxQi: maxQi + adept.maxQi,
		qiRegen: qiRegen + adept.qiRegen + (bonus.qiRegen ?? 0),
		gatherBonus: gatherBonus + (bonus.gatherBonus ?? 0),
		damageTakenPercent: damageTakenPercent + (bonus.damageTakenPercent ?? 0),
		moveBonus,
		rearHitsAsSide: bonus.rearHitsAsSide ?? false
	};
}

/** Save-boundary parser: catalog arts at Adept or Master; anything else is refused. */
export function parseArtMastery(raw: unknown): ArtMastery | null {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return null;
	}
	const valid = Object.entries(raw).every(
		([artId, stage]) =>
			(Object.hasOwn(EXTERNAL_ARTS, artId) || Object.hasOwn(INTERNAL_ARTS, artId)) &&
			Number.isInteger(stage) &&
			stage >= 1 &&
			stage < MASTERY_STAGES.length
	);
	return valid ? ({ ...raw } as ArtMastery) : null;
}
