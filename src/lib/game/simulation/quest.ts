import { DASH_MARKERS, QUEST_LINES, QUEST_STEPS, type QuestStep } from './villageContent';
import type { ItemId, MarkerProgress, QuestProgress, QuestTargetId, VillagerId } from './types';
import type { QuestLineId } from './villageContent';

export type QuestEvent =
	| { type: 'dialogueComplete'; villagerId: VillagerId }
	| { type: 'battleWon' }
	| { type: 'markerCrossed' }
	| { type: 'objectUsed'; targetId: QuestTargetId }
	| { type: 'quickSlotAssigned'; itemId: ItemId };

export function createInitialQuest(): QuestProgress {
	return { stepIndex: 0, stepProgress: 0 };
}

/** Fresh per-line progress; every line starts on its first authored step. */
export function createInitialQuestLines(): Record<QuestLineId, QuestProgress> {
	const questLines = {} as Record<QuestLineId, QuestProgress>;
	for (const line of QUEST_LINES) {
		questLines[line.id] = createInitialQuest();
	}
	return questLines;
}

/** Clones caller-supplied line progress so no state shares nested objects with its seed. */
export function cloneQuestLines(
	questLinesProgress: Record<QuestLineId, QuestProgress>
): Record<QuestLineId, QuestProgress> {
	const questLines = {} as Record<QuestLineId, QuestProgress>;
	for (const line of QUEST_LINES) {
		questLines[line.id] = { ...questLinesProgress[line.id] };
	}
	return questLines;
}

export function activeQuestStep(progress: QuestProgress): QuestStep | null {
	return QUEST_STEPS[progress.stepIndex] ?? null;
}

export function markerProgress(progress: QuestProgress): MarkerProgress | null {
	const step = activeQuestStep(progress);
	return step?.kind === 'dashMarkers'
		? { current: progress.stepProgress, total: DASH_MARKERS.length }
		: null;
}

export function advanceQuest(progress: QuestProgress, event: QuestEvent): QuestProgress {
	const step = activeQuestStep(progress);
	if (!step) {
		return progress;
	}

	let completed = false;
	let stepProgress = progress.stepProgress;
	switch (step.kind) {
		case 'talk':
			completed = event.type === 'dialogueComplete' && event.villagerId === step.targetId;
			break;
		case 'battle':
			completed = event.type === 'battleWon';
			break;
		case 'dashMarkers':
			if (event.type === 'markerCrossed') {
				stepProgress += 1;
				completed = stepProgress >= requiredStepEvents(step);
			}
			break;
		case 'object':
			completed = event.type === 'objectUsed' && event.targetId === step.targetId;
			break;
		case 'collect':
			if (event.type === 'objectUsed' && event.targetId === step.targetId) {
				stepProgress += 1;
				completed = stepProgress >= requiredStepEvents(step);
			}
			break;
		case 'receiveItem':
			if (event.type === 'dialogueComplete' && event.villagerId === step.targetId) {
				stepProgress = Math.max(stepProgress, 1);
			}
			if (
				event.type === 'quickSlotAssigned' &&
				event.itemId === step.grant?.itemId &&
				stepProgress === 1
			) {
				completed = true;
			}
			break;
	}

	if (completed) {
		return { stepIndex: progress.stepIndex + 1, stepProgress: 0 };
	}
	return stepProgress === progress.stepProgress
		? progress
		: { stepIndex: progress.stepIndex, stepProgress };
}

export function normalizeQuestProgress(raw: unknown): QuestProgress | null {
	if (!isRecord(raw)) {
		return null;
	}

	const { stepIndex, stepProgress } = raw;
	if (
		typeof stepIndex !== 'number' ||
		!Number.isInteger(stepIndex) ||
		typeof stepProgress !== 'number' ||
		!Number.isInteger(stepProgress)
	) {
		return null;
	}

	if (stepIndex < 0 || stepIndex > QUEST_STEPS.length || stepProgress < 0) {
		return null;
	}

	const step = QUEST_STEPS[stepIndex];
	if (!step) {
		return stepProgress === 0 ? { stepIndex, stepProgress: 0 } : null;
	}

	return stepProgress < requiredStepEvents(step) ? { stepIndex, stepProgress } : null;
}

function requiredStepEvents(step: QuestStep): number {
	switch (step.kind) {
		case 'talk':
		case 'object':
		case 'battle':
			return 1;
		case 'dashMarkers':
			return DASH_MARKERS.length;
		case 'receiveItem':
			return 2;
		case 'collect':
			return step.points?.length ?? 0;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
