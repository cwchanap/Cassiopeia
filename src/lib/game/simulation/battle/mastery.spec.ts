import { describe, expect, it } from 'vitest';
import {
	applyBattleCommand,
	createBattle,
	createEncounterSetup,
	EXTERNAL_ARTS,
	forecastMove,
	getMoveTargets,
	INTERNAL_ARTS,
	MASTERY_STAGES,
	MOVES,
	parseArtMastery,
	SECT_HERO_TEMPLATE,
	FULL_ROSTER,
	resolveArtMoves,
	type ArtMastery,
	type BattleEvent,
	type BattleForecast,
	type BattleState,
	type Cell,
	type ExternalArtId,
	type Facing,
	type FighterTemplate,
	type InternalArtId,
	type MasteryStage,
	type MoveId
} from './index';
import { createStarterItemProgress } from '../items';

type Options = {
	hero?: Partial<FighterTemplate>;
	foe?: Partial<FighterTemplate>;
	foeCell?: Cell;
	foeFacing?: Facing;
	heroFacing?: Facing;
};

/** The hero acts first against one foe on open ground. Power 10 keeps damage equal to its base. */
function duel({ hero, foe, foeCell, foeFacing, heroFacing }: Options = {}): BattleState {
	return createBattle({
		terrain: ['.......', '.......', '.......'],
		heroId: 'hero',
		fighters: [
			{
				id: 'hero',
				side: 'squad',
				template: { ...SECT_HERO_TEMPLATE, maxHealth: 400, ...hero },
				cell: { x: 0, z: 1 },
				facing: heroFacing ?? 'E'
			},
			{
				id: 'foe',
				side: 'enemy',
				template: { ...SECT_HERO_TEMPLATE, maxHealth: 400, agility: 10, ...foe },
				cell: foeCell ?? { x: 1, z: 1 },
				facing: foeFacing ?? 'W'
			}
		]
	}).state;
}

function withArt(externalArtId: ExternalArtId, stage: MasteryStage): Partial<FighterTemplate> {
	return { externalArtId, mastery: { [externalArtId]: stage } };
}

const damages = (events: BattleEvent[]) => events.filter((event) => event.type === 'damaged');

/** Uses the move at the foe and proves the forecast promised exactly the same numbers. */
function strike(state: BattleState, moveId: MoveId) {
	const target = getMoveTargets(state, moveId).find(({ targetIds }) => targetIds.includes('foe'));
	if (!target) {
		return null;
	}
	const command = { type: 'useMove', actorId: 'hero', moveId, aim: target.aim } as const;
	const result = applyBattleCommand(state, command);
	const preview = forecastMove(state, 'hero', moveId, target.aim);
	if (!result.accepted || !preview.accepted) throw new Error('expected an accepted attack');
	const { forecast } = preview;
	expect([...forecast.hits, ...forecast.counters].map(factorsOf)).toEqual(
		damages(result.events).map(factorsOf)
	);
	const hero = result.state.fighters[0];
	expect(forecast.qiAfter).toBe(hero.qi);
	return { hero, foe: result.state.fighters[1], hits: damages(result.events), forecast };
}

function factorsOf(hit: BattleForecast['hits'][number] | ReturnType<typeof damages>[number]) {
	const { targetId, calculated, facingPercent, guardPercent, passivePercent } = hit;
	const { masteryPercent, qiBefore, qiAfter, qiReturned } = hit;
	return {
		targetId,
		calculated,
		facingPercent,
		guardPercent,
		passivePercent,
		masteryPercent,
		qiBefore,
		qiAfter,
		qiReturned
	};
}

const EXTERNAL_IDS = Object.keys(EXTERNAL_ARTS) as ExternalArtId[];

describe('mastery stages', () => {
	it('asks 40 for Adept and 100 more for Master', () => {
		expect(MASTERY_STAGES.map(({ name, hanzi, cost }) => [name, hanzi, cost])).toEqual([
			['Novice', '入门', 0],
			['Adept', '小成', 40],
			['Master', '大成', 100]
		]);
	});
});

describe('Adept', () => {
	it.each(EXTERNAL_IDS)('makes every %s move hit 10%% harder and changes nothing else', (artId) => {
		const novice = resolveArtMoves(artId, 0);
		const adept = resolveArtMoves(artId, 1);
		for (const slot of ['basic', 'technique', 'finisher'] as const) {
			expect(novice[slot]).toEqual({
				...MOVES[EXTERNAL_ARTS[artId].moves[slot]],
				masteryPercent: 100,
				qiReturnPercent: 0
			});
			expect(adept[slot]).toEqual({ ...novice[slot], masteryPercent: 110 });
		}
	});

	it('rounds once at the end, together with the other factors', () => {
		// 12 x 1.1 = 13.2 from the front; 12 x 1.25 x 1.1 = 16.5 from the side.
		const adept = withArt('sect_sword_form', 1);
		expect(strike(duel({ hero: adept }), 'sword_cut')!.hits[0].calculated).toBe(13);
		const side = strike(duel({ hero: adept, foeFacing: 'N' }), 'sword_cut')!;
		expect(side.hits[0]).toMatchObject({ calculated: 16, masteryPercent: 110, facingPercent: 125 });
	});

	it('strengthens counters with the defender’s own art', () => {
		const state = duel({ foe: withArt('stone_palm', 1) });
		state.fighters[1].guarding = true;
		const { hits } = strike(state, 'sword_cut')!;
		// 15 x 0.5 x 1.1 = 8.25
		expect(hits[1]).toMatchObject({ targetId: 'hero', masteryPercent: 110, calculated: 8 });
	});

	it.each(Object.values(INTERNAL_ARTS))(
		'gives $name 10 more max qi and 2 more qi each turn',
		({ id, maxQi, qiRegen, gatherBonus, damageTakenPercent }) => {
			const [hero] = duel({ hero: { internalArtId: id, mastery: { [id]: 1 } } }).fighters;
			expect(hero.maxQi).toBe(maxQi + 10);
			expect(hero.passives).toMatchObject({
				qiRegen: qiRegen + 2,
				gatherBonus,
				damageTakenPercent,
				rearHitsAsSide: false
			});
		}
	);
});

it('keeps every percentage a whole number, as the exact damage formula needs', () => {
	for (const id of Object.keys(INTERNAL_ARTS)) {
		for (const stage of [0, 1, 2] as const) {
			for (const openPoints of [{}, { governing: 3 }]) {
				const { passives } = duel({
					hero: { internalArtId: id as InternalArtId, mastery: { [id]: stage }, openPoints }
				}).fighters[0];
				expect(Number.isInteger(passives.damageTakenPercent)).toBe(true);
				expect(Number.isInteger(passives.counterPercent)).toBe(true);
			}
		}
	}
});

describe('Master of an external art', () => {
	it.each([
		['sect_sword_form', 'piercing_thrust', 3],
		['flowing_water_sabre', 'cross_the_river', 3],
		['vanguard_spear', 'lift_the_curtain', 3],
		['willow_darts', 'twin_darts', 5],
		['flying_locust_stones', 'testing_stone', 3]
	] as const)('lets %s reach one cell further with %s', (artId, moveId, distance) => {
		const far = { foeCell: { x: distance, z: 1 } };
		expect(strike(duel({ hero: withArt(artId, 1), ...far }), moveId)).toBeNull();
		expect(strike(duel({ hero: withArt(artId, 2), ...far }), moveId)!.hits).toHaveLength(1);
		const further = { foeCell: { x: distance + 1, z: 1 } };
		expect(strike(duel({ hero: withArt(artId, 2), ...further }), moveId)).toBeNull();
	});

	it.each([
		['pine_wind_sword', 'roar_of_the_pines', 32, 24],
		['monk_staff', 'whirling_staff', 45, 30],
		['drifting_wind_staff', 'returning_wind', 35, 25],
		['wandering_dragon_spear', 'tail_sweep', 38, 28]
	] as const)('makes %s spend less qi on %s', (artId, moveId, before, after) => {
		expect(strike(duel({ hero: withArt(artId, 1) }), moveId)!.forecast.qiCost).toBe(before);
		expect(strike(duel({ hero: withArt(artId, 2) }), moveId)!.forecast.qiCost).toBe(after);
	});

	it.each([
		['breaking_sabre', 'split_the_hill'],
		['stone_palm', 'mountain_palm']
	] as const)('sends %s through Guard and its counter with %s', (artId, moveId) => {
		const guarded = (stage: MasteryStage) => {
			const state = duel({ hero: withArt(artId, stage) });
			state.fighters[1].guarding = true;
			return strike(state, moveId)!.hits.map(({ guardPercent }) => guardPercent);
		};
		expect(guarded(1)).toEqual([50, 100]);
		expect(guarded(2)).toEqual([100]);
	});

	it.each(['silk_winding', 'melting_snow'] as const)(
		'returns half of the qi %s drains to a Cotton Palm Master',
		(moveId) => {
			const after = (stage: MasteryStage, foeQi: number) => {
				const state = duel({ hero: withArt('cotton_palm', stage) });
				state.fighters[1].qi = foeQi;
				return strike(state, moveId)!;
			};
			const cost = MOVES[moveId].qiCost;
			expect(after(1, 60).hero.qi).toBe(100 - cost);
			expect(after(2, 60).hero.qi).toBe(100 - cost + 10);
			expect(after(2, 60).hits[0]).toMatchObject({ qiBefore: 60, qiAfter: 40, qiReturned: 10 });
			// Only what the foe really lost counts, rounded down.
			expect(after(2, 7).hits[0]).toMatchObject({ qiAfter: 0, qiReturned: 3 });
		}
	);

	it('keeps the 10% of Adept', () => {
		for (const artId of EXTERNAL_IDS) {
			const moves = Object.values(resolveArtMoves(artId, 2));
			expect(moves.map(({ masteryPercent }) => masteryPercent)).toEqual([110, 110, 110]);
		}
	});
});

describe('Master of an internal art', () => {
	const master = (internalArtId: keyof typeof INTERNAL_ARTS, stage: MasteryStage = 2) => ({
		internalArtId,
		mastery: { [internalArtId]: stage }
	});

	it('gathers 10 more qi with Sect Breathing Method', () => {
		const gathered = (stage: MasteryStage) => {
			const state = duel({ hero: master('sect_breathing', stage) });
			state.fighters[0].qi = 0;
			const result = applyBattleCommand(state, { type: 'gatherQi', actorId: 'hero' });
			return result.accepted && result.state.fighters[0].qi;
		};
		expect([gathered(0), gathered(1), gathered(2)]).toEqual([30, 30, 40]);
	});

	it('takes 70% of the damage with Iron Body, and the Governing meridian still helps', () => {
		const taken = (foe: Partial<FighterTemplate>) => strike(duel({ foe }), 'cloud_sweep')!.hits[0];
		expect(taken(master('iron_body', 1))).toMatchObject({ passivePercent: 80, calculated: 19 });
		expect(taken(master('iron_body'))).toMatchObject({ passivePercent: 70, calculated: 16 });
		const both = { ...master('iron_body'), openPoints: { governing: 3 } };
		expect(taken(both)).toMatchObject({ passivePercent: 63, calculated: 15 });
	});

	it('turns hits from behind into side hits with Flowing Cloud Steps, so Guard answers them', () => {
		const behind = (stage: MasteryStage) => {
			const state = duel({ foe: master('flowing_cloud_steps', stage), foeFacing: 'E' });
			state.fighters[1].guarding = true;
			return strike(state, 'sword_cut')!.hits.map(({ facingPercent }) => facingPercent);
		};
		expect(behind(1)).toEqual([150]);
		expect(behind(2)).toEqual([125, 100]);
	});

	it('recovers 8 more qi each turn than a Novice with Still Lake Method', () => {
		const regen = (stage: MasteryStage) =>
			duel({ hero: master('still_lake_method', stage) }).fighters[0].passives.qiRegen;
		expect([regen(0), regen(1), regen(2)]).toEqual([12, 14, 20]);
	});
});

describe('whose mastery counts', () => {
	it('serves everyone in the squad and never an opponent', () => {
		const mastery: ArtMastery = { stone_palm: 2, sect_breathing: 1 };
		const roster = FULL_ROSTER.map((entry) => ({
			...entry,
			...(entry.discipleId === 'lan' && { externalArtId: 'stone_palm' as const }),
			...(entry.discipleId === 'lu' && { internalArtId: 'sect_breathing' as const })
		}));
		const placements = { hero: { x: 0, z: 2 }, lan: { x: 0, z: 3 }, lu: { x: 0, z: 4 } };
		const { state } = createBattle(
			createEncounterSetup(
				'practice_spar',
				placements,
				roster,
				createStarterItemProgress(),
				mastery
			)
		);
		const fighter = (id: string) => state.fighters.find((candidate) => candidate.id === id)!;

		expect(fighter('lan').moves.technique).toMatchObject({
			masteryPercent: 110,
			ignoreGuard: true
		});
		expect([fighter('hero').maxQi, fighter('lu').maxQi]).toEqual([110, 110]);
		expect(fighter('practice_palm_1')).toMatchObject({
			maxQi: 100,
			moves: { technique: { masteryPercent: 100, ignoreGuard: false } }
		});
	});
});

describe('saved mastery', () => {
	it('reads known arts at Adept or Master', () => {
		expect(parseArtMastery({ iron_body: 1, willow_darts: 2 })).toEqual({
			iron_body: 1,
			willow_darts: 2
		});
		expect(parseArtMastery({})).toEqual({});
	});

	it.each([
		undefined,
		null,
		[],
		'adept',
		{ unknown_art: 1 },
		{ iron_body: 3 },
		{ iron_body: 0 },
		{ iron_body: 1.5 },
		{ iron_body: '1' }
	])('refuses %j', (raw) => {
		expect(parseArtMastery(raw)).toBeNull();
	});
});
