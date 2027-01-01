import { msg } from '$lib/i18n/message';
import { english } from '$lib/i18n/testing';
import { describe, expect, it, vi } from 'vitest';
import * as battleApi from './battle';
import {
	cloneRoster,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	ENCOUNTERS,
	EXTERNAL_ARTS,
	forecastMove,
	FULL_ROSTER,
	getMoveTargets,
	getReachableCells,
	getTurnOrder,
	BAMBOO_SHRINE_GROVE_BOARD,
	sectTrainingYardCellCentre,
	type Cell,
	type EncounterPlacements
} from './battle';
import {
	BATTLE_EFFECT_DURATION,
	BATTLE_EVENT_DURATION,
	battleActorCanAct,
	battleShownPosition,
	cancelBattleSelection,
	createBattleSession,
	selectBattle,
	stepBattleSession,
	type BattleSelectionIntent,
	type BattleSessionSignal
} from './battleSession';
import { createStarterItemProgress } from './items';
import { PRACTICE_DEPLOYMENT } from './practiceTactic';
import type {
	BattleIntent,
	BattlePresentationNotice,
	BattleSession,
	BattleSelection,
	QuickSlotLoadout
} from './types';

const frame = 1 / 60;

function newSession(items = createStarterItemProgress()): {
	session: BattleSession;
	quickSlots: QuickSlotLoadout;
} {
	return {
		session: createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, items)).state,
			'first_day_spar'
		),
		quickSlots: items.quickSlots
	};
}

function idleSelection(session: BattleSession): BattleSelection {
	const hero = session.battle.fighters.find((fighter) => fighter.id === session.battle.heroId)!;
	return {
		mode: 'idle',
		cursor: { ...hero.cell },
		moveId: null,
		aim: null,
		facing: hero.facing,
		confirmed: false
	};
}

function step(
	session: BattleSession,
	intents: BattleIntent[],
	quickSlots: QuickSlotLoadout,
	reducedMotion = true
): BattleSessionSignal {
	return stepBattleSession(session, intents, frame, reducedMotion, quickSlots);
}

function drain(session: BattleSession, quickSlots: QuickSlotLoadout): void {
	for (let index = 0; index < 400 && session.pending.length > 0; index += 1) {
		stepBattleSession(session, [], frame, true, quickSlots);
	}
	expect(session.pending).toHaveLength(0);
}

function drainAnimated(session: BattleSession, quickSlots: QuickSlotLoadout): void {
	for (let index = 0; index < 400 && session.pending.length > 0; index += 1) {
		stepBattleSession(session, [], 0.05, false, quickSlots);
	}
	expect(session.pending).toHaveLength(0);
}

function activeId(session: BattleSession): string | null {
	return getTurnOrder(session.battle).activeId;
}

function waitForHeroTurn(session: BattleSession, quickSlots: QuickSlotLoadout): void {
	for (let index = 0; index < 30; index += 1) {
		if (activeId(session) === session.battle.heroId) return;
		stepBattleSession(session, [], frame, true, quickSlots);
	}
	throw new Error('hero never became active');
}

type CursorIntent = Extract<BattleSelectionIntent, { type: 'cursor' }>;

function cursor(dx: number, dz: number): CursorIntent {
	return { type: 'cursor', dx, dz };
}

describe('createBattleSession', () => {
	it('starts from the created battle with no pending startup events', () => {
		const { session } = newSession();
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		const lu = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;

		expect(session.pending).toEqual([]);
		expect(session.eventElapsed).toBe(0);
		expect(session.result).toBeNull();
		expect(session.aiError).toBeNull();
		expect(session.shown).toMatchObject({ round: 1, activeId: 'hero', outcome: 'ongoing' });
		expect(session.shown).toMatchObject({
			order: ['hero', 'lu'],
			actedIds: [],
			nextRound: ['hero', 'lu']
		});
		expect(session.shown.fighters.hero).toMatchObject({
			cell: hero.cell,
			health: hero.health,
			maxHealth: hero.maxHealth,
			qi: hero.qi,
			maxQi: hero.maxQi,
			facing: 'E',
			guarding: false,
			pose: 'idle'
		});
		expect(session.shown.fighters.lu).toMatchObject({ cell: lu.cell, health: 100, qi: 100 });
		expect(session.shown.bag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
		expect(session.selection).toEqual(idleSelection(session));
	});

	it('uses safe cursor and facing defaults for a malformed battle with no fighters', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters = [];
		session.battle.turnOrder = [];
		session.battle.turnIndex = 0;

		const empty = createBattleSession(session.battle, 'first_day_spar');
		expect(empty.selection).toMatchObject({ cursor: { x: 0, z: 0 }, facing: 'E' });

		empty.battle.hasActed = true;
		stepBattleSession(empty, [], frame, true, quickSlots);
		expect(empty.selection).toMatchObject({
			mode: 'facing',
			cursor: { x: 0, z: 0 },
			facing: 'E'
		});
	});
});

describe('selectBattle', () => {
	it('previews a reachable hover in idle and moves on a direct click', () => {
		const { session } = newSession();
		const battle = session.battle;

		const hover = selectBattle(session.selection, battle, {
			type: 'hoverCell',
			cell: { x: 4, z: 3 }
		});
		expect(hover.selection).toMatchObject({
			mode: 'idle',
			cursor: { x: 4, z: 3 },
			aim: null,
			confirmed: false
		});
		expect(hover.command).toBeNull();

		const click = selectBattle(hover.selection, battle, {
			type: 'clickCell',
			cell: { x: 4, z: 3 }
		});
		expect(click.selection.mode).toBe('idle');
		expect(click.command).toEqual({ type: 'move', actorId: 'hero', cell: { x: 4, z: 3 } });

		const unreachable = selectBattle(session.selection, battle, {
			type: 'clickCell',
			cell: { x: 7, z: 7 }
		});
		expect(unreachable.selection).toMatchObject({ mode: 'idle', cursor: { x: 7, z: 7 } });
		expect(unreachable.command).toBeNull();
		expect(unreachable.rejection).toMatch(/reachable/i);
	});

	it('clears only the idle hover preview on pointer exit', () => {
		const { session } = newSession();
		const battle = session.battle;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;

		const hover = selectBattle(session.selection, battle, {
			type: 'hoverCell',
			cell: { x: 4, z: 3 }
		});
		expect(hover.selection.cursor).toEqual({ x: 4, z: 3 });
		const exited = selectBattle(hover.selection, battle, { type: 'pointerExit' });
		expect(exited).toMatchObject({
			selection: { mode: 'idle', cursor: hero.cell, aim: null, confirmed: false },
			command: null,
			rejection: null
		});

		const moveMode = selectBattle(session.selection, battle, { type: 'moveMode' });
		const keyboard = selectBattle(moveMode.selection, battle, cursor(1, 0));
		expect(selectBattle(keyboard.selection, battle, { type: 'pointerExit' }).selection).toEqual(
			keyboard.selection
		);

		hero.cell = { x: 4, z: 3 };
		const aimed = selectBattle(idleSelection(session), battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		const clickedAim = selectBattle(aimed.selection, battle, {
			type: 'clickCell',
			cell: { x: 5, z: 3 }
		});
		expect(clickedAim.selection.confirmed).toBe(true);
		expect(selectBattle(clickedAim.selection, battle, { type: 'pointerExit' }).selection).toEqual(
			clickedAim.selection
		);
	});

	it('previews a hovered destination and moves on a single click', () => {
		const { session } = newSession();
		const battle = session.battle;
		const moving = selectBattle(session.selection, battle, { type: 'moveMode' });
		const hover = selectBattle(moving.selection, battle, {
			type: 'hoverCell',
			cell: { x: 4, z: 3 }
		});
		expect(hover.selection.cursor).toEqual({ x: 4, z: 3 });
		expect(hover.command).toBeNull();
		const click = selectBattle(hover.selection, battle, {
			type: 'clickCell',
			cell: { x: 4, z: 3 }
		});
		expect(click.command).toEqual({ type: 'move', actorId: 'hero', cell: { x: 4, z: 3 } });
	});

	it('requires two clicks on the same attack aim and keeps that aim during hover', () => {
		const { session } = newSession();
		const battle = session.battle;
		battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		const aim = selectBattle(session.selection, battle, { type: 'selectMove', slot: 'finisher' });
		const first = selectBattle(aim.selection, battle, {
			type: 'clickCell',
			cell: { x: 5, z: 3 }
		});
		expect(first.command).toBeNull();
		expect(first.selection.confirmed).toBe(true);
		const away = selectBattle(first.selection, battle, {
			type: 'hoverCell',
			cell: { x: 4, z: 4 }
		});
		expect(away.selection).toMatchObject({
			cursor: { x: 4, z: 4 },
			aim: { x: 5, z: 3 },
			confirmed: true
		});
		const second = selectBattle(away.selection, battle, {
			type: 'clickCell',
			cell: { x: 5, z: 3 }
		});
		expect(second.command).toEqual({
			type: 'useMove',
			actorId: 'hero',
			moveId: 'cloud_sweep',
			aim: { x: 5, z: 3 }
		});
	});

	it('uses a valid board click to choose facing without ending the turn', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		expect(session.selection.mode).toBe('facing');

		step(
			session,
			[
				{ type: 'hoverCell', cell: { x: 0, z: 3 } },
				{ type: 'clickCell', cell: { x: -1, z: 3 } },
				{ type: 'clickCell', cell: { x: 1, z: 3.5 } }
			],
			quickSlots
		);
		expect(session.selection.facing).toBe('E');

		step(session, [{ type: 'clickCell', cell: { x: 0, z: 3 } }], quickSlots);
		expect(session.selection.facing).toBe('W');
		expect(session.shown.fighters.hero.facing).toBe('E');
		expect(activeId(session)).toBe('hero');

		step(session, [{ type: 'confirm' }], quickSlots);
		expect(session.shown.fighters.hero.facing).toBe('W');
		expect(activeId(session)).toBe('lu');
	});

	it('returns a move command only for a reachable cursor cell without mutating its inputs', () => {
		const { session } = newSession();
		const battle = session.battle;
		const originalBattle = structuredClone(battle);
		const start = session.selection;

		let result = selectBattle(start, battle, { type: 'moveMode' });
		expect(result.command).toBeNull();
		expect(result.rejection).toBeNull();
		expect(result.selection).toMatchObject({ mode: 'move', cursor: { x: 1, z: 3 } });

		for (let index = 0; index < 3; index += 1) {
			result = selectBattle(result.selection, battle, cursor(1, 0));
		}
		expect(result.selection.cursor).toEqual({ x: 4, z: 3 });
		expect(
			getReachableCells(battle).some((entry) => entry.cell.x === 4 && entry.cell.z === 3)
		).toBe(true);

		const confirmed = selectBattle(result.selection, battle, { type: 'confirm' });
		expect(confirmed.command).toEqual({ type: 'move', actorId: 'hero', cell: { x: 4, z: 3 } });
		expect(confirmed.selection).toEqual(result.selection);
		expect(battle).toEqual(originalBattle);
		expect(start).toEqual(idleSelection(session));
	});

	it('rejects an out-of-budget move without changing authoritative state', () => {
		const { session } = newSession();
		const battle = session.battle;

		let result = selectBattle(session.selection, battle, { type: 'moveMode' });
		for (let index = 0; index < 6; index += 1) {
			result = selectBattle(result.selection, battle, cursor(1, 1));
		}
		const confirmed = selectBattle(result.selection, battle, { type: 'confirm' });

		expect(confirmed.command).toBeNull();
		expect(confirmed.rejection).toMatch(/reachable/i);
		expect(battle).toEqual(session.battle);
	});

	it('selects a move slot, seeds the first legal aim and confirms an exact reducer command', () => {
		const { session } = newSession();
		const battle = session.battle;
		battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		const targets = getMoveTargets(battle, 'cloud_sweep');
		expect(targets.map((target) => target.aim)).toEqual([{ x: 5, z: 3 }]);

		const selected = selectBattle(session.selection, battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		expect(selected.selection).toMatchObject({
			mode: 'aim',
			moveId: 'cloud_sweep',
			aim: { x: 5, z: 3 },
			cursor: { x: 5, z: 3 }
		});

		const confirmed = selectBattle(selected.selection, battle, { type: 'confirm' });
		expect(confirmed.command).toEqual({
			type: 'useMove',
			actorId: 'hero',
			moveId: 'cloud_sweep',
			aim: { x: 5, z: 3 }
		});
	});

	it('does not expose an attack without a legal target or qi', () => {
		const { session } = newSession();
		const battle = session.battle;
		battle.fighters.find((fighter) => fighter.id === 'lu')!.cell = { x: 7, z: 7 };

		const noTarget = selectBattle(session.selection, battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		expect(noTarget.command).toBeNull();
		expect(noTarget.rejection).toMatch(/target/i);

		battle.fighters.find((fighter) => fighter.id === 'hero')!.qi = 0;
		const noQi = selectBattle(idleSelection(session), battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		expect(noQi.command).toBeNull();
		expect(noQi.rejection).toMatch(/qi/i);
	});

	it('emits Guard and Gather directly, but only enters facing after the hero has acted', () => {
		const { session } = newSession();
		const battle = session.battle;

		const earlyFace = selectBattle(session.selection, battle, { type: 'faceMode' });
		expect(earlyFace.command).toBeNull();
		expect(earlyFace.rejection).toMatch(/act/i);

		expect(selectBattle(session.selection, battle, { type: 'guard' }).command).toEqual({
			type: 'guard',
			actorId: 'hero'
		});
		expect(selectBattle(session.selection, battle, { type: 'gatherQi' }).command).toEqual({
			type: 'gatherQi',
			actorId: 'hero'
		});

		battle.hasActed = true;
		const faced = selectBattle(session.selection, battle, { type: 'faceMode' });
		expect(faced.selection.mode).toBe('facing');
		const chosen = selectBattle(faced.selection, battle, {
			type: 'cursor',
			dx: 0,
			dz: -1
		});
		expect(chosen.selection.facing).toBe('N');
		expect(selectBattle(chosen.selection, battle, { type: 'faceMode' }).selection.facing).toBe('N');
		const ended = selectBattle(faced.selection, battle, { type: 'confirm' });
		expect(ended.command).toEqual({ type: 'endTurn', actorId: 'hero', facing: 'E' });
	});

	it('uses the shared squad bag for a healing pill and rejects a full resource', () => {
		const { session } = newSession();
		const battle = session.battle;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.health = 50;

		const healed = selectBattle(session.selection, battle, {
			type: 'usePill',
			pillId: 'lesser_healing_pill'
		});
		expect(healed.command).toEqual({
			type: 'useItem',
			actorId: 'hero',
			pillId: 'lesser_healing_pill',
			targetId: 'hero'
		});

		hero.health = hero.maxHealth;
		const full = selectBattle(session.selection, battle, {
			type: 'usePill',
			pillId: 'lesser_healing_pill'
		});
		expect(full.command).toBeNull();
		expect(full.rejection).toMatch(/full/i);

		delete battle.squadBag.lesser_healing_pill;
		const empty = selectBattle(session.selection, battle, {
			type: 'usePill',
			pillId: 'lesser_healing_pill'
		});
		expect(empty.command).toBeNull();
		expect(english(empty.rejection)).toMatch(/pill/i);
	});
});

describe('stepBattleSession', () => {
	it('drains a reduced-motion hero move, reconciles shown and resets the selection', () => {
		const { session, quickSlots } = newSession();

		step(
			session,
			[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			quickSlots
		);

		expect(session.pending).toEqual([]);
		expect(session.battle.hasMoved).toBe(true);
		expect(session.shown.fighters.hero.cell).toEqual({ x: 4, z: 3 });
		expect(session.selection).toMatchObject({ mode: 'idle', cursor: { x: 4, z: 3 } });
		expect(session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell).toEqual({
			x: 4,
			z: 3
		});
	});

	it('shows the drained qi that comes back to a Master of Cotton Palm', () => {
		const items = createStarterItemProgress();
		const battle = createBattle(
			createEncounterSetup(
				'practice_spar',
				{ hero: { x: 1, z: 3 }, lan: { x: 1, z: 4 } },
				cloneRoster(FULL_ROSTER),
				items,
				{ cotton_palm: 7 }
			)
		).state;
		const session = createBattleSession(battle, 'practice_spar');
		const fighter = (id: string) => session.battle.fighters.find((entry) => entry.id === id)!;
		for (let turn = 0; turn < 30 && activeId(session) !== 'lan'; turn += 1) {
			step(session, activeId(session) === 'hero' ? [{ type: 'guard' }] : [], items.quickSlots);
			if (session.selection.mode === 'facing') {
				step(session, [{ type: 'confirm' }], items.quickSlots);
			}
		}
		expect(activeId(session)).toBe('lan');
		const target = session.battle.fighters.find(({ side }) => side === 'enemy')!;
		fighter('hero').cell = { x: 0, z: 0 };
		target.cell = { ...fighter('lan').cell, z: fighter('lan').cell.z - 1 };
		target.qi = 50;
		const qiBefore = fighter('lan').qi;

		step(
			session,
			[
				{ type: 'selectMove', slot: 'technique' },
				{ type: 'clickCell', cell: target.cell },
				{ type: 'confirm' }
			],
			items.quickSlots,
			false
		);
		const strike = session.pending.find((event) => event.type === 'damaged');
		if (strike?.type !== 'damaged') throw new Error('expected a hit');
		expect(strike.qiReturned).toBeGreaterThan(0);
		// Checked during playback, before the end of the turn copies the real battle back.
		while (session.pending.includes(strike)) {
			step(session, [], items.quickSlots, false);
		}
		expect(session.pending.length).toBeGreaterThan(0);
		const { qiCost } = fighter('lan').moves.technique;
		expect(session.shown.fighters.lan.qi).toBe(qiBefore - qiCost + strike.qiReturned);
	});

	it('holds the pre-command presentation until the ordered playback drains', () => {
		const { session, quickSlots } = newSession();

		step(
			session,
			[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			quickSlots,
			false
		);

		expect(session.pending.length).toBeGreaterThan(0);
		expect(session.shown.fighters.hero.cell).toEqual({ x: 1, z: 3 });
		expect(session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell).toEqual({
			x: 4,
			z: 3
		});

		drain(session, quickSlots);
		expect(session.shown.fighters.hero.cell).toEqual({ x: 4, z: 3 });
		expect(session.selection.mode).toBe('idle');
	});

	it('continues past a rejected idle click but stops after an accepted command', () => {
		const { session, quickSlots } = newSession();

		expect(step(session, [{ type: 'clickCell', cell: { x: 7, z: 7 } }], quickSlots)).toEqual({
			type: 'feedback',
			message: 'Select a reachable cell'
		});
		expect(session.battle.hasActed).toBe(false);

		const sameFrame = newSession();
		const signal = step(
			sameFrame.session,
			[{ type: 'clickCell', cell: { x: 7, z: 7 } }, { type: 'guard' }, { type: 'moveMode' }],
			sameFrame.quickSlots,
			false
		);

		expect(signal).toEqual({ type: 'feedback', message: 'Select a reachable cell' });
		expect(sameFrame.session.battle.hasActed).toBe(true);
		expect(
			sameFrame.session.battle.fighters.find((fighter) => fighter.id === 'hero')!.guarding
		).toBe(true);
		expect(sameFrame.session.pending.some((event) => event.type === 'guarded')).toBe(true);
	});

	it('discards combat intents during playback and auto-enters a non-cancellable facing', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };

		step(
			session,
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			quickSlots,
			false
		);
		expect(session.pending.length).toBeGreaterThan(0);
		expect(session.battle.hasActed).toBe(true);

		const beforeHealth = session.battle.fighters.find((fighter) => fighter.id === 'lu')!.health;
		step(session, [{ type: 'guard' }, { type: 'selectMove', slot: 'basic' }], quickSlots, false);
		expect(session.battle.fighters.find((fighter) => fighter.id === 'lu')!.health).toBe(
			beforeHealth
		);

		drain(session, quickSlots);
		expect(session.selection.mode).toBe('facing');
		expect(session.selection.facing).toBe('E');
		expect(session.result).toBeNull();
	});

	it('holds the Guard pose through the opposing turn and clears it on turn start', () => {
		const { session, quickSlots } = newSession();

		step(session, [{ type: 'guard' }], quickSlots, false);
		expect(session.shown.fighters.hero.pose).toBe('idle');
		while (session.pending.length) step(session, [], quickSlots, false);
		expect(session.shown.fighters.hero).toMatchObject({ guarding: true, pose: 'guard' });
		step(session, [{ type: 'confirm' }], quickSlots);
		expect(activeId(session)).toBe('lu');
		expect(session.shown.fighters.hero).toMatchObject({ guarding: true, pose: 'guard' });
		waitForHeroTurn(session, quickSlots);
		expect(session.shown.fighters.hero).toMatchObject({ guarding: false, pose: 'idle' });
	});

	it('shows a nonlethal last hit for a playback beat before entering facing', () => {
		const items = createStarterItemProgress();
		const battle = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, items)
		).state;
		battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		const session = createBattleSession(battle, 'first_day_spar');

		step(
			session,
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			items.quickSlots,
			false
		);
		for (let tick = 0; tick < 30 && session.shown.fighters.lu.health === 100; tick++) {
			step(session, [], items.quickSlots, false);
		}
		expect(session.shown.fighters.lu).toMatchObject({ health: 72, pose: 'hit' });
		expect(session.selection.mode).not.toBe('facing');

		step(session, [{ type: 'confirm' }], items.quickSlots, false);
		expect(session.shown.fighters.lu.pose).toBe('hit');
		expect(activeId(session)).toBe('hero');
		for (let tick = 0; tick < 30 && session.pending.length; tick++) {
			step(session, [], items.quickSlots, false);
		}
		expect(session.shown.fighters.lu.pose).toBe('idle');
		expect(session.selection.mode).toBe('facing');
	});

	it('resolves a quick-slot pill through the shared battle bag and ages its effects', () => {
		const { session, quickSlots } = newSession();
		const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.health = 50;

		step(session, [{ type: 'useQuickSlot', slot: 1 }], quickSlots);

		expect(session.battle.fighters.find((fighter) => fighter.id === 'hero')!.health).toBe(85);
		expect(session.battle.squadBag.lesser_healing_pill).toBe(2);
		expect(session.shown.fighters.hero.health).toBe(85);
		expect(session.shown.bag.lesser_healing_pill).toBe(2);
		expect(session.selection.mode).toBe('facing');

		const damage = stepBattleSession(session, [], frame, true, quickSlots);
		expect(damage).toBeNull();
		expect(session.effects).toHaveLength(0);
	});

	it('cancels an optional move or aim selection through the shared intent', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'moveMode' }], quickSlots, false);
		expect(session.selection.mode).toBe('move');

		step(session, [{ type: 'cancel' }], quickSlots, false);
		expect(session.selection.mode).toBe('idle');
		expect(session.pending).toEqual([]);
	});

	it('refuses to cancel a stale selection while playback is pending', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'moveMode' }], quickSlots, false);
		step(
			session,
			[cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			quickSlots,
			false
		);
		expect(session.pending.length).toBeGreaterThan(0);
		expect(session.selection.mode).toBe('move');
		expect(cancelBattleSelection(session)).toBe(false);
		expect(session.selection.mode).toBe('move');
	});

	it('only produces a confirm command for a legal reachable destination or aim', () => {
		const { session } = newSession();
		const moved = selectBattle(session.selection, session.battle, { type: 'moveMode' });
		expect(selectBattle(moved.selection, session.battle, { type: 'confirm' }).command).toBeNull();

		const reachable = selectBattle(moved.selection, session.battle, cursor(1, 0));
		expect(
			selectBattle(reachable.selection, session.battle, { type: 'confirm' }).command
		).toMatchObject({ type: 'move', actorId: 'hero' });

		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		const aimed = selectBattle(session.selection, session.battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		expect(
			selectBattle(aimed.selection, session.battle, { type: 'confirm' }).command
		).toMatchObject({ type: 'useMove', actorId: 'hero' });

		const invalid = selectBattle(aimed.selection, session.battle, cursor(1, 1));
		expect(invalid.selection.aim).toBeNull();
		expect(selectBattle(invalid.selection, session.battle, { type: 'confirm' }).command).toBeNull();
	});

	it('rejects actions after acting and ignores player selections during Lu’s turn', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'moveMode' }, cursor(1, 0), { type: 'confirm' }], quickSlots);
		const moved = selectBattle(session.selection, session.battle, { type: 'moveMode' });
		expect(moved.command).toBeNull();
		expect(moved.rejection).toMatch(/already moved/);

		step(session, [{ type: 'guard' }], quickSlots);
		const blocked: BattleSelectionIntent[] = [
			{ type: 'moveMode' },
			{ type: 'selectMove', slot: 'basic' },
			{ type: 'guard' },
			{ type: 'gatherQi' },
			{ type: 'usePill', pillId: 'lesser_healing_pill' }
		];
		for (const intent of blocked) {
			const result = selectBattle(session.selection, session.battle, intent);
			expect(result).toMatchObject({
				command: null,
				selection: session.selection,
				rejection: expect.stringMatching(/already acted/)
			});
		}

		const heroSelection = session.selection;
		step(session, [{ type: 'confirm' }], quickSlots);
		expect(activeId(session)).toBe('lu');
		expect(selectBattle(heroSelection, session.battle, { type: 'confirm' })).toEqual({
			selection: heroSelection,
			command: null,
			rejection: null
		});
	});

	it('rejects full qi and updates the shown bag when the last qi pill is consumed', () => {
		const items = createStarterItemProgress();
		items.inventory.lesser_qi_pill = 1;
		items.quickSlots[3] = 'lesser_qi_pill';
		const { session, quickSlots } = newSession(items);

		expect(step(session, [{ type: 'useQuickSlot', slot: 3 }], quickSlots)).toEqual({
			type: 'feedback',
			message: 'Qi is full'
		});
		expect(session.battle.squadBag.lesser_qi_pill).toBe(1);
		expect(session.battle.hasActed).toBe(false);
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.qi = 30;

		step(session, [{ type: 'useQuickSlot', slot: 2 }], quickSlots);
		expect(session.shown.fighters.hero.qi).toBeGreaterThan(30);
		expect(session.shown.bag.lesser_qi_pill).toBeUndefined();
		expect(session.battle.squadBag.lesser_qi_pill).toBeUndefined();
	});

	it('plays a lethal counter in order and leaves no facing phase to confirm', () => {
		const items = createStarterItemProgress();
		const battle = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, items)
		).state;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		hero.health = 1;
		battle.fighters.find((fighter) => fighter.id === 'lu')!.guarding = true;
		const session = createBattleSession(battle, 'first_day_spar');
		const nextEvent = () => {
			const remaining = session.pending.length;
			for (let tick = 0; tick < 4 && session.pending.length === remaining; tick++) {
				stepBattleSession(session, [], 0.05, false, items.quickSlots);
			}
			expect(session.pending).toHaveLength(remaining - 1);
		};

		step(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			items.quickSlots,
			false
		);
		expect(session.battle.outcome).toBe('defeat');
		expect(session.shown.outcome).toBe('ongoing');
		nextEvent();
		expect(session.shown.fighters.hero.pose).toBe('strike');
		nextEvent();
		expect(session.shown.fighters.lu.pose).toBe('hit');
		nextEvent();
		expect(session.shown.fighters.lu.pose).toBe('strike');
		expect(session.shown.fighters.hero.health).toBe(1);
		nextEvent();
		expect(session.shown.fighters.hero.health).toBe(0);
		expect(session.shown.fighters.hero.pose).toBe('hit');
		expect(session.result).toBeNull();
		nextEvent();
		expect(session.shown.fighters.hero.pose).toBe('defeated');
		nextEvent();
		expect(session.result?.outcome).toBe('defeat');
		expect(session.selection.mode).toBe('idle');
	});

	it('surfaces an empty quick slot as feedback without changing the battle', () => {
		const { session, quickSlots } = newSession();
		const original = structuredClone(session.battle);

		const signal = step(session, [{ type: 'useQuickSlot', slot: 3 }], quickSlots);

		expect(signal).toEqual({ type: 'feedback', message: msg('Slot {slot} is empty', { slot: 3 }) });
		expect(session.battle).toEqual(original);
		expect(session.pending).toEqual([]);
	});

	it('issues exactly one AI command per idle boundary and replans after each drain', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		step(session, [{ type: 'confirm' }], quickSlots);
		expect(activeId(session)).toBe('lu');

		step(session, [], quickSlots, false);
		const afterMove = session.battle;
		expect(afterMove).toMatchObject({ hasMoved: true, hasActed: false });
		expect(session.pending[0]?.type).toBe('moved');
		while (session.pending.length) {
			step(session, [], quickSlots, false);
			expect(session.battle).toBe(afterMove);
		}

		step(session, [], quickSlots, false);
		expect(session.battle).toMatchObject({ hasMoved: true, hasActed: true });
		expect(session.pending.length).toBeGreaterThan(0);
		expect(activeId(session)).toBe('lu');
	});

	it('discards deployment-only intents in combat', () => {
		const { session, quickSlots } = newSession();
		const before = structuredClone(session.battle);

		expect(
			step(
				session,
				[
					{ type: 'selectDisciple', discipleId: 'lu' },
					{ type: 'reserveDisciple', discipleId: 'lu' },
					{ type: 'stepGrade', by: 1 },
					{ type: 'pickGrade', grade: 2 },
					{ type: 'beginBattle' }
				],
				quickSlots
			)
		).toBeNull();
		expect(session.battle).toEqual(before);
		expect(session.pending).toEqual([]);
	});

	it('reports an unknown active enemy with no authored AI profile', () => {
		const { session, quickSlots } = newSession();
		const enemy = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		enemy.id = 'foreign_enemy';
		session.battle.turnOrder = ['foreign_enemy'];
		session.battle.turnIndex = 0;
		session.battle.hasMoved = false;
		session.battle.hasActed = false;

		expect(step(session, [], quickSlots)).toEqual({
			type: 'feedback',
			message: 'foreign_enemy has no authored AI profile'
		});
	});

	it('does not label an enemy ID collision from the disciple catalog', () => {
		const { session, quickSlots } = newSession();
		const enemy = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		enemy.id = 'mei';
		session.battle.turnOrder = ['mei'];
		session.battle.turnIndex = 0;
		session.battle.hasActed = false;

		expect(step(session, [], quickSlots)).toEqual({
			type: 'feedback',
			message: 'mei has no authored AI profile'
		});
	});

	it('reports an enemy planner with no legal command', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		step(session, [{ type: 'confirm' }], quickSlots);
		const planner = vi.spyOn(battleApi, 'planBattleTurn').mockReturnValue([]);
		try {
			expect(step(session, [], quickSlots)).toEqual({
				type: 'feedback',
				message: 'Lu cannot find a legal command'
			});
		} finally {
			planner.mockRestore();
		}
	});

	it('reports an enemy command the engine rejects', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		step(session, [{ type: 'confirm' }], quickSlots);
		const planner = vi
			.spyOn(battleApi, 'planBattleTurn')
			.mockReturnValue([{ type: 'guard', actorId: 'hero' }]);
		try {
			expect(step(session, [], quickSlots)).toEqual({
				type: 'feedback',
				message: "Lu's command was rejected: wrongActor"
			});
		} finally {
			planner.mockRestore();
		}
	});

	it('stringifies a non-Error planner failure', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		step(session, [{ type: 'confirm' }], quickSlots);
		const planner = vi.spyOn(battleApi, 'planBattleTurn').mockImplementation(() => {
			throw 'planner failure';
		});
		try {
			expect(step(session, [], quickSlots)).toEqual({
				type: 'feedback',
				message: 'Lu could not act: planner failure'
			});
		} finally {
			planner.mockRestore();
		}
	});

	it('reports a planner failure once and leaves the battle unchanged on later ticks', () => {
		const { session, quickSlots } = newSession();
		step(session, [{ type: 'guard' }], quickSlots);
		step(session, [{ type: 'confirm' }], quickSlots);
		expect(activeId(session)).toBe('lu');
		const before = structuredClone(session.battle);

		const planner = vi.spyOn(battleApi, 'planBattleTurn').mockImplementation(() => {
			throw new Error('planner failure');
		});
		try {
			expect(step(session, [], quickSlots)).toEqual({
				type: 'feedback',
				message: 'Lu could not act: planner failure'
			});
			expect(step(session, [], quickSlots)).toBeNull();
			expect(planner).toHaveBeenCalledTimes(1);
			expect(session.battle).toEqual(before);
			expect(session.pending).toEqual([]);
			expect(step(session, [{ type: 'retry' }], quickSlots)).toEqual({ type: 'retry' });
			expect(step(session, [{ type: 'return' }], quickSlots)).toEqual({ type: 'return' });
			expect(step(session, [{ type: 'confirm' }], quickSlots)).toEqual({ type: 'return' });
		} finally {
			planner.mockRestore();
		}
	});
});

describe('the recorded victory line', () => {
	it('wins round 5 with the task-1 hero commands and real Lu replanning', () => {
		const { session, quickSlots } = newSession();

		const heroTurn = (groups: BattleIntent[][]) => {
			waitForHeroTurn(session, quickSlots);
			for (const intents of groups) {
				const signal = step(session, intents, quickSlots);
				if (signal) throw new Error(`unexpected signal: ${JSON.stringify(signal)}`);
				drain(session, quickSlots);
			}
		};

		const moveTo = (x: number, z: number): BattleIntent[] => {
			const hero = session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
			return [
				{ type: 'moveMode' },
				...Array.from({ length: Math.abs(x - hero.cell.x) }, () =>
					cursor(Math.sign(x - hero.cell.x), 0)
				),
				...Array.from({ length: Math.abs(z - hero.cell.z) }, () =>
					cursor(0, Math.sign(z - hero.cell.z))
				),
				{ type: 'confirm' }
			];
		};

		// Turn 1: move to (4,3), Cloud Sweep (5,3), end facing E.
		heroTurn([
			moveTo(4, 3),
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			[{ type: 'confirm' }]
		]);
		// Turn 2: Cloud Sweep (4,2), end facing N.
		heroTurn([
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			[cursor(0, -1), { type: 'confirm' }]
		]);
		// Turn 3: Piercing Thrust (5,3), end facing E.
		heroTurn([
			[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }],
			[cursor(1, 0), { type: 'confirm' }]
		]);
		// Turn 4: Sword Cut (4,2), end facing N.
		heroTurn([
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			[cursor(0, -1), { type: 'confirm' }]
		]);
		// Turn 5: Piercing Thrust (5,3) ends the spar.
		heroTurn([[{ type: 'selectMove', slot: 'technique' }, { type: 'confirm' }]]);

		expect(session.battle.outcome).toBe('victory');
		expect(session.battle.round).toBe(5);
		expect(session.shown.fighters.lu.health).toBe(0);
		expect(session.shown.fighters.hero.health).toBe(23);
		expect(session.shown.bag).toEqual({ lesser_healing_pill: 3, lesser_qi_pill: 2 });
		expect(session.result).toEqual({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false,
			rounds: 5
		});
		expect(session.pending).toEqual([]);
	});

	it('shows no result until the terminal playback drains', () => {
		const { session, quickSlots } = newSession();
		session.battle.outcome = 'victory';
		session.battle.fighters.find((fighter) => fighter.id === 'lu')!.health = 0;
		session.pending = [{ type: 'battleEnded', outcome: 'victory' }];

		stepBattleSession(session, [], frame, false, quickSlots);
		expect(session.result).toBeNull();
		drain(session, quickSlots);
		expect(session.result?.outcome).toBe('victory');
	});

	it('signals Retry for either terminal outcome and Return for both', () => {
		const { session, quickSlots } = newSession();
		session.battle.outcome = 'defeat';
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.health = 0;
		stepBattleSession(session, [], frame, true, quickSlots);
		expect(session.result?.outcome).toBe('defeat');

		expect(step(session, [{ type: 'retry' }], quickSlots)).toEqual({ type: 'retry' });
		expect(step(session, [{ type: 'return' }], quickSlots)).toEqual({ type: 'return' });
		expect(step(session, [{ type: 'confirm' }], quickSlots)).toEqual({ type: 'return' });

		session.result = {
			outcome: 'victory',
			rewards: [{ itemId: 'reinforced_training_robe', count: 1 }],
			questAdvanced: true,
			rounds: 5
		};
		expect(step(session, [{ type: 'retry' }], quickSlots)).toEqual({ type: 'retry' });
		expect(step(session, [{ type: 'return' }], quickSlots)).toEqual({ type: 'return' });
	});
});

describe('shown turn order', () => {
	it('folds turn-ended, turn-started and facing into the shown order', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };

		step(session, [{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }], quickSlots, false);
		drainAnimated(session, quickSlots);
		expect(session.selection.mode).toBe('facing');
		expect(session.shown).toMatchObject({
			activeId: 'hero',
			order: ['hero', 'lu'],
			actedIds: ['hero'],
			nextRound: ['hero', 'lu']
		});

		step(session, [{ type: 'cursor', dx: 0, dz: -1 }], quickSlots, false);
		step(session, [{ type: 'confirm' }], quickSlots, false);
		expect(session.pending).toHaveLength(2);
		while (session.pending.length === 2) {
			stepBattleSession(session, [], 0.05, false, quickSlots);
		}
		// The first event (end turn) landed; the next turn start is still playing.
		expect(session.shown).toMatchObject({ activeId: 'hero', actedIds: ['hero'] });
		expect(session.shown.fighters.hero.facing).toBe('N');
		drainAnimated(session, quickSlots);
		expect(session.shown.activeId).toBe('lu');
		expect(session.shown.actedIds).toEqual(['hero']);
	});

	it('marks an unacted fighter acted when its turn ends without a prior mark', () => {
		const { session, quickSlots } = newSession();
		expect(session.shown.actedIds).toEqual([]);
		session.pending = [
			{ type: 'turnEnded', actorId: 'lu', facingBefore: 'E', facingAfter: 'N' },
			{ type: 'turnStarted', actorId: 'hero', qiBefore: 100, qiAfter: 100 }
		];
		while (session.pending.length > 1) {
			stepBattleSession(session, [], 0.05, false, quickSlots);
		}
		expect(session.shown.actedIds).toEqual(['lu']);
		expect(session.shown.fighters.lu.facing).toBe('N');
	});

	it('does not mark a defeated fighter acted when its turn end plays afterward', () => {
		const { session, quickSlots } = newSession();
		session.pending = [
			{ type: 'defeated', fighterId: 'hero' },
			{ type: 'turnEnded', actorId: 'hero', facingBefore: 'E', facingAfter: 'N' },
			{ type: 'battleEnded', outcome: 'defeat' }
		];
		const playEvent = () => {
			const remaining = session.pending.length;
			for (let tick = 0; tick < 20 && session.pending.length === remaining; tick += 1) {
				stepBattleSession(session, [], 0.05, false, quickSlots);
			}
			expect(session.pending).toHaveLength(remaining - 1);
		};

		playEvent();
		expect(session.shown.order).not.toContain('hero');
		playEvent();
		expect(session.pending).toHaveLength(1);
		expect(session.shown.actedIds).not.toContain('hero');
		expect(session.shown.fighters.hero.pose).toBe('defeated');
	});

	it('ignores non-exit intents once the result is final', () => {
		const { session, quickSlots } = newSession();
		session.result = { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 5 };
		expect(step(session, [{ type: 'guard' }], quickSlots)).toBeNull();
		expect(step(session, [{ type: 'retry' }], quickSlots)).toEqual({ type: 'retry' });
	});

	it('resets the order on a shown round start and filters a defeated fighter and preview', () => {
		const { session, quickSlots } = newSession();
		session.pending = [
			{ type: 'roundStarted', round: 2, order: ['lu', 'hero'] },
			{ type: 'turnStarted', actorId: 'lu', qiBefore: 100, qiAfter: 100 }
		];
		while (session.pending.length === 2) {
			stepBattleSession(session, [], 0.05, false, quickSlots);
		}
		expect(session.shown).toMatchObject({ round: 2, order: ['lu', 'hero'], actedIds: [] });

		const lethal = newSession();
		const hero = lethal.session.battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		lethal.session.battle.fighters.find((fighter) => fighter.id === 'lu')!.health = 1;
		step(
			lethal.session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			lethal.quickSlots,
			false
		);
		while (
			lethal.session.pending.length > 0 &&
			lethal.session.shown.fighters.lu.pose !== 'defeated'
		) {
			stepBattleSession(lethal.session, [], 0.05, false, lethal.quickSlots);
		}
		expect(lethal.session.shown.fighters.lu.pose).toBe('defeated');
		expect(lethal.session.result).toBeNull();
		expect(lethal.session.shown.order).toEqual(['hero']);
		expect(lethal.session.shown.actedIds).toEqual([]);
		expect(lethal.session.shown.nextRound).toEqual(['hero']);
		drainAnimated(lethal.session, lethal.quickSlots);
		expect(lethal.session.result?.outcome).toBe('victory');
		expect(lethal.session.shown.nextRound).toEqual([]);
	});
});

describe('battle effect aging', () => {
	it('ages battle-local damage numbers on every unpaused tick and expires them', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		step(session, [{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }], quickSlots);
		expect(session.effects.length).toBeGreaterThan(0);

		for (let index = 0; index < Math.ceil(BATTLE_EFFECT_DURATION / frame) + 2; index += 1) {
			stepBattleSession(session, [], frame, true, quickSlots);
		}
		expect(session.effects).toEqual([]);
	});
});

function newSquadSession(items = createStarterItemProgress()): {
	session: BattleSession;
	quickSlots: QuickSlotLoadout;
} {
	return {
		session: createBattleSession(
			createBattle(
				createEncounterSetup(
					'practice_spar',
					PRACTICE_DEPLOYMENT as EncounterPlacements,
					cloneRoster(FULL_ROSTER),
					items
				)
			).state,
			'practice_spar'
		),
		quickSlots: items.quickSlots
	};
}

/** Makes one living fighter the active actor of a settled presentation boundary. */
function activateSquadActor(session: BattleSession, actorId: string): void {
	session.battle.turnOrder = [actorId];
	session.battle.turnIndex = 0;
	session.battle.hasMoved = false;
	session.battle.hasActed = false;
	session.shown.activeId = actorId;
}

/** One adjacent enemy in range and every other foe already down, isolating the actor test. */
function isolateAgainstOneEnemy(session: BattleSession, actorId: string): string {
	const battle = session.battle;
	const actor = battle.fighters.find((fighter) => fighter.id === actorId)!;
	actor.cell = { x: 4, z: 3 };
	actor.facing = 'E';
	actor.health = 40;
	actor.qi = 100;
	for (const enemy of battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
		enemy.health = 0;
		enemy.cell = { x: 7, z: 0 };
		enemy.guarding = false;
	}
	const target = battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
	target.health = 75;
	target.cell = { x: 5, z: 3 };
	activateSquadActor(session, actorId);
	return actorId;
}

describe('squad combat session', () => {
	it.each(['hero', 'lu', 'mei', 'shi', 'tao'] as const)(
		'commands, forecasts and self-uses the shared bag for %s',
		(actorId) => {
			const { session, quickSlots } = newSquadSession();
			const battle = session.battle;
			isolateAgainstOneEnemy(session, actorId);
			const actor = battle.fighters.find((fighter) => fighter.id === actorId)!;
			const expectedFinisher = EXTERNAL_ARTS[actor.externalArtId].moves.finisher;

			// Art selection uses the acting ally's external art and seeds the first legal aim.
			const aimed = selectBattle(session.selection, battle, {
				type: 'selectMove',
				slot: 'finisher'
			});
			expect(aimed.selection).toMatchObject({
				mode: 'aim',
				moveId: expectedFinisher,
				aim: { x: 5, z: 3 }
			});
			const attacked = selectBattle(aimed.selection, battle, { type: 'confirm' });
			expect(attacked.command).toMatchObject({
				type: 'useMove',
				actorId,
				moveId: expectedFinisher
			});
			if (attacked.command?.type !== 'useMove') throw new Error('expected an attack command');
			const forecast = forecastMove(battle, actorId, attacked.command.moveId, attacked.command.aim);
			expect(forecast).toMatchObject({
				accepted: true,
				forecast: {
					actorId,
					hits: [expect.objectContaining({ targetId: 'practice_palm_2' })]
				}
			});

			// Qi affordability reads the acting ally, not the hero.
			actor.qi = 0;
			expect(
				selectBattle(session.selection, battle, { type: 'selectMove', slot: 'technique' }).rejection
			).toBe('Not enough qi');
			actor.qi = 100;

			// A pill is self-use only: the command targets the active ally itself.
			actor.health = 10;
			const pill = selectBattle(session.selection, battle, {
				type: 'usePill',
				pillId: 'lesser_healing_pill'
			});
			expect(pill.command).toMatchObject({
				type: 'useItem',
				actorId,
				targetId: actorId,
				pillId: 'lesser_healing_pill'
			});
			actor.health = actor.maxHealth;
			expect(
				selectBattle(session.selection, battle, {
					type: 'usePill',
					pillId: 'lesser_healing_pill'
				}).rejection
			).toBe('Health is full');

			// Movement and facing start from the acting ally's own cell.
			actor.qi = 100;
			actor.facing = 'W';
			const moving = selectBattle(session.selection, battle, { type: 'moveMode' });
			expect(moving.selection).toMatchObject({
				mode: 'move',
				cursor: { x: 4, z: 3 },
				facing: 'W'
			});
			const down = selectBattle(moving.selection, battle, cursor(0, 1));
			expect(selectBattle(down.selection, battle, { type: 'confirm' }).command).toMatchObject({
				type: 'move',
				actorId,
				cell: { x: 4, z: 4 }
			});

			// The overlay publishes the acting ally's legal reachable set and aims.
			stepBattleSession(session, [{ type: 'selectMove', slot: 'basic' }], frame, true, quickSlots);
			expect(session.selection.mode).toBe('aim');
			expect(session.overlay.active).toBe(true);
			expect(session.overlay.targets.length).toBeGreaterThan(0);
			expect(battleActorCanAct(session)).toBe(true);
		}
	);

	it('never drives allies with the AI and dispatches each enemy with its authored profile', () => {
		const { session, quickSlots } = newSquadSession();
		const planner = vi.spyOn(battleApi, 'planBattleTurn');
		const encounter = ENCOUNTERS.practice_spar;
		try {
			for (const enemyId of ['practice_senior', 'practice_palm_2', 'practice_darts']) {
				activateSquadActor(session, enemyId);
				session.pending = [];
				session.aiError = null;
				const before = session.battle;
				planner.mockClear();
				stepBattleSession(session, [], frame, true, quickSlots);
				const profile = encounter.enemies.find((enemy) => enemy.id === enemyId)!.profile;
				expect(planner).toHaveBeenCalledTimes(1);
				expect(planner.mock.calls[0][1]).toBe(enemyId);
				expect(planner.mock.calls[0][2]).toEqual(profile);
				expect(session.battle).not.toBe(before);
			}

			// An active ally waits for player input; no planner call and no skipped turn.
			activateSquadActor(session, 'mei');
			session.pending = [];
			planner.mockClear();
			const before = structuredClone(session.battle);
			stepBattleSession(session, [], frame, true, quickSlots);
			expect(planner).not.toHaveBeenCalled();
			expect(session.battle).toEqual(before);
			expect(getTurnOrder(session.battle).activeId).toBe('mei');
		} finally {
			planner.mockRestore();
		}
	});

	it('names the actual enemy when its AI dispatch fails', () => {
		const { session, quickSlots } = newSquadSession();
		activateSquadActor(session, 'practice_palm_2');
		const planner = vi.spyOn(battleApi, 'planBattleTurn').mockImplementation(() => {
			throw new Error('planner failure');
		});
		try {
			expect(stepBattleSession(session, [], frame, true, quickSlots)).toEqual({
				type: 'feedback',
				message: 'Palm 2 could not act: planner failure'
			});
			expect(session.aiError).toBe('Palm 2 could not act: planner failure');
		} finally {
			planner.mockRestore();
		}
	});

	it('resets the selection to the next living actor when a counter kills an ally', () => {
		const { session, quickSlots } = newSquadSession();
		const battle = session.battle;
		const shi = battle.fighters.find((fighter) => fighter.id === 'shi')!;
		const target = battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		shi.cell = { x: 4, z: 3 };
		shi.facing = 'E';
		shi.health = 1;
		for (const enemy of battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			enemy.health = 0;
			enemy.cell = { x: 7, z: 0 };
		}
		battle.turnOrder = ['shi', 'lu'];
		battle.turnIndex = 0;
		session.shown.activeId = 'shi';
		target.cell = { x: 5, z: 3 };
		target.guarding = true;
		target.health = 75;

		stepBattleSession(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			frame,
			true,
			quickSlots
		);

		expect(session.battle.fighters.find((fighter) => fighter.id === 'shi')!.health).toBe(0);
		expect(session.result).toBeNull();
		expect(getTurnOrder(session.battle).order).not.toContain('shi');
		expect(session.shown.activeId).toBe('lu');
		expect(battleActorCanAct(session)).toBe(true);
		expect(session.selection).toMatchObject({
			mode: 'idle',
			cursor: {
				...session.battle.fighters.find((fighter) => fighter.id === 'lu')!.cell
			}
		});
	});

	it('ignores squad commands when the shown actor does not own the authoritative turn', () => {
		const { session, quickSlots } = newSquadSession();
		const battle = session.battle;
		battle.turnOrder = ['mei', 'hero'];
		battle.turnIndex = 0;
		battle.hasMoved = false;
		battle.hasActed = false;
		session.shown.activeId = 'hero';
		const battleBefore = structuredClone(battle);
		const selectionBefore = structuredClone(session.selection);

		expect(battleActorCanAct(session)).toBe(false);
		expect(stepBattleSession(session, [{ type: 'guard' }], frame, true, quickSlots)).toBeNull();
		expect(session.battle).toEqual(battleBefore);
		expect(session.selection).toEqual(selectionBefore);

		// The same intent lands once the presentation shows the authoritative actor.
		session.shown.activeId = 'mei';
		expect(battleActorCanAct(session)).toBe(true);
		stepBattleSession(session, [{ type: 'guard' }], frame, true, quickSlots);
		expect(session.battle.fighters.find((fighter) => fighter.id === 'mei')!.guarding).toBe(true);
	});

	it('discards allied input on the final drain tick before the same confirm advances', () => {
		const { session, quickSlots } = newSquadSession();
		isolateAgainstOneEnemy(session, 'mei');

		stepBattleSession(
			session,
			[{ type: 'selectMove', slot: 'finisher' }, { type: 'confirm' }],
			frame,
			false,
			quickSlots
		);
		expect(session.pending.length).toBeGreaterThan(0);
		// Advance to the synthetic holdHit beat: draining it is the tick that reaches afterDrain.
		for (
			let tick = 0;
			tick < 200 && (session.pending.length > 1 || session.pending[0]?.type !== 'holdHit');
			tick += 1
		) {
			stepBattleSession(session, [], 0.05, false, quickSlots);
		}
		expect(session.pending).toEqual([{ type: 'holdHit' }]);
		// Make the next frame the one that drains the final event into afterDrain.
		session.eventElapsed = BATTLE_EVENT_DURATION;
		const turnBefore = getTurnOrder(session.battle).activeId;
		const battleBefore = session.battle;

		// Confirm is legal once the turn settles and would end the turn; on the final drain tick it
		// must be discarded, not applied.
		expect(stepBattleSession(session, [{ type: 'confirm' }], frame, false, quickSlots)).toBeNull();
		expect(session.pending).toHaveLength(0);
		expect(getTurnOrder(session.battle).activeId).toBe(turnBefore);
		expect(session.battle).toBe(battleBefore);
		expect(session.selection.mode).toBe('facing');

		// The same input lands after settling.
		stepBattleSession(session, [{ type: 'confirm' }], frame, false, quickSlots);
		expect(getTurnOrder(session.battle).activeId).not.toBe(turnBefore);
	});

	it('lets surviving allies win after a companion falls without a premature result', () => {
		const { session, quickSlots } = newSquadSession();
		const battle = session.battle;
		const shi = battle.fighters.find((fighter) => fighter.id === 'shi')!;
		shi.health = 0;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		for (const enemy of battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			enemy.health = 0;
		}
		const last = battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		last.health = 1;
		last.cell = { x: 5, z: 3 };
		activateSquadActor(session, 'hero');

		stepBattleSession(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			frame,
			false,
			quickSlots
		);
		expect(session.result).toBeNull();
		expect(session.pending.length).toBeGreaterThan(0);
		drainAnimated(session, quickSlots);

		expect(session.result).toMatchObject({
			outcome: 'victory',
			rewards: [],
			questAdvanced: false
		});
		expect(hero.health).toBeGreaterThan(0);
		expect(shi.health).toBe(0);
	});

	it('takes hero death precedence over clearing the last enemy', () => {
		const { session, quickSlots } = newSquadSession();
		const battle = session.battle;
		const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
		hero.cell = { x: 4, z: 3 };
		hero.health = 1;
		for (const enemy of battle.fighters.filter((fighter) => fighter.side === 'enemy')) {
			enemy.health = 0;
		}
		const last = battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!;
		last.health = 75;
		last.cell = { x: 5, z: 3 };
		last.guarding = true;
		activateSquadActor(session, 'hero');

		stepBattleSession(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			frame,
			false,
			quickSlots
		);
		expect(session.result).toBeNull();
		drainAnimated(session, quickSlots);

		expect(session.battle.fighters.find((fighter) => fighter.id === 'hero')!.health).toBe(0);
		expect(
			session.battle.fighters.find((fighter) => fighter.id === 'practice_palm_2')!.health
		).toBeGreaterThan(0);
		expect(session.result).toMatchObject({
			outcome: 'defeat',
			rewards: [],
			questAdvanced: false
		});
	});
});

describe('presentation notices', () => {
	function stepWithNotices(
		session: BattleSession,
		intents: BattleIntent[],
		quickSlots: QuickSlotLoadout,
		notices: BattlePresentationNotice[],
		reducedMotion = true
	): BattleSessionSignal {
		return stepBattleSession(session, intents, frame, reducedMotion, quickSlots, notices);
	}

	function drainWithNotices(
		session: BattleSession,
		quickSlots: QuickSlotLoadout,
		notices: BattlePresentationNotice[],
		reducedMotion = true
	): void {
		for (let index = 0; index < 400 && session.pending.length > 0; index += 1) {
			stepWithNotices(session, [], quickSlots, notices, reducedMotion);
		}
		expect(session.pending).toHaveLength(0);
	}

	it('keeps a pending event silent until it is applied', () => {
		const { session, quickSlots } = newSession();
		const notices: BattlePresentationNotice[] = [];

		stepWithNotices(
			session,
			[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			quickSlots,
			notices,
			false
		);

		expect(session.pending.length).toBeGreaterThan(0);
		// The accepted command ticked, but its engine events stay silent until applied.
		expect(notices.every((notice) => notice.type.startsWith('ui'))).toBe(true);

		drainWithNotices(session, quickSlots, notices, false);
		expect(notices.map((notice) => notice.type)).toContain('moved');
	});

	it('emits each applied event once across repeated frames', () => {
		const { session, quickSlots } = newSession();
		const notices: BattlePresentationNotice[] = [];

		stepWithNotices(
			session,
			[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
			quickSlots,
			notices
		);
		const moveCount = notices.filter((notice) => notice.type === 'moved').length;
		expect(moveCount).toBe(1);

		// Idle frames after the drain must not duplicate anything.
		stepWithNotices(session, [], quickSlots, notices);
		stepWithNotices(session, [], quickSlots, notices);
		expect(notices.filter((notice) => notice.type === 'moved')).toHaveLength(moveCount);
	});

	it('emits all real events in order under reduced motion', () => {
		const { session, quickSlots } = newSession();
		const lu = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		lu.cell = { x: 2, z: 3 };
		const notices: BattlePresentationNotice[] = [];

		// One real multi-event command: strike and its damage land in a single batch.
		stepWithNotices(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			quickSlots,
			notices
		);

		expect(notices.map((notice) => notice.type)).toEqual([
			'uiSelect',
			'uiConfirm',
			'attacked',
			'damaged'
		]);
	});

	it('never emits the holdHit pacing beat', () => {
		const items = createStarterItemProgress();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, items)).state,
			'first_day_spar'
		);
		const lu = session.battle.fighters.find((fighter) => fighter.id === 'lu')!;
		lu.cell = { x: 2, z: 3 };
		const notices: BattlePresentationNotice[] = [];

		stepBattleSession(
			session,
			[{ type: 'selectMove', slot: 'basic' }, { type: 'confirm' }],
			frame,
			false,
			items.quickSlots,
			notices
		);
		drainWithNotices(session, items.quickSlots, notices, false);

		expect(notices.some((notice) => notice.type === 'damaged')).toBe(true);
		expect(notices.some((notice) => (notice as { type: string }).type === 'holdHit')).toBe(false);
	});
});

describe('accepted ui ticks', () => {
	function stepWithNotices(
		session: BattleSession,
		intents: BattleIntent[],
		quickSlots: QuickSlotLoadout,
		notices: BattlePresentationNotice[]
	): BattleSessionSignal {
		return stepBattleSession(session, intents, frame, true, quickSlots, notices);
	}

	function uiTypes(notices: BattlePresentationNotice[]): string[] {
		return notices.filter((notice) => notice.type.startsWith('ui')).map((notice) => notice.type);
	}

	it('ticks select for keyboard mode and cursor changes and confirm for the accepted move', () => {
		const { session, quickSlots } = newSession();
		const notices: BattlePresentationNotice[] = [];

		expect(
			stepWithNotices(
				session,
				[{ type: 'moveMode' }, cursor(1, 0), cursor(1, 0), cursor(1, 0), { type: 'confirm' }],
				quickSlots,
				notices
			)
		).toBeNull();

		expect(uiTypes(notices)).toEqual(['uiSelect', 'uiSelect', 'uiSelect', 'uiSelect', 'uiConfirm']);
		drain(session, quickSlots);
		expect(notices.filter((notice) => notice.type === 'moved')).toHaveLength(1);
	});

	it('keeps hover, pointer exit and repeated boundary cursors silent', () => {
		const { session, quickSlots } = newSession();
		const notices: BattlePresentationNotice[] = [];

		stepWithNotices(
			session,
			[
				{ type: 'hoverCell', cell: { x: 4, z: 3 } },
				{ type: 'hoverCell', cell: { x: 4, z: 3 } },
				{ type: 'pointerExit' }
			],
			quickSlots,
			notices
		);
		expect(notices).toEqual([]);

		// Keyboard cursors only move in move mode: the first boundary step ticks, the repeat is a
		// clamped no-op and stays silent.
		stepWithNotices(
			session,
			[{ type: 'moveMode' }, cursor(-9, 0), cursor(-9, 0)],
			quickSlots,
			notices
		);
		expect(uiTypes(notices)).toEqual(['uiSelect', 'uiSelect']);
		expect(session.selection.cursor).toEqual({ x: 0, z: 3 });
	});

	it('keeps a rejected action silent even though its selection preview changed', () => {
		const { session, quickSlots } = newSession();
		const notices: BattlePresentationNotice[] = [];

		// The accepted move-mode select stays audible; the rejected idle click adds no tick.
		const signal = stepWithNotices(
			session,
			[{ type: 'moveMode' }, { type: 'clickCell', cell: { x: 7, z: 7 } }],
			quickSlots,
			notices
		);

		expect(signal).toEqual({ type: 'feedback', message: expect.stringMatching(/reachable/i) });
		expect(uiTypes(notices)).toEqual(['uiSelect']);
	});

	it('ticks select then confirm for a two-click aim and confirm only for a move click', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters.find((fighter) => fighter.id === 'lu')!.cell = { x: 2, z: 3 };
		const aimNotices: BattlePresentationNotice[] = [];

		stepWithNotices(session, [{ type: 'selectMove', slot: 'basic' }], quickSlots, aimNotices);
		const aim: Cell = { ...(session.selection.aim as Cell) };
		stepWithNotices(
			session,
			[
				{ type: 'clickCell', cell: aim },
				{ type: 'clickCell', cell: aim }
			],
			quickSlots,
			aimNotices
		);
		expect(uiTypes(aimNotices)).toEqual(['uiSelect', 'uiSelect', 'uiConfirm']);
		drain(session, quickSlots);
		expect(aimNotices.map((notice) => notice.type)).toEqual([
			'uiSelect',
			'uiSelect',
			'uiConfirm',
			'attacked',
			'damaged'
		]);

		// A movement click confirms once, on the hero's next turn after the attack turn ends.
		step(session, [{ type: 'confirm' }], quickSlots);
		drain(session, quickSlots);
		waitForHeroTurn(session, quickSlots);
		const moveNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'moveMode' }], quickSlots, moveNotices);
		expect(uiTypes(moveNotices)).toEqual(['uiSelect']);
		stepWithNotices(
			session,
			[{ type: 'clickCell', cell: { x: 4, z: 3 } }],
			quickSlots,
			moveNotices
		);
		expect(uiTypes(moveNotices)).toEqual(['uiSelect', 'uiConfirm']);
		drain(session, quickSlots);
		expect(uiTypes(moveNotices)).toEqual(['uiSelect', 'uiConfirm']);
		expect(moveNotices.filter((notice) => notice.type === 'moved')).toHaveLength(1);
	});

	it('confirms accepted guard, gather, pill and end turn once each', () => {
		const { session, quickSlots } = newSession();
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.health = 50;

		const guardNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'guard' }], quickSlots, guardNotices);
		drain(session, quickSlots);
		expect(uiTypes(guardNotices)).toEqual(['uiConfirm']);

		// Each accepted action consumes the turn; reopen the turn for the next accepted action.
		session.battle.hasActed = false;
		const gatherNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'gatherQi' }], quickSlots, gatherNotices);
		drain(session, quickSlots);
		expect(uiTypes(gatherNotices)).toEqual(['uiConfirm']);

		session.battle.hasActed = false;
		const pillNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'useQuickSlot', slot: 1 }], quickSlots, pillNotices);
		drain(session, quickSlots);
		expect(uiTypes(pillNotices)).toEqual(['uiConfirm']);

		session.battle.hasActed = true;
		const endNotices: BattlePresentationNotice[] = [];
		// faceMode is a no-op once the frame auto-enters facing, so only the end turn confirms.
		stepWithNotices(session, [{ type: 'faceMode' }, { type: 'confirm' }], quickSlots, endNotices);
		drain(session, quickSlots);
		expect(uiTypes(endNotices)).toEqual(['uiConfirm']);
	});

	it('ticks uiCancel for a true cancel and stays silent when Escape would pause', () => {
		const { session, quickSlots } = newSession();
		const idleNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'cancel' }], quickSlots, idleNotices);
		expect(idleNotices).toEqual([]);

		const moveNotices: BattlePresentationNotice[] = [];
		stepWithNotices(session, [{ type: 'moveMode' }, { type: 'cancel' }], quickSlots, moveNotices);
		expect(uiTypes(moveNotices)).toEqual(['uiSelect', 'uiCancel']);
		expect(session.selection.mode).toBe('idle');
	});

	it('never ticks ignored intents, deployment-only edges or AI commands', () => {
		const { session, quickSlots } = newSession();
		const ignored: BattlePresentationNotice[] = [];
		stepWithNotices(
			session,
			[
				{ type: 'retry' },
				{ type: 'return' },
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'reserveDisciple', discipleId: 'lu' },
				{ type: 'beginBattle' }
			],
			quickSlots,
			ignored
		);
		expect(ignored).toEqual([]);

		stepWithNotices(session, [{ type: 'guard' }], quickSlots, []);
		drain(session, quickSlots);
		// Guard does not end the turn; the facing confirm hands it to Lu before any AI frame.
		stepWithNotices(session, [{ type: 'confirm' }], quickSlots, []);
		drain(session, quickSlots);
		const aiNotices: BattlePresentationNotice[] = [];
		for (let index = 0; index < 10; index += 1) {
			stepWithNotices(session, [], quickSlots, aiNotices);
			if (aiNotices.length > 0) break;
		}
		expect(aiNotices.length).toBeGreaterThan(0);
		expect(uiTypes(aiNotices)).toEqual([]);
	});

	it('confirms the first lifecycle intent in the result branch and ignores the rest', () => {
		const { session, quickSlots } = newSession();
		session.battle.outcome = 'defeat';
		session.battle.fighters.find((fighter) => fighter.id === 'hero')!.health = 0;
		stepBattleSession(session, [], frame, true, quickSlots);
		expect(session.result?.outcome).toBe('defeat');

		const retryNotices: BattlePresentationNotice[] = [];
		expect(stepWithNotices(session, [{ type: 'retry' }], quickSlots, retryNotices)).toEqual({
			type: 'retry'
		});
		expect(retryNotices).toEqual([{ type: 'uiConfirm' }]);

		const confirmNotices: BattlePresentationNotice[] = [];
		expect(stepWithNotices(session, [{ type: 'confirm' }], quickSlots, confirmNotices)).toEqual({
			type: 'return'
		});
		expect(confirmNotices).toEqual([{ type: 'uiConfirm' }]);

		const firstOfMany: BattlePresentationNotice[] = [];
		expect(
			stepWithNotices(
				session,
				[{ type: 'moveMode' }, { type: 'retry' }, { type: 'confirm' }],
				quickSlots,
				firstOfMany
			)
		).toEqual({ type: 'retry' });
		expect(firstOfMany).toEqual([{ type: 'uiConfirm' }]);
	});

	it('confirms retry and confirm-as-return once in the AI-error branch', () => {
		const { session, quickSlots } = newSession();
		session.aiError = 'lu has no authored AI profile';

		const confirmNotices: BattlePresentationNotice[] = [];
		expect(stepWithNotices(session, [{ type: 'confirm' }], quickSlots, confirmNotices)).toEqual({
			type: 'return'
		});
		expect(confirmNotices).toEqual([{ type: 'uiConfirm' }]);

		const returnNotices: BattlePresentationNotice[] = [];
		expect(stepWithNotices(session, [{ type: 'return' }], quickSlots, returnNotices)).toEqual({
			type: 'return'
		});
		expect(returnNotices).toEqual([{ type: 'uiConfirm' }]);

		const retryNotices: BattlePresentationNotice[] = [];
		expect(
			stepWithNotices(session, [{ type: 'retry' }, { type: 'return' }], quickSlots, retryNotices)
		).toEqual({ type: 'retry' });
		expect(retryNotices).toEqual([{ type: 'uiConfirm' }]);
	});
});

describe('grove battle presentation', () => {
	it('shows combat positions at the grove cell centres', () => {
		const placements: EncounterPlacements = {
			hero: { x: 4, z: 1 },
			lu: { x: 3, z: 1 },
			mei: { x: 5, z: 1 },
			shi: { x: 6, z: 1 },
			tao: { x: 4, z: 2 }
		};
		const session = createBattleSession(
			createBattle(
				createEncounterSetup(
					'bandits_at_the_gate',
					placements,
					FULL_ROSTER,
					createStarterItemProgress()
				)
			).state,
			'bandits_at_the_gate'
		);
		expect(session.battle.fighters).toHaveLength(12);

		for (const fighter of session.battle.fighters) {
			const position = battleShownPosition(session, fighter.id);
			const centre = sectTrainingYardCellCentre(fighter.cell, BAMBOO_SHRINE_GROVE_BOARD);
			expect(position.x).toBeCloseTo(centre.x, 10);
			expect(position.z).toBeCloseTo(centre.z, 10);
		}
	});
});
