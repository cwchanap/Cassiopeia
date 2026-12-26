import { describe, expect, it } from 'vitest';
import {
	applyBattleCommand,
	createBattle,
	DISCIPLES,
	forecastMove,
	SENIOR_BROTHER_LU_TEMPLATE,
	type BattleEvent,
	type BattleState,
	type Cell,
	type MoveId
} from './index';

const LAN_CELL: Cell = { x: 2, z: 2 };

/** Lan alone against foes north, north-west and north-east of her: one arc hits all three. */
function lanAgainst(...foes: { qi: number; guarding?: boolean }[]): BattleState {
	const cells: Cell[] = [
		{ x: 2, z: 1 },
		{ x: 1, z: 1 },
		{ x: 3, z: 1 }
	];
	const { state } = createBattle({
		terrain: ['.....', '.....', '.....', '.....', '.....'],
		fighters: [
			{
				id: 'lan',
				side: 'squad',
				template: { ...DISCIPLES.lan.template, agility: 99 },
				cell: LAN_CELL,
				facing: 'N'
			},
			...foes.map((_, index) => ({
				id: `foe_${index}`,
				side: 'enemy' as const,
				template: SENIOR_BROTHER_LU_TEMPLATE,
				cell: cells[index],
				facing: 'S' as const
			}))
		],
		heroId: 'lan'
	});
	foes.forEach((foe, index) => {
		const fighter = state.fighters.find(({ id }) => id === `foe_${index}`)!;
		fighter.qi = foe.qi;
		fighter.guarding = foe.guarding ?? false;
	});
	return state;
}

function strike(state: BattleState, moveId: MoveId) {
	const result = applyBattleCommand(state, {
		type: 'useMove',
		actorId: 'lan',
		moveId,
		aim: { x: 2, z: 1 }
	});
	if (!result.accepted) throw new Error(result.reason);
	const qi = (id: string) => result.state.fighters.find((fighter) => fighter.id === id)!.qi;
	const hits = result.events.filter(
		(event): event is Extract<BattleEvent, { type: 'damaged' }> => event.type === 'damaged'
	);
	return { qi, hits };
}

describe('draining qi', () => {
	it('takes 20 qi from the target of Silk Winding and gives Lan none', () => {
		const state = lanAgainst({ qi: 50 });
		const lanBefore = state.fighters[0].qi;

		const { qi, hits } = strike(state, 'silk_winding');

		expect(qi('foe_0')).toBe(30);
		expect(qi('lan')).toBe(lanBefore - 20);
		expect(hits[0]).toMatchObject({ targetId: 'foe_0', qiBefore: 50, qiAfter: 30 });
	});

	it('drains every target of Melting Snow and never below zero', () => {
		const { qi } = strike(lanAgainst({ qi: 50 }, { qi: 12 }, { qi: 0 }), 'melting_snow');

		expect([qi('foe_0'), qi('foe_1'), qi('foe_2')]).toEqual([30, 0, 0]);
	});

	it('goes through Guard, whose counter drains nothing back', () => {
		const state = lanAgainst({ qi: 50, guarding: true });
		const lanBefore = state.fighters[0].qi;

		const { qi, hits } = strike(state, 'silk_winding');

		expect(hits[0]).toMatchObject({ guardPercent: 50, qiAfter: 30 });
		expect(hits[1]).toMatchObject({ targetId: 'lan' });
		expect(qi('foe_0')).toBe(30);
		expect(qi('lan')).toBe(lanBefore - 20);
	});

	it('leaves the qi of a target alone when the move does not drain', () => {
		const { qi, hits } = strike(lanAgainst({ qi: 50 }), 'brushing_willow');

		expect(qi('foe_0')).toBe(50);
		expect(hits[0]).toMatchObject({ qiBefore: 50, qiAfter: 50 });
	});

	it('forecasts exactly what the strike then does', () => {
		const state = lanAgainst({ qi: 50 }, { qi: 12 });
		const forecast = forecastMove(state, 'lan', 'melting_snow', { x: 2, z: 1 });
		if (!forecast.accepted) throw new Error(forecast.reason);

		const { hits } = strike(state, 'melting_snow');

		expect(forecast.forecast.hits.map((hit) => [hit.targetId, hit.qiBefore, hit.qiAfter])).toEqual(
			hits.map((hit) => [hit.targetId, hit.qiBefore, hit.qiAfter])
		);
		expect(forecast.forecast.hits.map((hit) => hit.qiAfter)).toEqual([30, 0]);
	});
});
