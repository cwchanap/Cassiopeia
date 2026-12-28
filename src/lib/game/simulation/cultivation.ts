import { msg } from '$lib/i18n/message';
import {
	DISCIPLES,
	MERIDIANS,
	MERIDIAN_POINT_COSTS,
	openPointCount,
	spentCultivation
} from './battle';
import type { DiscipleId, EncounterId, MeridianId, RosterEntry } from './battle';
import { accept, reject, type CommandResult } from './commandResult';
import type { QuestLineId } from './villageContent';

/**
 * Everything that earns cultivation; what the points cost is `MERIDIAN_POINT_COSTS`. First wins
 * and errands add up to 230 and one disciple's whole chart costs 280.
 */
export const CULTIVATION_REWARDS: {
	readonly firstWin: Readonly<Record<EncounterId, number>>;
	readonly repeatWin: number;
	/** Errands without a battle; an errand that ends in one is paid by its win. */
	readonly questLine: Readonly<Partial<Record<QuestLineId, number>>>;
} = {
	firstWin: {
		first_day_spar: 20,
		practice_spar: 30,
		shi_spar: 30,
		tao_pair_spar: 30,
		bandits_at_the_gate: 80
	},
	repeatWin: 5,
	questLine: { mei_darts: 20, lan_medicine: 20 }
};

/** The slices the commands change; GameState satisfies this structurally. */
export type CultivationProgress = {
	/** One pool for the whole squad. */
	cultivation: number;
	roster: RosterEntry[];
};

/**
 * Opens one point of a joined disciple's meridian. Naming the point keeps a repeated click from
 * buying the next one.
 */
export function openPoint(
	progress: CultivationProgress,
	discipleId: DiscipleId,
	meridianId: MeridianId,
	point: number
): CommandResult {
	const index = progress.roster.findIndex((entry) => entry.discipleId === discipleId);
	if (index < 0) {
		return reject(msg('{name} has not joined the sect', { name: DISCIPLES[discipleId].name }));
	}
	const { points } = MERIDIANS[meridianId];
	const target = points[point];
	if (!target) {
		return reject('Unknown point');
	}

	const entry = progress.roster[index];
	const count = openPointCount(entry.openPoints, meridianId);
	if (point < count) {
		return reject(msg('{point} is already open', { point: target.name }));
	}
	if (point > count) {
		return reject(msg('Open {point} first', { point: points[count].name }));
	}
	const cost = MERIDIAN_POINT_COSTS[point];
	if (progress.cultivation < cost) {
		return reject(msg('{point} needs {cost} cultivation', { point: target.name, cost }));
	}

	progress.cultivation -= cost;
	progress.roster[index] = {
		...entry,
		openPoints: { ...entry.openPoints, [meridianId]: count + 1 }
	};
	return accept(
		msg('{name} opened {point}', { name: DISCIPLES[discipleId].name, point: target.name })
	);
}

/** Closes every point of one disciple and returns all the cultivation they cost. */
export function resetPoints(progress: CultivationProgress, discipleId: DiscipleId): CommandResult {
	const { name } = DISCIPLES[discipleId];
	const index = progress.roster.findIndex((entry) => entry.discipleId === discipleId);
	const amount = spentCultivation(progress.roster[index]?.openPoints);
	if (amount === 0) {
		return reject(msg('{name} has no open points', { name }));
	}

	progress.cultivation += amount;
	const { discipleId: id, externalArtId, internalArtId } = progress.roster[index];
	progress.roster[index] = { discipleId: id, externalArtId, internalArtId };
	return accept(msg('{name} got {amount} cultivation back', { name, amount }));
}
