import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	cloneRoster
} from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import type {
	BattleModeSession,
	BattlePresentationNotice,
	BattleSession,
	GameState,
	HudSnapshot,
	InputSnapshot
} from '$lib/game/simulation/types';
import type { GameProgress } from '$lib/game/simulation/types';
import { DEFAULT_AUDIO_SETTINGS } from './save';

const audioMocks = vi.hoisted(() => {
	// One unified trace across all controller methods so tests can assert exact call order.
	const trace: string[] = [];
	const controller = {
		setTrack: vi.fn((track: string | null) => {
			trace.push(`setTrack:${String(track)}`);
		}),
		play: vi.fn((sound: string) => {
			trace.push(`play:${sound}`);
		}),
		stopEffects: vi.fn(() => {
			trace.push('stopEffects');
		}),
		setAudioSettings: vi.fn(),
		dispose: vi.fn()
	};
	return { controller, createBattleAudio: vi.fn(() => controller), trace };
});

const runtimeMocks = vi.hoisted(() => ({
	stepGame: vi.fn(),
	toHudSnapshot: vi.fn(() => ({}) as HudSnapshot),
	getSnapshot: vi.fn(),
	clear: vi.fn(),
	disposeInput: vi.fn(),
	render: vi.fn<() => WuxiaProjectionFrame | null>(() => null),
	disposeScene: vi.fn(),
	saveGameProgress: vi.fn(),
	loadGameProgress: vi.fn(),
	raf: null as FrameRequestCallback | null
}));

vi.mock('$lib/game/audio/createBattleAudio', () => audioMocks);

vi.mock('$lib/game/runtime/save', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/runtime/save')>();
	return {
		...actual,
		loadGameProgress: runtimeMocks.loadGameProgress,
		saveGameProgress: runtimeMocks.saveGameProgress
	};
});

vi.mock('$lib/game/simulation/state', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/simulation/state')>();
	return {
		...actual,
		stepGame: runtimeMocks.stepGame,
		toHudSnapshot: runtimeMocks.toHudSnapshot
	};
});

vi.mock('$lib/game/input/createInputController', () => ({
	createInputController: () => ({
		getSnapshot: runtimeMocks.getSnapshot,
		setBattleActive: vi.fn(),
		clear: runtimeMocks.clear,
		dispose: runtimeMocks.disposeInput
	})
}));

const sceneMocks = vi.hoisted(() => ({
	factory: vi.fn(() => ({
		render: runtimeMocks.render,
		dispose: runtimeMocks.disposeScene
	}))
}));

vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: sceneMocks.factory
}));

import { createGameRuntime } from './createGameRuntime';

const idleInput = {
	moveX: 0,
	moveZ: 0,
	dash: false,
	interact: false,
	pause: false,
	toggleInventory: false,
	toggleArts: false,
	battleIntents: [],
	reducedMotion: true
};

function freshProgress(): GameProgress {
	return {
		items: createStarterItemProgress(),
		quest: { stepIndex: 0, stepProgress: 0 },
		questLines: createInitialQuestLines(),
		roster: cloneRoster(DEFAULT_HERO_ROSTER),
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
	};
}

function sparSession(): BattleSession {
	return createBattleSession(
		createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, freshProgress().items)
		).state,
		'first_day_spar'
	);
}

function deploymentSession(): BattleModeSession {
	return {
		phase: 'deployment',
		encounterId: 'practice_spar',
		grade: 1,
		placements: {},
		selectedDiscipleId: null,
		cursor: { x: 1, z: 3 },
		queuedIntents: []
	};
}

function audioCalls(): { track: unknown[]; play: unknown[]; stopEffects: number } {
	return {
		track: audioMocks.controller.setTrack.mock.calls.map((call) => call[0]),
		play: audioMocks.controller.play.mock.calls.map((call) => call[0]),
		stopEffects: audioMocks.controller.stopEffects.mock.calls.length
	};
}

function audioTrace(): string[] {
	return [...audioMocks.trace];
}

function frame(now = 1000): void {
	const callback = runtimeMocks.raf;
	if (!callback) throw new Error('runtime did not request an animation frame');
	runtimeMocks.raf = null;
	callback(now);
}

describe('game runtime audio', () => {
	let script: ((state: GameState, notices: BattlePresentationNotice[]) => void) | null;

	beforeEach(() => {
		vi.stubGlobal('window', {
			requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
				runtimeMocks.raf = callback;
				return 1;
			}),
			cancelAnimationFrame: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		});
		runtimeMocks.stepGame.mockReset();
		runtimeMocks.stepGame.mockImplementation(
			(state: GameState, _input, _dt, _commands, notices: BattlePresentationNotice[]) => {
				script?.(state, notices);
				return false;
			}
		);
		runtimeMocks.getSnapshot.mockReset();
		runtimeMocks.getSnapshot.mockReturnValue(idleInput);
		runtimeMocks.render.mockReset();
		runtimeMocks.render.mockReturnValue(null);
		runtimeMocks.loadGameProgress.mockReset();
		runtimeMocks.loadGameProgress.mockReturnValue(freshProgress());
		runtimeMocks.raf = null;
		audioMocks.createBattleAudio.mockClear();
		for (const mock of Object.values(audioMocks.controller)) {
			mock.mockReset();
		}
		audioMocks.trace.length = 0;
		script = null;
	});

	function startRuntime(): ReturnType<typeof createGameRuntime> {
		const runtime = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError: vi.fn()
		});
		runtime.start();
		return runtime;
	}

	it('chimes the first squad turn once and stays silent on idle frames', () => {
		let entered = false;
		script = (state) => {
			if (!entered) {
				entered = true;
				state.mode = { kind: 'battle', session: sparSession() };
			}
		};
		const runtime = startRuntime();

		expect(audioMocks.createBattleAudio).toHaveBeenCalledTimes(1);
		frame(1000);
		let calls = audioCalls();
		expect(calls.stopEffects).toBe(1);
		expect(calls.track).toEqual(['music-battle-loop']);
		expect(calls.play).toEqual(['turn-chime']);

		frame(1100);
		frame(1200);
		calls = audioCalls();
		expect(calls.play).toEqual(['turn-chime']);
		runtime.dispose();
		expect(audioMocks.controller.dispose).toHaveBeenCalledTimes(1);
	});

	it('stays silent when the first shown turn belongs to an enemy', () => {
		let entered = false;
		script = (state) => {
			if (!entered) {
				entered = true;
				const session = sparSession();
				session.shown.activeId = 'lu';
				state.mode = { kind: 'battle', session };
			}
		};
		const runtime = startRuntime();
		frame(1000);

		expect(audioCalls().play).toEqual([]);
		runtime.dispose();
	});

	it('preserves battle music across the deployment-to-combat session change', () => {
		let deploymentPhase = true;
		script = (state) => {
			if (deploymentPhase) {
				deploymentPhase = false;
				state.mode = { kind: 'battle', session: deploymentSession() };
				return;
			}
			if (state.mode.kind === 'battle' && state.mode.session.phase === 'deployment') {
				state.mode = { kind: 'battle', session: sparSession() };
			}
		};
		const runtime = startRuntime();
		frame(1000);
		frame(1100);

		const calls = audioCalls();
		// Entering deployment, then replacing the deployment session with combat both stop old
		// effects; the identical track keeps the same music source in real audio.
		expect(calls.track).toEqual(['music-battle-loop', 'music-battle-loop']);
		expect(calls.stopEffects).toBe(2);
		expect(calls.play).toEqual(['turn-chime']);
		runtime.dispose();
	});

	it('plays result stings and switches to result music, then resets on retry', () => {
		let phase = 'combat' as 'combat' | 'result' | 'retry';
		script = (state, notices) => {
			if (phase === 'combat') {
				phase = 'result';
				const session = sparSession();
				state.mode = { kind: 'battle', session };
				return;
			}
			if (phase === 'result') {
				phase = 'retry';
				const session = state.mode.kind === 'battle' ? state.mode.session : null;
				if (session && session.phase === 'combat') {
					session.result = { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 3 };
					session.shown.outcome = 'victory';
					notices.push({ type: 'battleEnded', outcome: 'victory' });
				}
				return;
			}
			// Retry: a fresh session identity replaces the finished one.
			phase = 'combat';
			state.mode = { kind: 'battle', session: sparSession() };
		};
		const runtime = startRuntime();
		frame(1000); // combat enters
		frame(1100); // result announced: sting + result music
		frame(1200); // retry replaces the session

		let calls = audioCalls();
		expect(calls.play).toContain('victory-sting');
		expect(calls.track).toEqual(['music-battle-loop', 'music-result-loop', 'music-battle-loop']);
		// Combat entry and retry both count as new sessions.
		expect(calls.stopEffects).toBe(2);

		// Return to exploration stops effects and clears the track.
		script = (state) => {
			state.mode = { kind: 'explore' };
		};
		frame(1300);
		calls = audioCalls();
		expect(calls.track.at(-1)).toBeNull();
		expect(calls.stopEffects).toBe(3);
		runtime.dispose();
	});

	it('does not duplicate audio on repeated frames with an unchanged session', () => {
		let entered = false;
		const session = sparSession();
		script = (state) => {
			if (!entered) {
				entered = true;
				state.mode = { kind: 'battle', session };
			}
		};
		const runtime = startRuntime();
		frame(1000);
		const after = audioCalls();
		frame(1100);
		frame(1200);
		const final = audioCalls();
		expect(final.play).toEqual(after.play);
		expect(final.stopEffects).toBe(after.stopEffects);
		// Identical tracks repeat as setTrack calls but never restart the real source.
		expect(new Set(final.track)).toEqual(new Set(['music-battle-loop']));
		runtime.dispose();
	});

	it('keeps effects playing across an exploration-to-dialogue mode change', () => {
		script = (state) => {
			state.mode = { kind: 'dialogue', villagerId: 'elder_shen', lineIndex: 0 };
		};
		const runtime = startRuntime();
		frame(1000);

		const calls = audioCalls();
		// Both session identities are null, so audio sees no session change.
		expect(calls.stopEffects).toBe(0);
		expect(calls.play).toEqual([]);
		// The mode change still clears held input.
		expect(runtimeMocks.clear).toHaveBeenCalled();
		runtime.dispose();
	});

	it('never constructs audio or plays when the scene initialization fails', () => {
		sceneMocks.factory.mockImplementationOnce(() => {
			throw new Error('webgl unavailable');
		});
		const onError = vi.fn();
		const runtime = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError
		});
		runtime.start();

		expect(onError).toHaveBeenCalled();
		expect(runtimeMocks.raf).toBeNull();
		expect(audioMocks.createBattleAudio).not.toHaveBeenCalled();
		expect(audioMocks.controller.setTrack).not.toHaveBeenCalled();
		expect(audioMocks.controller.play).not.toHaveBeenCalled();
		runtime.dispose();
	});

	it('plays the Begin ui tick after the session change and before the initial chime', () => {
		let deploymentPhase = true;
		script = (state, notices) => {
			if (deploymentPhase) {
				deploymentPhase = false;
				state.mode = { kind: 'battle', session: deploymentSession() };
				return;
			}
			if (state.mode.kind === 'battle' && state.mode.session.phase === 'deployment') {
				state.mode = { kind: 'battle', session: sparSession() };
				notices.push({ type: 'uiConfirm' });
			}
		};
		const runtime = startRuntime();
		frame(1000); // deployment enters
		frame(1100); // Begin replaces the deployment session

		const calls = audioCalls();
		expect(calls.stopEffects).toBe(2);
		expect(calls.track).toEqual(['music-battle-loop', 'music-battle-loop']);
		expect(calls.play).toEqual(['ui-confirm', 'turn-chime']);
		// Each session change stops old voices and sets the track before any play; the Begin
		// tick precedes the initial chime.
		expect(audioTrace()).toEqual([
			'stopEffects',
			'setTrack:music-battle-loop',
			'stopEffects',
			'setTrack:music-battle-loop',
			'play:ui-confirm',
			'play:turn-chime'
		]);
		runtime.dispose();
	});

	it('plays the retry ui tick after stopping the finished session and before the chime', () => {
		let phase = 'combat' as 'combat' | 'result' | 'retry';
		script = (state, notices) => {
			if (phase === 'combat') {
				phase = 'result';
				state.mode = { kind: 'battle', session: sparSession() };
				return;
			}
			if (phase === 'result') {
				phase = 'retry';
				const session = state.mode.kind === 'battle' ? state.mode.session : null;
				if (session && session.phase === 'combat') {
					session.result = { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 3 };
					session.shown.outcome = 'victory';
					notices.push({ type: 'battleEnded', outcome: 'victory' });
				}
				return;
			}
			// Retry: a fresh session identity replaces the finished one and confirms the press.
			phase = 'combat';
			state.mode = { kind: 'battle', session: sparSession() };
			notices.push({ type: 'uiConfirm' });
		};
		const runtime = startRuntime();
		frame(1000); // combat enters
		frame(1100); // result announced
		frame(1200); // retry replaces the session

		const calls = audioCalls();
		expect(calls.stopEffects).toBe(2);
		expect(calls.play.slice(-2)).toEqual(['ui-confirm', 'turn-chime']);
		// The finished session's voices stop before the retry tick and the fresh session's chime.
		expect(audioTrace()).toEqual([
			'stopEffects',
			'setTrack:music-battle-loop',
			'play:turn-chime',
			'setTrack:music-result-loop',
			'play:victory-sting',
			'stopEffects',
			'setTrack:music-battle-loop',
			'play:ui-confirm',
			'play:turn-chime'
		]);
		runtime.dispose();
	});

	it('plays the return ui tick after stopping battle voices, with no chime outside combat', () => {
		let entered = false;
		script = (state, notices) => {
			if (!entered) {
				entered = true;
				state.mode = { kind: 'battle', session: sparSession() };
				return;
			}
			state.mode = { kind: 'explore' };
			notices.push({ type: 'uiConfirm' });
		};
		const runtime = startRuntime();
		frame(1000);
		frame(1100); // return replaces the session with exploration

		const calls = audioCalls();
		expect(calls.stopEffects).toBe(2);
		expect(calls.track.at(-1)).toBeNull();
		expect(calls.play).toEqual(['turn-chime', 'ui-confirm']);
		// Battle voices stop and the track clears before the Return tick; no chime outside combat.
		expect(audioTrace()).toEqual([
			'stopEffects',
			'setTrack:music-battle-loop',
			'play:turn-chime',
			'stopEffects',
			'setTrack:null',
			'play:ui-confirm'
		]);
		runtime.dispose();
	});

	it('strips battle intents from viewport-blocked frames so no ui cue can start', () => {
		const seenInputs: InputSnapshot[] = [];
		runtimeMocks.stepGame.mockImplementation(
			(
				state: GameState,
				input: InputSnapshot,
				_dt,
				_commands,
				notices: BattlePresentationNotice[]
			) => {
				seenInputs.push(input);
				script?.(state, notices);
				return false;
			}
		);
		runtimeMocks.getSnapshot.mockReturnValue({
			...idleInput,
			battleIntents: [{ sequence: 1, intent: { type: 'moveMode' } }]
		});
		let entered = false;
		script = (state) => {
			if (!entered) {
				entered = true;
				state.mode = { kind: 'battle', session: sparSession() };
			}
		};
		const runtime = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			isBattleViewportSupported: () => false
		});
		runtime.start();
		frame(1000); // explore at frame start: intents pass through, then the script enters battle
		frame(1100); // combat at frame start: the battle intents must be stripped

		expect(seenInputs).toHaveLength(2);
		expect(seenInputs[1].battleIntents).toEqual([]);
		expect(seenInputs[1].pause).toBe(false);
		// Only the session-entry chime played; the stripped intent never ticked.
		expect(audioCalls().play).toEqual(['turn-chime']);
		runtime.dispose();
	});

	it('starts the audio controller on the route-loaded settings and defaults without them', () => {
		const loaded = { muted: true, volume: 0.25 };
		let runtime = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			audioSettings: loaded
		});
		runtime.start();
		expect(audioMocks.createBattleAudio).toHaveBeenCalledWith(loaded);
		runtime.dispose();

		audioMocks.createBattleAudio.mockClear();
		runtime = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError: vi.fn()
		});
		runtime.start();
		expect(audioMocks.createBattleAudio).toHaveBeenCalledWith(DEFAULT_AUDIO_SETTINGS);
		runtime.dispose();
	});

	it('forwards setAudioSettings to the controller and persists nothing itself', () => {
		const runtime = startRuntime();

		runtime.setAudioSettings({ muted: true, volume: 0 });
		expect(audioMocks.controller.setAudioSettings).toHaveBeenCalledWith({ muted: true, volume: 0 });

		// Settings applied before start win over the initial option once the scene is up.
		const pending = createGameRuntime({
			host: {} as HTMLElement,
			onHudUpdate: vi.fn(),
			onError: vi.fn(),
			audioSettings: { muted: false, volume: 0.9 }
		});
		pending.setAudioSettings({ muted: true, volume: 0.1 });
		pending.start();
		expect(audioMocks.createBattleAudio).toHaveBeenLastCalledWith({ muted: true, volume: 0.1 });
		pending.dispose();

		// The runtime neither loads nor saves preferences; the route owns that.
		expect(runtimeMocks.saveGameProgress).not.toHaveBeenCalled();
		runtime.dispose();
	});
});
