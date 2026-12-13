import type { Page } from '@playwright/test';

/**
 * Test-only Web Audio probe shared verbatim by the Playwright journey and the chrome-devtools MCP
 * acceptance pass. The value is one self-contained IIFE with no external closures or imports, so
 * `page.addInitScript(BATTLE_AUDIO_PROBE_SCRIPT)` and the MCP `navigate_page({ initScript })` /
 * `evaluate_script` entry points execute the exact same instrumentation. It wraps the real natives
 * (window.AudioContext, Response.prototype.arrayBuffer, AudioContext.prototype.decodeAudioData,
 * createBufferSource/createGain, AudioBufferSourceNode.prototype.start/stop and GainNode connect),
 * preserving real playback and promise semantics, and records under `window.__battleAudio`.
 * No production source knows about it.
 *
 * The URL -> ArrayBuffer correlation is captured in the arrayBuffer wrapper BEFORE decodeAudioData
 * detaches the buffer; the decoded AudioBuffer is mapped back to its sound id so every source can
 * report which named cue it plays. The master gain is the GainNode connected to the context
 * destination, read live so settings changes are visible without any production hook.
 */
export const BATTLE_AUDIO_PROBE_SCRIPT = `
(() => {
	if (window.__battleAudio) return;
	var decoded = {};
	var sources = [];
	var events = [];
	var arrayBufferIds = new WeakMap();
	var bufferIds = new WeakMap();
	var nodeRecords = new WeakMap();
	var nextSeq = 1;
	var masterGainNode = null;
	var NativeAudioContext = window.AudioContext;
	var nativeArrayBuffer = Response.prototype.arrayBuffer;
	var nativeDecode = NativeAudioContext.prototype.decodeAudioData;
	var nativeCreateBufferSource = NativeAudioContext.prototype.createBufferSource;
	var nativeSourceStart = AudioBufferSourceNode.prototype.start;
	var nativeSourceStop = AudioBufferSourceNode.prototype.stop;
	var nativeGainConnect = GainNode.prototype.connect;
	var nativeAddEventListener = EventTarget.prototype.addEventListener;
	window.__battleAudio = {
		contextsCreated: 0,
		decoded: decoded,
		sources: sources,
		events: events,
		masterGain: function () {
			return masterGainNode ? masterGainNode.gain.value : null;
		}
	};
	window.AudioContext = class extends NativeAudioContext {
		constructor() {
			super();
			window.__battleAudio.contextsCreated += 1;
		}
	};
	Response.prototype.arrayBuffer = function () {
		var promise = nativeArrayBuffer.apply(this, arguments);
		var match = /audio\\/battle\\/([a-z0-9-]+)\\.mp3/.exec(this.url || '');
		if (match && promise && typeof promise.then === 'function') {
			var id = match[1];
			Promise.resolve(promise).then(
				function (data) {
					arrayBufferIds.set(data, id);
				},
				function () {}
			);
		}
		return promise;
	};
	NativeAudioContext.prototype.decodeAudioData = function () {
		var promise = nativeDecode.apply(this, arguments);
		var id = arrayBufferIds.get(arguments[0]) || null;
		if (promise && typeof promise.then === 'function') {
			Promise.resolve(promise).then(
				function (decodedBuffer) {
					if (id) {
						decoded[id] = {
							duration: decodedBuffer.duration,
							sampleRate: decodedBuffer.sampleRate,
							length: decodedBuffer.length
						};
						bufferIds.set(decodedBuffer, id);
					}
				},
				function () {}
			);
		}
		return promise;
	};
	NativeAudioContext.prototype.createBufferSource = function () {
		var node = nativeCreateBufferSource.apply(this, arguments);
		var record = {
			seq: nextSeq,
			id: null,
			loop: false,
			loopStart: 0,
			loopEnd: 0,
			startedAt: null,
			stoppedAt: null,
			active: false
		};
		nextSeq += 1;
		nodeRecords.set(node, record);
		sources.push(record);
		events.push({ kind: 'create', seq: record.seq, id: null });
		// The 'ended' event covers both a natural one-shot finish and an explicit stop, so the
		// active state clears without touching the page's own onended handler.
		nativeAddEventListener.call(node, 'ended', function () {
			record.active = false;
			events.push({ kind: 'end', seq: record.seq, id: record.id });
		});
		return node;
	};
	AudioBufferSourceNode.prototype.start = function () {
		// The native call goes first: a throwing start must not be recorded as a successful one.
		var result = nativeSourceStart.apply(this, arguments);
		var record = nodeRecords.get(this);
		if (record) {
			record.id = (this.buffer && bufferIds.get(this.buffer)) || null;
			record.loop = this.loop === true;
			record.loopStart = this.loopStart || 0;
			record.loopEnd = this.loopEnd || 0;
			record.startedAt = this.context ? this.context.currentTime : null;
			record.active = true;
			events.push({ kind: 'start', seq: record.seq, id: record.id });
		}
		return result;
	};
	AudioBufferSourceNode.prototype.stop = function () {
		// Same order as start: record the stop only once the native stop has succeeded.
		var result = nativeSourceStop.apply(this, arguments);
		var record = nodeRecords.get(this);
		if (record) {
			record.stoppedAt = this.context ? this.context.currentTime : null;
			record.active = false;
			events.push({ kind: 'stop', seq: record.seq, id: record.id });
		}
		return result;
	};
	GainNode.prototype.connect = function () {
		var result = nativeGainConnect.apply(this, arguments);
		var target = arguments[0];
		if (
			target &&
			typeof AudioDestinationNode !== 'undefined' &&
			target instanceof AudioDestinationNode
		) {
			masterGainNode = this;
		}
		return result;
	};
})();
`;

export type ProbeDecodedBuffer = {
	duration: number;
	sampleRate: number;
	length: number;
};

export type ProbeSourceRecord = {
	seq: number;
	id: string | null;
	loop: boolean;
	loopStart: number;
	loopEnd: number;
	startedAt: number | null;
	stoppedAt: number | null;
	active: boolean;
};

export type ProbeEventRecord = {
	kind: 'create' | 'start' | 'stop' | 'end';
	seq: number;
	id: string | null;
};

export type ProbeSnapshot = {
	contextsCreated: number;
	decoded: Record<string, ProbeDecodedBuffer>;
	sources: ProbeSourceRecord[];
	events: ProbeEventRecord[];
};

type ProbeGlobal = ProbeSnapshot & { masterGain(): number | null };

// evaluate callbacks are serialized, so the probe lookup must be spelled out inside each one.

/** Installs the probe so every later navigation in this page runs it before app code. */
export async function installProbe(page: Page): Promise<void> {
	await page.addInitScript(BATTLE_AUDIO_PROBE_SCRIPT);
}

export function readProbe(page: Page): Promise<ProbeSnapshot> {
	return page.evaluate(() => {
		const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
		if (!probe) throw new Error('battle audio probe is not installed');
		return {
			contextsCreated: probe.contextsCreated,
			decoded: probe.decoded,
			sources: probe.sources.map((source) => ({ ...source })),
			events: probe.events.map((event) => ({ ...event }))
		};
	});
}

/** Reads the live master gain (the GainNode feeding ctx.destination); null before unlock. */
export function readMasterGain(page: Page): Promise<number | null> {
	return page.evaluate(() => {
		const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
		if (!probe) throw new Error('battle audio probe is not installed');
		return probe.masterGain();
	});
}

/** Number of actual source starts recorded for a named cue id. */
export function startCount(snapshot: ProbeSnapshot, id: string): number {
	return snapshot.events.filter((event) => event.kind === 'start' && event.id === id).length;
}
