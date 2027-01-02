import { describe, expect, it } from 'vitest';
import { MOVES, SECT_HERO_TEMPLATE } from './content';
import { resolveFighter } from './fighter';
import {
	MERIDIANS,
	MERIDIAN_POINT_COSTS,
	openPointCount,
	parseOpenPoints,
	spentCultivation
} from './meridians';
import type { OpenPoints } from './meridians';
import { applyBattleCommand, createBattle, forecastMove, movementBudget } from './rules';
import type {
	BattleCommand,
	BattleCommandResult,
	BattleEvent,
	BattleState,
	Cell,
	FighterTemplate
} from './types';

/** Power 10 keeps every number below equal to base damage times its percentages. */
const PLAIN: FighterTemplate = { ...SECT_HERO_TEMPLATE, power: 10 };

type Options = {
	hero?: Partial<FighterTemplate>;
	foe?: Partial<FighterTemplate>;
	foeCell?: Cell;
};

/** The hero acts first against one adjacent foe, both facing each other. */
function duel({ hero, foe, foeCell }: Options = {}): BattleState {
	return createBattle({
		terrain: ['.....', '.....', '.....'],
		heroId: 'hero',
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: { ...PLAIN, ...hero },
				cell: { x: 0, z: 0 },
				facing: 'E'
			},
			{
				id: 'foe',
				side: 'enemy',
				template: { ...PLAIN, agility: 10, ...foe },
				cell: foeCell ?? { x: 1, z: 0 },
				facing: 'W'
			}
		]
	}).state;
}

function accept(result: BattleCommandResult): { state: BattleState; events: BattleEvent[] } {
	if (!result.accepted) {
		throw new Error(`expected an accepted command, got ${result.reason}`);
	}
	return result;
}

function run(state: BattleState, ...commands: BattleCommand[]) {
	return commands.reduce((current, command) => accept(applyBattleCommand(current.state, command)), {
		state,
		events: [] as BattleEvent[]
	});
}

function damages(events: BattleEvent[]) {
	return events.filter((event) => event.type === 'damaged');
}

const CUT: BattleCommand = {
	type: 'useMove',
	actorId: 'hero',
	moveId: 'sword_cut',
	aim: { x: 1, z: 0 }
};

describe('meridian catalog', () => {
	it('authors four meridians of three points, opened in order for 10, 20 and 40', () => {
		expect(MERIDIAN_POINT_COSTS).toEqual([10, 20, 40]);
		expect(
			Object.values(MERIDIANS).map(({ name, stat, points }) => [
				name,
				stat,
				points.map((point) => [point.name, point.bonus])
			])
		).toEqual([
			[
				'Conception',
				'maxQi',
				[
					['Origin Pass', 10],
					['Sea of Qi', 10],
					['Chest Centre', 10]
				]
			],
			[
				'Governing',
				'maxHealth',
				[
					['Gate of Life', 10],
					['Great Vertebra', 10],
					['Crown Meeting', 10]
				]
			],
			[
				'Pericardium',
				'power',
				[
					['Marsh at the Bend', 1],
					['Inner Pass', 1],
					['Palace of Toil', 1]
				]
			],
			[
				'Kidney',
				'agility',
				[
					['Bubbling Spring', 3],
					['Great Ravine', 3],
					['Yin Valley', 4]
				]
			]
		]);
	});

	it('adds up what the open points cost', () => {
		expect(spentCultivation(undefined)).toBe(0);
		expect(spentCultivation({ conception: 1 })).toBe(10);
		expect(spentCultivation({ conception: 3, kidney: 2 })).toBe(100);
	});

	it('counts a meridian without an entry as closed', () => {
		expect(openPointCount(undefined, 'kidney')).toBe(0);
		expect(openPointCount({ conception: 2 }, 'kidney')).toBe(0);
		expect(openPointCount({ conception: 2 }, 'conception')).toBe(2);
	});
});

describe('saved open points', () => {
	it('keeps valid counts and drops empty meridians', () => {
		expect(parseOpenPoints({ conception: 3, kidney: 0 })).toEqual({ conception: 3 });
		expect(parseOpenPoints({})).toEqual({});
	});

	it.each([null, [], 'x', { conception: 4 }, { conception: -1 }, { conception: 1.5 }, { lung: 1 }])(
		'refuses %j',
		(raw) => {
			expect(parseOpenPoints(raw)).toBeNull();
		}
	);
});

describe('the resolved fighter', () => {
	it('carries its own moves and passives', () => {
		const resolved = resolveFighter({
			...PLAIN,
			externalArtId: 'cotton_palm',
			internalArtId: 'iron_body'
		});

		expect(resolved.moves).toMatchObject({
			basic: MOVES.brushing_willow,
			technique: MOVES.silk_winding,
			finisher: MOVES.melting_snow
		});
		expect(resolved.passives).toMatchObject({
			qiRegen: 8,
			gatherBonus: 0,
			damageTakenPercent: 80,
			moveBonus: 0,
			counterPercent: 50
		});
	});

	it.each<[OpenPoints, object]>([
		[{ conception: 1 }, { maxQi: 110 }],
		[{ governing: 2 }, { maxHealth: 120 }],
		[{ pericardium: 2 }, { power: 12 }],
		[{ kidney: 2 }, { agility: 26 }]
	])('adds the stats of the open points %j', (openPoints, changed) => {
		const { maxHealth, maxQi, power, agility } = resolveFighter({ ...PLAIN, openPoints });
		expect({ maxHealth, maxQi, power, agility }).toEqual({
			maxHealth: 100,
			maxQi: 100,
			power: 10,
			agility: 20,
			...changed
		});
	});

	it('grants a full effect only with the third point', () => {
		const passives = (openPoints: OpenPoints) => resolveFighter({ ...PLAIN, openPoints }).passives;
		const plain = passives({});
		expect(passives({ conception: 2, governing: 2, pericardium: 2, kidney: 2 })).toEqual(plain);
		expect(passives({ conception: 3 })).toEqual({
			...plain,
			gatherBonus: plain.gatherBonus + 10
		});
		expect(passives({ governing: 3 })).toEqual({ ...plain, damageTakenPercent: 90 });
		expect(passives({ pericardium: 3 })).toEqual({ ...plain, counterPercent: 75 });
		expect(passives({ kidney: 3 })).toEqual(plain);
	});
});

describe('meridians in battle', () => {
	it('starts a fighter with the raised health and qi', () => {
		const [hero, foe] = duel({ hero: { openPoints: { governing: 1, conception: 2 } } }).fighters;
		expect(hero).toMatchObject({ maxHealth: 110, health: 110, maxQi: 120, qi: 120 });
		expect(foe).toMatchObject({ maxHealth: 100, health: 100, maxQi: 100, qi: 100 });
	});

	it('gives 10 more qi per Gather with the Conception meridian', () => {
		const gathered = (openPoints?: OpenPoints) => {
			const state = duel({ hero: { openPoints } });
			state.fighters[0].qi = 0;
			return run(state, { type: 'gatherQi', actorId: 'hero' }).state.fighters[0].qi;
		};
		expect(gathered({ conception: 3 })).toBe(gathered() + 10);
	});

	it('takes 10% less damage with the Governing meridian, multiplied with Iron Body', () => {
		// Cloud Sweep has 24 base damage.
		const swept = (template: Partial<FighterTemplate>) => {
			const state = duel({ foe: template });
			return damages(run(state, { ...CUT, moveId: 'cloud_sweep' }).events)[0];
		};
		expect(swept({})).toMatchObject({ calculated: 24, passivePercent: 100 });
		expect(swept({ openPoints: { governing: 3 } })).toMatchObject({
			calculated: 21,
			passivePercent: 90
		});
		expect(swept({ internalArtId: 'iron_body', openPoints: { governing: 3 } })).toMatchObject({
			calculated: 17,
			passivePercent: 72
		});
	});

	it('counters at 75% with the Pericardium meridian', () => {
		const countered = (openPoints?: OpenPoints) => {
			const guarded = duel({ foe: { openPoints } });
			guarded.fighters[1].guarding = true;
			return damages(run(guarded, CUT).events)[1];
		};
		expect(countered()).toMatchObject({ calculated: 6, attackPercent: 50 });
		// The three points also add 3 power: 12 × 1.3 × 75% = 11.7, rounded down.
		expect(countered({ pericardium: 3 })).toMatchObject({ calculated: 11, attackPercent: 75 });
	});

	it('moves one cell further with the whole Kidney meridian', () => {
		const budget = (openPoints?: OpenPoints) =>
			movementBudget(duel({ hero: { openPoints } }).fighters[0]);
		expect(budget({ kidney: 2 })).toBe(budget());
		expect(budget({ kidney: 3 })).toBe(budget() + 1);
	});

	it('forecasts exactly what the full meridians do', () => {
		const all: OpenPoints = { conception: 3, governing: 3, pericardium: 3, kidney: 3 };
		const state = duel({ hero: { openPoints: all }, foe: { openPoints: all, agility: 5 } });
		state.fighters[1].guarding = true;

		const forecast = forecastMove(state, 'hero', 'sword_cut', { x: 1, z: 0 });
		if (!forecast.accepted) throw new Error(forecast.reason);
		const [hit, counter] = damages(run(state, CUT).events);
		expect(forecast.forecast.hits[0]).toMatchObject({
			calculated: hit.calculated,
			passivePercent: 90
		});
		expect(forecast.forecast.counters[0]).toMatchObject({
			calculated: counter.calculated,
			attackPercent: 75,
			passivePercent: 90
		});
	});

	it('lets two fighters with the same art have different values in one battle', () => {
		const state = duel();
		const [hero, foe] = state.fighters;
		hero.moves = { ...hero.moves, basic: { ...hero.moves.basic, baseDamage: 20 } };
		foe.guarding = true;

		const [hit, counter] = damages(run(state, CUT).events);
		expect(hit.calculated).toBe(10);
		expect(counter.calculated).toBe(6);
		expect(foe.moves.basic).toMatchObject(MOVES.sword_cut);
	});
});
