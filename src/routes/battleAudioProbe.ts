import { SOUND_IDS } from '$lib/game/audio/battleAudioCues';
import { FULL_ROSTER, cloneRoster } from '$lib/game/simulation/battle';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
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
 * This module also hosts every pure, zero-Playwright assertion over the recorded snapshot (the
 * `check*` functions, the decoded music-loop bounds and the valid v4 progress seed builders). They
 * throw plain `Error`s instead of using Playwright's `expect`, so the exact same definitions run
 * unchanged in Node (Playwright) and inside the controller's browser/MCP `evaluate_script` checks.
 * The only Playwright reference is the `import type { Page }` below; no runtime value import.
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

// Asset preparation notes: the decoded PCM durations of the two music loops.
export const BATTLE_LOOP_SECONDS = 59.996;
export const RESULT_LOOP_SECONDS = 59.997;
export const LOOP_TOLERANCE_SECONDS = 0.005;

function check(condition: unknown, message: string): void {
	if (!condition) throw new Error(message);
}

/**
 * Pure native loop identity for one prepared music asset: decoded duration within the prepared
 * tolerance, exactly one source record so far, looped over the full buffer, currently started.
 */
export function checkMusicLoopDecoded(
	snapshot: ProbeSnapshot,
	id: string,
	expectedSeconds: number
): void {
	const decoded = snapshot.decoded[id];
	if (!decoded) throw new Error(`${id} has not decoded natively yet`);
	const drift = Math.abs(decoded.duration - expectedSeconds);
	check(
		drift <= LOOP_TOLERANCE_SECONDS,
		`${id} decoded duration ${decoded.duration}s must be ${expectedSeconds}s within ${LOOP_TOLERANCE_SECONDS}s (drift ${drift}s)`
	);
	check(decoded.sampleRate > 0, `${id} decoded sampleRate must be positive`);
	check(decoded.length > 0, `${id} decoded length must be positive`);
	const musicSources = snapshot.sources.filter((source) => source.id === id);
	check(
		musicSources.length === 1,
		`${id} must have exactly one source record, found ${musicSources.length}`
	);
	const music = musicSources[0];
	check(music.loop === true, `${id} loops natively over the full buffer`);
	check(music.loopStart === 0, `${id} loopStart must be 0`);
	check(music.loopEnd === 0, `${id} loopEnd must be 0`);
	check(music.active === true, `${id} must be currently started`);
}

/** Pure battle-loop identity against the prepared 59.996 s bound. */
export function checkBattleLoopDecoded(snapshot: ProbeSnapshot): void {
	checkMusicLoopDecoded(snapshot, 'music-battle-loop', BATTLE_LOOP_SECONDS);
}

/** Pure result-loop identity against the prepared 59.997 s bound. */
export function checkResultLoopDecoded(snapshot: ProbeSnapshot): void {
	checkMusicLoopDecoded(snapshot, 'music-result-loop', RESULT_LOOP_SECONDS);
}

/**
 * The desired music source never restarted: still one start, same seq, active, never stopped.
 * Pure so the same check runs in Playwright and in the MCP acceptance pass.
 */
export function checkUninterruptedLoopSource(
	snapshot: ProbeSnapshot,
	seq: number,
	id = 'music-battle-loop'
): void {
	const count = startCount(snapshot, id);
	check(count === 1, `${id} must not have restarted (start count ${count})`);
	const loop = snapshot.sources.find((source) => source.id === id);
	check(loop?.seq === seq, `${id} must stay the same source (seq ${loop?.seq}, expected ${seq})`);
	check(loop?.active === true, `${id} must still be active`);
	check(loop?.stoppedAt === null, `${id} must never have been stopped`);
}

/**
 * The named cues must appear, in this order, as a subsequence of the actual source starts.
 * Pure; callers slice `snapshot.events` themselves to scope the chain to one combat window.
 */
export function checkOrderedCueSubsequence(snapshot: ProbeSnapshot, ids: readonly string[]): void {
	const starts = snapshot.events
		.filter((event) => event.kind === 'start')
		.map((event) => event.id ?? '');
	let from = 0;
	for (const id of ids) {
		const at = starts.indexOf(id, from);
		check(at >= 0, `${id} must start after its predecessor in the ordered combat cue chain`);
		from = at + 1;
	}
}

/**
 * Full no-replay comparison across a gap: no new source records and no cue started again.
 * Pure so pause/resume and MCP gaps share the identical definition.
 */
export function checkNoNewSources(before: ProbeSnapshot, after: ProbeSnapshot): void {
	check(
		after.sources.length === before.sources.length,
		`no new source records across the gap (${before.sources.length} -> ${after.sources.length})`
	);
	const ids = new Set([...before.sources.map((source) => source.id ?? ''), ...SOUND_IDS]);
	for (const id of ids) {
		const beforeCount = startCount(before, id);
		const afterCount = startCount(after, id);
		check(
			afterCount === beforeCount,
			`no replay: ${id} start count must not change (${beforeCount} -> ${afterCount})`
		);
	}
}

// One hero plus the starter inventory, quest parked on the recorded spar step (wuxia-mvp seed).
export const sparProgress = () => {
	const items = createStarterItemProgress();
	items.inventory.lesser_healing_pill = 5;
	items.quickSlots[3] = 'lesser_qi_pill';
	return {
		items,
		quest: { stepIndex: 4, stepProgress: 0 },
		roster: [
			{
				discipleId: 'hero',
				externalArtId: 'sect_sword_form',
				internalArtId: 'sect_breathing'
			}
		],
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		firstWinsClaimed: []
	};
};

// Lan's saved internal art deliberately differs from the catalog default (squad-practice seed).
export const squadProgress = () => ({
	items: createStarterItemProgress(),
	quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
	roster: cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	),
	learnedArtIds: [],
	seenArtIds: ['sect_sword_form', 'sect_breathing'],
	firstWinsClaimed: []
});

/**
 * Pure source for the v4 seed init script, so an MCP runner installs the exact same
 * sessionStorage-guarded progress payload that the Playwright `seedProgress` helper installs.
 */
export function seedInitScript(progress: unknown): string {
	return [
		'(() => {',
		"if (sessionStorage.getItem('battle-audio-seeded') === '1') return;",
		"sessionStorage.setItem('battle-audio-seeded', '1');",
		"localStorage.setItem('cassiopeia.gameProgress.v4', " +
			JSON.stringify(JSON.stringify(progress)) +
			');',
		'})();'
	].join('\n');
}
