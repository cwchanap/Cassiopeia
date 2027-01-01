import { detectLocale, isLocale, type Locale } from '$lib/i18n/translate';
import { CATALOG_ART_IDS, knownArts } from '$lib/game/simulation/arts';
import { cloneItemProgress, parseItemProgress } from '$lib/game/simulation/items';
import {
	ENCOUNTERS,
	PRACTICE_GRADES,
	cloneRoster,
	firstWinId,
	hasGrades,
	parseArtMastery,
	parseRoster,
	type EncounterId,
	type FirstWinId
} from '$lib/game/simulation/battle';
import {
	cloneQuestLines,
	normalizeQuestProgress,
	normalizeStepProgress
} from '$lib/game/simulation/quest';
import { createInitialGameState } from '$lib/game/simulation/state';
import { QUEST_LINES } from '$lib/game/simulation/villageContent';
import type { ArtId, GameProgress, GameState, QuestProgress } from '$lib/game/simulation/types';
import type { QuestLineId } from '$lib/game/simulation/villageContent';

export const GAME_SAVE_KEY = 'cassiopeia.gameProgress.v6';

export const AUDIO_SETTINGS_KEY = 'cassiopeia.audioSettings.v1';

/** Player-controlled audio preferences, persisted separately from gameplay progress. */
export type AudioSettings = {
	muted: boolean;
	/** Master gain in the 0..1 range, applied beneath the controller's fixed channel gains. */
	volume: number;
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = { muted: false, volume: 0.7 };

/** Rejects non-finite volumes and clamps the rest into the 0..1 range. */
function clampVolume(raw: unknown): number {
	if (typeof raw !== 'number' || !Number.isFinite(raw)) {
		return DEFAULT_AUDIO_SETTINGS.volume;
	}
	return Math.min(1, Math.max(0, raw));
}

/** Malformed or unavailable storage yields the defaults; a bad field falls back on its own. */
export function loadAudioSettings(storage?: Storage): AudioSettings {
	try {
		const raw = (storage ?? getDefaultStorage()).getItem(AUDIO_SETTINGS_KEY);
		if (!raw) {
			return { ...DEFAULT_AUDIO_SETTINGS };
		}
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) {
			return { ...DEFAULT_AUDIO_SETTINGS };
		}
		return {
			muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_AUDIO_SETTINGS.muted,
			volume: clampVolume(parsed.volume)
		};
	} catch {
		return { ...DEFAULT_AUDIO_SETTINGS };
	}
}

/** Normalizes before writing so stored values always parse; failed writes report false. */
export function saveAudioSettings(settings: AudioSettings, storage?: Storage): boolean {
	try {
		(storage ?? getDefaultStorage()).setItem(
			AUDIO_SETTINGS_KEY,
			JSON.stringify({
				muted: settings.muted === true,
				volume: clampVolume(settings.volume)
			})
		);
		return true;
	} catch {
		return false;
	}
}

export const LOCALE_KEY = 'cassiopeia.locale.v1';

/** The player's saved language, or the browser's when nothing valid is stored. */
export function loadLocale(languages: readonly string[], storage?: Storage): Locale {
	try {
		const saved = (storage ?? getDefaultStorage()).getItem(LOCALE_KEY);
		if (isLocale(saved)) {
			return saved;
		}
	} catch {
		// Unavailable storage falls through to the browser language.
	}
	return detectLocale(languages);
}

export function saveLocale(locale: Locale, storage?: Storage): boolean {
	try {
		(storage ?? getDefaultStorage()).setItem(LOCALE_KEY, locale);
		return true;
	} catch {
		return false;
	}
}

const FIRST_WIN_IDS: FirstWinId[] = (Object.keys(ENCOUNTERS) as EncounterId[]).flatMap((id) =>
	hasGrades(id) ? PRACTICE_GRADES.map(({ grade }) => firstWinId(id, grade)) : [id]
);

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
		cultivation: state.cultivation,
		quest: { ...state.quest },
		questLines: cloneQuestLines(state.questLines),
		roster: state.roster.map((entry) => ({
			...entry,
			...(entry.openPoints && { openPoints: { ...entry.openPoints } })
		})),
		learnedArtIds: [...state.learnedArtIds],
		seenArtIds: [...state.seenArtIds],
		artMastery: { ...state.artMastery },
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
		const { cultivation } = parsed;
		const quest = normalizeQuestProgress(parsed.quest);
		const questLines = parseQuestLines(parsed.questLines);
		const roster = parseRoster(parsed.roster);
		const learnedArtIds = normalizeArtIds(parsed.learnedArtIds);
		const seenArtIds = normalizeArtIds(parsed.seenArtIds);
		const artMastery = parseArtMastery(parsed.artMastery);
		const firstWinsClaimed = normalizeClaims(parsed.firstWinsClaimed);
		if (
			!items ||
			!isCultivation(cultivation) ||
			!quest ||
			!questLines ||
			!roster ||
			!learnedArtIds ||
			!seenArtIds ||
			!artMastery ||
			!firstWinsClaimed
		) {
			return createFreshGameProgress();
		}

		const known = knownArts(roster, learnedArtIds);
		const equippedEverywhere = roster.every(
			(entry) => known.has(entry.externalArtId) && known.has(entry.internalArtId)
		);
		const masteredKnown = Object.keys(artMastery).every((artId) => known.has(artId as ArtId));
		if (!equippedEverywhere || !masteredKnown) {
			return createFreshGameProgress();
		}

		return {
			items,
			cultivation,
			quest,
			questLines,
			roster,
			learnedArtIds,
			seenArtIds,
			artMastery,
			firstWinsClaimed
		};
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
				cultivation: progress.cultivation,
				quest: {
					stepIndex: progress.quest.stepIndex,
					stepProgress: progress.quest.stepProgress
				},
				questLines: cloneQuestLines(progress.questLines),
				roster: cloneRoster(progress.roster),
				learnedArtIds: [...progress.learnedArtIds],
				seenArtIds: [...progress.seenArtIds],
				artMastery: { ...progress.artMastery },
				firstWinsClaimed: [...progress.firstWinsClaimed]
			})
		);
		return true;
	} catch {
		return false;
	}
}

function isCultivation(raw: unknown): raw is number {
	return Number.isSafeInteger(raw) && (raw as number) >= 0;
}

/** Keeps only catalog arts, in stable catalog order; unknown IDs are dropped, repeats deduped. */
function normalizeArtIds(raw: unknown): ArtId[] | null {
	if (!Array.isArray(raw)) {
		return null;
	}
	const saved = new Set(raw);
	return CATALOG_ART_IDS.filter((artId) => saved.has(artId));
}

/** Keeps only catalog first wins regardless of reward kind, deduped in catalog order. */
function normalizeClaims(raw: unknown): FirstWinId[] | null {
	if (!Array.isArray(raw)) {
		return null;
	}
	const saved = new Set(raw);
	return FIRST_WIN_IDS.filter((id) => saved.has(id));
}

/** Every authored line must parse; a missing or invalid line rejects the whole save. */
function parseQuestLines(raw: unknown): Record<QuestLineId, QuestProgress> | null {
	if (!isRecord(raw)) {
		return null;
	}
	const questLines = {} as Record<QuestLineId, QuestProgress>;
	for (const line of QUEST_LINES) {
		const progress = normalizeStepProgress(line.steps, raw[line.id]);
		if (!progress) {
			return null;
		}
		questLines[line.id] = progress;
	}
	return questLines;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
