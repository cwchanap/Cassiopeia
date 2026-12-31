import { describe, expect, it } from 'vitest';
import {
	applyBattleCommand,
	createBattle,
	createEncounterSetup,
	EXTERNAL_ARTS,
	forecastMove,
	getMoveTargets,
	INTERNAL_ARTS,
	MASTERY_LEVELS,
	MOVES,
	parseArtMastery,
	SECT_HERO_TEMPLATE,
	FULL_ROSTER,
	resolveArtMoves,
	resolveArtNumbers,
	type ArtMastery,
	type BattleEvent,
	type BattleForecast,
	type BattleState,
	type Cell,
	type ExternalArtId,
	type Facing,
	type FighterTemplate,
	type InternalArtId,
	type MasteryLevel,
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

function withArt(externalArtId: ExternalArtId, level: MasteryLevel): Partial<FighterTemplate> {
	return { externalArtId, mastery: { [externalArtId]: level } };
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

describe('mastery levels', () => {
	it('holds every cost, number and milestone in one table', () => {
		expect(
			MASTERY_LEVELS.map(({ level, cost, damagePercent, maxQi, qiRegen, milestone }) => [
				level,
				cost,
				damagePercent,
				maxQi,
				qiRegen,
				milestone && `${milestone.name} ${milestone.hanzi}`
			])
		).toEqual([
			[1, 0, 100, 0, 0, 'Novice 入门'],
			[2, 10, 105, 3, 0, null],
			[3, 15, 110, 6, 0, null],
			[4, 20, 115, 10, 2, 'Adept 小成'],
			[5, 25, 120, 12, 2, null],
			[6, 30, 125, 14, 2, null],
			[7, 40, 130, 16, 2, 'Master 大成'],
			[8, 50, 135, 18, 2, null],
			[9, 60, 140, 20, 2, null],
			[10, 80, 145, 22, 2, 'Perfected 圆满']
		]);
	});

	it.each(EXTERNAL_IDS)('raises only the damage of %s until Master', (artId) => {
		const authored = resolveArtMoves(artId, 1);
		for (const slot of ['basic', 'technique', 'finisher'] as const) {
			expect(authored[slot]).toEqual({
				...MOVES[EXTERNAL_ARTS[artId].moves[slot]],
				masteryPercent: 100,
				qiReturnPercent: 0
			});
			for (const { level, damagePercent } of MASTERY_LEVELS) {
				const move = resolveArtMoves(artId, level)[slot];
				expect(move.masteryPercent).toBe(damagePercent);
				if (level < 7) expect(move).toEqual({ ...authored[slot], masteryPercent: damagePercent });
			}
		}
	});

	it.each(Object.values(INTERNAL_ARTS))(
		'raises only the qi numbers of $name until Master',
		({ id, maxQi, qiRegen, gatherBonus, damageTakenPercent, moveBonus }) => {
			for (const row of MASTERY_LEVELS) {
				const [hero] = duel({
					hero: { internalArtId: id, mastery: { [id]: row.level } }
				}).fighters;
				expect(hero.maxQi).toBe(maxQi + row.maxQi);
				if (row.level < 7) {
					expect(hero.passives).toMatchObject({
						qiRegen: qiRegen + row.qiRegen,
						gatherBonus,
						damageTakenPercent,
						moveBonus,
						rearHitsAsSide: false
					});
				}
			}
		}
	);

	it.each([...EXTERNAL_IDS, ...(Object.keys(INTERNAL_ARTS) as InternalArtId[])])(
		'gives %s one effect at Master and another at Perfected, and keeps both',
		(artId) => {
			// Everything but the numbers that grow at every level.
			const effectsAt = (level: MasteryLevel) =>
				artId in EXTERNAL_ARTS
					? Object.values(resolveArtMoves(artId as ExternalArtId, level)).map((move) => ({
							...move,
							masteryPercent: 0
						}))
					: { ...resolveArtNumbers(artId as InternalArtId, level), maxQi: 0 };
			expect(effectsAt(7)).not.toEqual(effectsAt(6));
			expect(effectsAt(8)).toEqual(effectsAt(7));
			expect(effectsAt(9)).toEqual(effectsAt(7));
			expect(effectsAt(10)).not.toEqual(effectsAt(7));
		}
	);
});

describe('damage of a raised art', () => {
	it('rounds once at the end, together with the other factors', () => {
		// 12 x 1.15 = 13.8 from the front; 12 x 1.25 x 1.15 = 17.25 from the side.
		const adept = withArt('sect_sword_form', 4);
		expect(strike(duel({ hero: adept }), 'sword_cut')!.hits[0].calculated).toBe(13);
		const side = strike(duel({ hero: adept, foeFacing: 'N' }), 'sword_cut')!;
		expect(side.hits[0]).toMatchObject({ calculated: 17, masteryPercent: 115, facingPercent: 125 });
	});

	it('strengthens counters with the defender’s own art', () => {
		const state = duel({ foe: withArt('stone_palm', 4) });
		state.fighters[1].guarding = true;
		const { hits } = strike(state, 'sword_cut')!;
		// 15 x 0.5 x 1.15 = 8.625
		expect(hits[1]).toMatchObject({ targetId: 'hero', masteryPercent: 115, calculated: 8 });
	});
});

it('keeps every percentage a whole number, as the exact damage formula needs', () => {
	for (const id of Object.keys(INTERNAL_ARTS)) {
		for (const { level } of MASTERY_LEVELS) {
			for (const openPoints of [{}, { governing: 3 }]) {
				const { passives } = duel({
					hero: { internalArtId: id as InternalArtId, mastery: { [id]: level }, openPoints }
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
		expect(strike(duel({ hero: withArt(artId, 6), ...far }), moveId)).toBeNull();
		expect(strike(duel({ hero: withArt(artId, 7), ...far }), moveId)!.hits).toHaveLength(1);
		const further = { foeCell: { x: distance + 1, z: 1 } };
		expect(strike(duel({ hero: withArt(artId, 7), ...further }), moveId)).toBeNull();
	});

	it.each([
		['pine_wind_sword', 'roar_of_the_pines', 32, 24],
		['monk_staff', 'whirling_staff', 45, 30],
		['drifting_wind_staff', 'returning_wind', 35, 25],
		['wandering_dragon_spear', 'tail_sweep', 38, 28]
	] as const)('makes %s spend less qi on %s', (artId, moveId, before, after) => {
		expect(strike(duel({ hero: withArt(artId, 6) }), moveId)!.forecast.qiCost).toBe(before);
		expect(strike(duel({ hero: withArt(artId, 7) }), moveId)!.forecast.qiCost).toBe(after);
	});

	it.each([
		['breaking_sabre', 'split_the_hill'],
		['stone_palm', 'mountain_palm']
	] as const)('sends %s through Guard and its counter with %s', (artId, moveId) => {
		const guarded = (level: MasteryLevel) => {
			const state = duel({ hero: withArt(artId, level) });
			state.fighters[1].guarding = true;
			return strike(state, moveId)!.hits.map(({ guardPercent }) => guardPercent);
		};
		expect(guarded(6)).toEqual([50, 100]);
		expect(guarded(7)).toEqual([100]);
	});

	it.each(['silk_winding', 'melting_snow'] as const)(
		'returns half of the qi %s drains to a Cotton Palm Master',
		(moveId) => {
			const after = (level: MasteryLevel, foeQi: number) => {
				const state = duel({ hero: withArt('cotton_palm', level) });
				state.fighters[1].qi = foeQi;
				return strike(state, moveId)!;
			};
			const cost = MOVES[moveId].qiCost;
			expect(after(6, 60).hero.qi).toBe(100 - cost);
			expect(after(7, 60).hero.qi).toBe(100 - cost + 10);
			expect(after(7, 60).hits[0]).toMatchObject({ qiBefore: 60, qiAfter: 40, qiReturned: 10 });
			// Only what the foe really lost counts, rounded down.
			expect(after(7, 7).hits[0]).toMatchObject({ qiAfter: 0, qiReturned: 3 });
		}
	);
});

describe('Master of an internal art', () => {
	const raised = (internalArtId: keyof typeof INTERNAL_ARTS, level: MasteryLevel = 7) => ({
		internalArtId,
		mastery: { [internalArtId]: level }
	});

	it('gathers 10 more qi with Sect Breathing Method', () => {
		const gathered = (level: MasteryLevel) => {
			const state = duel({ hero: raised('sect_breathing', level) });
			state.fighters[0].qi = 0;
			const result = applyBattleCommand(state, { type: 'gatherQi', actorId: 'hero' });
			return result.accepted && result.state.fighters[0].qi;
		};
		expect([gathered(1), gathered(6), gathered(7)]).toEqual([30, 30, 40]);
	});

	it('takes 70% of the damage with Iron Body, and the Governing meridian still helps', () => {
		const taken = (foe: Partial<FighterTemplate>) => strike(duel({ foe }), 'cloud_sweep')!.hits[0];
		expect(taken(raised('iron_body', 6))).toMatchObject({ passivePercent: 80, calculated: 19 });
		expect(taken(raised('iron_body'))).toMatchObject({ passivePercent: 70, calculated: 16 });
		const both = { ...raised('iron_body'), openPoints: { governing: 3 } };
		expect(taken(both)).toMatchObject({ passivePercent: 63, calculated: 15 });
	});

	it('turns hits from behind into side hits with Flowing Cloud Steps, so Guard answers them', () => {
		const behind = (level: MasteryLevel) => {
			const state = duel({ foe: raised('flowing_cloud_steps', level), foeFacing: 'E' });
			state.fighters[1].guarding = true;
			return strike(state, 'sword_cut')!.hits.map(({ facingPercent }) => facingPercent);
		};
		expect(behind(6)).toEqual([150]);
		expect(behind(7)).toEqual([125, 100]);
	});

	it('recovers 8 more qi each turn than a Novice with Still Lake Method', () => {
		const regen = (level: MasteryLevel) =>
			duel({ hero: raised('still_lake_method', level) }).fighters[0].passives.qiRegen;
		expect([regen(1), regen(6), regen(7)]).toEqual([12, 14, 20]);
	});
});

describe('Perfected external art', () => {
	it.each([
		['sect_sword_form', 'sword_cut', 2],
		['pine_wind_sword', 'roar_of_the_pines', 3],
		['flying_locust_stones', 'string_of_stones', 4],
		['drifting_wind_staff', 'face_the_wind', 3],
		['vanguard_spear', 'long_drive', 4],
		['wandering_dragon_spear', 'probe_the_sea', 2]
	] as const)('lets %s reach one cell further with %s', (artId, moveId, distance) => {
		const far = { foeCell: { x: distance, z: 1 } };
		expect(strike(duel({ hero: withArt(artId, 9), ...far }), moveId)).toBeNull();
		expect(strike(duel({ hero: withArt(artId, 10), ...far }), moveId)!.hits).toHaveLength(1);
		const further = { foeCell: { x: distance + 1, z: 1 } };
		expect(strike(duel({ hero: withArt(artId, 10), ...further }), moveId)).toBeNull();
	});

	it.each([
		['flowing_water_sabre', 'cut_the_stream', 22, 12],
		['breaking_sabre', 'sweep_the_field', 50, 35],
		['stone_palm', 'stone_breaker', 35, 25]
	] as const)('makes %s spend less qi on %s', (artId, moveId, before, after) => {
		expect(strike(duel({ hero: withArt(artId, 9) }), moveId)!.forecast.qiCost).toBe(before);
		expect(strike(duel({ hero: withArt(artId, 10) }), moveId)!.forecast.qiCost).toBe(after);
	});

	it.each([
		['willow_darts', 'falling_willow'],
		['monk_staff', 'whirling_staff']
	] as const)('sends %s through Guard and its counter with %s', (artId, moveId) => {
		const guarded = (level: MasteryLevel) => {
			const state = duel({ hero: withArt(artId, level) });
			state.fighters[1].guarding = true;
			return strike(state, moveId)!.hits.map(({ guardPercent }) => guardPercent);
		};
		expect(guarded(9)).toEqual([50, 100]);
		expect(guarded(10)).toEqual([100]);
	});

	it.each([
		['silk_winding', 100],
		['melting_snow', 75]
	] as const)('returns all of the qi Cotton Palm drains with %s', (moveId, qiLeft) => {
		const state = duel({ hero: withArt('cotton_palm', 10) });
		const { hero, hits } = strike(state, moveId)!;
		expect(hits[0]).toMatchObject({ qiBefore: 100, qiAfter: 80, qiReturned: 20 });
		expect(hero.qi).toBe(qiLeft);
	});

	it.each([
		['pine_wind_sword', 'finisher', { qiCost: 24, targeting: { shape: 'line', length: 3 } }],
		['monk_staff', 'finisher', { qiCost: 30, ignoreGuard: true }]
	] as const)('keeps what Master gave the same move of %s', (artId, slot, both) => {
		expect(resolveArtMoves(artId, 10)[slot]).toMatchObject(both);
	});
});

describe('Perfected internal art', () => {
	const passivesAt = (id: InternalArtId, level: MasteryLevel, openPoints = {}) =>
		duel({ hero: { internalArtId: id, mastery: { [id]: level }, openPoints } }).fighters[0]
			.passives;

	it.each([
		['sect_breathing', { gatherBonus: 20, qiRegen: 12 }, { gatherBonus: 20, qiRegen: 16 }],
		['iron_body', { damageTakenPercent: 70 }, { damageTakenPercent: 65 }],
		[
			'flowing_cloud_steps',
			{ moveBonus: 1, rearHitsAsSide: true },
			{ moveBonus: 2, rearHitsAsSide: true }
		],
		['still_lake_method', { gatherBonus: 15, qiRegen: 20 }, { gatherBonus: 30, qiRegen: 20 }]
	] as const)('adds its own effect to %s', (id, before, after) => {
		expect(passivesAt(id, 9)).toMatchObject(before);
		expect(passivesAt(id, 10)).toMatchObject(after);
	});

	it('rounds Iron Body with a whole Governing meridian to the nearest percent', () => {
		// 65% x 90% = 58.5%
		expect(passivesAt('iron_body', 10, { governing: 3 }).damageTakenPercent).toBe(59);
	});
});

describe('whose mastery counts', () => {
	it('serves everyone in the squad and never an opponent', () => {
		const mastery: ArtMastery = { stone_palm: 7, sect_breathing: 4 };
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
			masteryPercent: 130,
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
	it('reads known arts at every level', () => {
		for (const { level } of MASTERY_LEVELS) {
			expect(parseArtMastery({ iron_body: level })).toEqual({ iron_body: level });
		}
		expect(parseArtMastery({})).toEqual({});
	});

	it.each([
		undefined,
		null,
		[],
		'adept',
		{ unknown_art: 1 },
		{ iron_body: 11 },
		{ iron_body: 0 },
		{ iron_body: 1.5 },
		{ iron_body: '1' }
	])('refuses %j', (raw) => {
		expect(parseArtMastery(raw)).toBeNull();
	});
});
