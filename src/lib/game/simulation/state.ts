import {
	EXTERNAL_ARTS,
	MOVES,
	createBattle,
	createSparSetup,
	forecastMove,
	getMoveTargets,
	getReachableCells
} from './battle';
import {
	battleHeroCanAct,
	battleSelectionCanConfirm,
	cancelBattleSelection,
	createBattleSession,
	stepBattleSession
} from './battleSession';
import { activeDialogueLine, advanceDialogue } from './dialogue';
import {
	assignQuickSlot,
	cloneItemProgress,
	createHudInventorySnapshot,
	createStarterItemProgress,
	derivePlayerItemStats,
	equipItem,
	formatReward,
	grantItem,
	grantVictoryReward,
	isBattlePill,
	ITEM_CATALOG,
	PLAYER_BASE_HEALTH,
	PLAYER_BASE_QI,
	reconcileBattlePills
} from './items';
import { interactTargets, nearestInteractTarget, villagerPosition } from './interaction';
import { activeQuestStep, advanceQuest, createInitialQuest, markerProgress } from './quest';
import { DASH_MARKERS, getVillager, PLAYER_SPAWN, SHRINE_BELL, VILLAGERS } from './villageContent';
import {
	cooldown,
	DASH_COOLDOWN,
	DASH_DISTANCE,
	DASH_MARKER_RADIUS,
	distanceToSegment,
	moveThroughWorld,
	normaliseMove,
	PLAYER_SPEED,
	regionAt
} from './world';
import type {
	BattleSession,
	GameCommand,
	GameState,
	HudBattle,
	HudBattleForecast,
	HudBattleMove,
	HudBattleQuickSlot,
	HudSnapshot,
	InputSnapshot,
	QuickSlotNumber,
	Vec2,
	VillagerId
} from './types';

const QUEST_COMPLETE_OBJECTIVE = 'First day complete — free roam';
export const ITEM_FEEDBACK_DURATION = 3;
const BATTLE_MOVE_SLOTS = ['basic', 'technique', 'finisher'] as const;

export function createInitialGameState(
	itemProgress = createStarterItemProgress(),
	questProgress = createInitialQuest()
): GameState {
	const items = cloneItemProgress(itemProgress);
	const stats = derivePlayerItemStats(items);
	const maxHealth = PLAYER_BASE_HEALTH + stats.maxHealthBonus;
	const maxQi = PLAYER_BASE_QI + stats.maxQiBonus;
	const state: GameState = {
		mode: { kind: 'explore' },
		paused: false,
		quest: { ...questProgress },
		prompt: null,
		player: {
			position: { ...PLAYER_SPAWN },
			heading: 0,
			health: maxHealth,
			maxHealth,
			qi: maxQi,
			maxQi,
			dashCooldown: 0
		},
		effects: [],
		elapsed: 0,
		nextEffectId: 1,
		items,
		inventoryOpen: false,
		itemFeedback: null,
		itemFeedbackRemaining: 0,
		itemFeedbackIsRejection: false,
		interactTarget: null,
		markerProgress: null
	};
	state.interactTarget = nearestInteractTarget(state, state.player.position);
	updatePrompt(state);
	return state;
}

export function stepGame(
	state: GameState,
	input: InputSnapshot,
	deltaTime: number,
	commands: GameCommand[] = []
): void {
	const dt = Math.min(Math.max(deltaTime, 0), 0.05);
	const explicitPause = commands.some((command) => command.type === 'togglePause');
	const battleEvents = [
		...input.battleIntents,
		...commands.flatMap((command) =>
			command.type === 'battleIntent'
				? [{ sequence: command.sequence, intent: command.intent }]
				: []
		)
	].sort((left, right) => left.sequence - right.sequence);
	const queueBattleEvents = () => {
		if (state.mode.kind === 'battle' && state.mode.session.pending.length === 0) {
			state.mode.session.queuedIntents.push(...battleEvents);
		}
	};

	// Loadout commands are independent of battle playback and must not be lost to a pause edge.
	processInventoryCommands(state, commands);

	if (explicitPause) {
		queueBattleEvents();
		state.paused = !state.paused;
		updatePrompt(state);
		return;
	}

	if (input.pause) {
		if (state.paused) {
			queueBattleEvents();
			state.paused = false;
			updatePrompt(state);
			return;
		}
		if (state.inventoryOpen) {
			state.inventoryOpen = false;
			updatePrompt(state);
			return;
		}
		if (!(state.mode.kind === 'battle' && cancelBattleSelection(state.mode.session))) {
			queueBattleEvents();
			state.paused = true;
			updatePrompt(state);
			return;
		}
		// Escape cancelled the selection instead of pausing, so the rest of the frame still runs.
	}

	processInventoryInput(state, input);

	if (state.paused) {
		updatePrompt(state);
		return;
	}

	if (!state.inventoryOpen) {
		updateItemFeedback(state, dt);
	}

	if (state.inventoryOpen) {
		updatePrompt(state);
		return;
	}

	if (state.mode.kind === 'dialogue') {
		if (input.interact) {
			const advance = advanceDialogue(state.mode, state.quest);
			if (advance) {
				state.mode = advance.mode;
				if (advance.finishedVillagerId) {
					finishDialogue(state, advance.finishedVillagerId);
				}
			}
		}
		updatePrompt(state);
		return;
	}

	if (state.mode.kind === 'battle') {
		state.elapsed += dt;
		// Keyboard and HUD edges share one monotonic arrival sequence; reduce in that order, not in
		// channel order. Pause commands still run before this branch and keep their priority.
		const queuedEvents = state.mode.session.queuedIntents;
		state.mode.session.queuedIntents = [];
		const intents = [...queuedEvents, ...battleEvents]
			.sort((left, right) => left.sequence - right.sequence)
			.map((event) => event.intent);

		const signal = stepBattleSession(
			state.mode.session,
			intents,
			dt,
			input.reducedMotion,
			state.items.quickSlots
		);
		if (signal?.type === 'feedback') {
			setItemFeedback(state, signal.message, true);
		} else if (signal?.type === 'retry') {
			beginSpar(state);
			setItemFeedback(state, 'Spar restarted');
		} else if (signal?.type === 'return') {
			state.mode = { kind: 'explore' };
			updatePrompt(state);
			return;
		}
		finalizeBattleIfNeeded(state);
		updatePrompt(state);
		return;
	}

	state.elapsed += dt;
	state.player.dashCooldown = cooldown(state.player.dashCooldown, dt);
	updateEffects(state, dt);
	handleDashMarkers(state, movePlayer(state, input, dt));

	if (state.mode.kind === 'explore') {
		state.interactTarget = nearestInteractTarget(state, state.player.position);
		handleInteract(state, input);
	}

	updatePrompt(state);
}

export function toHudSnapshot(state: GameState): HudSnapshot {
	const step = activeQuestStep(state.quest);
	const battle = state.mode.kind === 'battle' ? hudBattle(state, state.mode.session) : null;
	const playerHealth = battle ? battle.hero.health : Math.round(state.player.health);
	const playerMaxHealth = battle ? battle.hero.maxHealth : Math.round(state.player.maxHealth);
	const playerQi = battle ? battle.hero.qi : Math.round(state.player.qi);
	const playerMaxQi = battle ? battle.hero.maxQi : Math.round(state.player.maxQi);
	return {
		mode: state.mode.kind,
		quest: step
			? { stepIndex: state.quest.stepIndex, title: step.title, instruction: step.instruction }
			: null,
		villagers: VILLAGERS.map((villager) => ({
			id: villager.id,
			name: villager.name,
			position: { ...villagerPosition(villager.id) }
		})),
		objective: step?.instruction ?? QUEST_COMPLETE_OBJECTIVE,
		markerProgress: markerProgress(state.quest),
		prompt: state.prompt,
		dialogue: activeDialogueLine(state),
		damageNumbers:
			state.mode.kind === 'battle'
				? state.mode.session.effects.map((effect) => ({
						id: effect.id,
						position: { ...effect.position },
						age: effect.age,
						damage: effect.damage,
						target: effect.target
					}))
				: [],
		interactTarget: hudInteractTarget(state),
		questTarget: hudQuestTarget(state),
		playerPosition: { ...state.player.position },
		region: regionAt(state.player.position),
		playerHealth,
		playerMaxHealth,
		playerQi,
		playerMaxQi,
		dashCooldown: state.player.dashCooldown,
		dashCooldownMax: DASH_COOLDOWN,
		battle,
		isPaused: state.paused,
		inventory: createHudInventorySnapshot(
			state.items,
			state.inventoryOpen,
			state.itemFeedback,
			state.itemFeedbackIsRejection
		)
	};
}

function hudInteractTarget(state: GameState): HudSnapshot['interactTarget'] {
	const target = state.interactTarget;
	if (!target) {
		return null;
	}
	return {
		id: target.id,
		name: target.id === SHRINE_BELL.id ? SHRINE_BELL.name : getVillager(target.id).name,
		position: { ...target.position }
	};
}

function hudQuestTarget(state: GameState): HudSnapshot['questTarget'] {
	const step = activeQuestStep(state.quest);
	if (!step) {
		return null;
	}
	if (step.targetId === 'gate_markers') {
		const marker = DASH_MARKERS[state.quest.stepProgress];
		return marker ? { id: 'gate_markers', position: { ...marker } } : null;
	}
	const target = interactTargets(state).find((entry) => entry.id === step.targetId);
	return target ? { id: target.id, position: { ...target.position } } : null;
}

function hudBattle(state: GameState, session: BattleSession): HudBattle {
	const battle = session.battle;
	const hero = battle.fighters.find((fighter) => fighter.id === battle.heroId)!;
	const rival =
		battle.fighters.find((fighter) => fighter.side === 'enemy') ??
		battle.fighters.find((fighter) => fighter.id !== battle.heroId)!;
	const shownHero = session.shown.fighters[hero.id];
	const shownRival = session.shown.fighters[rival.id];
	const activeId = session.shown.activeId ?? '';
	const activeIsHero = activeId === hero.id;
	const heroCanAct = battleHeroCanAct(session);
	const canAct = heroCanAct && !battle.hasActed;
	const canFace = heroCanAct && battle.hasActed;
	const moveEnabled = canAct && !battle.hasMoved;
	const selection = session.selection;
	const moveCost =
		moveEnabled && (selection.mode === 'move' || selection.mode === 'idle')
			? (getReachableCells(battle).find(
					({ cell, cost }) =>
						cost > 0 && cell.x === selection.cursor.x && cell.z === selection.cursor.z
				)?.cost ?? null)
			: null;

	const selectionView = {
		mode: selection.mode,
		cursor: { ...selection.cursor },
		moveId: selection.moveId,
		aim: selection.aim ? { ...selection.aim } : null,
		facing: selection.facing
	};

	const moves: HudBattleMove[] = BATTLE_MOVE_SLOTS.map((slot) => {
		const moveId = EXTERNAL_ARTS[hero.externalArtId].moves[slot];
		const move = MOVES[moveId];
		const affordable = hero.qi >= move.qiCost;
		const targets = canAct && affordable ? getMoveTargets(battle, moveId) : [];
		const enabled = canAct && affordable && targets.length > 0;
		const reason = !canAct
			? null
			: !affordable
				? 'Not enough qi'
				: targets.length === 0
					? 'No target in range'
					: null;
		return { slot, moveId, name: move.name, qiCost: move.qiCost, enabled, reason };
	});

	const quickSlots: HudBattleQuickSlot[] = ([1, 2, 3] as QuickSlotNumber[]).map((slot) => {
		const itemId = state.items.quickSlots[slot];
		const pillId = isBattlePill(itemId) ? itemId : null;
		if (!pillId) {
			return { slot, pillId: null, label: 'Empty', count: 0, usable: false };
		}
		const effect = ITEM_CATALOG[pillId].consumable;
		const full = effect
			? effect.resource === 'health'
				? hero.health >= hero.maxHealth
				: hero.qi >= hero.maxQi
			: true;
		return {
			slot,
			pillId,
			label: ITEM_CATALOG[pillId].shortName,
			count: session.shown.bag[pillId] ?? 0,
			usable: canAct && (battle.squadBag[pillId] ?? 0) > 0 && !full
		};
	});

	return {
		round: session.shown.round,
		activeId,
		activeName: activeIsHero ? 'You' : 'Senior Brother Lu',
		activeIsHero,
		phase: session.result
			? 'result'
			: session.pending.length > 0 || !activeIsHero
				? 'busy'
				: selection.mode === 'facing'
					? 'facing'
					: 'select',
		hero: shownFighter(shownHero),
		rival: shownFighter(shownRival),
		selection: selectionView,
		moves,
		moveCost,
		forecast: hudForecast(battle, session, canAct, selectionView),
		quickSlots,
		moveEnabled,
		guardEnabled: canAct,
		gatherEnabled: canAct,
		faceEnabled: canFace,
		confirmEnabled:
			selection.mode === 'facing'
				? canFace
				: selection.mode === 'move'
					? moveCost !== null
					: selection.mode === 'aim' && canAct && battleSelectionCanConfirm(selection, battle),
		cancelEnabled:
			session.pending.length === 0 &&
			session.result === null &&
			(selection.mode === 'move' || selection.mode === 'aim'),
		result: session.result,
		error: session.aiError
	};
}

function shownFighter(fighter: BattleSession['shown']['fighters'][string]): HudBattle['hero'] {
	return {
		cell: { ...fighter.cell },
		health: Math.round(fighter.health),
		maxHealth: fighter.maxHealth,
		qi: Math.round(fighter.qi),
		maxQi: fighter.maxQi,
		facing: fighter.facing,
		guarding: fighter.guarding
	};
}

function hudForecast(
	battle: BattleSession['battle'],
	session: BattleSession,
	canAct: boolean,
	selection: HudBattle['selection']
): HudBattleForecast | null {
	if (!canAct || selection.mode !== 'aim' || !selection.moveId || !selection.aim) return null;
	const target = getMoveTargets(battle, selection.moveId).find(
		(entry) => entry.aim.x === selection.aim!.x && entry.aim.z === selection.aim!.z
	);
	if (!target) return null;
	const result = forecastMove(battle, battle.heroId, selection.moveId, selection.aim);
	if (!result.accepted) return null;
	return {
		moveId: result.forecast.moveId,
		aim: { ...result.forecast.aim },
		damage: result.forecast.hits.reduce((total, hit) => total + hit.applied, 0),
		counter: result.forecast.counters.reduce((total, hit) => total + hit.applied, 0),
		qiCost: result.forecast.qiCost,
		actorHealthAfter: result.forecast.actorHealthAfter,
		targetIds: [...target.targetIds],
		outcome: result.forecast.outcome
	};
}

function updateEffects(state: GameState, deltaTime: number): void {
	for (const effect of state.effects) {
		effect.age += deltaTime;
	}

	state.effects = state.effects.filter((effect) => effect.age < 0.65);
}

function movePlayer(
	state: GameState,
	input: InputSnapshot,
	deltaTime: number
): { from: Vec2; to: Vec2 } | null {
	const move = normaliseMove(input.moveX, input.moveZ);
	const hasMove = Math.abs(move.x) > 0.01 || Math.abs(move.z) > 0.01;

	if (hasMove) {
		state.player.position = moveThroughWorld(state.player.position, {
			x: state.player.position.x + move.x * PLAYER_SPEED * deltaTime,
			z: state.player.position.z + move.z * PLAYER_SPEED * deltaTime
		});
		state.player.heading = Math.atan2(move.x, move.z);
	}

	if (!input.dash || state.player.dashCooldown !== 0) {
		return null;
	}

	const forward = hasMove
		? move
		: { x: Math.sin(state.player.heading), z: Math.cos(state.player.heading) };
	const from = state.player.position;
	const to = moveThroughWorld(from, {
		x: from.x + forward.x * DASH_DISTANCE,
		z: from.z + forward.z * DASH_DISTANCE
	});
	state.player.position = to;
	state.player.dashCooldown = DASH_COOLDOWN;
	addEffect(state, to);
	return from.x === to.x && from.z === to.z ? null : { from, to };
}

function handleDashMarkers(state: GameState, dashSegment: { from: Vec2; to: Vec2 } | null): void {
	if (!dashSegment || state.mode.kind !== 'explore') {
		return;
	}
	const step = activeQuestStep(state.quest);
	if (step?.kind !== 'dashMarkers') {
		return;
	}
	const marker = DASH_MARKERS[state.quest.stepProgress];
	if (marker && distanceToSegment(marker, dashSegment.from, dashSegment.to) <= DASH_MARKER_RADIUS) {
		state.quest = advanceQuest(state.quest, { type: 'markerCrossed' });
	}
}

function handleInteract(state: GameState, input: InputSnapshot): void {
	if (!input.interact) {
		return;
	}

	const target = state.interactTarget;
	if (!target) {
		return;
	}

	if (target.id === SHRINE_BELL.id) {
		state.quest = advanceQuest(state.quest, { type: 'objectUsed', targetId: target.id });
		return;
	}

	state.mode = { kind: 'dialogue', villagerId: target.id, lineIndex: 0 };
}

function finishDialogue(state: GameState, villagerId: VillagerId): void {
	const step = activeQuestStep(state.quest);
	if (!step || step.targetId !== villagerId) {
		return;
	}

	switch (step.kind) {
		case 'talk':
			state.quest = advanceQuest(state.quest, { type: 'dialogueComplete', villagerId });
			break;
		case 'receiveItem': {
			const stepProgressBefore = state.quest.stepProgress;
			state.quest = advanceQuest(state.quest, { type: 'dialogueComplete', villagerId });
			if (step.grant && stepProgressBefore === 0 && state.quest.stepProgress === 1) {
				grantItem(state.items, step.grant.itemId, step.grant.count);
				setItemFeedback(state, `Received ${formatReward(step.grant)}`);
			}
			break;
		}
		case 'battle':
			beginSpar(state);
			break;
	}
}

function beginSpar(state: GameState): void {
	const creation = createBattle(createSparSetup(state.items));
	state.mode = { kind: 'battle', session: createBattleSession(creation.state) };
	state.interactTarget = null;
}

function finalizeBattleIfNeeded(state: GameState): void {
	if (state.mode.kind !== 'battle') {
		return;
	}
	const session = state.mode.session;
	if (!session.result || session.finalized) {
		return;
	}
	session.finalized = true;
	if (session.result.outcome !== 'victory') {
		return;
	}

	reconcileBattlePills(state.items, session.battle.squadBag);
	const reward = grantVictoryReward(state.items);
	session.result.rewardText = formatReward(reward);
	state.quest = advanceQuest(state.quest, { type: 'battleWon' });
	setItemFeedback(state, `Won: ${formatReward(reward)}`);
}

function setItemFeedback(state: GameState, feedback: string | null, isRejection = false): void {
	state.itemFeedback = feedback;
	state.itemFeedbackRemaining = feedback ? ITEM_FEEDBACK_DURATION : 0;
	state.itemFeedbackIsRejection = feedback !== null && isRejection;
}

function updateItemFeedback(state: GameState, deltaTime: number): void {
	if (!state.itemFeedback || deltaTime <= 0) {
		return;
	}

	state.itemFeedbackRemaining = Math.max(0, state.itemFeedbackRemaining - deltaTime);
	if (state.itemFeedbackRemaining === 0) {
		setItemFeedback(state, null);
	}
}

function processInventoryCommands(state: GameState, commands: GameCommand[]): void {
	for (const command of commands) {
		if (command.type === 'togglePause' || command.type === 'battleIntent') {
			continue;
		}

		if (command.type === 'closeInventory') {
			state.inventoryOpen = false;
			setItemFeedback(state, 'Bag closed');
			continue;
		}

		if (command.type === 'toggleInventory') {
			if (bagOpenBlocked(state)) {
				setItemFeedback(state, 'Cannot open the bag right now', true);
				continue;
			}
			state.inventoryOpen = !state.inventoryOpen;
			setItemFeedback(state, state.inventoryOpen ? 'Bag opened' : 'Bag closed');
			continue;
		}

		if (state.paused) {
			setItemFeedback(
				state,
				command.type === 'equipItem'
					? 'Cannot equip items right now'
					: 'Cannot assign quick slots right now',
				true
			);
			continue;
		}

		if (state.mode.kind !== 'explore') {
			setItemFeedback(state, 'Cannot change your loadout during the spar', true);
			continue;
		}

		if (command.type === 'equipItem') {
			setItemFeedback(state, equipItem(state.items, command.itemId));
			refreshPlayerStats(state);
			continue;
		}

		setItemFeedback(state, assignQuickSlot(state.items, command.slot, command.itemId));
		if (command.itemId !== null && state.items.quickSlots[command.slot] === command.itemId) {
			state.quest = advanceQuest(state.quest, {
				type: 'quickSlotAssigned',
				itemId: command.itemId
			});
		}
	}
}

function processInventoryInput(state: GameState, input: InputSnapshot): void {
	if (!input.toggleInventory) {
		return;
	}

	if (bagOpenBlocked(state)) {
		setItemFeedback(state, 'Cannot open the bag right now', true);
		return;
	}
	state.inventoryOpen = !state.inventoryOpen;
	setItemFeedback(state, state.inventoryOpen ? 'Bag opened' : 'Bag closed');
}

function bagOpenBlocked(state: GameState): boolean {
	return (
		!state.inventoryOpen &&
		(state.paused || state.mode.kind === 'dialogue' || state.mode.kind === 'battle')
	);
}

function refreshPlayerStats(state: GameState): void {
	const stats = derivePlayerItemStats(state.items);
	state.player.maxHealth = PLAYER_BASE_HEALTH + stats.maxHealthBonus;
	state.player.maxQi = PLAYER_BASE_QI + stats.maxQiBonus;
	state.player.health = Math.min(state.player.health, state.player.maxHealth);
	state.player.qi = Math.min(state.player.qi, state.player.maxQi);
}

function updatePrompt(state: GameState): void {
	state.markerProgress = markerProgress(state.quest);
	if (state.mode.kind !== 'explore' || state.paused || state.inventoryOpen) {
		state.interactTarget = null;
	}

	if (state.inventoryOpen) {
		state.prompt = 'Bag open';
		return;
	}

	if (state.paused) {
		state.prompt = 'Paused';
		return;
	}

	if (state.mode.kind === 'dialogue') {
		const dialogue = activeDialogueLine(state);
		state.prompt = dialogue ? `${dialogue.speaker}: ${dialogue.line} (E)` : null;
		return;
	}

	if (state.mode.kind === 'battle') {
		state.prompt = null;
		return;
	}

	const step = activeQuestStep(state.quest);
	const target = state.interactTarget;
	if (target) {
		state.prompt =
			target.id === SHRINE_BELL.id
				? 'Press E to ring the shrine bell'
				: `Press E to speak with ${getVillager(target.id).name}`;
		return;
	}

	if (step) {
		state.prompt = step.instruction;
		return;
	}

	const reward = formatReward(state.items.lastReward);
	state.prompt = reward ? `Victory. Won: ${reward}` : 'The village is yours to explore.';
}

function addEffect(state: GameState, position: Vec2): void {
	state.effects.push({
		id: state.nextEffectId,
		position: { ...position },
		age: 0
	});
	state.nextEffectId += 1;
}
