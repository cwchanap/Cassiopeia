import { msg, type Message } from '$lib/i18n/message';
import { DISCIPLES, joinDisciple } from './battle';
import type { EncounterId } from './battle';
import { CULTIVATION_REWARDS } from './cultivation';
import {
	DASH_MARKERS,
	QUEST_LINES,
	QUEST_STEPS,
	type QuestLine,
	type QuestStep
} from './villageContent';
import type {
	GameState,
	ItemId,
	MarkerProgress,
	QuestProgress,
	QuestTargetId,
	Vec2,
	VillagerId
} from './types';
import type { QuestLineId } from './villageContent';

export type QuestEvent =
	| { type: 'dialogueComplete'; villagerId: VillagerId }
	| { type: 'battleWon'; encounterId: EncounterId }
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

/** The step-list primitive behind the first-day chain and every recruitment line. */
export function activeStep(steps: readonly QuestStep[], progress: QuestProgress): QuestStep | null {
	return steps[progress.stepIndex] ?? null;
}

export function advanceSteps(
	steps: readonly QuestStep[],
	progress: QuestProgress,
	event: QuestEvent
): QuestProgress {
	const step = activeStep(steps, progress);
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
			completed = event.type === 'battleWon' && event.encounterId === step.encounterId;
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

export function normalizeStepProgress(
	steps: readonly QuestStep[],
	raw: unknown
): QuestProgress | null {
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

	if (stepIndex < 0 || stepIndex > steps.length || stepProgress < 0) {
		return null;
	}

	const step = steps[stepIndex];
	if (!step) {
		return stepProgress === 0 ? { stepIndex, stepProgress: 0 } : null;
	}

	return stepProgress < requiredStepEvents(step) ? { stepIndex, stepProgress } : null;
}

/** First-day wrappers keep the single-chain callers and tests on their signatures. */
export function activeQuestStep(progress: QuestProgress): QuestStep | null {
	return activeStep(QUEST_STEPS, progress);
}

export function advanceQuest(progress: QuestProgress, event: QuestEvent): QuestProgress {
	return advanceSteps(QUEST_STEPS, progress, event);
}

export function normalizeQuestProgress(raw: unknown): QuestProgress | null {
	return normalizeStepProgress(QUEST_STEPS, raw);
}

export function markerProgress(progress: QuestProgress): MarkerProgress | null {
	const step = activeQuestStep(progress);
	return step?.kind === 'dashMarkers'
		? { current: progress.stepProgress, total: DASH_MARKERS.length }
		: null;
}

/** The open line step targeting one villager, or null when every matching line is closed. */
export type LineStep = { line: QuestLine; stepIndex: number; step: QuestStep };

export function isQuestLineOpen(line: QuestLine, state: GameState): boolean {
	const progress = state.questLines[line.id];
	if (!progress || progress.stepIndex >= line.steps.length) {
		return false;
	}
	const unlock = line.unlock;
	if (activeQuestStep(state.quest) !== null) {
		return false;
	}
	if (unlock.kind === 'companions' && state.roster.length - 1 < unlock.count) {
		return false;
	}
	return !(line.joins && state.roster.some((entry) => entry.discipleId === line.joins));
}

export function openQuestLines(state: GameState): QuestLine[] {
	return QUEST_LINES.filter((line) => isQuestLineOpen(line, state));
}

export function lineStepFor(state: GameState, villagerId: VillagerId): LineStep | null {
	for (const line of openQuestLines(state)) {
		const stepIndex = state.questLines[line.id].stepIndex;
		const step = line.steps[stepIndex];
		if (step && step.targetId === villagerId) {
			return { line, stepIndex, step };
		}
	}
	return null;
}

export type LineAdvance = { advanced: boolean; joinedName: string | null; cultivation: number };

/**
 * Applies the event to every open line's current step, mutating only `state.questLines`,
 * `state.roster` and `state.cultivation`. Every completing line joins its disciple and pays its
 * errand cultivation; the first joined name is enough for the single feedback channel, which
 * callers own.
 */
export function advanceOpenLines(state: GameState, event: QuestEvent): LineAdvance {
	let advanced = false;
	let joinedName: string | null = null;
	let cultivation = 0;
	for (const line of openQuestLines(state)) {
		const progress = state.questLines[line.id];
		const next = advanceSteps(line.steps, progress, event);
		if (next === progress) {
			continue;
		}
		state.questLines[line.id] = next;
		advanced = true;
		if (next.stepIndex < line.steps.length) {
			continue;
		}
		cultivation += CULTIVATION_REWARDS.questLine[line.id] ?? 0;
		if (line.joins) {
			state.roster = joinDisciple(state.roster, line.joins);
			joinedName ??= DISCIPLES[line.joins].name;
		}
	}
	state.cultivation += cultivation;
	return { advanced, joinedName, cultivation };
}

/** What a finished errand tells the player: who joined, what it paid, or both. */
export function lineAdvanceMessage({ joinedName, cultivation }: LineAdvance): Message | null {
	if (joinedName && cultivation > 0) {
		return msg('{name} joined the squad · +{amount} cultivation', {
			name: joinedName,
			amount: cultivation
		});
	}
	if (joinedName) {
		return msg('{name} joined the squad', { name: joinedName });
	}
	return cultivation > 0 ? msg('Cultivation +{amount}', { amount: cultivation }) : null;
}

export const FIRST_DAY_CHAIN_TITLE = 'First Day at the Sect';

/** The quest the HUD follows; derived from state each read and never saved. */
export type TrackedQuest = {
	chainId: 'first_day' | QuestLineId;
	chainTitle: string;
	stepIndex: number;
	stepCount: number;
	step: QuestStep;
};

function lineTracked(line: QuestLine, progress: QuestProgress): TrackedQuest | null {
	const step = line.steps[progress.stepIndex];
	if (!step) {
		return null;
	}
	return {
		chainId: line.id,
		chainTitle: line.title,
		stepIndex: progress.stepIndex,
		stepCount: line.steps.length,
		step
	};
}

export function trackedQuest(state: GameState): TrackedQuest | null {
	const firstDayStep = activeQuestStep(state.quest);
	if (firstDayStep) {
		return {
			chainId: 'first_day',
			chainTitle: FIRST_DAY_CHAIN_TITLE,
			stepIndex: state.quest.stepIndex,
			stepCount: QUEST_STEPS.length,
			step: firstDayStep
		};
	}
	if (state.mode.kind === 'dialogue') {
		const engaged = lineStepFor(state, state.mode.villagerId);
		if (engaged) {
			return lineTracked(engaged.line, state.questLines[engaged.line.id]);
		}
	}
	if (state.mode.kind === 'battle') {
		const encounterId = state.mode.session.encounterId;
		const engaged = openQuestLines(state).find((line) => {
			const step = line.steps[state.questLines[line.id].stepIndex];
			return step?.kind === 'battle' && step.encounterId === encounterId;
		});
		if (engaged) {
			return lineTracked(engaged, state.questLines[engaged.id]);
		}
	}
	const open = openQuestLines(state);
	const tracked =
		open.find((line) => {
			const progress = state.questLines[line.id];
			return progress.stepIndex > 0 || progress.stepProgress > 0;
		}) ?? open[0];
	return tracked ? lineTracked(tracked, state.questLines[tracked.id]) : null;
}

/** Pickup points of the tracked collect step that have not been collected yet, in order. */
export function collectPointsRemaining(state: GameState): readonly Vec2[] {
	const tracked = trackedQuest(state);
	if (!tracked || tracked.step.kind !== 'collect' || tracked.chainId === 'first_day') {
		return [];
	}
	const progress = state.questLines[tracked.chainId];
	return (tracked.step.points ?? []).slice(progress.stepProgress);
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
