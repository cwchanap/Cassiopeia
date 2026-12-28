import { createInputController, type InputController } from '$lib/game/input/createInputController';
import { createBattleAudio, type BattleAudio } from '$lib/game/audio/createBattleAudio';
import { cueFor, desiredTrack } from '$lib/game/audio/battleAudioCues';
import {
	projectWorldToScreen,
	unprojectToGround,
	type BattleCameraInsets,
	type BattlePhase,
	type WuxiaViewport
} from '$lib/game/render/camera';
import {
	createWuxiaScene,
	type WuxiaProjectionFrame,
	type WuxiaScene
} from '$lib/game/render/createWuxiaScene';
import {
	DEFAULT_AUDIO_SETTINGS,
	loadGameProgress,
	progressOf,
	saveGameProgress,
	type AudioSettings
} from '$lib/game/runtime/save';
import { createInitialGameState, stepGame, toHudSnapshot } from '$lib/game/simulation/state';
import {
	ENCOUNTERS,
	getMoveTargets,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre,
	type DiscipleId,
	type MeridianId
} from '$lib/game/simulation/battle';
import type {
	ArtId,
	BattleIntent,
	BattlePresentationNotice,
	GameCommand,
	GameState,
	HudSnapshot,
	ItemId,
	QuickSlotNumber
} from '$lib/game/simulation/types';

export type GameRuntime = {
	start(): void;
	toggleInventory(): void;
	closeInventory(): void;
	toggleArts(): void;
	closeArts(): void;
	readManual(itemId: ItemId): void;
	equipArt(discipleId: DiscipleId, artId: ArtId): void;
	inspectArt(artId: ArtId): void;
	openPoint(discipleId: DiscipleId, meridianId: MeridianId, point: number): void;
	resetPoints(discipleId: DiscipleId): void;
	equipItem(itemId: ItemId): void;
	assignQuickSlot(slot: QuickSlotNumber, itemId: ItemId | null): void;
	battleIntent(intent: BattleIntent): void;
	togglePause(): void;
	setAudioSettings(settings: AudioSettings): void;
	dispose(): void;
};

export type RuntimeOptions = {
	host: HTMLElement;
	onHudUpdate: (snapshot: HudSnapshot, frame?: WuxiaProjectionFrame) => void;
	onError: (message: string) => void;
	/** HUD-owned battle clear-field insets, resolved against the renderer's viewport and phase. */
	getBattleInsets?: (viewport: WuxiaViewport, phase: BattlePhase) => BattleCameraInsets;
	/** False while the HUD replaces either phase's controls with its resize fallback. */
	isBattleViewportSupported?: (viewport: WuxiaViewport, phase: BattlePhase) => boolean;
	/** Initial audio preferences, loaded by the route; the runtime neither loads nor saves them. */
	audioSettings?: AudioSettings;
};

export function createGameRuntime(options: RuntimeOptions): GameRuntime {
	const savedProgress = loadGameProgress();
	let audioSettings: AudioSettings = options.audioSettings ?? DEFAULT_AUDIO_SETTINGS;
	const state: GameState = createInitialGameState(
		savedProgress.items,
		savedProgress.quest,
		savedProgress.roster,
		savedProgress.learnedArtIds,
		savedProgress.seenArtIds,
		savedProgress.firstWinsClaimed,
		savedProgress.questLines,
		savedProgress.cultivation
	);
	let lastSavedProgress = JSON.stringify(progressOf(state));
	let input: InputController | null = null;
	let scene: WuxiaScene | null = null;
	let audio: BattleAudio | null = null;
	let frameId: number | null = null;
	let previousTime = 0;
	let disposed = false;
	let started = false;
	let pendingCommands: GameCommand[] = [];
	let battleSequence = 0;
	let lastBattleFrame: {
		frame: WuxiaProjectionFrame;
		session: object;
		phase: BattlePhase;
	} | null = null;
	let pointerOnBoard = false;

	function nextBattleSequence(): number {
		battleSequence += 1;
		return battleSequence;
	}

	function publish(frame?: WuxiaProjectionFrame): void {
		if (frame) {
			options.onHudUpdate(toHudSnapshot(state), frame);
		} else {
			options.onHudUpdate(toHudSnapshot(state));
		}
	}

	function persistProgressIfChanged(): void {
		const progress = progressOf(state);
		const nextSavedProgress = JSON.stringify(progress);
		if (nextSavedProgress === lastSavedProgress) {
			return;
		}

		if (saveGameProgress(progress)) {
			lastSavedProgress = nextSavedProgress;
		}
	}

	function loop(now: number): void {
		if (disposed || !scene || !input) {
			return;
		}

		const deltaTime = previousTime === 0 ? 1 / 60 : Math.min((now - previousTime) / 1000, 0.05);
		previousTime = now;

		const previousMode = state.mode.kind;
		const previousSession = state.mode.kind === 'battle' ? state.mode.session : null;
		const queued = pendingCommands;
		pendingCommands = [];
		const snapshot = input.getSnapshot();
		// The HUD hides either phase's controls below the supported size, so neither keyboard nor
		// HUD gameplay intents may spend the hidden turn. Inventory commands stay available.
		const battlePhase = state.mode.kind === 'battle' ? state.mode.session.phase : null;
		const battleBlocked =
			battlePhase !== null &&
			options.isBattleViewportSupported?.(
				{
					width: Math.max(options.host.clientWidth || 0, 1),
					height: Math.max(options.host.clientHeight || 0, 1)
				},
				battlePhase
			) === false;
		const commands = battleBlocked
			? queued.filter((command) => command.type !== 'battleIntent')
			: queued;
		const inputSnapshot = battleBlocked
			? { ...snapshot, pause: false, battleIntents: [] }
			: snapshot;
		const notices: BattlePresentationNotice[] = [];
		const overlayChanged = stepGame(state, inputSnapshot, deltaTime, commands, notices);

		const session = state.mode.kind === 'battle' ? state.mode.session : null;
		// Audio follows session identity only: explore→dialogue keeps both identities null and
		// must not stop an exit cue that is still playing out.
		const audioSessionChanged = session !== previousSession;
		if (state.mode.kind !== previousMode || session !== previousSession || overlayChanged) {
			pointerOnBoard = false;
			// Enter, Retry, Return and overlay opens/closes discard held movement and edges;
			// otherwise a key held through the change would move the village on the next frame.
			input.clear();
			input.setBattleActive(state.mode.kind === 'battle');
		}

		if (audio) {
			// Session identity changes stop old effects (not music) and mark initial combat.
			if (audioSessionChanged) audio.stopEffects();
			audio.setTrack(desiredTrack(state));
			const combat =
				state.mode.kind === 'battle' && state.mode.session.phase === 'combat'
					? state.mode.session
					: null;
			for (const notice of notices) {
				const id = cueFor(notice, combat?.battle ?? null);
				if (id) audio.play(id);
			}
			// createBattleSession replays no startup events, so the first combat frame chimes once
			// when the shown active fighter is on the squad; enemy-first sessions stay silent.
			if (audioSessionChanged && combat) {
				const activeId = combat.shown?.activeId ?? null;
				const actor = activeId
					? combat.battle.fighters.find((fighter) => fighter.id === activeId)
					: undefined;
				if (actor?.side === 'squad') audio.play('turn-chime');
			}
		}

		const frame = scene.render(state, deltaTime);
		lastBattleFrame =
			frame && state.mode.kind === 'battle'
				? { frame, session: state.mode.session, phase: state.mode.session.phase }
				: null;
		publish(frame ?? undefined);
		persistProgressIfChanged();

		frameId = window.requestAnimationFrame(loop);
	}

	function start(): void {
		if (started || disposed) {
			return;
		}

		started = true;

		try {
			input = createInputController(options.host, nextBattleSequence, onPointer);
			scene = createWuxiaScene(options.host, { getBattleInsets: options.getBattleInsets });
			// Audio exists only after a successful scene init; a failed init installs no listeners.
			audio = createBattleAudio(audioSettings);
			publish();
			frameId = window.requestAnimationFrame(loop);
		} catch (error) {
			options.onError(
				error instanceof Error ? error.message : 'Unable to initialize the 3D scene.'
			);
		}
	}

	function onPointer(kind: 'hover' | 'click' | 'exit', x: number, y: number): void {
		if (disposed || state.mode.kind !== 'battle' || !lastBattleFrame) return;
		const { frame, phase } = lastBattleFrame;
		// A frame from the previous session, phase or viewport must never pick a cell.
		if (
			lastBattleFrame.session !== state.mode.session ||
			phase !== state.mode.session.phase ||
			options.isBattleViewportSupported?.(frame.viewport, state.mode.session.phase) === false
		) {
			pointerOnBoard = false;
			return;
		}
		if (kind === 'exit') {
			if (pointerOnBoard) battleIntent({ type: 'pointerExit' });
			pointerOnBoard = false;
			return;
		}
		const rect = options.host.getBoundingClientRect();
		if (
			options.host.clientWidth !== frame.viewport.width ||
			options.host.clientHeight !== frame.viewport.height ||
			rect.width <= 0 ||
			rect.height <= 0
		)
			return;
		const point = {
			x: ((x - rect.left) * frame.viewport.width) / rect.width,
			y: ((y - rect.top) * frame.viewport.height) / rect.height
		};
		const ground = unprojectToGround(point, frame.pose, frame.viewport);
		if (!ground) {
			if (pointerOnBoard) battleIntent({ type: 'pointerExit' });
			pointerOnBoard = false;
			return;
		}
		const session = state.mode.session;
		const board = ENCOUNTERS[session.encounterId].board;
		const groundCell = sectTrainingYardCellAt(ground, board);
		let cell = groundCell;
		if (session.phase === 'combat') {
			const selection = session.selection;
			if (selection.mode === 'aim' && selection.moveId) {
				const targets = getMoveTargets(session.battle, selection.moveId);
				const legalGroundAim =
					groundCell !== null &&
					targets.some((target) => target.aim.x === groundCell.x && target.aim.z === groundCell.z);
				if (!legalGroundAim) {
					let closest = (0.65 * frame.viewport.height) / frame.pose.viewHeight;
					for (const [fighterId, fighter] of Object.entries(session.shown.fighters)) {
						if (fighter.health <= 0) continue;
						// Resolve the fighter's legal aim first: allies and out-of-range enemies have no
						// entry, so they must not consume the closest-body budget.
						const aim = targets.find((target) => target.targetIds.includes(fighterId))?.aim;
						if (!aim) continue;
						const position = sectTrainingYardCellCentre(fighter.cell, board);
						const body = projectWorldToScreen({ ...position, y: 1.1 }, frame.pose, frame.viewport);
						const distance = Math.hypot(point.x - body.x, point.y - body.y);
						if (body.inView && distance < closest) {
							closest = distance;
							cell = aim;
						}
					}
				}
			}
		}
		if (!cell) {
			if (pointerOnBoard) battleIntent({ type: 'pointerExit' });
			pointerOnBoard = false;
			return;
		}
		pointerOnBoard = true;
		battleIntent({ type: kind === 'hover' ? 'hoverCell' : 'clickCell', cell });
	}

	function queueCommand(command: GameCommand): void {
		if (disposed) {
			return;
		}

		// HUD actions share the next RAF step with the keyboard snapshot, preserving frame order
		// and the live reduced-motion preference. The loop drains this queue.
		pendingCommands.push(command);
	}

	function toggleInventory(): void {
		queueCommand({ type: 'toggleInventory' });
	}

	function closeInventory(): void {
		queueCommand({ type: 'closeInventory' });
	}

	function toggleArts(): void {
		queueCommand({ type: 'toggleArts' });
	}

	function closeArts(): void {
		queueCommand({ type: 'closeArts' });
	}

	function readManual(itemId: ItemId): void {
		queueCommand({ type: 'readManual', itemId });
	}

	function equipArt(discipleId: DiscipleId, artId: ArtId): void {
		queueCommand({ type: 'equipArt', discipleId, artId });
	}

	function inspectArt(artId: ArtId): void {
		queueCommand({ type: 'inspectArt', artId });
	}

	function openPoint(discipleId: DiscipleId, meridianId: MeridianId, point: number): void {
		queueCommand({ type: 'openPoint', discipleId, meridianId, point });
	}

	function resetPoints(discipleId: DiscipleId): void {
		queueCommand({ type: 'resetPoints', discipleId });
	}

	function equipItem(itemId: ItemId): void {
		queueCommand({ type: 'equipItem', itemId });
	}

	function assignQuickSlot(slot: QuickSlotNumber, itemId: ItemId | null): void {
		queueCommand({ type: 'assignQuickSlot', slot, itemId });
	}

	function battleIntent(intent: BattleIntent): void {
		queueCommand({ type: 'battleIntent', intent, sequence: nextBattleSequence() });
	}

	function togglePause(): void {
		queueCommand({ type: 'togglePause' });
	}

	function setAudioSettings(settings: AudioSettings): void {
		audioSettings = { ...settings };
		audio?.setAudioSettings(audioSettings);
	}

	function dispose(): void {
		disposed = true;

		if (frameId !== null) {
			window.cancelAnimationFrame(frameId);
			frameId = null;
		}

		input?.dispose();
		scene?.dispose();
		audio?.dispose();
		pendingCommands = [];
		input = null;
		scene = null;
		audio = null;
	}

	return {
		start,
		toggleInventory,
		closeInventory,
		toggleArts,
		closeArts,
		readManual,
		equipArt,
		inspectArt,
		openPoint,
		resetPoints,
		equipItem,
		assignQuickSlot,
		battleIntent,
		togglePause,
		setAudioSettings,
		dispose
	};
}
