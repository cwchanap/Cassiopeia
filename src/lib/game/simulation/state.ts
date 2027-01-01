import { msg, type Message } from '$lib/i18n/message';
import {
	DEFAULT_HERO_ROSTER,
	DISCIPLES,
	ENCOUNTERS,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	cloneRoster,
	createBattle,
	createEncounterSetup,
	deepFreeze,
	firstWinId,
	forecastMove,
	getMoveTargets,
	hasGrades,
	joinDisciple,
	meridianStats,
	movementBudget,
	openPracticeGrades,
	sectTrainingYardCellCentre
} from './battle';
import {
	battleActorCanAct,
	battleShownPosition,
	cancelBattleSelection,
	createBattleSession,
	stepBattleSession
} from './battleSession';
import {
	createHudArtsSnapshot,
	equipArt,
	inspectArt,
	knownArts,
	raiseArt,
	readManual
} from './arts';
import type { CommandResult } from './commandResult';
import { battleCultivation, openPoint, resetPoints } from './cultivation';
import { activeDialogueLine, advanceDialogue, practiceLinesFor } from './dialogue';
import {
	createDeploymentSession,
	deploymentPrompt,
	stepDeploymentSession,
	toHudDeployment
} from './deployment';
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
import {
	activeQuestStep,
	advanceOpenLines,
	lineAdvanceMessage,
	advanceQuest,
	cloneQuestLines,
	collectPointsRemaining,
	createInitialQuest,
	createInitialQuestLines,
	lineStepFor,
	markerProgress,
	openQuestLines,
	trackedQuest,
	type TrackedQuest
} from './quest';
import {
	DASH_MARKERS,
	getVillager,
	PLAYER_SPAWN,
	PRACTICE_DART,
	SHRINE_BELL,
	VILLAGERS
} from './villageContent';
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
	BattleFighter,
	BattleMoveTarget,
	Cell,
	DiscipleId,
	EncounterId,
	EncounterPlacements,
	PracticeGradeId,
	ReachableCell,
	RosterEntry
} from './battle';
import type {
	ArtId,
	BattlePresentationNotice,
	BattleResult,
	BattleSession,
	GameCommand,
	GameOverlay,
	GameProgress,
	GameState,
	HudArtsSnapshot,
	HudBattle,
	HudBattleCellTag,
	HudBattleFighter,
	HudBattleForecast,
	HudBattleMove,
	HudBattlePhase,
	HudBattleQuickSlot,
	HudBattleResult,
	HudBattleStep,
	HudSnapshot,
	InputSnapshot,
	ItemProgress,
	MarkerProgress,
	QuickSlotNumber,
	Vec2,
	VillagerId
} from './types';

const QUEST_COMPLETE_OBJECTIVE = 'Village at peace — free roam';
export const ITEM_FEEDBACK_DURATION = 3;
const BATTLE_MOVE_SLOTS = ['basic', 'technique', 'finisher'] as const;

/** Catalog identity by side and encounter; unknown IDs fall back to their raw ID. */
function battleFighterIdentity(
	session: BattleSession,
	fighter: BattleFighter
): { name: string; shortName: string } {
	const catalog =
		fighter.side === 'squad'
			? Object.values(DISCIPLES).find((disciple) => disciple.id === fighter.id)
			: ENCOUNTERS[session.encounterId].enemies.find((enemy) => enemy.id === fighter.id);
	return catalog
		? { name: catalog.name, shortName: catalog.shortName }
		: { name: fighter.id, shortName: fighter.id };
}

/** A fresh game, or the saved parts of one on top of it. */
export function createInitialGameState(saved: Partial<GameProgress> = {}): GameState {
	const items = cloneItemProgress(saved.items ?? createStarterItemProgress());
	const roster = cloneRoster(saved.roster ?? DEFAULT_HERO_ROSTER);
	const { maxHealth, maxQi } = villageStats(items, roster);
	const state: GameState = {
		mode: { kind: 'explore' },
		paused: false,
		quest: { ...(saved.quest ?? createInitialQuest()) },
		questLines: cloneQuestLines(saved.questLines ?? createInitialQuestLines()),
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
		cultivation: saved.cultivation ?? 0,
		roster,
		learnedArtIds: [...(saved.learnedArtIds ?? [])],
		seenArtIds: [
			...(saved.seenArtIds ?? [
				DISCIPLES.hero.template.externalArtId,
				DISCIPLES.hero.template.internalArtId
			])
		],
		artMastery: { ...saved.artMastery },
		firstWinsClaimed: [...(saved.firstWinsClaimed ?? [])],
		overlay: null,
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

/** Returns whether the modal overlay changed at any point, including an open-then-close frame. */
export function stepGame(
	state: GameState,
	input: InputSnapshot,
	deltaTime: number,
	commands: GameCommand[] = [],
	notices: BattlePresentationNotice[] = []
): boolean {
	const frame: OverlayTransitions = { overlayChanged: false };
	stepGameFrame(state, input, deltaTime, commands, frame, notices);
	return frame.overlayChanged;
}

/** A frame's modal changes; open-then-close must stay visible even when the final state matches. */
type OverlayTransitions = { overlayChanged: boolean };

function stepGameFrame(
	state: GameState,
	input: InputSnapshot,
	deltaTime: number,
	commands: GameCommand[],
	frame: OverlayTransitions,
	notices: BattlePresentationNotice[]
): void {
	const dt = Math.min(Math.max(deltaTime, 0), 0.05);
	const explicitPause = commands.some((command) => command.type === 'togglePause');
	let battleEvents = [
		...input.battleIntents,
		...commands.flatMap((command) =>
			command.type === 'battleIntent'
				? [{ sequence: command.sequence, intent: command.intent }]
				: []
		)
	].sort((left, right) => left.sequence - right.sequence);
	const queueBattleEvents = () => {
		if (state.mode.kind !== 'battle') return;
		const session = state.mode.session;
		// Combat replays edges only at a presentation boundary; deployment is always immediate.
		if (session.phase === 'combat' && session.pending.length > 0) return;
		session.queuedIntents.push(...battleEvents);
	};

	// Loadout and overlay commands are independent of battle playback and must not be lost to a
	// pause edge.
	const overlayAtFrameStart = state.overlay;
	const overlayCommandChanged = processInventoryCommands(state, commands);
	frame.overlayChanged = overlayCommandChanged;

	if (explicitPause) {
		if (!state.paused) {
			queueBattleEvents();
		}
		// An explicit pause closes the modal before pausing; a pause never strands an overlay.
		if (state.overlay !== null) {
			closeOverlay(state, state.overlay);
			frame.overlayChanged = true;
		}
		state.paused = !state.paused;
		updatePrompt(state);
		return;
	}

	if (input.pause) {
		if (state.paused) {
			state.paused = false;
			updatePrompt(state);
			return;
		}
		// Escape closes whatever overlay owned focus this frame, even when a queued close or
		// toggle already removed it; the same Escape must never fall through to pause.
		if (state.overlay !== null || overlayAtFrameStart !== null) {
			if (state.overlay !== null) {
				closeOverlay(state, state.overlay);
			}
			frame.overlayChanged = true;
			updatePrompt(state);
			return;
		}
		const battleSession = state.mode.kind === 'battle' ? state.mode.session : null;
		if (!battleSession || !cancelBattleSelection(battleSession)) {
			queueBattleEvents();
			pauseBattle(state);
			return;
		}
		// The Escape cancel is the only cue state.ts emits; each session stepper owns its lifecycle
		// confirms, and an Escape that only pauses or resumes stays silent.
		notices.push({ type: 'uiCancel' });
		if (battleSession.phase === 'deployment') {
			// Escape only cancels the uncommitted placement. A same-frame or pause-queued Enter
			// was a placement confirm, so it must not be reinterpreted as Begin on the cleared selection.
			battleEvents = battleEvents.filter((event) => event.intent.type !== 'confirm');
			battleSession.queuedIntents = battleSession.queuedIntents.filter(
				(event) => event.intent.type !== 'confirm'
			);
		}
		// Escape cancelled the selection instead of pausing, so the rest of the frame still runs.
	}

	const overlayInputChanged = processOverlayInput(state, input);
	frame.overlayChanged = frame.overlayChanged || overlayInputChanged;

	if (state.paused) {
		updatePrompt(state);
		return;
	}

	if (state.overlay === null) {
		updateItemFeedback(state, dt);
	}

	if (state.overlay !== null) {
		updatePrompt(state);
		return;
	}

	// A close edge consumes the rest of the frame so the same press cannot also reach the world.
	if (overlayCommandChanged || overlayInputChanged) {
		updatePrompt(state);
		return;
	}

	if (state.mode.kind === 'dialogue') {
		if (input.interact) {
			const lineStep = lineStepFor(state, state.mode.villagerId);
			const advance = advanceDialogue(state.mode, state.quest, lineStep);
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
		const session = state.mode.session;
		// Keyboard and HUD edges share one monotonic arrival sequence; reduce in that order, not in
		// channel order. Pause commands still run before this branch and keep their priority.
		const queuedEvents = session.queuedIntents;
		session.queuedIntents = [];
		const orderedEvents = [...queuedEvents, ...battleEvents].sort(
			(left, right) => left.sequence - right.sequence
		);
		const intents = orderedEvents.map((event) => event.intent);

		if (session.phase === 'deployment') {
			const step = stepDeploymentSession(
				session,
				intents,
				state.roster,
				openPracticeGrades(state.firstWinsClaimed)
			);
			// The reducer's accepted UI ticks join the frame collector, so a Begin confirm reaches
			// audio after the session-change stop and track set, before the initial squad chime.
			notices.push(...step.notices);
			// Apply the reducer's next fields in place so the runtime's session identity stays
			// stable across placement edits; only Begin/Retry/Return replace the session.
			session.grade = step.session.grade;
			session.placements = step.session.placements;
			session.selectedDiscipleId = step.session.selectedDiscipleId;
			session.cursor = step.session.cursor;
			const signal = step.signal;
			if (signal?.type === 'return') {
				setItemFeedback(state, null);
				state.mode = { kind: 'explore' };
				updatePrompt(state);
				return;
			}
			if (signal?.type === 'begin') {
				// Begin switches session identity; the runtime clears input and projected frames.
				// Remaining same-frame edges are intentionally discarded with the deployment session.
				setItemFeedback(state, null);
				startCombat(state, session.encounterId, session.placements, session.grade);
			} else if (signal?.type === 'pause') {
				// Mirror Escape's pause-edge queue: later ordered edges replay after resume.
				session.queuedIntents.push(...orderedEvents.slice(step.processed));
				pauseBattle(state);
				return;
			} else if (signal?.type === 'feedback') {
				setItemFeedback(state, signal.message, true);
			}
			updatePrompt(state);
			return;
		}

		const signal = stepBattleSession(
			session,
			intents,
			dt,
			input.reducedMotion,
			state.items.quickSlots,
			notices
		);
		if (signal?.type === 'feedback') {
			setItemFeedback(state, signal.message, true);
		} else if (signal?.type === 'retry') {
			beginEncounter(state, session.encounterId, session.grade);
			setItemFeedback(
				state,
				ENCOUNTERS[session.encounterId].deploy ? 'Deployment reopened' : 'Spar restarted'
			);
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
		if (input.interact && state.mode.kind === 'explore') {
			state.interactTarget = nearestInteractTarget(state, state.player.position);
		}
	}

	updatePrompt(state);
}

type HudArtsCacheEntry = {
	key: string;
	snapshot: HudArtsSnapshot;
};

const hudArtsCache = new WeakMap<GameState, HudArtsCacheEntry>();

/** Rebuild only when a persistent input of the scroll actually changes. */
function cachedHudArtsSnapshot(state: GameState, known: ReadonlySet<ArtId>): HudArtsSnapshot {
	const key = JSON.stringify([
		state.cultivation,
		state.roster,
		state.learnedArtIds,
		state.seenArtIds,
		state.artMastery,
		state.items.equipment
	]);
	const cached = hudArtsCache.get(state);
	if (cached?.key === key) {
		return cached.snapshot;
	}

	const snapshot = deepFreeze(createHudArtsSnapshot(state, known));
	hudArtsCache.set(state, { key, snapshot });
	return snapshot;
}

export function toHudSnapshot(state: GameState): HudSnapshot {
	const tracked = trackedQuest(state);
	const session = state.mode.kind === 'battle' ? state.mode.session : null;
	const known = knownArts(state.roster, state.learnedArtIds);
	const battle = session?.phase === 'combat' ? hudBattle(state, session, known) : null;
	const deployment =
		session?.phase === 'deployment'
			? toHudDeployment(session, state.roster, state.firstWinsClaimed)
			: null;
	return {
		mode: state.mode.kind,
		quest: tracked
			? {
					chainId: tracked.chainId,
					chainTitle: tracked.chainTitle,
					stepIndex: tracked.stepIndex,
					stepCount: tracked.stepCount,
					title: tracked.step.title,
					instruction: tracked.step.instruction
				}
			: null,
		openQuests: openQuestLines(state)
			.filter((line) => line.id !== tracked?.chainId)
			.map((line) => ({ chainId: line.id, chainTitle: line.title })),
		villagers: VILLAGERS.map((villager) => ({
			id: villager.id,
			name: villager.name,
			position: { ...villagerPosition(villager.id) }
		})),
		objective: tracked?.step.instruction ?? QUEST_COMPLETE_OBJECTIVE,
		markerProgress: hudMarkerProgress(state, tracked),
		prompt: state.prompt,
		dialogue: activeDialogueLine(state),
		damageNumbers:
			session?.phase === 'combat'
				? session.effects.map((effect) => ({
						id: effect.id,
						position: { ...effect.position },
						age: effect.age,
						damage: effect.damage,
						side: effect.side
					}))
				: [],
		interactTarget: hudInteractTarget(state),
		questTarget: hudQuestTarget(state),
		playerPosition: { ...state.player.position },
		region: regionAt(state.player.position),
		playerHealth: Math.round(state.player.health),
		playerMaxHealth: Math.round(state.player.maxHealth),
		playerQi: Math.round(state.player.qi),
		playerMaxQi: Math.round(state.player.maxQi),
		dashCooldown: state.player.dashCooldown,
		dashCooldownMax: DASH_COOLDOWN,
		battle,
		deployment,
		arts: state.overlay === 'arts' ? cachedHudArtsSnapshot(state, known) : null,
		isPaused: state.paused,
		overlay: state.overlay,
		inventory: createHudInventorySnapshot(
			state.items,
			known,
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
	const name =
		target.id === SHRINE_BELL.id
			? SHRINE_BELL.name
			: target.id === PRACTICE_DART.id
				? PRACTICE_DART.name
				: getVillager(target.id).name;
	return {
		id: target.id,
		name,
		position: { ...target.position }
	};
}

function hudMarkerProgress(state: GameState, tracked: TrackedQuest | null): MarkerProgress | null {
	if (!tracked) {
		return null;
	}
	if (tracked.step.kind === 'dashMarkers') {
		return { current: state.quest.stepProgress, total: DASH_MARKERS.length };
	}
	if (tracked.step.kind === 'collect') {
		const progress =
			tracked.chainId === 'first_day' ? state.quest : state.questLines[tracked.chainId];
		return { current: progress.stepProgress, total: tracked.step.points?.length ?? 0 };
	}
	return null;
}

function hudQuestTarget(state: GameState): HudSnapshot['questTarget'] {
	const tracked = trackedQuest(state);
	if (!tracked) {
		return null;
	}
	const step = tracked.step;
	if (step.targetId === 'gate_markers') {
		const marker = DASH_MARKERS[state.quest.stepProgress];
		return marker ? { id: 'gate_markers', position: { ...marker } } : null;
	}
	if (step.kind === 'collect') {
		const point = collectPointsRemaining(state)[0];
		return point ? { id: step.targetId, position: { ...point } } : null;
	}
	const target = interactTargets(state).find((entry) => entry.id === step.targetId);
	return target ? { id: target.id, position: { ...target.position } } : null;
}

function hudBattle(state: GameState, session: BattleSession, known: ReadonlySet<ArtId>): HudBattle {
	const battle = session.battle;
	const activeId = session.shown.activeId ?? '';

	const fighters: Record<string, HudBattleFighter> = {};
	for (const fighter of battle.fighters) {
		fighters[fighter.id] = hudBattleFighter(session, fighter);
	}
	const nameCounts = new Map<string, number>();
	for (const fighter of Object.values(fighters)) {
		nameCounts.set(fighter.name, (nameCounts.get(fighter.name) ?? 0) + 1);
	}
	for (const fighter of Object.values(fighters)) {
		// Grouped opponent names are useful in deployment, but simultaneous combat labels must
		// identify which duplicate is taking a hit or holding a plate.
		if ((nameCounts.get(fighter.name) ?? 0) > 1) {
			fighter.name = fighter.shortName;
		}
	}
	const activeFighter = activeId === '' ? undefined : fighters[activeId];
	// Identity fallback only: the hero is never assumed to own the active turn.
	const displayFighter = activeFighter ?? fighters[battle.heroId];
	// Enablement reads the authoritative active actor; shown values only drive presentation.
	const actor =
		activeId === '' ? undefined : battle.fighters.find((entry) => entry.id === activeId);
	const actorCanAct = battleActorCanAct(session);
	const canAct = actorCanAct && !battle.hasActed;
	const canFace = actorCanAct && battle.hasActed;
	const moveEnabled = canAct && !battle.hasMoved;
	const activeIsSquad = activeFighter?.side === 'squad';
	const selection = session.selection;
	const phase: HudBattlePhase = session.result
		? 'result'
		: session.pending.length > 0 || !activeIsSquad
			? 'busy'
			: selection.mode === 'facing'
				? 'facing'
				: 'select';
	const activeName = activeFighter
		? activeFighter.id === battle.heroId
			? activeFighter.shortName
			: activeFighter.name
		: 'Complete';
	const remainingFoes = battle.fighters.filter(
		(fighter) => fighter.side === 'enemy' && (session.shown.fighters[fighter.id]?.health ?? 0) > 0
	).length;
	const step: HudBattleStep | null =
		phase === 'busy' || phase === 'result'
			? null
			: selection.mode === 'move'
				? 'move'
				: battle.hasActed
					? 'face'
					: 'act';

	// The overlay already holds this turn's authoritative reachable set; do not re-run pathfinding.
	const reachable =
		moveEnabled && (selection.mode === 'move' || selection.mode === 'idle')
			? session.overlay.reachable
			: [];
	const moveCost = reachableCost(reachable, selection.cursor);
	const cellTag: HudBattleCellTag = {
		cell: { ...selection.cursor },
		world: sectTrainingYardCellCentre(selection.cursor, ENCOUNTERS[session.encounterId].board),
		terrain: battle.map.terrain[selection.cursor.z][selection.cursor.x],
		cost: moveCost,
		budget: displayFighter.moveBudget
	};

	const selectionView = {
		mode: selection.mode,
		cursor: { ...selection.cursor },
		moveId: selection.moveId,
		aim: selection.aim ? { ...selection.aim } : null,
		facing: selection.facing
	};

	// The overlay already resolved the selected move's aims and the cursor's reachable cells.
	const selectedMoveId = selection.mode === 'aim' ? selection.moveId : null;
	const selectedTargets = selectedMoveId ? session.overlay.targets : [];
	const selectedTarget = selection.aim
		? selectedTargets.find(
				(entry) => entry.aim.x === selection.aim!.x && entry.aim.z === selection.aim!.z
			)
		: undefined;

	const displayMoves = battle.fighters.find((entry) => entry.id === displayFighter.id)!.moves;
	const moves: HudBattleMove[] = BATTLE_MOVE_SLOTS.map((slot) => {
		const move = displayMoves[slot];
		const moveId = move.id;
		const affordable = (actor ?? displayFighter).qi >= move.qiCost;
		const targets =
			canAct && affordable
				? moveId === selectedMoveId
					? selectedTargets
					: getMoveTargets(battle, moveId)
				: [];
		const enabled = canAct && affordable && targets.length > 0;
		const reason = !canAct
			? null
			: !affordable
				? 'Not enough qi'
				: targets.length === 0
					? 'No target in range'
					: null;
		return {
			slot,
			moveId,
			name: move.name,
			qiCost: move.qiCost,
			targeting: move.targeting,
			enabled,
			reason
		};
	});

	// The shared bag quick slots only ever refill the acting ally (self-use).
	const quickSlots: HudBattleQuickSlot[] = ([1, 2, 3] as QuickSlotNumber[]).map((slot) => {
		const itemId = state.items.quickSlots[slot];
		const pillId = isBattlePill(itemId) ? itemId : null;
		if (!pillId) {
			return { slot, pillId: null, label: 'Empty', count: 0, usable: false };
		}
		const effect = ITEM_CATALOG[pillId].consumable;
		const resourceUser = actor ?? displayFighter;
		const full = effect
			? effect.resource === 'health'
				? resourceUser.health >= resourceUser.maxHealth
				: resourceUser.qi >= resourceUser.maxQi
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
		heroId: battle.heroId,
		activeName,
		activeIsSquad,
		phase,
		fighters,
		order: [...session.shown.order],
		actedIds: [...session.shown.actedIds],
		nextRound: [...session.shown.nextRound],
		objective: ENCOUNTERS[session.encounterId].objective,
		name: ENCOUNTERS[session.encounterId].name,
		hanzi: ENCOUNTERS[session.encounterId].hanzi,
		retryLabel: ENCOUNTERS[session.encounterId].retryLabel,
		replayLabel: ENCOUNTERS[session.encounterId].replayLabel,
		remainingFoes,
		step,
		prompt: battlePrompt(phase, selection, battle, session.aiError, moveEnabled),
		selection: selectionView,
		moves,
		moveCost,
		cellTag,
		forecast: hudForecast(battle, canAct, selectionView, selectedTarget, activeId),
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
					: selection.mode === 'aim' && canAct && selectedTarget !== undefined,
		cancelEnabled:
			session.pending.length === 0 &&
			session.result === null &&
			(selection.mode === 'move' || selection.mode === 'aim'),
		result: session.result ? hudBattleResult(session, session.result, known) : null,
		error: session.aiError
	};
}

/** Projects the session's actual grants with catalog kind/description and the new-manual flag. */
function hudBattleResult(
	session: BattleSession,
	result: BattleResult,
	known: ReadonlySet<ArtId>
): HudBattleResult {
	return {
		...result,
		...(hasGrades(session.encounterId) ? { practiceGrade: session.grade } : {}),
		rewards: result.rewards.map((reward) => {
			const item = ITEM_CATALOG[reward.itemId];
			return {
				...reward,
				kind: item.kind,
				description: item.description,
				isNewArt:
					item.kind === 'manual' && item.teachesArtId !== undefined && !known.has(item.teachesArtId)
			};
		})
	};
}

function hudBattleFighter(session: BattleSession, fighter: BattleFighter): HudBattleFighter {
	const shown = session.shown.fighters[fighter.id];
	const name = battleFighterIdentity(session, fighter);
	const externalArt = EXTERNAL_ARTS[fighter.externalArtId];
	const internalArt = INTERNAL_ARTS[fighter.internalArtId];
	return {
		id: fighter.id,
		side: fighter.side,
		name: name.name,
		shortName: name.shortName,
		pose: shown.pose,
		cell: { ...shown.cell },
		position: battleShownPosition(session, fighter.id),
		health: Math.round(shown.health),
		maxHealth: shown.maxHealth,
		qi: Math.round(shown.qi),
		maxQi: shown.maxQi,
		facing: shown.facing,
		guarding: shown.guarding,
		power: fighter.power,
		agility: fighter.agility,
		moveBudget: movementBudget(fighter),
		externalArtId: externalArt.id,
		externalArtName: externalArt.name,
		internalArtId: internalArt.id,
		internalArtName: internalArt.name
	};
}

function battlePrompt(
	phase: HudBattlePhase,
	selection: HudBattle['selection'],
	battle: BattleSession['battle'],
	error: string | null,
	moveEnabled: boolean
): Message {
	// Concise lines fit the narrow feedback channel between the lower panels at 960 x 640.
	if (error) return msg('{error} · R retry · Enter return', { error: error.split(':')[0] });
	if (phase === 'result') return 'The battle is over.';
	if (phase === 'busy') return 'Resolving the turn… Esc pauses';
	if (selection.mode === 'facing') {
		return 'Arrows face · Enter ends turn · Esc pauses';
	}
	if (selection.mode === 'aim') {
		return 'Pick a target · Enter attack · Esc cancels';
	}
	if (selection.mode === 'move') {
		return 'Pick a reachable cell · Enter moves · Esc cancels';
	}
	if (battle.hasActed) return 'Face (E) then Enter ends turn · Esc pauses';
	return moveEnabled
		? 'Move (M) · J/K/L act · Guard (G) · Gather (Q) · Esc'
		: 'J/K/L act · Guard (G) · Gather (Q) · Esc pauses';
}

function reachableCost(reachable: readonly ReachableCell[], cell: Cell): number | null {
	const cost = reachable.find((entry) => entry.cell.x === cell.x && entry.cell.z === cell.z)?.cost;
	return cost !== undefined && cost > 0 ? cost : null;
}

function hudForecast(
	battle: BattleSession['battle'],
	canAct: boolean,
	selection: HudBattle['selection'],
	target: BattleMoveTarget | undefined,
	actorId: string
): HudBattleForecast | null {
	if (!canAct || selection.mode !== 'aim' || !selection.moveId || !selection.aim) return null;
	if (!target) return null;
	const result = forecastMove(battle, actorId, selection.moveId, selection.aim);
	if (!result.accepted) return null;
	const forecast = result.forecast;
	return {
		...forecast,
		aim: { ...forecast.aim },
		hits: forecast.hits.map((hit) => ({ ...hit })),
		counters: forecast.counters.map((hit) => ({ ...hit })),
		cells: target.cells.map((cell) => ({ ...cell })),
		targetIds: [...target.targetIds]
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
	if (target.id === PRACTICE_DART.id) {
		const collect = collectStepAt(state);
		const { advanced } = advanceOpenLines(state, {
			type: 'objectUsed',
			targetId: PRACTICE_DART.id
		});
		if (advanced && collect) {
			setItemFeedback(state, msg('Picked up a practice dart ({picked}/{total})', collect));
		}
		return;
	}

	state.mode = { kind: 'dialogue', villagerId: target.id, lineIndex: 0 };
}

/** Pickup counts for the feedback toast; the interact target only exists while a collect step runs. */
function collectStepAt(state: GameState): { picked: number; total: number } | null {
	for (const line of openQuestLines(state)) {
		const progress = state.questLines[line.id];
		const step = line.steps[progress.stepIndex];
		if (step?.kind === 'collect' && step.targetId === PRACTICE_DART.id) {
			return {
				picked: progress.stepProgress + 1,
				total: step.points?.length ?? 0
			};
		}
	}
	return null;
}

function finishDialogue(state: GameState, villagerId: VillagerId): void {
	const step = activeQuestStep(state.quest);
	if (step && step.targetId === villagerId) {
		switch (step.kind) {
			case 'talk':
				state.quest = advanceQuest(state.quest, { type: 'dialogueComplete', villagerId });
				break;
			case 'receiveItem': {
				const stepProgressBefore = state.quest.stepProgress;
				state.quest = advanceQuest(state.quest, { type: 'dialogueComplete', villagerId });
				if (step.grant && stepProgressBefore === 0 && state.quest.stepProgress === 1) {
					grantItem(state.items, step.grant.itemId, step.grant.count);
					setItemFeedback(state, msg('Received {reward}', { reward: formatReward(step.grant)! }));
				}
				break;
			}
			case 'battle':
				beginEncounter(state, step.encounterId!);
				break;
		}
		return;
	}

	// Errand dialogue follows the first-day step: a talk step advances, a battle step opens
	// its encounter, and everything else keeps the villager's own lines.
	const lineStep = lineStepFor(state, villagerId);
	if (lineStep) {
		if (lineStep.step.kind === 'talk') {
			const message = lineAdvanceMessage(
				advanceOpenLines(state, { type: 'dialogueComplete', villagerId })
			);
			if (message) {
				setItemFeedback(state, message);
			}
		} else if (lineStep.step.kind === 'battle') {
			beginEncounter(state, lineStep.step.encounterId!);
		}
		return;
	}

	if (!step && practiceLinesFor(state.quest, getVillager(villagerId))) {
		beginEncounter(state, 'practice_spar', openPracticeGrades(state.firstWinsClaimed));
	}
}

function beginEncounter(
	state: GameState,
	encounterId: EncounterId,
	grade: PracticeGradeId = 1
): void {
	if (ENCOUNTERS[encounterId].deploy) {
		// Deployable encounters open on the roster screen; no engine state exists until Begin.
		state.mode = { kind: 'battle', session: createDeploymentSession(encounterId, grade) };
		state.interactTarget = null;
		return;
	}
	startCombat(state, encounterId, {}, grade);
}

/** Creates the one authoritative battle from reducer-committed placements. */
function startCombat(
	state: GameState,
	encounterId: EncounterId,
	placements: EncounterPlacements,
	grade: PracticeGradeId
): void {
	const creation = createBattle(
		createEncounterSetup(
			encounterId,
			placements,
			state.roster,
			state.items,
			state.artMastery,
			grade
		)
	);
	state.mode = {
		kind: 'battle',
		session: createBattleSession(creation.state, encounterId, grade)
	};
	state.interactTarget = null;
}

function finalizeBattleIfNeeded(state: GameState): void {
	if (state.mode.kind !== 'battle') {
		return;
	}
	const session = state.mode.session;
	if (session.phase !== 'combat' || !session.result || session.finalized) {
		return;
	}
	session.finalized = true;
	if (session.result.outcome !== 'victory') {
		return;
	}

	// Every victory returns spent pills to the village bag; the quest payout applies only to a
	// rewarding encounter that matches the active step, and first-win rewards are independent.
	reconcileBattlePills(state.items, session.battle.squadBag);
	const encounter = ENCOUNTERS[session.encounterId];
	const step = activeQuestStep(state.quest);
	if (
		encounter.outcomePolicy.grantsQuestReward &&
		step?.kind === 'battle' &&
		step.encounterId === session.encounterId
	) {
		const reward = grantVictoryReward(state.items);
		session.result.rewards.push({ ...reward });
		session.result.questAdvanced = true;
		state.quest = advanceQuest(state.quest, {
			type: 'battleWon',
			encounterId: session.encounterId
		});
		state.roster = joinDisciple(state.roster, 'lu');
		setItemFeedback(state, msg('Won: {reward}', { reward: formatReward(reward)! }));
	}

	// Errand victories join their disciple; a join records the name on the result instead of a
	// toast, which would sit hidden behind the result scroll until its timer expires.
	const { advanced, joinedName } = advanceOpenLines(state, {
		type: 'battleWon',
		encounterId: session.encounterId
	});
	if (advanced) {
		session.result.questAdvanced = true;
		if (joinedName) {
			session.result.joinedName = joinedName;
		}
	}

	const winId = firstWinId(session.encounterId, session.grade);
	const isFirstWin = !state.firstWinsClaimed.includes(winId);
	const { firstWin, repeatWin } = battleCultivation(session.encounterId, session.grade);
	session.result.cultivation = isFirstWin ? firstWin : repeatWin;
	state.cultivation += session.result.cultivation;
	if (!isFirstWin) {
		return;
	}
	state.firstWinsClaimed.push(winId);
	// The authored items belong to the encounter itself; a higher practice grade pays cultivation.
	if (winId !== session.encounterId) {
		return;
	}
	for (const reward of encounter.outcomePolicy.firstWinRewards ?? []) {
		grantItem(state.items, reward.itemId, reward.count);
		session.result.rewards.push({ ...reward });
	}
}

/** Shared pause action for the Escape fallback and the deployment cancel-or-pause rule. */
function pauseBattle(state: GameState): void {
	state.paused = true;
	updatePrompt(state);
}

function setItemFeedback(state: GameState, feedback: Message | null, isRejection = false): void {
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

export const OVERLAY_TEXT: Record<
	GameOverlay,
	{ name: string; prompt: string; opened: string; closed: string }
> = {
	bag: { name: 'bag', prompt: 'Bag open', opened: 'Bag opened', closed: 'Bag closed' },
	arts: {
		name: 'arts scroll',
		prompt: 'Arts scroll open',
		opened: 'Arts scroll opened',
		closed: 'Arts scroll closed'
	}
};

/** One command switch for every command; only battleIntent and togglePause keep other owners. */
function processInventoryCommands(state: GameState, commands: GameCommand[]): boolean {
	let overlayChanged = false;
	for (const command of commands) {
		switch (command.type) {
			case 'battleIntent':
			case 'togglePause':
				// Battle edges and pause edges run through stepGame's own pipelines above.
				break;
			case 'toggleInventory':
				overlayChanged = toggleOverlay(state, 'bag') || overlayChanged;
				break;
			case 'closeInventory':
				overlayChanged = closeOverlay(state, 'bag') || overlayChanged;
				break;
			case 'toggleArts':
				overlayChanged = toggleOverlay(state, 'arts') || overlayChanged;
				break;
			case 'closeArts':
				overlayChanged = closeOverlay(state, 'arts') || overlayChanged;
				break;
			case 'equipItem':
				if (mutationBlocked(state, 'Cannot equip items right now')) {
					break;
				}
				setItemFeedback(state, equipItem(state.items, command.itemId));
				refreshPlayerStats(state);
				break;
			case 'assignQuickSlot':
				if (mutationBlocked(state, 'Cannot assign quick slots right now')) {
					break;
				}
				setItemFeedback(state, assignQuickSlot(state.items, command.slot, command.itemId));
				if (command.itemId !== null && state.items.quickSlots[command.slot] === command.itemId) {
					state.quest = advanceQuest(state.quest, {
						type: 'quickSlotAssigned',
						itemId: command.itemId
					});
				}
				break;
			case 'readManual':
				if (mutationBlocked(state, 'Cannot read manuals right now')) {
					break;
				}
				applyResult(state, readManual(state, command.itemId));
				break;
			case 'equipArt':
				if (mutationBlocked(state, 'Cannot equip arts right now')) {
					break;
				}
				applyResult(state, equipArt(state, command.discipleId, command.artId));
				break;
			case 'inspectArt':
				if (mutationBlocked(state, 'Cannot inspect arts right now')) {
					break;
				}
				applyResult(state, inspectArt(state, command.artId));
				break;
			case 'openPoint':
				if (mutationBlocked(state, 'Cannot open points right now')) {
					break;
				}
				applyPointsResult(
					state,
					command.discipleId,
					openPoint(state, command.discipleId, command.meridianId, command.point)
				);
				break;
			case 'resetPoints':
				if (mutationBlocked(state, 'Cannot reset points right now')) {
					break;
				}
				applyPointsResult(state, command.discipleId, resetPoints(state, command.discipleId));
				break;
			case 'raiseArt':
				if (mutationBlocked(state, 'Cannot raise arts right now')) {
					break;
				}
				applyResult(state, raiseArt(state, command.artId, command.level));
				break;
			default:
				assertNever(command);
		}
	}
	return overlayChanged;
}

/** Keyboard and HUD toggles share this rule; returns true when the overlay actually changed. */
function toggleOverlay(state: GameState, overlay: GameOverlay): boolean {
	const text = OVERLAY_TEXT[overlay];
	if (state.overlay === overlay) {
		state.overlay = null;
		setItemFeedback(state, text.closed);
		return true;
	}
	if (state.overlay !== null) {
		setItemFeedback(
			state,
			msg('Cannot open the {name} while the {other} is open', {
				name: text.name,
				other: OVERLAY_TEXT[state.overlay].name
			}),
			true
		);
		return false;
	}
	if (state.paused || state.mode.kind !== 'explore') {
		setItemFeedback(state, msg('Cannot open the {name} right now', { name: text.name }), true);
		return false;
	}
	state.overlay = overlay;
	setItemFeedback(state, text.opened);
	return true;
}

/** A close command only closes its own overlay; closing anything else is a no-op. */
function closeOverlay(state: GameState, overlay: GameOverlay): boolean {
	if (state.overlay !== overlay) {
		return false;
	}
	state.overlay = null;
	setItemFeedback(state, OVERLAY_TEXT[overlay].closed);
	return true;
}

/** Mutations run only during unpaused explore, overlays included; each command names its refusal. */
function mutationBlocked(state: GameState, message: string): boolean {
	if (state.paused) {
		setItemFeedback(state, message, true);
		return true;
	}
	if (state.mode.kind !== 'explore') {
		setItemFeedback(state, message, true);
		return true;
	}
	return false;
}

function applyResult(state: GameState, result: CommandResult): void {
	// A silent accepted result (repeat inspection) leaves the current feedback untouched.
	if (result.message) {
		setItemFeedback(state, result.message, !result.accepted);
	}
}

/** Only the hero's own points change the village bars, and refreshing them refills them. */
function applyPointsResult(state: GameState, discipleId: DiscipleId, result: CommandResult): void {
	applyResult(state, result);
	if (result.accepted && discipleId === 'hero') {
		refreshPlayerStats(state);
	}
}

function assertNever(command: never): never {
	throw new Error(`Unhandled game command: ${JSON.stringify(command)}`);
}

function processOverlayInput(state: GameState, input: InputSnapshot): boolean {
	let overlayChanged = false;
	if (input.toggleInventory) {
		overlayChanged = toggleOverlay(state, 'bag');
	}
	if (input.toggleArts) {
		overlayChanged = toggleOverlay(state, 'arts') || overlayChanged;
	}
	return overlayChanged;
}

/** The hero's bars in the village: base, equipment and open points. */
function villageStats(
	items: ItemProgress,
	roster: readonly RosterEntry[]
): { maxHealth: number; maxQi: number } {
	const equipment = derivePlayerItemStats(items);
	const points = meridianStats(roster.find((entry) => entry.discipleId === 'hero')?.openPoints);
	return {
		maxHealth: PLAYER_BASE_HEALTH + equipment.maxHealthBonus + points.maxHealth,
		maxQi: PLAYER_BASE_QI + equipment.maxQiBonus + points.maxQi
	};
}

function refreshPlayerStats(state: GameState): void {
	const { maxHealth, maxQi } = villageStats(state.items, state.roster);
	state.player.maxHealth = maxHealth;
	state.player.maxQi = maxQi;
	state.player.health = state.player.maxHealth;
	state.player.qi = state.player.maxQi;
}

function updatePrompt(state: GameState): void {
	state.markerProgress = markerProgress(state.quest);
	if (state.mode.kind !== 'explore' || state.paused || state.overlay !== null) {
		state.interactTarget = null;
	}

	if (state.overlay !== null) {
		state.prompt = OVERLAY_TEXT[state.overlay].prompt;
		return;
	}

	if (state.paused) {
		state.prompt = 'Paused';
		return;
	}

	if (state.mode.kind === 'dialogue') {
		const dialogue = activeDialogueLine(state);
		state.prompt = dialogue
			? msg('{speaker}: {line} (E)', { speaker: dialogue.speaker, line: dialogue.line })
			: null;
		return;
	}

	if (state.mode.kind === 'battle') {
		state.prompt =
			state.mode.session.phase === 'deployment' ? deploymentPrompt(state.mode.session) : null;
		return;
	}

	const step = activeQuestStep(state.quest);
	const target = state.interactTarget;
	if (target) {
		state.prompt =
			target.id === SHRINE_BELL.id
				? 'Press E to ring the shrine bell'
				: target.id === PRACTICE_DART.id
					? 'Press E to pick up the practice dart'
					: msg('Press E to speak with {name}', { name: getVillager(target.id).name });
		return;
	}

	if (step) {
		state.prompt = step.instruction;
		return;
	}

	// After the first day the prompt falls back to the tracked errand's instruction.
	const tracked = trackedQuest(state);
	if (tracked) {
		state.prompt = tracked.step.instruction;
		return;
	}

	const reward = formatReward(state.items.lastReward);
	state.prompt = reward
		? msg('Victory. Won: {reward}', { reward })
		: 'The village is yours to explore.';
}

function addEffect(state: GameState, position: Vec2): void {
	state.effects.push({
		id: state.nextEffectId,
		position: { ...position },
		age: 0
	});
	state.nextEffectId += 1;
}
