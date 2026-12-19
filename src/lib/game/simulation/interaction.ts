import { activeQuestStep, openQuestLines } from './quest';
import {
	getVillager,
	PRACTICE_DART,
	SHRINE_BELL,
	VILLAGERS,
	type VillagerContent
} from './villageContent';
import { distance, INTERACT_RANGE } from './world';
import type { GameState, InteractTarget, Vec2, VillagerId } from './types';

export type { InteractTarget };

export function villagerPosition(villagerId: VillagerId): Vec2 {
	return { ...getVillager(villagerId).position };
}

export function interactTargets(state: GameState): InteractTarget[] {
	const targets: InteractTarget[] = [];
	const step = activeQuestStep(state.quest);
	if (step?.kind === 'object' && step.targetId === SHRINE_BELL.id) {
		targets.push({ id: SHRINE_BELL.id, position: SHRINE_BELL.position });
	}
	for (const line of openQuestLines(state)) {
		const progress = state.questLines[line.id];
		const lineStep = line.steps[progress.stepIndex];
		if (lineStep?.kind !== 'collect') {
			continue;
		}
		const point = lineStep.points?.[progress.stepProgress];
		if (point) {
			targets.push({ id: PRACTICE_DART.id, position: point });
		}
	}
	for (const villager of VILLAGERS) {
		targets.push({ id: villager.id, position: villagerPosition(villager.id) });
	}
	return targets;
}

export function nearestInteractable<T extends InteractTarget>(
	targets: readonly T[],
	from: Vec2
): T | null {
	let nearest: T | null = null;
	let nearestDistance = INTERACT_RANGE;
	for (const target of targets) {
		const targetDistance = distance(from, target.position);
		if (targetDistance <= INTERACT_RANGE && (!nearest || targetDistance < nearestDistance)) {
			nearest = target;
			nearestDistance = targetDistance;
		}
	}
	return nearest;
}

export function nearestInteractTarget(state: GameState, from: Vec2): InteractTarget | null {
	return nearestInteractable(interactTargets(state), from);
}

/** Villagers only — a nearby collect point must never reach `getVillager` as a villager. */
export function nearestVillager(from: Vec2): VillagerContent | null {
	return nearestInteractable(VILLAGERS, from);
}
