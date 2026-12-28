import { getVillager, type VillagerContent } from './villageContent';
import { activeQuestStep, lineStepFor, type LineStep } from './quest';
import type { GameMode, GameState, HudDialogue, QuestProgress, VillagerId } from './types';

/** Practice lines are offered only once every quest step is done; earlier lines never change. */
export function practiceLinesFor(
	progress: QuestProgress,
	villager: VillagerContent
): string[] | null {
	return activeQuestStep(progress) === null ? (villager.practiceLines ?? null) : null;
}

/**
 * Precedence: active first-day step, then the open line step targeting this villager, then
 * practice lines, then the lines for after the first day, then ambient lines.
 */
export function dialogueLinesFor(
	progress: QuestProgress,
	villager: VillagerContent,
	lineStep: LineStep | null = null
): readonly string[] {
	const step = activeQuestStep(progress);
	if (step?.targetId !== villager.id) {
		if (lineStep) {
			return lineStep.step.lines ?? villager.questLines;
		}
		const laterLines = step === null ? villager.afterFirstDayLines : undefined;
		return practiceLinesFor(progress, villager) ?? laterLines ?? villager.ambientLines;
	}
	if (step.kind === 'receiveItem' && progress.stepProgress !== 0) {
		return villager.ambientLines;
	}
	return villager.questLines;
}

export function activeDialogueLine(state: GameState): HudDialogue | null {
	if (state.mode.kind !== 'dialogue') {
		return null;
	}
	const villager = getVillager(state.mode.villagerId);
	const lines = dialogueLinesFor(state.quest, villager, lineStepFor(state, villager.id));
	return {
		villagerId: state.mode.villagerId,
		speaker: villager.name,
		line: lines[Math.min(state.mode.lineIndex, lines.length - 1)],
		lineIndex: state.mode.lineIndex,
		lineCount: lines.length
	};
}

export type DialogueAdvance = {
	mode: GameMode;
	finishedVillagerId: VillagerId | null;
};

export function advanceDialogue(
	mode: GameMode,
	progress: QuestProgress,
	lineStep: LineStep | null = null
): DialogueAdvance | null {
	if (mode.kind !== 'dialogue') {
		return null;
	}
	const lines = dialogueLinesFor(progress, getVillager(mode.villagerId), lineStep);
	if (mode.lineIndex + 1 < lines.length) {
		return {
			mode: { kind: 'dialogue', villagerId: mode.villagerId, lineIndex: mode.lineIndex + 1 },
			finishedVillagerId: null
		};
	}
	return { mode: { kind: 'explore' }, finishedVillagerId: mode.villagerId };
}
