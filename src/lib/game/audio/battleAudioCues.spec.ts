import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BattleCommand, ExternalArtId } from '$lib/game/simulation/battle';
import {
	applyBattleCommand,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	EXTERNAL_ARTS,
	getTurnOrder,
	SECT_HERO_TEMPLATE,
	SENIOR_BROTHER_LU_TEMPLATE,
	type BattleEvent,
	type BattleSetup,
	type BattleState,
	type FighterSetup,
	type FighterTemplate
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createInitialGameState } from '$lib/game/simulation/state';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import type { BattlePresentationNotice, GameState } from '$lib/game/simulation/types';
import { cueFor, desiredTrack, SOUND_IDS, STRIKE } from './battleAudioCues';

const OPEN_ROWS = ['.....', '.....', '.....', '.....', '.....'];

function fighter(
	id: string,
	side: 'squad' | 'enemy',
	cell: { x: number; z: number },
	template: Partial<FighterTemplate> = {}
): FighterSetup {
	return {
		id,
		side,
		template: { ...SECT_HERO_TEMPLATE, ...template },
		cell,
		facing: side === 'squad' ? 'E' : 'W'
	};
}

/** One 5 x 5 open battle; every fixture keeps the acting order deterministic by agility. */
function cueBattle(fighters: FighterSetup[]): BattleState {
	const hero = fighters.find((entry) => entry.side === 'squad');
	if (!hero) throw new Error('fixture needs a squad fighter');
	const setup: BattleSetup = { terrain: OPEN_ROWS, fighters, heroId: hero.id };
	return createBattle(setup).state;
}

function accept(state: BattleState, command: BattleCommand): BattleState {
	const result = applyBattleCommand(state, command);
	if (!result.accepted) throw new Error(`command rejected: ${result.reason}`);
	return result.state;
}

/** One 5 x 5 open battle; every fixture keeps the acting order deterministic by agility. */
function guardCounterEvents(): { state: BattleState; events: BattleEvent[] } {
	let state = cueBattle([
		fighter('hero', 'squad', { x: 2, z: 3 }),
		fighter('lu', 'enemy', { x: 3, z: 3 }, { ...SENIOR_BROTHER_LU_TEMPLATE, agility: 1 })
	]);
	state = accept(state, { type: 'guard', actorId: 'hero' });
	state = accept(state, { type: 'endTurn', actorId: 'hero', facing: 'E' });
	expect(getTurnOrder(state).activeId).toBe('lu');
	const result = applyBattleCommand(state, {
		type: 'useMove',
		actorId: 'lu',
		moveId: 'drawn_blade',
		aim: { x: 2, z: 3 }
	});
	if (!result.accepted) throw new Error(`Lu's strike was rejected: ${result.reason}`);
	return { state: result.state, events: result.events };
}

function damagesOf(events: BattleEvent[]): Extract<BattleEvent, { type: 'damaged' }>[] {
	return events.filter(
		(event): event is Extract<BattleEvent, { type: 'damaged' }> => event.type === 'damaged'
	);
}

describe('sound catalog', () => {
	it('has a static file for every sound id', () => {
		expect(SOUND_IDS).toHaveLength(19);
		for (const id of SOUND_IDS) {
			const path = resolve(process.cwd(), 'static', 'audio', 'battle', `${id}.mp3`);
			expect(existsSync(path), `missing ${path}`).toBe(true);
		}
	});

	it('covers every strike family with its own clip', () => {
		expect(STRIKE.sword_cut).toBe('sword-cut');
		expect(STRIKE.cloud_sweep).toBe('sword-cut');
		expect(STRIKE.piercing_thrust).toBe('sword-thrust');
		expect(STRIKE.palm_strike).toBe('palm-strike');
		expect(STRIKE.mountain_palm).toBe('palm-strike');
		expect(STRIKE.stone_breaker).toBe('palm-strike');
		expect(STRIKE.staff_sweep).toBe('staff-sweep');
		expect(STRIKE.crossing_staff).toBe('staff-sweep');
		expect(STRIKE.whirling_staff).toBe('staff-sweep');
		expect(STRIKE.dart_toss).toBe('dart-throw');
		expect(STRIKE.twin_darts).toBe('dart-throw');
		expect(STRIKE.falling_willow).toBe('dart-throw');
	});
});

describe('cueFor', () => {
	it('maps simple facts and UI cues without a battle', () => {
		expect(cueFor({ type: 'moved', actorId: 'hero', path: [] }, null)).toBe('footstep-stone');
		expect(cueFor({ type: 'guarded', actorId: 'hero' }, null)).toBe('guard-up');
		expect(cueFor({ type: 'qiGathered', actorId: 'hero', qiBefore: 0, qiAfter: 10 }, null)).toBe(
			'gather-qi'
		);
		expect(cueFor({ type: 'defeated', fighterId: 'lu' }, null)).toBe('fighter-falls');
		expect(cueFor({ type: 'battleEnded', outcome: 'victory' }, null)).toBe('victory-sting');
		expect(cueFor({ type: 'battleEnded', outcome: 'defeat' }, null)).toBe('defeat-sting');
		expect(cueFor({ type: 'uiSelect' }, null)).toBe('ui-select');
		expect(cueFor({ type: 'uiConfirm' }, null)).toBe('ui-confirm');
		expect(cueFor({ type: 'uiCancel' }, null)).toBe('ui-cancel');
	});

	it('stays silent for lifecycle, item, countered and enemy-turn events', () => {
		const battle = cueBattle([
			fighter('hero', 'squad', { x: 2, z: 3 }),
			fighter('lu', 'enemy', { x: 3, z: 3 })
		]);
		const silent: BattlePresentationNotice[] = [
			{ type: 'roundStarted', round: 1, order: ['hero', 'lu'] },
			{ type: 'turnEnded', actorId: 'hero', facingBefore: 'E', facingAfter: 'S' },
			{
				type: 'itemUsed',
				actorId: 'hero',
				targetId: 'hero',
				pillId: 'lesser_healing_pill',
				resource: 'health',
				amount: 20,
				resourceBefore: 50,
				resourceAfter: 70,
				bagCount: 2
			},
			{ type: 'countered', actorId: 'hero', targetId: 'lu', moveId: 'sword_cut' },
			{ type: 'turnStarted', actorId: 'lu', qiBefore: 90, qiAfter: 100 }
		];
		for (const notice of silent) {
			expect(cueFor(notice, battle)).toBeNull();
		}
	});

	it('chimes squad turns only with battle metadata', () => {
		const battle = cueBattle([
			fighter('hero', 'squad', { x: 2, z: 3 }),
			fighter('mei', 'squad', { x: 2, z: 2 }),
			fighter('lu', 'enemy', { x: 3, z: 3 })
		]);
		const turn = (actorId: string): BattlePresentationNotice => ({
			type: 'turnStarted',
			actorId,
			qiBefore: 90,
			qiAfter: 100
		});
		expect(cueFor(turn('hero'), battle)).toBe('turn-chime');
		expect(cueFor(turn('mei'), battle)).toBe('turn-chime');
		expect(cueFor(turn('lu'), battle)).toBeNull();
		expect(cueFor(turn('hero'), null)).toBeNull();
	});

	it('maps attacked strikes from the move id', () => {
		const battle = cueBattle([
			fighter('hero', 'squad', { x: 2, z: 3 }),
			fighter('lu', 'enemy', { x: 3, z: 3 })
		]);
		const attacked = (moveId: keyof typeof STRIKE): BattlePresentationNotice => ({
			type: 'attacked',
			actorId: 'hero',
			moveId,
			aim: { x: 3, z: 3 },
			cells: [],
			qiBefore: 100,
			qiAfter: 100
		});
		expect(cueFor(attacked('sword_cut'), battle)).toBe('sword-cut');
		expect(cueFor(attacked('cloud_sweep'), battle)).toBe('sword-cut');
		expect(cueFor(attacked('piercing_thrust'), battle)).toBe('sword-thrust');
		expect(cueFor(attacked('drawn_blade'), battle)).toBe('sword-cut');
		expect(cueFor(attacked('cut_the_stream'), battle)).toBe('sword-cut');
		expect(cueFor(attacked('cross_the_river'), battle)).toBe('sword-thrust');
		expect(cueFor(attacked('palm_strike'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('mountain_palm'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('stone_breaker'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('brushing_willow'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('silk_winding'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('melting_snow'), battle)).toBe('palm-strike');
		expect(cueFor(attacked('staff_sweep'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('crossing_staff'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('whirling_staff'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('lift_the_curtain'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('long_drive'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('break_the_ranks'), battle)).toBe('staff-sweep');
		expect(cueFor(attacked('dart_toss'), battle)).toBe('dart-throw');
		expect(cueFor(attacked('twin_darts'), battle)).toBe('dart-throw');
		expect(cueFor(attacked('falling_willow'), battle)).toBe('dart-throw');
	});

	it('gives each second art the strike sound of its weapon', () => {
		const strikes = (artId: ExternalArtId) =>
			Object.values(EXTERNAL_ARTS[artId].moves).map((moveId) => STRIKE[moveId]);

		// Straight line cuts thrust; the rest cut.
		expect(strikes('pine_wind_sword')).toEqual(['sword-cut', 'sword-thrust', 'sword-thrust']);
		expect(strikes('breaking_sabre')).toEqual(['sword-cut', 'sword-cut', 'sword-cut']);
		expect(strikes('flying_locust_stones')).toEqual(['dart-throw', 'dart-throw', 'dart-throw']);
		expect(strikes('drifting_wind_staff')).toEqual(['staff-sweep', 'staff-sweep', 'staff-sweep']);
		expect(strikes('wandering_dragon_spear')).toEqual([
			'staff-sweep',
			'staff-sweep',
			'staff-sweep'
		]);
	});

	it('plays dart-hit for hits from either hidden weapons art and no other art', () => {
		for (const artId of Object.keys(EXTERNAL_ARTS) as ExternalArtId[]) {
			const battle = cueBattle([
				fighter('hero', 'squad', { x: 2, z: 3 }, { externalArtId: artId }),
				fighter('lu', 'enemy', { x: 3, z: 3 })
			]);
			const hit: BattlePresentationNotice = {
				type: 'damaged',
				sourceId: 'hero',
				targetId: 'lu',
				calculated: 10,
				applied: 10,
				facingPercent: 100,
				coverPercent: 100,
				guardPercent: 100,
				passivePercent: 100,
				attackPercent: 100,
				masteryPercent: 100,
				healthBefore: 100,
				healthAfter: 90,
				qiBefore: 100,
				qiAfter: 100,
				qiReturned: 0
			};
			const thrown = artId === 'willow_darts' || artId === 'flying_locust_stones';
			expect(cueFor(hit, battle), artId).toBe(thrown ? 'dart-hit' : null);
		}
	});

	it('maps guarded, dart and ordinary damage independently', () => {
		const damaged = (sourceId: string, guardPercent: number): BattlePresentationNotice => ({
			type: 'damaged',
			sourceId,
			targetId: 'lu',
			calculated: 10,
			applied: 10,
			facingPercent: 100,
			coverPercent: 100,
			guardPercent,
			passivePercent: 100,
			attackPercent: 100,
			masteryPercent: 100,
			healthBefore: 100,
			healthAfter: 90,
			qiBefore: 100,
			qiAfter: 100,
			qiReturned: 0
		});
		const plain = cueBattle([
			fighter('hero', 'squad', { x: 2, z: 3 }),
			fighter('lu', 'enemy', { x: 3, z: 3 })
		]);
		const withMei = cueBattle([
			fighter('hero', 'squad', { x: 2, z: 3 }),
			fighter('mei', 'squad', { x: 2, z: 2 }, { externalArtId: 'willow_darts' }),
			fighter('lu', 'enemy', { x: 3, z: 3 })
		]);
		expect(cueFor(damaged('hero', 50), plain)).toBe('guard-block');
		expect(cueFor(damaged('hero', 100), plain)).toBeNull();
		expect(cueFor(damaged('mei', 100), withMei)).toBe('dart-hit');
		// Guarded dart damage takes the guard sound instead of dart-hit.
		expect(cueFor(damaged('mei', 50), withMei)).toBe('guard-block');
	});

	it('reads a real reducer guard/counter exchange: one guard-block, countered silent', () => {
		const { state, events } = guardCounterEvents();
		const [triggering, counterDamage] = damagesOf(events);
		const countered = events.find(
			(event): event is Extract<BattleEvent, { type: 'countered' }> => event.type === 'countered'
		);
		expect(countered).toBeDefined();
		expect(counterDamage?.sourceId).toBe(countered?.actorId);
		expect(triggering?.guardPercent).toBe(50);
		// The triggering hit was guarded: one guard-block, and countered adds no extra sound.
		expect(cueFor(triggering, state)).toBe('guard-block');
		expect(events.filter((event) => cueFor(event, state) === 'guard-block')).toHaveLength(1);
		if (!countered) return;
		expect(cueFor(countered, state)).toBeNull();
		// The counter damage maps by its actual source; the sword hero stays silent.
		expect(counterDamage?.guardPercent).toBe(100);
		expect(cueFor(counterDamage, state)).toBeNull();
	});

	it('maps a willow-darts counter damage to dart-hit from the real reducer', () => {
		let state = cueBattle([
			fighter('hero', 'squad', { x: 1, z: 3 }),
			fighter('mei', 'squad', { x: 3, z: 2 }, { externalArtId: 'willow_darts' }),
			fighter('lu', 'enemy', { x: 3, z: 3 }, { ...SENIOR_BROTHER_LU_TEMPLATE, agility: 1 })
		]);
		state = accept(state, { type: 'guard', actorId: 'hero' });
		state = accept(state, { type: 'endTurn', actorId: 'hero', facing: 'E' });
		state = accept(state, { type: 'guard', actorId: 'mei' });
		state = accept(state, { type: 'endTurn', actorId: 'mei', facing: 'E' });
		expect(getTurnOrder(state).activeId).toBe('lu');
		const result = applyBattleCommand(state, {
			type: 'useMove',
			actorId: 'lu',
			moveId: 'drawn_blade',
			aim: { x: 3, z: 2 }
		});
		if (!result.accepted) throw new Error(`Lu's strike was rejected: ${result.reason}`);
		const counterDamages = damagesOf(result.events).filter(
			(event) => event.sourceId === 'mei' && event.targetId === 'lu'
		);
		expect(result.events.some((event) => event.type === 'countered')).toBe(true);
		expect(counterDamages).toHaveLength(1);
		expect(counterDamages[0].guardPercent).toBe(100);
		expect(cueFor(counterDamages[0], result.state)).toBe('dart-hit');
	});

	it('keeps ignoreGuard strike damage silent without guard-block or counter', () => {
		let state = cueBattle([
			fighter('guard', 'enemy', { x: 3, z: 3 }, { agility: 30 }),
			fighter(
				'breaker',
				'squad',
				{ x: 2, z: 3 },
				{
					agility: 1,
					externalArtId: 'stone_palm',
					internalArtId: 'iron_body'
				}
			)
		]);
		expect(getTurnOrder(state).activeId).toBe('guard');
		state = accept(state, { type: 'guard', actorId: 'guard' });
		state = accept(state, { type: 'endTurn', actorId: 'guard', facing: 'W' });
		const result = applyBattleCommand(state, {
			type: 'useMove',
			actorId: 'breaker',
			moveId: 'stone_breaker',
			aim: { x: 3, z: 3 }
		});
		if (!result.accepted) throw new Error(`Stone Breaker was rejected: ${result.reason}`);
		const damages = damagesOf(result.events);
		expect(damages).toHaveLength(1);
		expect(damages[0].guardPercent).toBe(100);
		expect(result.events.some((event) => event.type === 'countered')).toBe(false);
		expect(cueFor(damages[0], result.state)).toBeNull();
	});

	it('maps each guarded hit of an arc sweep independently', () => {
		let state = cueBattle([
			fighter('a', 'enemy', { x: 3, z: 3 }, { agility: 30 }),
			fighter('b', 'enemy', { x: 3, z: 2 }, { agility: 25 }),
			fighter('blade', 'squad', { x: 2, z: 3 }, { agility: 1 })
		]);
		state = accept(state, { type: 'guard', actorId: 'a' });
		state = accept(state, { type: 'endTurn', actorId: 'a', facing: 'W' });
		state = accept(state, { type: 'guard', actorId: 'b' });
		state = accept(state, { type: 'endTurn', actorId: 'b', facing: 'W' });
		expect(getTurnOrder(state).activeId).toBe('blade');
		const result = applyBattleCommand(state, {
			type: 'useMove',
			actorId: 'blade',
			moveId: 'cloud_sweep',
			aim: { x: 3, z: 3 }
		});
		if (!result.accepted) throw new Error(`Cloud Sweep was rejected: ${result.reason}`);
		const guardedDamages = damagesOf(result.events).filter((event) => event.guardPercent < 100);
		expect(guardedDamages.map((event) => event.targetId).sort()).toEqual(['a', 'b']);
		for (const event of guardedDamages) {
			expect(cueFor(event, result.state)).toBe('guard-block');
		}
	});
});

describe('desiredTrack', () => {
	it('is silent outside battle', () => {
		expect(desiredTrack(createInitialGameState())).toBeNull();
	});

	it('selects battle music in deployment and combat, result music on the scroll', () => {
		const state: GameState = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: {
				phase: 'deployment',
				encounterId: 'practice_spar',
				grade: 1,
				placements: {},
				selectedDiscipleId: null,
				cursor: { x: 1, z: 3 },
				queuedIntents: []
			}
		};
		expect(desiredTrack(state)).toBe('music-battle-loop');

		const session = createBattleSession(
			createBattle(
				createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, createStarterItemProgress())
			).state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		expect(desiredTrack(state)).toBe('music-battle-loop');
		session.result = { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 2 };
		expect(desiredTrack(state)).toBe('music-result-loop');
	});
});
