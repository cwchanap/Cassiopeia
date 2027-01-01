import { msg, type Message } from '$lib/i18n/message';
import {
	DISCIPLES,
	ENCOUNTERS,
	applyBattleCommand,
	cellWithin,
	getMoveTargets,
	getReachableCells,
	getTurnOrder,
	planBattleTurn,
	sectTrainingYardCellCentre,
	type BattleCommand,
	type BattleEvent,
	type BattleFighter,
	type BattleMoveTarget,
	type BattlePillId,
	type BattleState,
	type Cell,
	type EncounterId,
	type PracticeGradeId,
	type Facing,
	type MoveSlot,
	type ReachableCell
} from './battle';
import { ITEM_CATALOG, isBattlePill } from './items';
import type {
	BattleIntent,
	BattleModeSession,
	BattlePresentationNotice,
	BattleSelection,
	BattleSession,
	BattleShown,
	BattleShownFighter,
	QuickSlotLoadout,
	Vec2
} from './types';
import { cancelDeploymentSelection } from './deployment';

export const BATTLE_EVENT_DURATION = 0.14;
export const BATTLE_EFFECT_DURATION = 0.65;

export type BattleSelectionIntent =
	| { type: 'moveMode' }
	| { type: 'cursor'; dx: number; dz: number }
	| { type: 'hoverCell' | 'clickCell'; cell: Cell }
	| { type: 'pointerExit' }
	| { type: 'confirm' }
	| { type: 'selectMove'; slot: MoveSlot }
	| { type: 'guard' }
	| { type: 'gatherQi' }
	| { type: 'faceMode' }
	| { type: 'usePill'; pillId: BattlePillId };

export type BattleSelectResult = {
	selection: BattleSelection;
	command: BattleCommand | null;
	rejection: Message | null;
};

export type BattleSessionSignal =
	| { type: 'feedback'; message: Message }
	| { type: 'retry' }
	| { type: 'return' }
	| null;

type ResolvedIntent = { ok: true; intent: BattleSelectionIntent } | { ok: false; message: Message };

type CombatIntent = Exclude<
	BattleIntent,
	| { type: 'retry' }
	| { type: 'return' }
	| { type: 'cancel' }
	| { type: 'selectDisciple' }
	| { type: 'reserveDisciple' }
	| { type: 'beginBattle' }
	| { type: 'stepGrade' }
	| { type: 'pickGrade' }
>;

type AppliedCommand =
	| { ok: true; state: BattleState; events: BattleEvent[] }
	| { ok: false; message: string };

/** Initializes presentation from the already-created state; startup events are not replayed. */
export function createBattleSession(
	battle: BattleState,
	encounterId: EncounterId,
	grade: PracticeGradeId = 1
): BattleSession {
	const session: BattleSession = {
		phase: 'combat',
		encounterId,
		grade,
		battle,
		shown: shownFromBattle(battle),
		pending: [],
		eventElapsed: 0,
		selection: idleSelection(battle),
		result: null,
		finalized: false,
		effects: [],
		nextEffectId: 1,
		aiError: null,
		overlay: { active: false, reachable: [], targets: [] },
		queuedIntents: []
	};
	refreshBattleOverlay(session);
	return session;
}

/** True when the active living squad fighter can receive board input at this presentation boundary. */
export function battleActorCanAct(session: BattleSession): boolean {
	if (
		session.battle.outcome !== 'ongoing' ||
		session.pending.length > 0 ||
		session.result !== null ||
		session.aiError !== null
	) {
		return false;
	}
	const actor = activeSquadFighter(session.battle);
	return actor !== undefined && session.shown.activeId === actor.id;
}

/** Derive renderer-ready board geometry in the simulation, outside the Three.js layer. */
export function refreshBattleOverlay(session: BattleSession): void {
	const active = battleActorCanAct(session);
	const moveId = active && session.selection.mode === 'aim' ? session.selection.moveId : null;
	session.overlay = {
		active,
		reachable: active && session.selection.mode !== 'aim' ? getReachableCells(session.battle) : [],
		targets: moveId ? getMoveTargets(session.battle, moveId) : []
	};
}

export function battleShownPosition(session: BattleSession, actorId: string): Vec2 {
	const board = ENCOUNTERS[session.encounterId].board;
	const event = session.pending[0];
	if (event?.type !== 'moved' || event.actorId !== actorId || event.path.length < 2) {
		return sectTrainingYardCellCentre(session.shown.fighters[actorId].cell, board);
	}
	const last = event.path.length - 1;
	const progress = (session.eventElapsed / BATTLE_EVENT_DURATION) * last;
	const leg = Math.min(Math.floor(progress), last - 1);
	const from = sectTrainingYardCellCentre(event.path[leg], board);
	const to = sectTrainingYardCellCentre(event.path[leg + 1], board);
	const fraction = progress - leg;
	return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction };
}

/** Pure selection reducer. Rejections never change the battle or emit an engine command. */
export function selectBattle(
	selection: BattleSelection,
	battle: BattleState,
	intent: BattleSelectionIntent
): BattleSelectResult {
	const actor = activeSquadFighter(battle);
	if (!actor || battle.outcome !== 'ongoing') {
		return { selection, command: null, rejection: null };
	}

	switch (intent.type) {
		case 'moveMode': {
			if (battle.hasActed) return rejected(selection, 'You have already acted this turn');
			if (battle.hasMoved) return rejected(selection, 'You have already moved this turn');
			return {
				selection: {
					mode: 'move',
					cursor: { ...actor.cell },
					moveId: null,
					aim: null,
					facing: actor.facing,
					confirmed: false
				},
				command: null,
				rejection: null
			};
		}
		case 'cursor': {
			if (selection.mode === 'facing') {
				const facing = facingFromCursor(selection.facing, intent.dx, intent.dz);
				return {
					selection: { ...selection, facing, confirmed: false },
					command: null,
					rejection: null
				};
			}
			if (selection.mode !== 'move' && selection.mode !== 'aim') {
				return { selection, command: null, rejection: null };
			}
			const cursor = clampCell(
				{
					x: selection.cursor.x + Math.sign(intent.dx),
					z: selection.cursor.z + Math.sign(intent.dz)
				},
				battle
			);
			const aim =
				selection.mode === 'aim' && selection.moveId
					? legalAim(battle, selection.moveId, cursor)
					: null;
			return {
				selection: { ...selection, cursor, aim, confirmed: false },
				command: null,
				rejection: null
			};
		}
		case 'pointerExit': {
			if (selection.mode !== 'idle') return { selection, command: null, rejection: null };
			return {
				selection: { ...selection, cursor: { ...actor.cell }, aim: null, confirmed: false },
				command: null,
				rejection: null
			};
		}
		case 'hoverCell':
		case 'clickCell': {
			const cell = intent.cell;
			if (!cellWithin(battle.map.width, battle.map.height, cell)) {
				return { selection, command: null, rejection: null };
			}
			if (selection.mode === 'facing') {
				if (intent.type === 'hoverCell') return { selection, command: null, rejection: null };
				return {
					selection: {
						...selection,
						facing: facingFromCursor(selection.facing, cell.x - actor.cell.x, cell.z - actor.cell.z)
					},
					command: null,
					rejection: null
				};
			}
			if (selection.mode === 'idle') {
				if (battle.hasMoved || battle.hasActed) {
					return { selection, command: null, rejection: null };
				}
				const next = { ...selection, cursor: { ...cell }, confirmed: false };
				if (intent.type === 'hoverCell') {
					return { selection: next, command: null, rejection: null };
				}
				const destination = reachableDestination(battle, actor, cell);
				if (!destination) return rejected(next, 'Select a reachable cell');
				return {
					selection: next,
					command: { type: 'move', actorId: actor.id, cell: { ...destination.cell } },
					rejection: null
				};
			}
			if (selection.mode !== 'move' && selection.mode !== 'aim') {
				return { selection, command: null, rejection: null };
			}
			const aim = selection.mode === 'aim' ? legalAim(battle, selection.moveId, cell) : null;
			if (intent.type === 'hoverCell') {
				const keepAim = selection.mode === 'aim' && selection.confirmed;
				return {
					selection: {
						...selection,
						cursor: { ...cell },
						aim: keepAim ? selection.aim : aim,
						confirmed: keepAim
					},
					command: null,
					rejection: null
				};
			}
			const confirmsAim =
				selection.mode === 'aim' &&
				selection.confirmed &&
				selection.aim !== null &&
				aim !== null &&
				sameCell(selection.aim, aim);
			const next = {
				...selection,
				cursor: { ...cell },
				aim,
				confirmed: aim !== null
			};
			if (selection.mode === 'move' || confirmsAim) {
				return selectBattle(next, battle, { type: 'confirm' });
			}
			return {
				selection: next,
				command: null,
				rejection: null
			};
		}
		case 'confirm': {
			if (selection.mode === 'facing') {
				if (!battle.hasActed) return rejected(selection, 'Choose an action first');
				return {
					selection,
					command: { type: 'endTurn', actorId: actor.id, facing: selection.facing },
					rejection: null
				};
			}
			if (selection.mode === 'move') {
				const destination = reachableDestination(battle, actor, selection.cursor);
				if (!destination) {
					return rejected(selection, 'Select a reachable cell');
				}
				return {
					selection,
					command: { type: 'move', actorId: actor.id, cell: { ...destination.cell } },
					rejection: null
				};
			}
			if (selection.mode === 'aim') {
				const target = legalAimTarget(battle, selection);
				if (!target) return rejected(selection, 'Select a highlighted target');
				return {
					selection,
					command: {
						type: 'useMove',
						actorId: actor.id,
						moveId: selection.moveId!,
						aim: { ...target.aim }
					},
					rejection: null
				};
			}
			return rejected(selection, 'Choose a move, Guard or Gather');
		}
		case 'selectMove': {
			if (battle.hasActed) return rejected(selection, 'You have already acted this turn');
			const move = actor.moves[intent.slot];
			if (actor.qi < move.qiCost) return rejected(selection, 'Not enough qi');
			const targets = getMoveTargets(battle, move.id);
			if (targets.length === 0) return rejected(selection, 'No target in range');
			const aim = targets[0].aim;
			return {
				selection: {
					mode: 'aim',
					cursor: { ...aim },
					moveId: move.id,
					aim: { ...aim },
					facing: actor.facing,
					confirmed: false
				},
				command: null,
				rejection: null
			};
		}
		case 'guard': {
			if (battle.hasActed) return rejected(selection, 'You have already acted this turn');
			return {
				selection,
				command: { type: 'guard', actorId: actor.id },
				rejection: null
			};
		}
		case 'gatherQi': {
			if (battle.hasActed) return rejected(selection, 'You have already acted this turn');
			return {
				selection,
				command: { type: 'gatherQi', actorId: actor.id },
				rejection: null
			};
		}
		case 'faceMode': {
			if (!battle.hasActed) return rejected(selection, 'Act first');
			if (selection.mode === 'facing') return { selection, command: null, rejection: null };
			return {
				selection: { ...selection, mode: 'facing', facing: actor.facing, confirmed: false },
				command: null,
				rejection: null
			};
		}
		case 'usePill': {
			if (battle.hasActed) return rejected(selection, 'You have already acted this turn');
			const count = battle.squadBag[intent.pillId] ?? 0;
			if (count < 1)
				return rejected(
					selection,
					msg('No {item} left', { item: ITEM_CATALOG[intent.pillId].name })
				);
			const effect = ITEM_CATALOG[intent.pillId].consumable;
			if (effect) {
				const current = effect.resource === 'health' ? actor.health : actor.qi;
				const maximum = effect.resource === 'health' ? actor.maxHealth : actor.maxQi;
				if (current >= maximum) {
					return rejected(
						selection,
						effect.resource === 'health' ? 'Health is full' : 'Qi is full'
					);
				}
			}
			return {
				selection,
				command: {
					type: 'useItem',
					actorId: actor.id,
					pillId: intent.pillId,
					targetId: actor.id
				},
				rejection: null
			};
		}
	}
}

/**
 * One battle tick. Returns presentation feedback or a lifecycle request; only stepGame mutates
 * the wider game state. Commands are discarded while playback is pending. Applied engine events
 * are appended once to `notices` at the drain boundary, in both motion modes.
 */
export function stepBattleSession(
	session: BattleSession,
	intents: readonly BattleIntent[],
	deltaTime: number,
	reducedMotion: boolean,
	quickSlots: QuickSlotLoadout,
	notices: BattlePresentationNotice[] = []
): BattleSessionSignal {
	const signal = stepBattleSessionFrame(
		session,
		intents,
		deltaTime,
		reducedMotion,
		quickSlots,
		notices
	);
	refreshBattleOverlay(session);
	return signal;
}

function stepBattleSessionFrame(
	session: BattleSession,
	intents: readonly BattleIntent[],
	deltaTime: number,
	reducedMotion: boolean,
	quickSlots: QuickSlotLoadout,
	notices: BattlePresentationNotice[]
): BattleSessionSignal {
	const dt = Math.min(Math.max(deltaTime, 0), 0.05);
	ageEffects(session, dt);

	if (session.pending.length > 0) {
		drainPlayback(session, dt, reducedMotion, notices);
		if (session.pending.length > 0) return null;
		afterDrain(session);
		return null;
	}

	if (session.result) {
		for (const intent of intents) {
			if (intent.type === 'return' || intent.type === 'confirm') {
				notices.push({ type: 'uiConfirm' });
				return { type: 'return' };
			}
			if (intent.type === 'retry') {
				notices.push({ type: 'uiConfirm' });
				return { type: 'retry' };
			}
		}
		return null;
	}

	if (session.aiError) {
		for (const intent of intents) {
			if (intent.type === 'return' || intent.type === 'confirm') {
				notices.push({ type: 'uiConfirm' });
				return { type: 'return' };
			}
			if (intent.type === 'retry') {
				notices.push({ type: 'uiConfirm' });
				return { type: 'retry' };
			}
		}
		return null;
	}

	const turn = getTurnOrder(session.battle);
	const activeFighterId = turn.activeId;
	if (!activeFighterId) {
		afterDrain(session);
		return null;
	}

	const active = session.battle.fighters.find((fighter) => fighter.id === activeFighterId);
	if (active?.side === 'enemy') {
		// Only enemies act automatically; a living squad fighter is always player-commanded.
		const error = issueAiCommand(session);
		if (error) {
			session.aiError = error;
			return { type: 'feedback', message: error };
		}
		drainPlayback(session, dt, reducedMotion, notices);
		if (session.pending.length === 0) afterDrain(session);
		return null;
	}

	// The HUD and overlay disable controls unless the shown actor owns the authoritative turn.
	// Gate commands on that same predicate so a stale shown ID cannot command the incoming ally.
	if (!battleActorCanAct(session)) return null;

	if (session.battle.hasActed && session.selection.mode !== 'facing') {
		session.selection = facingSelection(session.battle);
	} else if (!session.battle.hasActed && session.selection.mode === 'facing') {
		session.selection = idleSelection(session.battle);
	}

	let feedback: Message | null = null;
	for (const intent of intents) {
		if (intent.type === 'retry' || intent.type === 'return') continue;
		// Deployment-only intents never reach the combat reducer.
		if (
			intent.type === 'selectDisciple' ||
			intent.type === 'reserveDisciple' ||
			intent.type === 'beginBattle' ||
			intent.type === 'stepGrade' ||
			intent.type === 'pickGrade'
		) {
			continue;
		}
		if (intent.type === 'cancel') {
			if (cancelBattleSelection(session)) notices.push({ type: 'uiCancel' });
			continue;
		}
		const resolved = resolveIntent(intent, quickSlots);
		if (!resolved.ok) {
			feedback = resolved.message;
			break;
		}
		// Hover and pointer exit preview silently; they never tick even when the cursor moves.
		const passive = resolved.intent.type === 'hoverCell' || resolved.intent.type === 'pointerExit';
		const before = session.selection;
		const selected = selectBattle(session.selection, session.battle, resolved.intent);
		session.selection = selected.selection;
		if (selected.rejection) {
			feedback = selected.rejection;
			continue;
		}
		if (!selected.command) {
			if (!passive && !sameSelection(before, selected.selection)) {
				notices.push({ type: 'uiSelect' });
			}
			continue;
		}

		const applied = applySafely(session.battle, selected.command);
		if (!applied.ok) {
			feedback = applied.message;
			break;
		}
		notices.push({ type: 'uiConfirm' });
		session.battle = applied.state;
		session.pending = applied.events;
		session.eventElapsed = 0;
		break;
	}

	if (feedback) return { type: 'feedback', message: feedback };
	if (session.pending.length > 0) {
		drainPlayback(session, dt, reducedMotion, notices);
		if (session.pending.length === 0) afterDrain(session);
	}
	return null;
}

/** Escape cancels a phase-local selection; else it falls through to pause/resume. */
export function cancelBattleSelection(session: BattleModeSession): boolean {
	if (session.phase === 'deployment') return cancelDeploymentSelection(session);
	if (session.pending.length > 0 || session.result) return false;
	if (session.selection.mode !== 'move' && session.selection.mode !== 'aim') return false;
	session.selection = idleSelection(session.battle);
	return true;
}

function resolveIntent(intent: CombatIntent, quickSlots: QuickSlotLoadout): ResolvedIntent {
	if (intent.type !== 'useQuickSlot') return { ok: true, intent };
	const itemId = quickSlots[intent.slot];
	if (!itemId) return { ok: false, message: msg('Slot {slot} is empty', { slot: intent.slot }) };
	if (!isBattlePill(itemId)) {
		return {
			ok: false,
			message: msg('{item} is not a battle pill', { item: ITEM_CATALOG[itemId].name })
		};
	}
	return { ok: true, intent: { type: 'usePill', pillId: itemId } };
}

function issueAiCommand(session: BattleSession): string | null {
	const activeFighterId = getTurnOrder(session.battle).activeId;
	if (!activeFighterId) return 'No active fighter';
	const label = battleFighterLabel(session, activeFighterId);
	const profile = ENCOUNTERS[session.encounterId].enemies.find(
		(enemy) => enemy.id === activeFighterId
	)?.profile;
	if (!profile) return `${label} has no authored AI profile`;
	try {
		const plan = planBattleTurn(session.battle, activeFighterId, profile);
		const command = plan[0];
		if (!command) return `${label} cannot find a legal command`;
		const applied = applySafely(session.battle, command);
		if (!applied.ok) return `${label}'s command was rejected: ${applied.message}`;
		session.battle = applied.state;
		session.pending = applied.events;
		session.eventElapsed = 0;
		return null;
	} catch (error) {
		return `${label} could not act: ${error instanceof Error ? error.message : String(error)}`;
	}
}

/** Concise label for AI diagnostics, which stay English, and prompts; identity follows the fighter's side. */
function battleFighterLabel(session: BattleSession, fighterId: string): string {
	const fighter = session.battle.fighters.find((entry) => entry.id === fighterId);
	const catalog =
		fighter?.side === 'squad'
			? Object.values(DISCIPLES).find((entry) => entry.id === fighterId)
			: ENCOUNTERS[session.encounterId].enemies.find((entry) => entry.id === fighterId);
	return catalog?.shortName ?? fighterId;
}

function applySafely(state: BattleState, command: BattleCommand): AppliedCommand {
	try {
		const result = applyBattleCommand(state, command);
		if (!result.accepted) {
			return { ok: false, message: result.reason };
		}
		return { ok: true, state: result.state, events: result.events };
	} catch (error) {
		return { ok: false, message: error instanceof Error ? error.message : String(error) };
	}
}

function drainPlayback(
	session: BattleSession,
	dt: number,
	reducedMotion: boolean,
	notices: BattlePresentationNotice[]
): void {
	const duration = reducedMotion ? 0 : BATTLE_EVENT_DURATION;
	if (duration === 0) {
		while (session.pending.length > 0) {
			const event = session.pending.shift()!;
			applyBattleEvent(session, event);
			noticeApplied(notices, event);
		}
		session.eventElapsed = 0;
		return;
	}

	session.eventElapsed += dt;
	while (session.pending.length > 0 && session.eventElapsed >= duration) {
		session.eventElapsed -= duration;
		const event = session.pending.shift()!;
		applyBattleEvent(session, event);
		noticeApplied(notices, event);
		if (event.type === 'damaged' && event.healthAfter > 0 && session.pending.length === 0) {
			// Give a final hit the same time on screen as a hit followed by another event.
			session.pending.push({ type: 'holdHit' });
		}
	}
	if (session.pending.length === 0) session.eventElapsed = 0;
}

/** A real event reaches audio exactly once, at its apply boundary; holdHit is a pacing beat. */
function noticeApplied(
	notices: BattlePresentationNotice[],
	event: BattleSession['pending'][number]
): void {
	if (event.type !== 'holdHit') notices.push(event);
}

function applyBattleEvent(session: BattleSession, event: BattleSession['pending'][number]): void {
	switch (event.type) {
		case 'holdHit':
			return;
		case 'roundStarted':
			session.shown.round = event.round;
			session.shown.order = [...event.order];
			session.shown.actedIds = [];
			return;
		case 'turnStarted': {
			session.shown.activeId = event.actorId;
			const fighter = session.shown.fighters[event.actorId];
			if (fighter) {
				fighter.qi = event.qiAfter;
				fighter.guarding = false;
				fighter.pose = 'idle';
			}
			return;
		}
		case 'moved': {
			const fighter = session.shown.fighters[event.actorId];
			const destination = event.path.at(-1);
			if (fighter && destination) fighter.cell = { ...destination };
			return;
		}
		case 'attacked': {
			const actor = session.shown.fighters[event.actorId];
			if (actor) {
				actor.qi = event.qiAfter;
				actor.pose = 'strike';
			}
			return;
		}
		case 'damaged': {
			const target = session.shown.fighters[event.targetId];
			if (!target) return;
			target.health = event.healthAfter;
			target.qi = event.qiAfter;
			const source = session.shown.fighters[event.sourceId];
			if (source) source.qi += event.qiReturned;
			target.pose = 'hit';
			session.effects.push({
				id: session.nextEffectId,
				position: sectTrainingYardCellCentre(target.cell, ENCOUNTERS[session.encounterId].board),
				age: 0,
				damage: event.applied,
				side:
					session.battle.fighters.find((fighter) => fighter.id === event.targetId)?.side ?? 'enemy'
			});
			session.nextEffectId += 1;
			return;
		}
		case 'guarded': {
			const actor = session.shown.fighters[event.actorId];
			if (actor) {
				actor.guarding = true;
				actor.pose = 'guard';
			}
			return;
		}
		case 'qiGathered': {
			const actor = session.shown.fighters[event.actorId];
			if (actor) actor.qi = event.qiAfter;
			return;
		}
		case 'itemUsed': {
			const target = session.shown.fighters[event.targetId];
			if (target) {
				if (event.resource === 'health') target.health = event.resourceAfter;
				else target.qi = event.resourceAfter;
				target.pose = 'idle';
			}
			if (event.bagCount > 0) session.shown.bag[event.pillId] = event.bagCount;
			else delete session.shown.bag[event.pillId];
			return;
		}
		case 'countered': {
			const actor = session.shown.fighters[event.actorId];
			if (actor) actor.pose = 'strike';
			return;
		}
		case 'defeated': {
			const fighter = session.shown.fighters[event.fighterId];
			if (fighter) fighter.pose = 'defeated';
			session.shown.order = session.shown.order.filter((id) => id !== event.fighterId);
			session.shown.actedIds = session.shown.actedIds.filter((id) => id !== event.fighterId);
			session.shown.nextRound = session.shown.nextRound.filter((id) => id !== event.fighterId);
			return;
		}
		case 'turnEnded': {
			const actor = session.shown.fighters[event.actorId];
			if (actor) {
				actor.facing = event.facingAfter;
				if (actor.pose !== 'defeated') actor.pose = actor.guarding ? 'guard' : 'idle';
			}
			if (
				session.shown.order.includes(event.actorId) &&
				!session.shown.actedIds.includes(event.actorId)
			) {
				session.shown.actedIds.push(event.actorId);
			}
			return;
		}
		case 'battleEnded':
			session.shown.outcome = event.outcome;
	}
}

function afterDrain(session: BattleSession): void {
	reconcileShown(session);
	if (session.battle.outcome !== 'ongoing') {
		if (!session.result) {
			session.result = {
				outcome: session.battle.outcome,
				rewards: [],
				questAdvanced: false,
				rounds: session.shown.round
			};
		}
		session.selection = idleSelection(session.battle);
		return;
	}
	// The next actor may be an ally or an enemy; the cursor always tracks the actual actor.
	session.selection = session.battle.hasActed
		? facingSelection(session.battle)
		: idleSelection(session.battle);
}

function reconcileShown(session: BattleSession): void {
	// Keep battle-local damage numbers alive; only fighter/round/turn data reconciles.
	session.shown = shownFromBattle(session.battle);
}

function shownFromBattle(battle: BattleState): BattleShown {
	const fighters: Record<string, BattleShownFighter> = {};
	for (const fighter of battle.fighters) {
		fighters[fighter.id] = {
			cell: { ...fighter.cell },
			facing: fighter.facing,
			health: fighter.health,
			maxHealth: fighter.maxHealth,
			qi: fighter.qi,
			maxQi: fighter.maxQi,
			guarding: fighter.guarding,
			pose: fighter.health === 0 ? 'defeated' : fighter.guarding ? 'guard' : 'idle'
		};
	}
	const turn = getTurnOrder(battle);
	return {
		round: battle.round,
		activeId: turn.activeId,
		order: [...turn.order],
		actedIds: [...turn.actedIds],
		nextRound: [...turn.nextRound],
		outcome: battle.outcome,
		fighters,
		bag: { ...battle.squadBag }
	};
}

function idleSelection(battle: BattleState): BattleSelection {
	const actor = selectionFighter(battle);
	return {
		mode: 'idle',
		cursor: { ...(actor?.cell ?? { x: 0, z: 0 }) },
		moveId: null,
		aim: null,
		facing: actor?.facing ?? 'E',
		confirmed: false
	};
}

function facingSelection(battle: BattleState): BattleSelection {
	const actor = selectionFighter(battle);
	return {
		mode: 'facing',
		cursor: { ...(actor?.cell ?? { x: 0, z: 0 }) },
		moveId: null,
		aim: null,
		facing: actor?.facing ?? 'E',
		confirmed: false
	};
}

/** Selection follows the living active actor; the hero is only an identity fallback. */
function selectionFighter(battle: BattleState): BattleFighter | undefined {
	return (
		activeFighter(battle) ??
		battle.fighters.find((fighter) => fighter.id === battle.heroId) ??
		battle.fighters[0]
	);
}

function activeFighter(battle: BattleState): BattleFighter | undefined {
	const activeId = getTurnOrder(battle).activeId;
	return activeId ? battle.fighters.find((fighter) => fighter.id === activeId) : undefined;
}

function activeSquadFighter(battle: BattleState): BattleFighter | undefined {
	const fighter = activeFighter(battle);
	return fighter?.side === 'squad' && fighter.health > 0 ? fighter : undefined;
}

function legalAim(battle: BattleState, moveId: BattleSelection['moveId'], cell: Cell): Cell | null {
	if (!moveId) return null;
	const target = getMoveTargets(battle, moveId).find((entry) => sameCell(entry.aim, cell));
	return target ? { ...target.aim } : null;
}

function reachableDestination(
	battle: BattleState,
	actor: BattleFighter,
	cell: Cell
): ReachableCell | null {
	if (sameCell(cell, actor.cell)) return null;
	return getReachableCells(battle).find((entry) => sameCell(entry.cell, cell)) ?? null;
}

function legalAimTarget(battle: BattleState, selection: BattleSelection): BattleMoveTarget | null {
	if (!selection.moveId || !selection.aim) return null;
	return (
		getMoveTargets(battle, selection.moveId).find((entry) => sameCell(entry.aim, selection.aim!)) ??
		null
	);
}

function clampCell(cell: Cell, battle: BattleState): Cell {
	return {
		x: Math.max(0, Math.min(battle.map.width - 1, cell.x)),
		z: Math.max(0, Math.min(battle.map.height - 1, cell.z))
	};
}

function facingFromCursor(current: Facing, dx: number, dz: number): Facing {
	if (dx === 0 && dz === 0) return current;
	if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? 'E' : 'W';
	return dz > 0 ? 'S' : 'N';
}

function sameCell(a: Cell, b: Cell): boolean {
	return a.x === b.x && a.z === b.z;
}

/** Meaningful selection equality; reducers allocate new objects even on no-op intents. */
function sameSelection(a: BattleSelection, b: BattleSelection): boolean {
	return (
		a.mode === b.mode &&
		a.moveId === b.moveId &&
		a.facing === b.facing &&
		a.confirmed === b.confirmed &&
		sameCell(a.cursor, b.cursor) &&
		(a.aim === null) === (b.aim === null) &&
		(a.aim === null || b.aim === null || sameCell(a.aim, b.aim))
	);
}

function ageEffects(session: BattleSession, dt: number): void {
	if (session.effects.length === 0) return;
	for (const effect of session.effects) effect.age += dt;
	session.effects = session.effects.filter((effect) => effect.age < BATTLE_EFFECT_DURATION);
}

function rejected(selection: BattleSelection, rejection: Message): BattleSelectResult {
	return { selection, command: null, rejection };
}
