import {
	cloneItemProgress,
	createStarterItemProgress,
	parseItemProgress
} from '$lib/game/simulation/items';
import {
	DEFAULT_HERO_ROSTER,
	cloneRoster,
	parseRoster,
	type RosterEntry
} from '$lib/game/simulation/battle/squadContent';
import { createInitialQuest, normalizeQuestProgress } from '$lib/game/simulation/quest';
import type { ItemProgress, QuestProgress } from '$lib/game/simulation/types';

export const GAME_SAVE_KEY = 'cassiopeia.gameProgress.v3';

export type GameProgress = {
	items: ItemProgress;
	quest: QuestProgress;
	roster: RosterEntry[];
};

function getDefaultStorage(): Storage {
	return window.localStorage;
}

function createFreshGameProgress(): GameProgress {
	return {
		items: createStarterItemProgress(),
		quest: createInitialQuest(),
		roster: cloneRoster(DEFAULT_HERO_ROSTER)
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
		if (!items || !quest || !roster) {
			return createFreshGameProgress();
		}

		return { items, quest, roster };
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
				roster: cloneRoster(progress.roster)
			})
		);
		return true;
	} catch {
		return false;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
