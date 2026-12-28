import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import { createInitialGameState } from './state';
import { QUEST_LINES, QUEST_STEPS } from './villageContent';
import {
	activeQuestStep,
	advanceOpenLines,
	advanceQuest,
	advanceSteps,
	collectPointsRemaining,
	createInitialQuest,
	createInitialQuestLines,
	isQuestLineOpen,
	lineAdvanceMessage,
	lineStepFor,
	normalizeQuestProgress,
	openQuestLines,
	trackedQuest
} from './quest';
import { cloneRoster } from './battle';
import type { BattleSession, GameState, QuestProgress } from './types';
import type { RosterEntry } from './battle';

describe('quest progress', () => {
	it('starts on the first authored step', () => {
		const quest = createInitialQuest();

		expect(quest).toEqual({ stepIndex: 0, stepProgress: 0 });
		expect(activeQuestStep(quest)?.id).toBe('pay_respects');
	});

	it('advances the talk step only when the target villager finishes talking', () => {
		const quest = createInitialQuest();

		const wrongVillager = advanceQuest(quest, {
			type: 'dialogueComplete',
			villagerId: 'senior_brother_lu'
		});
		expect(wrongVillager.stepIndex).toBe(0);

		const next = advanceQuest(quest, { type: 'dialogueComplete', villagerId: 'elder_shen' });
		expect(next.stepIndex).toBe(1);
		expect(next.stepProgress).toBe(0);
		expect(activeQuestStep(next)?.id).toBe('lightness_training');
	});

	it('ignores events that do not match the active step kind', () => {
		const quest = createInitialQuest();

		expect(
			advanceQuest(quest, { type: 'battleWon', encounterId: 'first_day_spar' }).stepIndex
		).toBe(0);
		expect(advanceQuest(quest, { type: 'markerCrossed' }).stepIndex).toBe(0);

		const atSpar = { stepIndex: 4, stepProgress: 0 };
		expect(
			advanceQuest(atSpar, { type: 'dialogueComplete', villagerId: 'senior_brother_lu' }).stepIndex
		).toBe(4);
		expect(
			advanceQuest(atSpar, { type: 'dialogueComplete', villagerId: 'elder_shen' }).stepIndex
		).toBe(4);
	});

	it('counts ordered marker crossings and advances after the third', () => {
		const atMarkers = { stepIndex: 1, stepProgress: 0 };

		expect(advanceQuest(atMarkers, { type: 'battleWon', encounterId: 'practice_spar' })).toEqual(
			atMarkers
		);
		expect(advanceQuest(atMarkers, { type: 'dialogueComplete', villagerId: 'elder_shen' })).toEqual(
			atMarkers
		);

		const first = advanceQuest(atMarkers, { type: 'markerCrossed' });
		expect(first).toEqual({ stepIndex: 1, stepProgress: 1 });

		const second = advanceQuest(first, { type: 'markerCrossed' });
		expect(second).toEqual({ stepIndex: 1, stepProgress: 2 });

		const done = advanceQuest(second, { type: 'markerCrossed' });
		expect(done).toEqual({ stepIndex: 2, stepProgress: 0 });
		expect(activeQuestStep(done)?.id).toBe('fetch_medicine');
	});

	it('stages the medicine grant on dialogue then completes on a matching quick-slot assignment', () => {
		const atMedicine = { stepIndex: 2, stepProgress: 0 };
		const step = QUEST_STEPS[2];
		expect(step.id).toBe('fetch_medicine');
		expect(step.grant).toEqual({ itemId: 'lesser_healing_pill', count: 2 });

		expect(advanceQuest(atMedicine, { type: 'battleWon', encounterId: 'practice_spar' })).toEqual(
			atMedicine
		);
		expect(advanceQuest(atMedicine, { type: 'markerCrossed' })).toEqual(atMedicine);
		expect(
			advanceQuest(atMedicine, { type: 'dialogueComplete', villagerId: 'senior_brother_lu' })
		).toEqual(atMedicine);
		expect(
			advanceQuest(atMedicine, {
				type: 'quickSlotAssigned',
				itemId: 'lesser_healing_pill'
			})
		).toEqual(atMedicine);

		const granted = advanceQuest(atMedicine, {
			type: 'dialogueComplete',
			villagerId: 'auntie_qin'
		});
		expect(granted).toEqual({ stepIndex: 2, stepProgress: 1 });

		const grantedAgain = advanceQuest(granted, {
			type: 'dialogueComplete',
			villagerId: 'auntie_qin'
		});
		expect(grantedAgain).toEqual({ stepIndex: 2, stepProgress: 1 });

		expect(advanceQuest(granted, { type: 'quickSlotAssigned', itemId: 'lesser_qi_pill' })).toEqual(
			granted
		);
		expect(advanceQuest(granted, { type: 'quickSlotAssigned', itemId: 'training_sword' })).toEqual(
			granted
		);

		const done = advanceQuest(granted, {
			type: 'quickSlotAssigned',
			itemId: 'lesser_healing_pill'
		});
		expect(done).toEqual({ stepIndex: 3, stepProgress: 0 });
		expect(activeQuestStep(done)?.id).toBe('ring_shrine_bell');
	});
	it('rings the shrine bell only while its step is active', () => {
		const atBell = { stepIndex: 3, stepProgress: 0 };
		expect(QUEST_STEPS[3].id).toBe('ring_shrine_bell');

		expect(advanceQuest(atBell, { type: 'battleWon', encounterId: 'practice_spar' })).toEqual(
			atBell
		);
		expect(advanceQuest(atBell, { type: 'markerCrossed' })).toEqual(atBell);
		expect(advanceQuest(atBell, { type: 'dialogueComplete', villagerId: 'old_zhu' })).toEqual(
			atBell
		);
		expect(advanceQuest(atBell, { type: 'objectUsed', targetId: 'gate_markers' })).toEqual(atBell);
		expect(
			advanceQuest(
				{ stepIndex: 0, stepProgress: 0 },
				{ type: 'objectUsed', targetId: 'shrine_bell' }
			).stepIndex
		).toBe(0);

		const done = advanceQuest(atBell, { type: 'objectUsed', targetId: 'shrine_bell' });
		expect(done).toEqual({ stepIndex: 4, stepProgress: 0 });
		expect(activeQuestStep(done)?.id).toBe('spar');
	});

	it('completes the quest on the battle win and stays complete', () => {
		const atSpar = { stepIndex: 4, stepProgress: 0 };

		const done = advanceQuest(atSpar, { type: 'battleWon', encounterId: 'first_day_spar' });
		expect(done.stepIndex).toBe(QUEST_STEPS.length);
		expect(activeQuestStep(done)).toBeNull();

		const stillDone = advanceQuest(done, { type: 'battleWon', encounterId: 'first_day_spar' });
		expect(stillDone.stepIndex).toBe(QUEST_STEPS.length);
	});
});

describe('normalizeQuestProgress', () => {
	it('accepts in-bounds progress for the authored steps', () => {
		expect(normalizeQuestProgress({ stepIndex: 0, stepProgress: 0 })).toEqual({
			stepIndex: 0,
			stepProgress: 0
		});
		expect(normalizeQuestProgress({ stepIndex: 1, stepProgress: 0 })).toEqual({
			stepIndex: 1,
			stepProgress: 0
		});
		expect(normalizeQuestProgress({ stepIndex: 1, stepProgress: 2 })).toEqual({
			stepIndex: 1,
			stepProgress: 2
		});
		expect(normalizeQuestProgress({ stepIndex: 2, stepProgress: 0 })).toEqual({
			stepIndex: 2,
			stepProgress: 0
		});
		expect(normalizeQuestProgress({ stepIndex: 2, stepProgress: 1 })).toEqual({
			stepIndex: 2,
			stepProgress: 1
		});
		expect(normalizeQuestProgress({ stepIndex: 3, stepProgress: 0 })).toEqual({
			stepIndex: 3,
			stepProgress: 0
		});
		expect(normalizeQuestProgress({ stepIndex: 4, stepProgress: 0 })).toEqual({
			stepIndex: 4,
			stepProgress: 0
		});
	});

	it('accepts quest completion only with zero step progress', () => {
		expect(normalizeQuestProgress({ stepIndex: QUEST_STEPS.length, stepProgress: 0 })).toEqual({
			stepIndex: QUEST_STEPS.length,
			stepProgress: 0
		});
		expect(normalizeQuestProgress({ stepIndex: QUEST_STEPS.length, stepProgress: 1 })).toBeNull();
	});

	it('rejects progress the active step cannot produce', () => {
		expect(normalizeQuestProgress({ stepIndex: 0, stepProgress: 1 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 1, stepProgress: 3 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 2, stepProgress: 2 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 3, stepProgress: 1 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 4, stepProgress: 1 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 0, stepProgress: -1 })).toBeNull();
	});

	it('rejects malformed and out-of-bounds data', () => {
		expect(normalizeQuestProgress(null)).toBeNull();
		expect(normalizeQuestProgress('{"stepIndex":0,"stepProgress":0}')).toBeNull();
		expect(normalizeQuestProgress([0, 0])).toBeNull();
		expect(normalizeQuestProgress({})).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 0 })).toBeNull();
		expect(normalizeQuestProgress({ stepProgress: 0 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: '1', stepProgress: 0 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: 0.5, stepProgress: 0 })).toBeNull();
		expect(normalizeQuestProgress({ stepIndex: -1, stepProgress: 0 })).toBeNull();
		expect(
			normalizeQuestProgress({ stepIndex: QUEST_STEPS.length + 1, stepProgress: 0 })
		).toBeNull();
	});
});

describe('createInitialQuestLines', () => {
	it('opens a fresh progress entry for every authored line', () => {
		const questLines = createInitialQuestLines();

		expect(Object.keys(questLines).sort()).toEqual(QUEST_LINES.map((line) => line.id).sort());
		for (const line of QUEST_LINES) {
			expect(questLines[line.id]).toEqual({ stepIndex: 0, stepProgress: 0 });
		}
	});
});

describe('quest line content', () => {
	it('never makes one villager the talk or battle target of two quest lines', () => {
		const linesByTarget = new Map<string, Set<string>>();
		for (const line of QUEST_LINES) {
			for (const step of line.steps) {
				if (step.kind !== 'talk' && step.kind !== 'battle') continue;
				const owners = linesByTarget.get(step.targetId) ?? new Set<string>();
				owners.add(line.id);
				linesByTarget.set(step.targetId, owners);
			}
		}
		for (const [targetId, lineIds] of linesByTarget) {
			expect([...lineIds], targetId).toHaveLength(1);
		}
		// Mei is targeted twice within her own errand, so the guard only spans lines.
		expect(linesByTarget.get('junior_sister_mei')).toEqual(new Set(['mei_darts']));
	});

	it('authors an encounterId on every battle step and points on every collect step', () => {
		for (const line of QUEST_LINES) {
			for (const step of line.steps) {
				if (step.kind === 'battle') {
					expect(step.encounterId, `${line.id}/${step.id}`).toBeTruthy();
				}
				if (step.kind === 'collect') {
					expect(step.points?.length ?? 0, `${line.id}/${step.id}`).toBeGreaterThan(0);
				}
			}
		}
		expect(QUEST_STEPS.find((step) => step.id === 'spar')?.encounterId).toBe('first_day_spar');
	});

	it('keeps every step-title hanzi inside the shipped font subset', () => {
		const allowed = new Set(['梅', '石', '岚', '陶', '敌']);
		for (const line of QUEST_LINES) {
			for (const step of line.steps) {
				for (const char of step.title) {
					if (!/[\u4e00-\u9fff]/.test(char)) continue;
					expect(allowed.has(char), `${line.id}/${step.id}: ${step.title}`).toBe(true);
				}
			}
		}
	});
});

function lineState(
	quest: QuestProgress,
	roster: readonly RosterEntry[] | null = null,
	mode: GameState['mode'] = { kind: 'explore' }
): GameState {
	const state = createInitialGameState();
	state.quest = quest;
	if (roster) state.roster = cloneRoster(roster);
	state.mode = mode;
	return state;
}

describe('advanceSteps', () => {
	it('counts collect pickups in order and completes the step at three', () => {
		const mei = QUEST_LINES.find((line) => line.id === 'mei_darts')!;
		const atCollect = { stepIndex: 1, stepProgress: 0 };

		expect(advanceSteps(mei.steps, atCollect, { type: 'markerCrossed' })).toEqual(atCollect);
		expect(
			advanceSteps(mei.steps, atCollect, { type: 'objectUsed', targetId: 'shrine_bell' })
		).toEqual(atCollect);

		const first = advanceSteps(mei.steps, atCollect, {
			type: 'objectUsed',
			targetId: 'practice_dart'
		});
		expect(first).toEqual({ stepIndex: 1, stepProgress: 1 });

		const second = advanceSteps(mei.steps, first, {
			type: 'objectUsed',
			targetId: 'practice_dart'
		});
		expect(second).toEqual({ stepIndex: 1, stepProgress: 2 });

		const done = advanceSteps(mei.steps, second, {
			type: 'objectUsed',
			targetId: 'practice_dart'
		});
		expect(done).toEqual({ stepIndex: 2, stepProgress: 0 });
		expect(advanceSteps(mei.steps, done, { type: 'objectUsed', targetId: 'practice_dart' })).toBe(
			done
		);
	});

	it('completes a battle step only for its authored encounter', () => {
		const atSpar = { stepIndex: 4, stepProgress: 0 };

		expect(
			advanceSteps(QUEST_STEPS, atSpar, { type: 'battleWon', encounterId: 'shi_spar' })
		).toEqual(atSpar);
		expect(
			advanceSteps(QUEST_STEPS, atSpar, { type: 'battleWon', encounterId: 'practice_spar' })
		).toEqual(atSpar);
		expect(
			advanceSteps(QUEST_STEPS, atSpar, { type: 'battleWon', encounterId: 'first_day_spar' })
		).toEqual({ stepIndex: 5, stepProgress: 0 });
	});
});

describe('quest line unlocks', () => {
	it('keeps every errand closed before the first day completes and open after it', () => {
		const fresh = lineState({ stepIndex: 0, stepProgress: 0 });
		const complete = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });

		for (const line of QUEST_LINES.filter((entry) => entry.unlock.kind === 'firstDayComplete')) {
			expect(isQuestLineOpen(line, fresh), line.id).toBe(false);
			expect(isQuestLineOpen(line, complete), line.id).toBe(true);
		}
		expect(isQuestLineOpen(QUEST_LINES[4], fresh)).toBe(false);
		expect(isQuestLineOpen(QUEST_LINES[4], complete)).toBe(false);
	});

	it('closes an errand once its disciple has joined', () => {
		const complete = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		const mei = QUEST_LINES[0];
		expect(isQuestLineOpen(mei, complete)).toBe(true);

		const joined = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 }, [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'mei', externalArtId: 'willow_darts', internalArtId: 'flowing_cloud_steps' }
		]);
		expect(isQuestLineOpen(mei, joined)).toBe(false);
	});

	it('keeps the bandits line closed at three companions and open at four', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const bandits = QUEST_LINES[4];

		const three = lineState(complete, [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'lu', externalArtId: 'flowing_water_sabre', internalArtId: 'iron_body' },
			{ discipleId: 'mei', externalArtId: 'willow_darts', internalArtId: 'flowing_cloud_steps' },
			{ discipleId: 'shi', externalArtId: 'monk_staff', internalArtId: 'iron_body' }
		]);
		expect(isQuestLineOpen(bandits, three)).toBe(false);

		const four = lineState(complete, [
			...cloneRoster(three.roster),
			{ discipleId: 'lan', externalArtId: 'cotton_palm', internalArtId: 'sect_breathing' }
		]);
		expect(isQuestLineOpen(bandits, four)).toBe(true);
	});

	it('keeps companion-gated lines closed while the first day is active', () => {
		const bandits = QUEST_LINES[4];
		const state = lineState({ stepIndex: 0, stepProgress: 0 }, [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'lu', externalArtId: 'flowing_water_sabre', internalArtId: 'iron_body' },
			{ discipleId: 'mei', externalArtId: 'willow_darts', internalArtId: 'flowing_cloud_steps' },
			{ discipleId: 'shi', externalArtId: 'monk_staff', internalArtId: 'iron_body' },
			{ discipleId: 'lan', externalArtId: 'cotton_palm', internalArtId: 'sect_breathing' }
		]);

		expect(isQuestLineOpen(bandits, state)).toBe(false);
		expect(openQuestLines(state).map((line) => line.id)).not.toContain('bandits_at_the_gate');
		expect(lineStepFor(state, 'elder_shen')).toBeNull();
	});

	it('treats a completed line as closed forever', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		state.questLines = {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: QUEST_LINES[4].steps.length, stepProgress: 0 }
		};
		expect(isQuestLineOpen(QUEST_LINES[4], state)).toBe(false);
		expect(openQuestLines(state).map((line) => line.id)).toEqual([
			'mei_darts',
			'shi_spar',
			'lan_medicine',
			'tao_pair_spar'
		]);
	});
});

describe('lineAdvanceMessage', () => {
	it.each([
		{
			joinedName: 'Brother Shi',
			cultivation: 20,
			text: 'Brother Shi joined the squad · +20 cultivation'
		},
		{ joinedName: 'Brother Shi', cultivation: 0, text: 'Brother Shi joined the squad' },
		{ joinedName: null, cultivation: 20, text: 'Cultivation +20' }
	])('says "$text"', ({ joinedName, cultivation, text }) => {
		expect(english(lineAdvanceMessage({ advanced: true, joinedName, cultivation })!)).toBe(text);
	});

	it('says nothing when a line only moves on', () => {
		expect(lineAdvanceMessage({ advanced: true, joinedName: null, cultivation: 0 })).toBeNull();
	});
});

describe('advanceOpenLines', () => {
	it('advances the matching line and joins its disciple on completion', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });

		const miss = advanceOpenLines(state, {
			type: 'dialogueComplete',
			villagerId: 'elder_shen'
		});
		expect(miss).toEqual({ advanced: false, joinedName: null, cultivation: 0 });

		const talked = advanceOpenLines(state, {
			type: 'dialogueComplete',
			villagerId: 'junior_sister_mei'
		});
		expect(talked).toEqual({ advanced: true, joinedName: null, cultivation: 0 });
		expect(state.questLines.mei_darts).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero']);

		const won = advanceOpenLines(state, { type: 'battleWon', encounterId: 'shi_spar' });
		expect(won).toEqual({ advanced: true, joinedName: 'Brother Shi', cultivation: 0 });
		expect(state.questLines.shi_spar).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'shi']);
		expect(isQuestLineOpen(QUEST_LINES[1], state)).toBe(false);
	});

	it('joins every disciple when one event completes multiple lines', () => {
		const shiStep = QUEST_LINES[1].steps[0];
		const taoStep = QUEST_LINES[3].steps[0];
		const taoEncounter = taoStep.encounterId;
		taoStep.encounterId = shiStep.encounterId;
		try {
			const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });

			const won = advanceOpenLines(state, { type: 'battleWon', encounterId: 'shi_spar' });

			expect(won).toEqual({ advanced: true, joinedName: 'Brother Shi', cultivation: 0 });
			expect(state.questLines.shi_spar).toEqual({ stepIndex: 1, stepProgress: 0 });
			expect(state.questLines.tao_pair_spar).toEqual({ stepIndex: 1, stepProgress: 0 });
			expect(state.roster.map((entry) => entry.discipleId)).toEqual(['hero', 'shi', 'tao']);
		} finally {
			taoStep.encounterId = taoEncounter;
		}
	});

	it('never touches closed lines', () => {
		const fresh = lineState({ stepIndex: 0, stepProgress: 0 });
		const before = structuredClone(fresh.questLines);

		advanceOpenLines(fresh, {
			type: 'dialogueComplete',
			villagerId: 'junior_sister_mei'
		});

		expect(fresh.questLines).toEqual(before);
		expect(fresh.roster.map((entry) => entry.discipleId)).toEqual(['hero']);
	});
});

describe('lineStepFor', () => {
	it('returns the open line step targeting the villager and null otherwise', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });

		const engaged = lineStepFor(state, 'brother_shi');
		expect(engaged?.line.id).toBe('shi_spar');
		expect(engaged?.step.kind).toBe('battle');
		expect(engaged?.step.encounterId).toBe('shi_spar');
		expect(lineStepFor(state, 'elder_shen')).toBeNull();

		state.quest = { stepIndex: 0, stepProgress: 0 };
		expect(lineStepFor(state, 'brother_shi')).toBeNull();
	});
});

describe('trackedQuest', () => {
	it('follows the first-day chain while it is active', () => {
		const state = lineState({ stepIndex: 2, stepProgress: 1 });

		expect(trackedQuest(state)).toEqual({
			chainId: 'first_day',
			chainTitle: 'First Day at the Sect',
			stepIndex: 2,
			stepCount: QUEST_STEPS.length,
			step: QUEST_STEPS[2]
		});
	});

	it('falls back to the first open line once the first day is complete', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });

		const tracked = trackedQuest(state);
		expect(tracked?.chainId).toBe('mei_darts');
		expect(tracked?.chainTitle).toBe("Junior Sister Mei's Darts");
		expect(tracked?.stepIndex).toBe(0);
		expect(tracked?.stepCount).toBe(3);
	});

	it('prefers the line in progress and then the one the dialogue engages', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const state = lineState(complete);
		state.questLines = {
			...createInitialQuestLines(),
			shi_spar: { stepIndex: 0, stepProgress: 0 },
			mei_darts: { stepIndex: 1, stepProgress: 2 }
		};

		// Mei is already in progress, so she outranks the untouched Shi line.
		expect(trackedQuest(state)?.chainId).toBe('mei_darts');

		// Talking to Shi engages his line even while Mei stays in progress.
		state.mode = { kind: 'dialogue', villagerId: 'brother_shi', lineIndex: 0 };
		expect(trackedQuest(state)?.chainId).toBe('shi_spar');
	});

	it('prefers the open line whose battle step matches the current encounter', () => {
		const complete = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const state = lineState(complete);
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 1 }
		};
		state.mode = {
			kind: 'battle',
			session: { phase: 'combat', encounterId: 'shi_spar' } as unknown as BattleSession
		};

		expect(trackedQuest(state)?.chainId).toBe('shi_spar');
	});

	it('returns null when the first day is done and every line is closed', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 }, [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'lu', externalArtId: 'flowing_water_sabre', internalArtId: 'iron_body' },
			{ discipleId: 'mei', externalArtId: 'willow_darts', internalArtId: 'flowing_cloud_steps' },
			{ discipleId: 'shi', externalArtId: 'monk_staff', internalArtId: 'iron_body' },
			{ discipleId: 'lan', externalArtId: 'cotton_palm', internalArtId: 'sect_breathing' },
			{ discipleId: 'tao', externalArtId: 'vanguard_spear', internalArtId: 'flowing_cloud_steps' }
		]);
		state.questLines = {
			...createInitialQuestLines(),
			bandits_at_the_gate: { stepIndex: 1, stepProgress: 0 }
		};

		expect(openQuestLines(state)).toEqual([]);
		expect(trackedQuest(state)).toBeNull();
	});

	it('lists the remaining collect points of the tracked collect step', () => {
		const state = lineState({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(collectPointsRemaining(state)).toEqual([]);

		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 2 }
		};
		const mei = QUEST_LINES[0];
		expect(collectPointsRemaining(state)).toEqual([mei.steps[1].points![2]]);
	});
});
