import type { BattleState, MoveId } from '$lib/game/simulation/battle';
import type { BattlePresentationNotice, GameState } from '$lib/game/simulation/types';

/**
 * The 19 static audio file stems under /audio/battle. The list drives loading, URLs and the
 * file-existence test; names and mappings stay outside the simulation.
 */
export const SOUND_IDS = [
	'footstep-stone',
	'sword-cut',
	'sword-thrust',
	'palm-strike',
	'staff-sweep',
	'dart-throw',
	'dart-hit',
	'guard-block',
	'guard-up',
	'gather-qi',
	'fighter-falls',
	'turn-chime',
	'victory-sting',
	'defeat-sting',
	'ui-select',
	'ui-confirm',
	'ui-cancel',
	'music-battle-loop',
	'music-result-loop'
] as const;

export type SoundId = (typeof SOUND_IDS)[number];

/** Strike clip per move; exhaustiveness over MoveId is proven by the compiler. */
export const STRIKE: Record<MoveId, SoundId> = {
	sword_cut: 'sword-cut',
	cloud_sweep: 'sword-cut',
	piercing_thrust: 'sword-thrust',
	drawn_blade: 'sword-cut',
	cut_the_stream: 'sword-cut',
	cross_the_river: 'sword-thrust',
	palm_strike: 'palm-strike',
	mountain_palm: 'palm-strike',
	stone_breaker: 'palm-strike',
	brushing_willow: 'palm-strike',
	silk_winding: 'palm-strike',
	melting_snow: 'palm-strike',
	staff_sweep: 'staff-sweep',
	crossing_staff: 'staff-sweep',
	whirling_staff: 'staff-sweep',
	lift_the_curtain: 'staff-sweep',
	long_drive: 'staff-sweep',
	break_the_ranks: 'staff-sweep',
	dart_toss: 'dart-throw',
	twin_darts: 'dart-throw',
	falling_willow: 'dart-throw'
};

/**
 * Stateless mapping from one presented notice to its sound, using only stable fighter identity
 * (side and externalArtId) from the current combat session. Countered stays silent because the
 * triggering guarded damage already plays guard-block (whose clip includes the counter whoosh).
 */
export function cueFor(
	notice: BattlePresentationNotice,
	battle: BattleState | null
): SoundId | null {
	switch (notice.type) {
		case 'moved':
			return 'footstep-stone';
		case 'attacked':
			return STRIKE[notice.moveId];
		case 'damaged': {
			if (notice.guardPercent < 100) return 'guard-block';
			const source = battle?.fighters.find((fighter) => fighter.id === notice.sourceId);
			return source?.externalArtId === 'willow_darts' ? 'dart-hit' : null;
		}
		case 'guarded':
			return 'guard-up';
		case 'qiGathered':
			return 'gather-qi';
		case 'defeated':
			return 'fighter-falls';
		case 'turnStarted': {
			const actor = battle?.fighters.find((fighter) => fighter.id === notice.actorId);
			return actor?.side === 'squad' ? 'turn-chime' : null;
		}
		case 'battleEnded':
			return notice.outcome === 'victory' ? 'victory-sting' : 'defeat-sting';
		case 'uiSelect':
			return 'ui-select';
		case 'uiConfirm':
			return 'ui-confirm';
		case 'uiCancel':
			return 'ui-cancel';
		default:
			return null;
	}
}

/** Music for the current frame: combat until the result scroll, silence outside battle. */
export function desiredTrack(state: GameState): SoundId | null {
	if (state.mode.kind !== 'battle') return null;
	const session = state.mode.session;
	return session.phase === 'combat' && session.result ? 'music-result-loop' : 'music-battle-loop';
}
