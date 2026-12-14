import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS, createBattleAudio } from './createBattleAudio';

type FakeSource = {
	buffer: unknown;
	loop: boolean;
	started: boolean;
	stopped: boolean;
	disconnected: boolean;
	onended: (() => void) | null;
	connect(node: unknown): void;
	start(): void;
	stop(): void;
	disconnect(): void;
};

type FakeGain = { gain: { value: number }; connect(node: unknown): void };

type FakeContext = {
	state: 'suspended' | 'running' | 'interrupted' | 'closed';
	destination: object;
	resumeCalls: number;
	closeCalls: number;
	statechangeListeners: ((event?: unknown) => void)[];
	addEventListener(type: string, listener: (event?: unknown) => void): void;
	removeEventListener(type: string, listener: (event?: unknown) => void): void;
	emitStateChange(): void;
	resume(): Promise<void>;
	close(): Promise<void>;
	createGain(): FakeGain;
	createBufferSource(): FakeSource;
	decodeAudioData(data: { id: string }): Promise<AudioBuffer>;
};

type Harness = {
	listeners: Map<string, ((event?: unknown) => void)[]>;
	contexts: FakeContext[];
	sources: FakeSource[];
	gains: FakeGain[];
	fetchUrls: string[];
	pendingDecodes: Map<string, Promise<AudioBuffer>>;
	resolveDecodes: Map<string, (buffer: AudioBuffer) => void>;
	rejectDecodes: Map<string, (error: unknown) => void>;
	blocked: boolean;
	failNextGain: boolean;
	failNextSourceStart: boolean;
	holdResume: boolean;
	resumeResolvers: (() => void)[];
	failFetch: Set<string>;
	failDecode: Set<string>;
	win: {
		addEventListener(type: string, listener: (event?: unknown) => void): void;
		removeEventListener(type: string, listener: (event?: unknown) => void): void;
	};
};

const ALL_IDS = [
	'footstep-stone',
	'sword-cut',
	'sword-thrust',
	'palm-strike',
	'staff-sweep',
	'dart-throw',
	'dart-hit',
	'guard-block',
	'guard-up',
	'gather-qi',
	'fighter-falls',
	'turn-chime',
	'victory-sting',
	'defeat-sting',
	'ui-select',
	'ui-confirm',
	'ui-cancel',
	'music-battle-loop',
	'music-result-loop'
];

let harness: Harness;

function makeSource(): FakeSource {
	const source: FakeSource = {
		buffer: null,
		loop: false,
		started: false,
		stopped: false,
		disconnected: false,
		onended: null,
		connect() {},
		start() {
			harness.sources.push(source);
			if (harness.failNextSourceStart) {
				harness.failNextSourceStart = false;
				throw new Error('start failed');
			}
			source.started = true;
		},
		stop() {
			source.stopped = true;
		},
		disconnect() {
			source.disconnected = true;
		}
	};
	return source;
}

function makeContext(): FakeContext {
	const context: FakeContext = {
		state: 'suspended',
		destination: {},
		resumeCalls: 0,
		closeCalls: 0,
		statechangeListeners: [],
		addEventListener(type, listener) {
			if (type === 'statechange') context.statechangeListeners.push(listener);
		},
		removeEventListener(type, listener) {
			const index = context.statechangeListeners.indexOf(listener);
			if (index >= 0) context.statechangeListeners.splice(index, 1);
		},
		emitStateChange() {
			for (const listener of [...context.statechangeListeners]) listener();
		},
		resume() {
			context.resumeCalls += 1;
			if (harness.blocked) return Promise.reject(new Error('blocked'));
			if (harness.holdResume) {
				return new Promise<void>((resolve) => {
					harness.resumeResolvers.push(() => {
						context.state = 'running';
						resolve();
					});
				});
			}
			context.state = 'running';
			return Promise.resolve();
		},
		close() {
			context.closeCalls += 1;
			context.state = 'closed';
			return Promise.resolve();
		},
		createGain() {
			if (harness.failNextGain) {
				harness.failNextGain = false;
				throw new Error('createGain failed');
			}
			const gain: FakeGain = { gain: { value: 1 }, connect() {} };
			harness.gains.push(gain);
			return gain;
		},
		createBufferSource: makeSource,
		decodeAudioData(data: { id: string }) {
			if (harness.failDecode.has(data.id)) {
				return Promise.reject(new Error('decode failed'));
			}
			const promise = new Promise<AudioBuffer>((resolve, reject) => {
				harness.resolveDecodes.set(data.id, resolve);
				harness.rejectDecodes.set(data.id, reject);
			});
			harness.pendingDecodes.set(data.id, promise);
			return promise;
		}
	};
	harness.contexts.push(context);
	return context;
}

function installHarness(): void {
	const listeners = new Map<string, ((event?: unknown) => void)[]>();
	harness = {
		listeners,
		contexts: [],
		sources: [],
		gains: [],
		fetchUrls: [],
		pendingDecodes: new Map(),
		resolveDecodes: new Map(),
		rejectDecodes: new Map(),
		blocked: false,
		failNextGain: false,
		failNextSourceStart: false,
		holdResume: false,
		resumeResolvers: [],
		failFetch: new Set(),
		failDecode: new Set(),
		win: {
			addEventListener(type, listener) {
				const existing = listeners.get(type) ?? [];
				existing.push(listener);
				listeners.set(type, existing);
			},
			removeEventListener(type, listener) {
				const existing = listeners.get(type) ?? [];
				const index = existing.indexOf(listener);
				if (index >= 0) existing.splice(index, 1);
				listeners.set(type, existing);
			}
		}
	};
	vi.stubGlobal('window', harness.win);
	vi.stubGlobal('AudioContext', function AudioContextStub() {
		return makeContext();
	});
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string | URL | Request) => {
			const text = String(url);
			harness.fetchUrls.push(text);
			const id = /audio\/battle\/([^/]+)\.mp3$/.exec(text)?.[1] ?? '';
			if (harness.failFetch.has(id)) {
				return { ok: false, status: 404, statusText: 'Not Found' };
			}
			return { ok: true, status: 200, statusText: 'OK', arrayBuffer: async () => ({ id }) };
		})
	);
}

function dispatch(type: string, isTrusted = true): void {
	for (const listener of [...(harness.listeners.get(type) ?? [])]) {
		listener({ isTrusted });
	}
}

async function flush(times = 8): Promise<void> {
	for (let index = 0; index < times; index += 1) {
		await Promise.resolve();
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

function unlockAndLoad(): Promise<void> {
	dispatch('pointerdown');
	return flush();
}

function decodeAll(): Promise<void> {
	for (const [id, resolve] of harness.resolveDecodes) {
		resolve({ id, duration: 1 } as unknown as AudioBuffer);
	}
	return flush();
}

function decodeOne(id: string): void {
	harness.resolveDecodes.get(id)!({ id, duration: 1 } as unknown as AudioBuffer);
}

function releaseResumes(): Promise<void> {
	const resolvers = harness.resumeResolvers;
	harness.resumeResolvers = [];
	for (const resolve of resolvers) resolve();
	return flush();
}

function musicSources(): FakeSource[] {
	return harness.sources.filter((source) => source.loop);
}

/** Music sources that started and have not been stopped — the sounding tracks. */
function activeMusic(): FakeSource[] {
	return musicSources().filter((source) => source.started && !source.stopped);
}

describe('createBattleAudio', () => {
	let warnSpy: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		installHarness();
		warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		warnSpy.mockRestore();
		vi.unstubAllGlobals();
	});

	it('never fetches, creates a context or starts sound without activation', () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		audio.play('sword-cut');
		audio.stopEffects();

		expect(harness.contexts).toHaveLength(0);
		expect(harness.fetchUrls).toHaveLength(0);
		expect(harness.sources).toHaveLength(0);
		audio.dispose();
	});

	it('creates and resumes the context inside the gesture, then loads once', async () => {
		const audio = createBattleAudio();

		expect(harness.contexts).toHaveLength(0);
		dispatch('pointerdown');

		expect(harness.contexts).toHaveLength(1);
		expect(harness.contexts[0].resumeCalls).toBe(1);

		await decodeAll();

		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		for (const id of ALL_IDS) {
			expect(harness.fetchUrls.filter((url) => url.endsWith(`/${id}.mp3`))).toHaveLength(1);
		}
		// Listeners are removed once running.
		expect(harness.listeners.get('pointerdown')).toHaveLength(0);
		expect(harness.listeners.get('pointerup')).toHaveLength(0);
		expect(harness.listeners.get('keydown')).toHaveLength(0);
		audio.dispose();
	});

	it('keeps listeners after a blocked resume and unlocks on a later gesture', async () => {
		harness.blocked = true;
		const audio = createBattleAudio();
		dispatch('keydown');
		await flush();

		expect(harness.contexts).toHaveLength(1);
		expect(harness.contexts[0].state).toBe('suspended');
		expect(harness.listeners.get('pointerdown')).toHaveLength(1);

		harness.blocked = false;
		dispatch('pointerup');
		await decodeAll();

		expect(harness.contexts[0].state).toBe('running');
		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		expect(harness.listeners.get('pointerdown')).toHaveLength(0);
		audio.dispose();
	});

	it('ignores synthetic gestures and unlocks only on trusted events', async () => {
		const audio = createBattleAudio();

		// Script-dispatched events are never user gestures: no context, no fetch, no sound.
		dispatch('pointerdown', false);
		dispatch('pointerup', false);
		dispatch('keydown', false);
		await flush();

		expect(harness.contexts).toHaveLength(0);
		expect(harness.fetchUrls).toHaveLength(0);
		expect(harness.sources).toHaveLength(0);

		dispatch('keydown', true);
		await decodeAll();

		expect(harness.contexts).toHaveLength(1);
		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		expect(harness.listeners.get('keydown')).toHaveLength(0);
		audio.dispose();
	});

	it('loads every asset once when overlapping gestures settle pending resumes', async () => {
		harness.holdResume = true;
		const audio = createBattleAudio();

		dispatch('pointerdown');
		dispatch('pointerup'); // arrives while the first resume is still pending
		await flush();

		expect(harness.contexts).toHaveLength(1);
		expect(harness.contexts[0].resumeCalls).toBe(2);
		expect(harness.fetchUrls).toHaveLength(0);

		await releaseResumes();
		await decodeAll();

		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		for (const id of ALL_IDS) {
			expect(harness.fetchUrls.filter((url) => url.endsWith(`/${id}.mp3`))).toHaveLength(1);
		}
		expect(harness.listeners.get('pointerdown')).toHaveLength(0);
		audio.dispose();
	});

	it('drops one-shots until the context is running and their buffer is decoded', async () => {
		const audio = createBattleAudio();
		await unlockAndLoad();

		// Playing while the buffer is genuinely still decoding drops the one-shot.
		audio.play('sword-cut');
		expect(harness.sources.filter((source) => !source.loop)).toHaveLength(0);

		await decodeAll();
		audio.play('sword-cut');
		expect(harness.sources.filter((source) => !source.loop)).toHaveLength(1);
		audio.dispose();
	});

	it('starts the desired looping track once it decodes', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		await decodeAll();

		const music = musicSources();
		expect(music).toHaveLength(1);
		expect((music[0].buffer as { id: string }).id).toBe('music-battle-loop');
		expect(music[0].loop).toBe(true);
		audio.dispose();
	});

	it('respects the latest desired track when music loads late', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		dispatch('pointerdown');
		audio.setTrack('music-result-loop');
		await flush();

		// Resolve battle first: it must not start; result is still pending.
		harness.resolveDecodes.get('music-battle-loop')!({
			id: 'music-battle-loop',
			duration: 1
		} as unknown as AudioBuffer);
		await flush();
		expect(musicSources()).toHaveLength(0);

		harness.resolveDecodes.get('music-result-loop')!({
			id: 'music-result-loop',
			duration: 1
		} as unknown as AudioBuffer);
		await flush();

		const music = musicSources();
		expect(music).toHaveLength(1);
		expect((music[0].buffer as { id: string }).id).toBe('music-result-loop');
		audio.dispose();
	});

	it('does not restart music for the same track', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		await decodeAll();

		const before = musicSources();
		audio.setTrack('music-battle-loop');
		audio.setTrack('music-battle-loop');

		const after = musicSources();
		expect(after).toHaveLength(1);
		expect(after[0]).toBe(before[0]);
		expect(after[0].started).toBe(true);
		audio.dispose();
	});

	it('recovers music through an interruption and removes the statechange listener on dispose', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		await decodeAll();
		const context = harness.contexts[0];
		expect(context.statechangeListeners).toHaveLength(1);
		const first = musicSources()[0];

		// The context is interrupted (phone call): setTrack B stops A but cannot start B yet.
		context.state = 'interrupted';
		context.emitStateChange();
		audio.setTrack('music-result-loop');
		await flush();
		expect(first.stopped).toBe(true);
		expect(activeMusic()).toHaveLength(0);

		// Returning to running fires statechange: the desired track starts without a gesture.
		context.state = 'running';
		context.emitStateChange();
		await flush();
		const recovered = activeMusic();
		expect(recovered).toHaveLength(1);
		expect((recovered[0].buffer as { id: string }).id).toBe('music-result-loop');

		// An identical setTrack after recovery must not restart the recovered track.
		audio.setTrack('music-result-loop');
		await flush();
		expect(activeMusic()).toHaveLength(1);
		expect(activeMusic()[0]).toBe(recovered[0]);

		// Dispose removes the statechange listener; late transitions start nothing.
		audio.dispose();
		expect(context.statechangeListeners).toHaveLength(0);
		context.state = 'interrupted';
		context.emitStateChange();
		context.state = 'running';
		context.emitStateChange();
		expect(harness.sources.filter((source) => source.started && !source.stopped)).toHaveLength(0);
	});

	it('completes a pending activation through statechange when resume settles suspended', async () => {
		harness.holdResume = true;
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		dispatch('pointerdown');
		await flush();
		const context = harness.contexts[0];

		// resume() resolves into an already re-interrupted context: activation must not complete
		// and the gesture listeners stay.
		for (const resolve of harness.resumeResolvers) resolve();
		harness.resumeResolvers = [];
		context.state = 'interrupted';
		await flush();
		expect(harness.fetchUrls).toHaveLength(0);
		expect(harness.listeners.get('pointerdown')).toHaveLength(1);

		// The next running transition completes the activation without a further gesture.
		context.state = 'running';
		context.emitStateChange();
		await flush();
		await decodeAll();
		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		expect(harness.listeners.get('pointerdown')).toHaveLength(0);
		expect(activeMusic()).toHaveLength(1);
		audio.dispose();
	});

	it('warns once for an independently failed file and never retries it', async () => {
		harness.failFetch.add('sword-cut');
		const audio = createBattleAudio();
		await unlockAndLoad();
		await decodeAll();

		expect(warnSpy).toHaveBeenCalledTimes(1);
		expect(String(warnSpy.mock.calls[0][0])).toContain('sword-cut');
		expect(harness.fetchUrls.filter((url) => url.endsWith('/sword-cut.mp3'))).toHaveLength(1);

		audio.play('sword-cut');
		expect(harness.sources.filter((source) => !source.loop)).toHaveLength(0);

		// Another gesture after activation attempts nothing again.
		dispatch('pointerup');
		await flush();
		expect(warnSpy).toHaveBeenCalledTimes(1);
		expect(harness.fetchUrls.filter((url) => url.endsWith('/sword-cut.mp3'))).toHaveLength(1);
		audio.dispose();
	});

	it('continues loading other files after one decode failure', async () => {
		harness.failDecode.add('guard-up');
		const audio = createBattleAudio();
		await unlockAndLoad();
		await decodeAll();

		expect(warnSpy).toHaveBeenCalledTimes(1);
		expect(String(warnSpy.mock.calls[0][0])).toContain('guard-up');
		audio.dispose();
	});

	it('cleans up ended one-shots and stops live effects on session stop', async () => {
		const audio = createBattleAudio();
		await unlockAndLoad();
		await decodeAll();

		audio.play('sword-cut');
		const effect = harness.sources.filter((source) => !source.loop)[0];
		effect.onended?.();
		audio.play('guard-up');
		const live = harness.sources.filter((source) => !source.loop).at(-1)!;
		expect(live.stopped).toBe(false);

		audio.stopEffects();
		expect(live.stopped).toBe(true);
		expect(live.onended).toBeNull();

		// The already-ended effect is not touched again.
		effect.stopped = false;
		audio.stopEffects();
		expect(effect.stopped).toBe(false);
		audio.dispose();
	});

	it('changes mute and volume on the master gain without restarting music', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		await decodeAll();

		const music = musicSources()[0];
		const gains = harness.gains;
		// master, musicGain, effectGain in creation order; master receives volume.
		const master = gains[0];
		expect(master.gain.value).toBeCloseTo(DEFAULT_AUDIO_SETTINGS.volume);

		audio.setAudioSettings({ muted: true, volume: 0.7 });
		expect(master.gain.value).toBe(0);
		expect(musicSources()).toHaveLength(1);
		expect(musicSources()[0]).toBe(music);
		expect(music.started).toBe(true);

		audio.setAudioSettings({ muted: false, volume: 0.3 });
		expect(master.gain.value).toBeCloseTo(0.3);
		expect(musicSources()).toHaveLength(1);
		expect(musicSources()[0]).toBe(music);
		audio.dispose();
	});

	it('applies supplied settings at construction', async () => {
		const audio = createBattleAudio({ muted: true, volume: 0.2 });
		dispatch('pointerdown');
		await flush();
		expect(harness.gains[0].gain.value).toBe(0);
		audio.dispose();
	});

	it('stops music and closes the context on dispose; safe twice', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		// Resolve only the buffers this test uses.
		decodeOne('music-battle-loop');
		decodeOne('sword-cut');
		await flush();
		audio.play('sword-cut');

		const music = musicSources()[0];
		const effects = harness.sources.filter((source) => !source.loop);
		const context = harness.contexts[0];
		expect(harness.listeners.get('keydown')).toHaveLength(0);

		audio.dispose();
		expect(music.stopped).toBe(true);
		expect(effects[0].stopped).toBe(true);
		expect(context.closeCalls).toBe(1);

		audio.dispose();
		expect(context.closeCalls).toBe(1);
		expect(harness.sources).toHaveLength(2);
		expect(harness.sources.filter((source) => source.started && !source.stopped)).toHaveLength(0);
	});

	it('starts no music when the desired track decodes after dispose', async () => {
		const audio = createBattleAudio();
		// Request the track and dispose while its decode is genuinely still pending.
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();

		const context = harness.contexts[0];
		audio.dispose();

		// The desired track's decode settles after dispose and must start no source.
		decodeOne('music-battle-loop');
		await flush();

		expect(context.closeCalls).toBe(1);
		expect(musicSources()).toHaveLength(0);
		expect(harness.sources.filter((source) => source.started && !source.stopped)).toHaveLength(0);
	});

	it('stays inert when disposed before any gesture', () => {
		const audio = createBattleAudio();
		audio.dispose();
		expect(harness.listeners.get('pointerdown')).toHaveLength(0);
		expect(harness.listeners.get('pointerup')).toHaveLength(0);
		expect(harness.listeners.get('keydown')).toHaveLength(0);

		dispatch('pointerdown');
		audio.setAudioSettings({ muted: true, volume: 0.2 });
		audio.stopEffects();
		expect(harness.contexts).toHaveLength(0);
		expect(harness.fetchUrls).toHaveLength(0);
	});

	it('clears music tracking on ended so the track can restart on recovery', async () => {
		const audio = createBattleAudio();
		audio.setTrack('music-battle-loop');
		await unlockAndLoad();
		decodeOne('music-battle-loop');
		await flush();

		const first = musicSources()[0];
		const disconnectSpy = vi.spyOn(first, 'disconnect');
		first.onended?.();
		expect(disconnectSpy).toHaveBeenCalledTimes(1);

		// A subsequent running statechange sees no active music source and restarts the desired track.
		harness.contexts[0].emitStateChange();
		expect(musicSources()).toHaveLength(2);
		expect(musicSources()[1].started).toBe(true);
		audio.dispose();
	});

	it('fails soft when AudioContext is unavailable or close rejects', async () => {
		const savedAudioContext = globalThis.AudioContext;
		vi.stubGlobal('AudioContext', undefined);
		try {
			const noAudio = createBattleAudio();
			dispatch('pointerdown');
			await flush();
			expect(harness.contexts).toHaveLength(0);
			noAudio.dispose();
		} finally {
			vi.stubGlobal('AudioContext', savedAudioContext);
		}

		const audio = createBattleAudio();
		await unlockAndLoad();
		harness.contexts[0].close = () => Promise.reject(new Error('already closed'));
		expect(() => audio.dispose()).not.toThrow();
		await flush();
	});

	it('closes a half-initialised context and retries creation on the next gesture', async () => {
		harness.failNextGain = true;
		const audio = createBattleAudio();
		dispatch('pointerdown');
		await flush();

		// The failed context is closed and discarded; the gesture listeners survive.
		expect(harness.contexts).toHaveLength(1);
		expect(harness.contexts[0].closeCalls).toBe(1);
		expect(harness.listeners.get('pointerdown')).toHaveLength(1);
		expect(harness.fetchUrls).toHaveLength(0);

		dispatch('pointerdown');
		await flush();
		await decodeAll();

		expect(harness.contexts).toHaveLength(2);
		expect(harness.fetchUrls).toHaveLength(ALL_IDS.length);
		audio.dispose();
	});

	it('disconnects a source whose start throws, for effects and music alike', async () => {
		const audio = createBattleAudio();
		await unlockAndLoad();
		await decodeAll();

		harness.failNextSourceStart = true;
		audio.play('sword-cut');
		const failedEffect = harness.sources.at(-1)!;
		expect(failedEffect.started).toBe(false);
		expect(failedEffect.disconnected).toBe(true);

		harness.failNextSourceStart = true;
		audio.setTrack('music-battle-loop');
		const failedMusic = harness.sources.at(-1)!;
		expect(failedMusic.loop).toBe(true);
		expect(failedMusic.started).toBe(false);
		expect(failedMusic.disconnected).toBe(true);
		expect(activeMusic()).toHaveLength(0);

		// A later track change starts cleanly; nothing leaked stays connected.
		audio.setTrack('music-result-loop');
		expect(activeMusic()).toHaveLength(1);
		audio.dispose();
	});

	it('clamps out-of-range and non-finite volumes on the master gain', async () => {
		const audio = createBattleAudio();
		await unlockAndLoad();
		const master = harness.gains[0];

		audio.setAudioSettings({ muted: false, volume: 2 });
		expect(master.gain.value).toBe(1);
		audio.setAudioSettings({ muted: false, volume: -1 });
		expect(master.gain.value).toBe(0);
		audio.setAudioSettings({ muted: false, volume: Number.NaN });
		expect(master.gain.value).toBe(DEFAULT_AUDIO_SETTINGS.volume);
		audio.setAudioSettings({ muted: false, volume: Number.POSITIVE_INFINITY });
		expect(master.gain.value).toBe(DEFAULT_AUDIO_SETTINGS.volume);
		audio.dispose();
	});
});
