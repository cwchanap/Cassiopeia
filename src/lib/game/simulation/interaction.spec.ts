import { describe, expect, it } from 'vitest';
import { distance, INTERACT_RANGE } from './world';
import { createInitialGameState } from './state';
import {
	interactTargets,
	nearestInteractable,
	nearestInteractTarget,
	nearestVillager,
	type InteractTarget
} from './interaction';
import { getVillager, QUEST_LINES, QUEST_STEPS, SHRINE_BELL, VILLAGERS } from './villageContent';
import { createInitialQuestLines } from './quest';

const elder = getVillager('elder_shen');
const lu = getVillager('senior_brother_lu');

function targets(): InteractTarget[] {
	return [
		{ id: elder.id, position: elder.position },
		{ id: lu.id, position: lu.position }
	];
}

describe('nearestInteractable', () => {
	it('returns the nearest target within range', () => {
		const nearLu = { x: lu.position.x + 0.4, z: lu.position.z };

		expect(nearestInteractable(targets(), nearLu)?.id).toBe('senior_brother_lu');
		expect(nearestInteractable(targets(), { x: -4.5, z: -3 })?.id).toBe('elder_shen');
	});

	it('resolves equal-distance ties by content order', () => {
		const tied: InteractTarget[] = [
			{ id: 'elder_shen', position: { x: 1, z: 0 } },
			{ id: 'senior_brother_lu', position: { x: -1, z: 0 } }
		];

		expect(nearestInteractable(tied, { x: 0, z: 0 })?.id).toBe('elder_shen');
		expect(nearestInteractable([...tied].reverse(), { x: 0, z: 0 })?.id).toBe('senior_brother_lu');
	});

	it('returns null when everything is out of range', () => {
		expect(nearestInteractable(targets(), { x: 20, z: 20 })).toBeNull();
		expect(nearestInteractable(targets(), { x: -2, z: -1.2 })).toBeNull();
	});

	it('includes a target exactly at the interact range edge', () => {
		const edge = { x: lu.position.x + INTERACT_RANGE, z: lu.position.z };

		expect(nearestInteractable([{ id: lu.id, position: lu.position }], edge)?.id).toBe(
			'senior_brother_lu'
		);
	});
});

describe('nearestVillager', () => {
	it('reads Lu at his authored village post', () => {
		expect(nearestVillager(lu.position)?.id).toBe('senior_brother_lu');
		expect(nearestVillager({ x: lu.position.x + 6, z: lu.position.z })).toBeNull();
	});

	it('locates Auntie Qin at her authored street post', () => {
		const qin = getVillager('auntie_qin');
		const beside = { x: qin.position.x - 0.5, z: qin.position.z };

		expect(nearestVillager(beside)?.id).toBe('auntie_qin');
	});

	it('never hands a nearby collect point to a villager', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 0 }
		};
		const dart = QUEST_LINES[0].steps[1].points![0];

		expect(nearestInteractTarget(state, { x: dart.x - 0.5, z: dart.z })?.id).toBe('practice_dart');
		expect(nearestVillager({ x: dart.x - 0.5, z: dart.z })).toBeNull();
	});
});

describe('interactTargets', () => {
	it('lists all nine stationary villagers at their authored posts', () => {
		const state = createInitialGameState();
		const targets = interactTargets(state);

		expect(VILLAGERS).toHaveLength(9);
		for (const villager of VILLAGERS) {
			const target = targets.find((entry) => entry.id === villager.id);
			expect(target?.position).toEqual(villager.position);
		}
	});

	it('adds the current dart point only while an open collect step runs', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		const darts = QUEST_LINES[0].steps[1].points!;

		// Before the errand starts, no dart targets exist.
		expect(interactTargets(state).some((target) => target.id === 'practice_dart')).toBe(false);

		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 1 }
		};
		const targets = interactTargets(state).filter((target) => target.id === 'practice_dart');
		expect(targets).toEqual([{ id: 'practice_dart', position: darts[1] }]);

		state.questLines = {
			...createInitialQuestLines(),
			mei_darts: { stepIndex: 2, stepProgress: 0 }
		};
		expect(interactTargets(state).some((target) => target.id === 'practice_dart')).toBe(false);
	});
});

describe('shrine bell target', () => {
	it('lists the bell first among eligible targets only while its step is active', () => {
		const state = createInitialGameState();
		expect(interactTargets(state).some((target) => target.id === 'shrine_bell')).toBe(false);

		state.quest = { stepIndex: 3, stepProgress: 0 };
		const targets = interactTargets(state);
		expect(targets[0]).toEqual({ id: 'shrine_bell', position: SHRINE_BELL.position });

		state.quest = { stepIndex: 4, stepProgress: 0 };
		expect(interactTargets(state).some((target) => target.id === 'shrine_bell')).toBe(false);
	});

	it('selects the bell within reach and never lets Old Zhu steal the interaction', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: 3, stepProgress: 0 };
		const zhu = getVillager('old_zhu');
		expect(distance(SHRINE_BELL.position, zhu.position)).toBeGreaterThan(INTERACT_RANGE * 2);

		for (const from of [SHRINE_BELL.position, { x: -44, z: -12.5 }, { x: -45.2, z: -14.4 }]) {
			expect(nearestInteractTarget(state, from)?.id).toBe('shrine_bell');
		}
	});

	it('offers only Old Zhu when the player is next to him and out of bell reach', () => {
		const state = createInitialGameState();
		state.quest = { stepIndex: 3, stepProgress: 0 };
		const zhu = getVillager('old_zhu');
		const beside = { x: zhu.position.x + 0.6, z: zhu.position.z };

		expect(nearestInteractTarget(state, beside)?.id).toBe('old_zhu');
		expect(nearestVillager(beside)?.id).toBe('old_zhu');
	});
});
