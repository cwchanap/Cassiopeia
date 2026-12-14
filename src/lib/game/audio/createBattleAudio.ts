import { base } from '$app/paths';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '$lib/game/runtime/save';
import { SOUND_IDS, type SoundId } from './battleAudioCues';

// save.ts is the canonical home; re-exported for callers that treat them as audio-owned.
export { DEFAULT_AUDIO_SETTINGS };
export type { AudioSettings };

/** Fixed per-channel gains beneath the settings-driven master gain. */
const MUSIC_GAIN = 0.5;
const EFFECT_GAIN = 0.8;

export type BattleAudio = {
	setTrack(track: SoundId | null): void;
	play(id: SoundId): void;
	stopEffects(): void;
	setAudioSettings(settings: AudioSettings): void;
	dispose(): void;
};

/**
 * Browser audio for battle presentation. One lazily created native AudioContext, unlocked inside
 * a trusted gesture (capture pointerdown/pointerup/keydown on window); a failed resume keeps the
 * listeners for a later gesture, and a context returning from an interruption reconciles music
 * through its statechange event. Every public operation and async completion fails soft and
 * rechecks disposal after each await, so no error can reach RAF or become an unhandled rejection.
 */
export function createBattleAudio(settings: AudioSettings = DEFAULT_AUDIO_SETTINGS): BattleAudio {
	let current: AudioSettings = { ...settings };
	let disposed = false;
	let activated = false;
	let context: AudioContext | null = null;
	let master: GainNode | null = null;
	let musicGain: GainNode | null = null;
	let effectGain: GainNode | null = null;
	const buffers = new Map<SoundId, AudioBuffer>();
	const failed = new Set<SoundId>();
	const liveEffects = new Set<AudioBufferSourceNode>();
	let musicSource: AudioBufferSourceNode | null = null;
	let musicTrack: SoundId | null = null;
	let desiredTrack: SoundId | null = null;

	const removeUnlockListeners = (): void => {
		const win = globalThis.window;
		if (!win) return;
		win.removeEventListener('pointerdown', unlock, true);
		win.removeEventListener('pointerup', unlock, true);
		win.removeEventListener('keydown', unlock, true);
	};

	const tryStartMusic = (): void => {
		if (disposed || !context || !master || !musicGain) return;
		if (musicSource && musicTrack === desiredTrack) return;
		stopMusic();
		if (!desiredTrack || context.state !== 'running') return;
		const buffer = buffers.get(desiredTrack);
		if (!buffer) return;
		let failedSource: AudioBufferSourceNode | null = null;
		try {
			const source = context.createBufferSource();
			failedSource = source;
			source.buffer = buffer;
			source.loop = true;
			source.connect(musicGain);
			source.onended = () => {
				if (musicSource === source) {
					musicSource = null;
					musicTrack = null;
				}
				try {
					source.disconnect();
				} catch {
					// Teardown races are harmless.
				}
			};
			source.start();
			musicSource = source;
			musicTrack = desiredTrack;
		} catch {
			try {
				failedSource?.disconnect();
			} catch {
				// Teardown races are harmless.
			}
			// A failed start leaves silence; the track may retry on the next change or unlock.
		}
	};

	// An interrupted context (phone call, OS audio route change) returning to running must
	// reconcile playback: a setTrack during the gap stopped the old track and could not start
	// the new one, so nothing else would retry it. tryStartMusic is already a no-op when the
	// desired track is sounding, and this also completes an activation whose resume settled
	// into a still-suspended context.
	const onStateChange = (): void => {
		if (disposed || context?.state !== 'running') return;
		if (!activated) {
			activate();
			return;
		}
		tryStartMusic();
	};

	const unlock = (event: Event): void => {
		// Autoplay policy: only a real user gesture may create or resume the context.
		if (disposed || activated || !event.isTrusted) return;
		try {
			if (!context) {
				const Ctor = globalThis.AudioContext;
				if (!Ctor) return;
				// Build into locals and publish only once complete: a half-built context
				// assigned early would block every later retry behind the !context check.
				const nextContext = new Ctor();
				try {
					const nextMaster = nextContext.createGain();
					const nextMusicGain = nextContext.createGain();
					const nextEffectGain = nextContext.createGain();
					nextMusicGain.gain.value = MUSIC_GAIN;
					nextEffectGain.gain.value = EFFECT_GAIN;
					nextMusicGain.connect(nextMaster);
					nextEffectGain.connect(nextMaster);
					nextMaster.connect(nextContext.destination);
					nextContext.addEventListener?.('statechange', onStateChange);
					context = nextContext;
					master = nextMaster;
					musicGain = nextMusicGain;
					effectGain = nextEffectGain;
				} catch (error) {
					try {
						nextContext.removeEventListener?.('statechange', onStateChange);
					} catch {
						// Teardown races are harmless.
					}
					try {
						void nextContext.close().catch(() => {
							// Late close failures are harmless.
						});
					} catch {
						// Already closed.
					}
					throw error;
				}
				applySettings();
			}
			if (context.state === 'running') {
				activate();
				return;
			}
			context.resume().then(
				() => {
					// resume() may settle into an already re-interrupted context; the statechange
					// handler then completes activation on the next running transition.
					if (disposed || context?.state !== 'running') return;
					activate();
				},
				() => {
					// Blocked resume keeps the listeners for a later gesture.
				}
			);
		} catch {
			// Keep the listeners for a later gesture.
		}
	};

	const activate = (): void => {
		// Overlapping pending resumes settle together; only the first may activate and load.
		if (activated) return;
		activated = true;
		removeUnlockListeners();
		loadAll();
		tryStartMusic();
	};

	const loadAll = (): void => {
		for (const id of SOUND_IDS) {
			if (buffers.has(id) || failed.has(id)) continue;
			void load(id);
		}
	};

	const load = async (id: SoundId): Promise<void> => {
		try {
			const response = await fetch(`${base}/audio/battle/${id}.mp3`);
			if (disposed) return;
			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
			const data = await response.arrayBuffer();
			if (disposed || !context) return;
			const buffer = await context.decodeAudioData(data);
			if (disposed) return;
			buffers.set(id, buffer);
			tryStartMusic();
		} catch (error) {
			if (disposed || failed.has(id)) return;
			failed.add(id);
			console.warn(`battle audio ${id}.mp3 failed to load`, error);
		}
	};

	const win = globalThis.window;
	if (win) {
		win.addEventListener('pointerdown', unlock, true);
		win.addEventListener('pointerup', unlock, true);
		win.addEventListener('keydown', unlock, true);
	}

	function applySettings(): void {
		if (!master) return;
		try {
			// Callers are expected to clamp (save.ts, the pause panel), but a programmatic
			// caller must not push a non-finite or out-of-range gain onto the master node.
			const volume = Number.isFinite(current.volume)
				? Math.min(1, Math.max(0, current.volume))
				: DEFAULT_AUDIO_SETTINGS.volume;
			master.gain.value = current.muted ? 0 : volume;
		} catch {
			// Fail soft.
		}
	}

	function stopMusic(): void {
		const source = musicSource;
		musicSource = null;
		musicTrack = null;
		if (!source) return;
		try {
			source.onended = null;
			source.stop();
			source.disconnect();
		} catch {
			// Already stopped.
		}
	}

	// The runtime's session-change stop and dispose share one teardown; the disposed guard keeps
	// post-dispose calls inert while dispose calls it before setting the flag.
	function stopEffects(): void {
		if (disposed) return;
		for (const source of [...liveEffects]) {
			liveEffects.delete(source);
			try {
				source.onended = null;
				source.stop();
				source.disconnect();
			} catch {
				// Already stopped.
			}
		}
	}

	return {
		setTrack(track: SoundId | null): void {
			if (disposed || track === desiredTrack) return;
			desiredTrack = track;
			tryStartMusic();
		},

		play(id: SoundId): void {
			if (disposed || !context || !effectGain || context.state !== 'running') return;
			const buffer = buffers.get(id);
			// Drop unloaded or failed one-shots; they never replay late.
			if (!buffer) return;
			let failedSource: AudioBufferSourceNode | null = null;
			try {
				const source = context.createBufferSource();
				failedSource = source;
				source.buffer = buffer;
				source.connect(effectGain);
				source.onended = () => {
					liveEffects.delete(source);
					try {
						source.disconnect();
					} catch {
						// Teardown races are harmless.
					}
				};
				source.start();
				liveEffects.add(source);
			} catch {
				try {
					failedSource?.disconnect();
				} catch {
					// Teardown races are harmless.
				}
				// Fail soft.
			}
		},

		stopEffects,

		setAudioSettings(settings: AudioSettings): void {
			if (disposed) return;
			current = { ...settings };
			applySettings();
		},

		dispose(): void {
			if (disposed) return;
			// Synchronous and still pre-disposal, so the guard inside stopEffects passes.
			stopEffects();
			disposed = true;
			removeUnlockListeners();
			stopMusic();
			const closing = context;
			context = null;
			master = null;
			musicGain = null;
			effectGain = null;
			if (closing) {
				closing.removeEventListener?.('statechange', onStateChange);
				try {
					void closing.close().catch(() => {
						// Late close failures are harmless.
					});
				} catch {
					// Already closed.
				}
			}
		}
	};
}
