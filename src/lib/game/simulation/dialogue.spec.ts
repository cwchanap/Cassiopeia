import { describe, expect, it } from 'vitest';
import { createInitialGameState } from './state';
import {
	activeDialogueLine,
	advanceDialogue,
	dialogueLinesFor,
	practiceLinesFor
} from './dialogue';
import { lineStepFor, type LineStep } from './quest';
import { getVillager, QUEST_LINES, QUEST_STEPS } from './villageContent';
import type { GameMode } from './types';

describe('dialogueLinesFor', () => {
	it('uses quest lines only while the villager is the active step target', () => {
		const elder = getVillager('elder_shen');
		const lu = getVillager('senior_brother_lu');
		const quest = { stepIndex: 0, stepProgress: 0 };

		expect(dialogueLinesFor(quest, elder)).toBe(elder.questLines);
		expect(dialogueLinesFor(quest, lu)).toBe(lu.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 1, stepProgress: 0 }, elder)).toBe(elder.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 1, stepProgress: 0 }, lu)).toBe(lu.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 2, stepProgress: 0 }, lu)).toBe(lu.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 3, stepProgress: 0 }, lu)).toBe(lu.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 4, stepProgress: 0 }, lu)).toBe(lu.questLines);
		expect(dialogueLinesFor({ stepIndex: 5, stepProgress: 0 }, lu)).toBe(lu.practiceLines);
	});

	it('offers Lu practice lines only once every quest step is complete', () => {
		const lu = getVillager('senior_brother_lu');
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };

		expect(lu.practiceLines?.length).toBeGreaterThan(0);
		expect(practiceLinesFor(complete, lu)).toBe(lu.practiceLines);
		for (let stepIndex = 0; stepIndex < QUEST_STEPS.length; stepIndex += 1) {
			expect(practiceLinesFor({ stepIndex, stepProgress: 0 }, lu)).toBeNull();
		}
		expect(practiceLinesFor(complete, getVillager('elder_shen'))).toBeNull();
	});

	it('swaps a villager to their after-first-day lines once every quest step is complete', () => {
		const elder = getVillager('elder_shen');
		const villager = { ...elder, afterFirstDayLines: ['Later lesson one.', 'Later lesson two.'] };
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };

		expect(dialogueLinesFor(complete, villager)).toBe(villager.afterFirstDayLines);
		expect(dialogueLinesFor({ stepIndex: 1, stepProgress: 0 }, villager)).toBe(
			villager.ambientLines
		);
		// Unlike practice lines, finishing these starts no spar.
		expect(practiceLinesFor(complete, villager)).toBeNull();
	});

	it('keeps every other villager on ambient lines after quest completion', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };

		for (const villager of [
			getVillager('elder_shen'),
			getVillager('auntie_qin'),
			getVillager('old_zhu'),
			getVillager('peddler_wei')
		]) {
			expect(dialogueLinesFor(complete, villager)).toBe(villager.ambientLines);
		}
	});

	it('gives Auntie Qin her errand lines until the grant, then ambient lines only', () => {
		const qin = getVillager('auntie_qin');

		expect(dialogueLinesFor({ stepIndex: 0, stepProgress: 0 }, qin)).toBe(qin.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 1, stepProgress: 0 }, qin)).toBe(qin.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 2, stepProgress: 0 }, qin)).toBe(qin.questLines);
		expect(dialogueLinesFor({ stepIndex: 2, stepProgress: 1 }, qin)).toBe(qin.ambientLines);
		expect(dialogueLinesFor({ stepIndex: 3, stepProgress: 0 }, qin)).toBe(qin.ambientLines);
	});

	it('offers Peddler Wei ambient lines at every step because no step targets him', () => {
		const wei = getVillager('peddler_wei');

		for (let stepIndex = 0; stepIndex <= QUEST_STEPS.length; stepIndex += 1) {
			expect(dialogueLinesFor({ stepIndex, stepProgress: 0 }, wei)).toBe(wei.ambientLines);
			expect(dialogueLinesFor({ stepIndex, stepProgress: 1 }, wei)).toBe(wei.ambientLines);
		}
		expect(wei.ambientLines.length).toBeGreaterThan(0);
	});
});

describe('advanceDialogue', () => {
	it('returns the next line one call at a time and reports the villager on the last line', () => {
		const state = createInitialGameState();
		const elder = getVillager('elder_shen');
		state.mode = { kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 };

		const line = () => activeDialogueLine(state);
		expect(line()).toMatchObject({
			speaker: elder.name,
			line: elder.questLines[0],
			lineIndex: 0,
			lineCount: elder.questLines.length
		});

		for (let index = 1; index < elder.questLines.length; index++) {
			const result = advanceDialogue(state.mode, state.quest);
			expect(result).toEqual({
				mode: { kind: 'dialogue', villagerId: 'elder_shen', lineIndex: index },
				finishedVillagerId: null
			});
			state.mode = result!.mode;
			expect(line()?.line).toBe(elder.questLines[index]);
		}

		expect(advanceDialogue(state.mode, state.quest)).toEqual({
			mode: { kind: 'explore' },
			finishedVillagerId: 'elder_shen'
		});
	});

	it('does nothing outside dialogue mode', () => {
		const state = createInitialGameState();

		expect(advanceDialogue(state.mode, state.quest)).toBeNull();
		expect(state.mode).toEqual({ kind: 'explore' });
	});

	it('never mutates the mode it advances, so stepGame stays the only mutator', () => {
		const state = createInitialGameState();
		const mode = Object.freeze<GameMode>({
			kind: 'dialogue',
			villagerId: 'elder_shen',
			lineIndex: 0
		});

		const result = advanceDialogue(mode, state.quest);

		expect(mode).toEqual({ kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 });
		expect(result?.mode).toEqual({
			kind: 'dialogue',
			villagerId: 'elder_shen',
			lineIndex: 1
		});
	});
});

describe('quest line dialogue', () => {
	it('speaks the engaged line step over practice and ambient lines', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const lu = getVillager('senior_brother_lu');
		// Lu is the only villager with practice lines and no authored line targets him, so the
		// competing line step is a constructed fixture; the precedence lives in dialogueLinesFor.
		const lineStep: LineStep = {
			line: QUEST_LINES[0],
			stepIndex: 0,
			step: QUEST_LINES[0].steps[0]
		};

		expect(lineStep.step.lines?.length).toBeGreaterThan(0);
		expect(lu.practiceLines?.length).toBeGreaterThan(0);
		expect(dialogueLinesFor(complete, lu, lineStep)).toBe(lineStep.step.lines);
		expect(dialogueLinesFor(complete, lu)).toBe(lu.practiceLines);
	});

	it('counts the engaged line step in advanceDialogue', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const state = createInitialGameState();
		state.quest = complete;
		const shi = getVillager('brother_shi');
		const lineStep = lineStepFor(state, shi.id)!;
		const lines = lineStep.step.lines!;

		expect(
			advanceDialogue({ kind: 'dialogue', villagerId: shi.id, lineIndex: 0 }, complete, lineStep)
		).toEqual({
			mode: { kind: 'dialogue', villagerId: shi.id, lineIndex: 1 },
			finishedVillagerId: null
		});
		expect(
			advanceDialogue(
				{ kind: 'dialogue', villagerId: shi.id, lineIndex: lines.length - 1 },
				complete,
				lineStep
			)
		).toEqual({ mode: { kind: 'explore' }, finishedVillagerId: shi.id });
	});

	it('keeps active first-day quest lines ahead of any line step', () => {
		const elder = getVillager('elder_shen');
		const quest = { stepIndex: 0, stepProgress: 0 };
		// The bandits battle step targets Elder Shen with lines of its own; it stays locked
		// behind four companions, but the precedence under test is structural.
		const lineStep: LineStep = {
			line: QUEST_LINES[4],
			stepIndex: 0,
			step: QUEST_LINES[4].steps[0]
		};

		expect(lineStep.step.targetId).toBe(elder.id);
		expect(lineStep.step.lines?.length).toBeGreaterThan(0);
		expect(dialogueLinesFor(quest, elder, lineStep)).toBe(elder.questLines);
	});
});
