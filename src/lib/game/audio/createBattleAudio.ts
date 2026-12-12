import { base } from '$app/paths';
import { SOUND_IDS, type SoundId } from './battleAudioCues';

/** Player-controlled audio preferences; persistence is wired by the runtime route layer. */
export interface AudioSettings {
	muted: boolean;
	volume: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = { muted: false, volume: 0.7 };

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
 * listeners for a later gesture. Every public operation and async completion fails soft and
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
		try {
			const source = context.createBufferSource();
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
			// A failed start leaves silence; the track may retry on the next change or unlock.
		}
	};

	const unlock = (event: Event): void => {
		// Autoplay policy: only a real user gesture may create or resume the context.
		if (disposed || activated || !event.isTrusted) return;
		try {
			if (!context) {
				const Ctor = globalThis.AudioContext;
				if (!Ctor) return;
				context = new Ctor();
				master = context.createGain();
				musicGain = context.createGain();
				effectGain = context.createGain();
				musicGain.gain.value = MUSIC_GAIN;
				effectGain.gain.value = EFFECT_GAIN;
				musicGain.connect(master);
				effectGain.connect(master);
				master.connect(context.destination);
				applySettings();
			}
			if (context.state === 'running') {
				activate();
				return;
			}
			context.resume().then(
				() => {
					if (disposed) return;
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
			master.gain.value = current.muted ? 0 : current.volume;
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
			try {
				const source = context.createBufferSource();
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
				// Fail soft.
			}
		},

		stopEffects(): void {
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
		},

		setAudioSettings(settings: AudioSettings): void {
			if (disposed) return;
			current = { ...settings };
			applySettings();
		},

		dispose(): void {
			if (disposed) return;
			disposed = true;
			removeUnlockListeners();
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
			stopMusic();
			const closing = context;
			context = null;
			master = null;
			musicGain = null;
			effectGain = null;
			if (closing) {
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
