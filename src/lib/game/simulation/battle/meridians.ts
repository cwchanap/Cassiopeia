import { deepFreeze } from './content';
import type { FighterPassives } from './types';

export type MeridianId = 'conception' | 'governing' | 'pericardium' | 'kidney';

/** The stat every point of one meridian raises. */
export type MeridianStat = 'maxQi' | 'maxHealth' | 'power' | 'agility';

export type MeridianPoint = {
	readonly name: string;
	readonly hanzi: string;
	/** Added to the meridian's stat while the point is open. */
	readonly bonus: number;
};

/** What a whole open meridian changes; a percentage replaces or multiplies the plain rule. */
export type MeridianEffect = Partial<
	Pick<FighterPassives, 'gatherBonus' | 'damageTakenPercent' | 'counterPercent'>
>;

export type Meridian = {
	readonly id: MeridianId;
	readonly name: string;
	readonly hanzi: string;
	readonly stat: MeridianStat;
	/** Points open in this order only. */
	readonly points: readonly [MeridianPoint, MeridianPoint, MeridianPoint];
	/** The full-meridian effect in the scroll's words. */
	readonly description: string;
	readonly effect: MeridianEffect;
};

/** Cultivation for the first, second and third point of any meridian. */
export const MERIDIAN_POINT_COSTS: readonly number[] = deepFreeze([10, 20, 40]);

export const MERIDIANS: Readonly<Record<MeridianId, Meridian>> = deepFreeze<
	Record<MeridianId, Meridian>
>({
	conception: {
		id: 'conception',
		name: 'Conception',
		hanzi: '任脉',
		stat: 'maxQi',
		points: [
			{ name: 'Origin Pass', hanzi: '关元', bonus: 10 },
			{ name: 'Sea of Qi', hanzi: '气海', bonus: 10 },
			{ name: 'Chest Centre', hanzi: '膻中', bonus: 10 }
		],
		description: 'Gather restores 10 more qi',
		effect: { gatherBonus: 10 }
	},
	governing: {
		id: 'governing',
		name: 'Governing',
		hanzi: '督脉',
		stat: 'maxHealth',
		points: [
			{ name: 'Gate of Life', hanzi: '命门', bonus: 10 },
			{ name: 'Great Vertebra', hanzi: '大椎', bonus: 10 },
			{ name: 'Crown Meeting', hanzi: '百会', bonus: 10 }
		],
		description: 'Take 10% less damage',
		effect: { damageTakenPercent: 90 }
	},
	pericardium: {
		id: 'pericardium',
		name: 'Pericardium',
		hanzi: '手厥阴',
		stat: 'power',
		points: [
			{ name: 'Marsh at the Bend', hanzi: '曲泽', bonus: 1 },
			{ name: 'Inner Pass', hanzi: '内关', bonus: 1 },
			{ name: 'Palace of Toil', hanzi: '劳宫', bonus: 1 }
		],
		description: 'Counters hit at 75%, not 50%',
		effect: { counterPercent: 75 }
	},
	kidney: {
		id: 'kidney',
		name: 'Kidney',
		hanzi: '足少阴',
		stat: 'agility',
		points: [
			{ name: 'Bubbling Spring', hanzi: '涌泉', bonus: 3 },
			{ name: 'Great Ravine', hanzi: '太溪', bonus: 3 },
			{ name: 'Yin Valley', hanzi: '阴谷', bonus: 4 }
		],
		// The third point completes +10 agility, which is one more movement by the normal rule.
		description: 'Agility +10 in all, so 1 more movement',
		effect: {}
	}
});

/** How many points one disciple has open per meridian; a meridian without an entry has none. */
export type OpenPoints = Readonly<Partial<Record<MeridianId, number>>>;

const MERIDIAN_LIST: readonly Meridian[] = Object.values(MERIDIANS);

export function openPointCount(openPoints: OpenPoints | undefined, id: MeridianId): number {
	return openPoints?.[id] ?? 0;
}

/** The cultivation a reset gives back: exactly what these points cost to open. */
export function spentCultivation(openPoints: OpenPoints | undefined): number {
	let spent = 0;
	for (const { id } of MERIDIAN_LIST) {
		for (const cost of MERIDIAN_POINT_COSTS.slice(0, openPointCount(openPoints, id))) {
			spent += cost;
		}
	}
	return spent;
}

/** The stats the open points add. */
export function meridianStats(openPoints: OpenPoints | undefined): Record<MeridianStat, number> {
	const stats = { maxQi: 0, maxHealth: 0, power: 0, agility: 0 };
	for (const { id, stat, points } of MERIDIAN_LIST) {
		for (const point of points.slice(0, openPointCount(openPoints, id))) {
			stats[stat] += point.bonus;
		}
	}
	return stats;
}

/** The effects of the meridians with every point open. */
export function meridianEffects(openPoints: OpenPoints | undefined): MeridianEffect[] {
	return MERIDIAN_LIST.filter(
		({ id, points }) => openPointCount(openPoints, id) === points.length
	).map(({ effect }) => effect);
}

/** Save-boundary parser: known meridians with a possible count; anything else is refused. */
export function parseOpenPoints(raw: unknown): OpenPoints | null {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return null;
	}
	const openPoints: Partial<Record<MeridianId, number>> = {};
	for (const [id, count] of Object.entries(raw)) {
		if (
			!Object.hasOwn(MERIDIANS, id) ||
			!Number.isInteger(count) ||
			count < 0 ||
			count > MERIDIAN_POINT_COSTS.length
		) {
			return null;
		}
		if (count > 0) {
			openPoints[id as MeridianId] = count;
		}
	}
	return openPoints;
}
