import { CATALOG_ART_IDS, knownArts } from '$lib/game/simulation/arts';
import { cloneItemProgress, parseItemProgress } from '$lib/game/simulation/items';
import {
	ENCOUNTERS,
	cloneRoster,
	parseRoster,
	type EncounterId,
	type RosterEntry
} from '$lib/game/simulation/battle';
import { normalizeQuestProgress } from '$lib/game/simulation/quest';
import { createInitialGameState } from '$lib/game/simulation/state';
import type { ArtId, GameState, ItemProgress, QuestProgress } from '$lib/game/simulation/types';

export const GAME_SAVE_KEY = 'cassiopeia.gameProgress.v4';

/** Everything the simulation persists; transient menu, battle and feedback state never enters it. */
export type GameProgress = {
	items: ItemProgress;
	quest: QuestProgress;
	roster: RosterEntry[];
	learnedArtIds: ArtId[];
	seenArtIds: ArtId[];
	firstWinsClaimed: EncounterId[];
};

const ENCOUNTER_IDS = Object.keys(ENCOUNTERS) as EncounterId[];

function getDefaultStorage(): Storage {
	return window.localStorage;
}

function createFreshGameProgress(): GameProgress {
	return progressOf(createInitialGameState());
}

/** The only projection from live state to persisted progress; used for dirty checks and writes. */
export function progressOf(state: GameState): GameProgress {
	return {
		items: {
			...state.items,
			inventory: { ...state.items.inventory },
			equipment: { ...state.items.equipment },
			quickSlots: { ...state.items.quickSlots },
			lastReward: state.items.lastReward ? { ...state.items.lastReward } : null
		},
		quest: { ...state.quest },
		roster: state.roster.map((entry) => ({ ...entry })),
		learnedArtIds: [...state.learnedArtIds],
		seenArtIds: [...state.seenArtIds],
		firstWinsClaimed: [...state.firstWinsClaimed]
	};
}

export function loadGameProgress(storage?: Storage): GameProgress {
	try {
		const raw = (storage ?? getDefaultStorage()).getItem(GAME_SAVE_KEY);
		if (!raw) {
			return createFreshGameProgress();
		}

		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) {
			return createFreshGameProgress();
		}

		const items = parseItemProgress(parsed.items);
		const quest = normalizeQuestProgress(parsed.quest);
		const roster = parseRoster(parsed.roster);
		const learnedArtIds = normalizeArtIds(parsed.learnedArtIds);
		const seenArtIds = normalizeArtIds(parsed.seenArtIds);
		const firstWinsClaimed = normalizeClaims(parsed.firstWinsClaimed);
		if (!items || !quest || !roster || !learnedArtIds || !seenArtIds || !firstWinsClaimed) {
			return createFreshGameProgress();
		}

		const known = knownArts(roster, learnedArtIds);
		const equippedEverywhere = roster.every(
			(entry) => known.has(entry.externalArtId) && known.has(entry.internalArtId)
		);
		if (!equippedEverywhere) {
			return createFreshGameProgress();
		}

		return { items, quest, roster, learnedArtIds, seenArtIds, firstWinsClaimed };
	} catch {
		return createFreshGameProgress();
	}
}

export function saveGameProgress(progress: GameProgress, storage?: Storage): boolean {
	try {
		(storage ?? getDefaultStorage()).setItem(
			GAME_SAVE_KEY,
			JSON.stringify({
				items: cloneItemProgress(progress.items),
				quest: {
					stepIndex: progress.quest.stepIndex,
					stepProgress: progress.quest.stepProgress
				},
				roster: cloneRoster(progress.roster),
				learnedArtIds: [...progress.learnedArtIds],
				seenArtIds: [...progress.seenArtIds],
				firstWinsClaimed: [...progress.firstWinsClaimed]
			})
		);
		return true;
	} catch {
		return false;
	}
}

/** Keeps only catalog arts, in stable catalog order; unknown IDs are dropped, repeats deduped. */
function normalizeArtIds(raw: unknown): ArtId[] | null {
	if (!Array.isArray(raw)) {
		return null;
	}
	const saved = new Set(raw);
	return CATALOG_ART_IDS.filter((artId) => saved.has(artId));
}

/** Keeps only catalog encounters regardless of reward kind, deduped in catalog order. */
function normalizeClaims(raw: unknown): EncounterId[] | null {
	if (!Array.isArray(raw)) {
		return null;
	}
	const saved = new Set(raw);
	return ENCOUNTER_IDS.filter((encounterId) => saved.has(encounterId));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
