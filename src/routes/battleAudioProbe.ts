import { SOUND_IDS } from '$lib/game/audio/battleAudioCues';
import { FULL_ROSTER, cloneRoster } from '$lib/game/simulation/battle';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import type { Page } from '@playwright/test';

// Asset preparation notes: the decoded PCM durations of the two music loops. These constants are
// interpolated into BATTLE_AUDIO_PROBE_SCRIPT, so the in-page checks assert the exact same bounds.
export const BATTLE_LOOP_SECONDS = 59.996;
export const RESULT_LOOP_SECONDS = 59.997;
export const LOOP_TOLERANCE_SECONDS = 0.005;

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
 * The shared assertions live INSIDE the probe script on `window.__battleAudio.checks` —
 * self-contained closures over the recorded state that throw plain `Error`s — so the Playwright
 * wrappers below and the controller's chrome-devtools MCP `evaluate_script` acceptance pass
 * execute the exact same assertion code with zero duplicated logic; the wrappers only add the
 * `page.evaluate` transport. The valid v6 progress seed builders stay here as plain JSON sources.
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
	var SOUND_IDS = ${JSON.stringify(SOUND_IDS)};
	var LOOP_SECONDS = {
		'music-battle-loop': ${BATTLE_LOOP_SECONDS},
		'music-result-loop': ${RESULT_LOOP_SECONDS}
	};
	var LOOP_TOLERANCE_SECONDS = ${LOOP_TOLERANCE_SECONDS};
	var NativeAudioContext = window.AudioContext;
	var nativeArrayBuffer = Response.prototype.arrayBuffer;
	var nativeDecode = NativeAudioContext.prototype.decodeAudioData;
	var nativeCreateBufferSource = NativeAudioContext.prototype.createBufferSource;
	var nativeSourceStart = AudioBufferSourceNode.prototype.start;
	var nativeSourceStop = AudioBufferSourceNode.prototype.stop;
	var nativeGainConnect = GainNode.prototype.connect;
	var nativeAddEventListener = EventTarget.prototype.addEventListener;
	// The shared assertions, executed identically by the Playwright wrappers in battleAudioProbe.ts
	// and by the controller's chrome-devtools MCP evaluate_script acceptance pass.
	function musicLoopDecoded(id) {
		var expectedSeconds = LOOP_SECONDS[id];
		var record = decoded[id];
		if (!record) throw new Error(id + ' has not decoded natively yet');
		var drift = Math.abs(record.duration - expectedSeconds);
		if (drift > LOOP_TOLERANCE_SECONDS) {
			throw new Error(
				id +
					' decoded duration ' +
					record.duration +
					's must be ' +
					expectedSeconds +
					's within ' +
					LOOP_TOLERANCE_SECONDS +
					's (drift ' +
					drift +
					's)'
			);
		}
		if (record.sampleRate <= 0) throw new Error(id + ' decoded sampleRate must be positive');
		if (record.length <= 0) throw new Error(id + ' decoded length must be positive');
		var music = checks.activeLoopSource(id);
		if (music.loop !== true) throw new Error(id + ' loops natively over the full buffer');
		if (music.loopStart !== 0) throw new Error(id + ' loopStart must be 0');
		if (music.loopEnd !== 0) throw new Error(id + ' loopEnd must be 0');
	}
	var checks = {
		startCount: function (id) {
			return events.filter(function (event) {
				return event.kind === 'start' && event.id === id;
			}).length;
		},
		activeLoopSource: function (id) {
			var matches = sources.filter(function (source) {
				return source.id === id;
			});
			if (matches.length !== 1) {
				throw new Error(id + ' must have exactly one source record, found ' + matches.length);
			}
			if (matches[0].active !== true) throw new Error(id + ' must be currently started');
			return matches[0];
		},
		battleLoopDecoded: function () {
			musicLoopDecoded('music-battle-loop');
		},
		resultLoopDecoded: function () {
			musicLoopDecoded('music-result-loop');
		},
		uninterruptedLoopSource: function (id, expectedSeq) {
			var count = checks.startCount(id);
			if (count !== 1) throw new Error(id + ' must not have restarted (start count ' + count + ')');
			var loop = null;
			for (var i = 0; i < sources.length; i += 1) {
				if (sources[i].id === id) loop = sources[i];
			}
			if (!loop || loop.seq !== expectedSeq) {
				throw new Error(
					id +
						' must stay the same source (seq ' +
						(loop ? loop.seq : null) +
						', expected ' +
						expectedSeq +
						')'
				);
			}
			if (loop.active !== true) throw new Error(id + ' must still be active');
			if (loop.stoppedAt !== null) throw new Error(id + ' must never have been stopped');
		},
		orderedCueSubsequence: function (ids, fromEventIndex) {
			var starts = events
				.slice(fromEventIndex || 0)
				.filter(function (event) {
					return event.kind === 'start';
				})
				.map(function (event) {
					return event.id || '';
				});
			var at = 0;
			for (var i = 0; i < ids.length; i += 1) {
				at = starts.indexOf(ids[i], at);
				if (at < 0) {
					throw new Error(
						ids[i] + ' must start after its predecessor in the ordered combat cue chain'
					);
				}
				at += 1;
			}
		},
		noNewSources: function (before) {
			if (sources.length !== before.sources.length) {
				throw new Error(
					'no new source records across the gap (' +
						before.sources.length +
						' -> ' +
						sources.length +
						')'
				);
			}
			var ids = {};
			var i;
			for (i = 0; i < before.sources.length; i += 1) ids[before.sources[i].id || ''] = true;
			for (i = 0; i < SOUND_IDS.length; i += 1) ids[SOUND_IDS[i]] = true;
			Object.keys(ids).forEach(function (id) {
				var beforeCount = before.events.filter(function (event) {
					return event.kind === 'start' && event.id === id;
				}).length;
				var afterCount = checks.startCount(id);
				if (afterCount !== beforeCount) {
					throw new Error(
						'no replay: ' +
							id +
							' start count must not change (' +
							beforeCount +
							' -> ' +
							afterCount +
							')'
					);
				}
			});
		},
		exactlyOnce: function (id, beforeCount) {
			var count = checks.startCount(id);
			if (count !== beforeCount + 1) {
				throw new Error(
					id + ' must start exactly once (baseline ' + beforeCount + ', found ' + count + ')'
				);
			}
		}
	};
	window.__battleAudio = {
		contextsCreated: 0,
		decoded: decoded,
		sources: sources,
		events: events,
		checks: checks,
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
		// Live context state (not a start-time snapshot): a suspend() on pause must be visible
		// in snapshots taken while the pause panel is open, even though the source stays active.
		Object.defineProperty(record, 'contextState', {
			enumerable: true,
			get: function () {
				return node.context ? node.context.state : null;
			}
		});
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
	/** Live `AudioContext.state` of the source's context at snapshot time. */
	contextState: string | null;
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

/** Plain snapshot slice capturable over `evaluate` and comparable against the live state. */
type ProbeGapBaseline = Pick<ProbeSnapshot, 'sources' | 'events'>;

/** Mirror of the assertion surface the probe script installs on `window.__battleAudio.checks`. */
type ProbeChecks = {
	startCount(id: string): number;
	activeLoopSource(id: string): ProbeSourceRecord;
	battleLoopDecoded(): void;
	resultLoopDecoded(): void;
	uninterruptedLoopSource(id: string, expectedSeq: number): void;
	orderedCueSubsequence(ids: readonly string[], fromEventIndex?: number): void;
	noNewSources(before: ProbeGapBaseline): void;
	exactlyOnce(id: string, beforeCount: number): void;
};

type ProbeGlobal = ProbeSnapshot & { masterGain(): number | null; checks: ProbeChecks };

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

// The evaluate callbacks below are serialized, so each one spells out its own probe lookup and
// calls the same in-page `window.__battleAudio.checks.*` assertions the controller's chrome-devtools
// MCP acceptance pass calls: one source of truth, two transports.

/** Number of actual source starts recorded for a named cue id (in-page `checks.startCount`). */
export function readStartCount(page: Page, id: string): Promise<number> {
	return page.evaluate((cueId) => {
		const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
		if (!probe) throw new Error('battle audio probe is not installed');
		return probe.checks.startCount(cueId);
	}, id);
}

/** Applies the in-page battle-loop identity against the prepared 59.996 s bound. */
export function assertBattleLoopDecoded(page: Page): Promise<void> {
	return page.evaluate(() => {
		const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
		if (!probe) throw new Error('battle audio probe is not installed');
		probe.checks.battleLoopDecoded();
	});
}

/** Applies the in-page result-loop identity against the prepared 59.997 s bound. */
export function assertResultLoopDecoded(page: Page): Promise<void> {
	return page.evaluate(() => {
		const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
		if (!probe) throw new Error('battle audio probe is not installed');
		probe.checks.resultLoopDecoded();
	});
}

/** The desired music source never restarted: still one start, same seq, active, never stopped. */
export function assertUninterruptedLoopSource(
	page: Page,
	id: string,
	expectedSeq: number
): Promise<void> {
	return page.evaluate(
		({ cueId, seq }) => {
			const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
			if (!probe) throw new Error('battle audio probe is not installed');
			probe.checks.uninterruptedLoopSource(cueId, seq);
		},
		{ cueId: id, seq: expectedSeq }
	);
}

/**
 * The named cues must appear, in this order, as a subsequence of the source starts at or after
 * `fromEventIndex` (pass the combat-window offset so earlier ui ticks cannot satisfy the chain).
 */
export function assertOrderedCueSubsequence(
	page: Page,
	ids: readonly string[],
	fromEventIndex = 0
): Promise<void> {
	return page.evaluate(
		({ cueIds, from }) => {
			const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
			if (!probe) throw new Error('battle audio probe is not installed');
			probe.checks.orderedCueSubsequence(cueIds, from);
		},
		{ cueIds: [...ids], from: fromEventIndex }
	);
}

/**
 * Full no-replay comparison across a gap: no new source records and no cue started again.
 * `before` is a plain snapshot captured earlier (e.g. from `readProbe`), so Playwright and the
 * MCP pass share the identical definition.
 */
export function assertNoNewSources(page: Page, before: ProbeGapBaseline): Promise<void> {
	return page.evaluate(
		(baseline) => {
			const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
			if (!probe) throw new Error('battle audio probe is not installed');
			probe.checks.noNewSources(baseline);
		},
		{ sources: before.sources, events: before.events }
	);
}

/**
 * Exactly-once past the drain: the cue count must now be strictly `beforeCount + 1`, so a
 * duplicate on any later presentation frame fails instead of being absorbed into the baseline.
 */
export function assertExactlyOnce(page: Page, id: string, beforeCount: number): Promise<void> {
	return page.evaluate(
		({ cueId, baseline }) => {
			const probe = (window as unknown as { __battleAudio?: ProbeGlobal }).__battleAudio;
			if (!probe) throw new Error('battle audio probe is not installed');
			probe.checks.exactlyOnce(cueId, baseline);
		},
		{ cueId: id, baseline: beforeCount }
	);
}

// One hero plus the starter inventory, quest parked on the recorded spar step (wuxia-mvp seed).
export const sparProgress = () => {
	const items = createStarterItemProgress();
	items.inventory.lesser_healing_pill = 5;
	items.quickSlots[3] = 'lesser_qi_pill';
	return {
		items,
		quest: { stepIndex: 4, stepProgress: 0 },
		questLines: createInitialQuestLines(),
		roster: [
			{
				discipleId: 'hero',
				externalArtId: 'sect_sword_form',
				internalArtId: 'sect_breathing'
			}
		],
		learnedArtIds: [],
		seenArtIds: ['sect_sword_form', 'sect_breathing'],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: []
	};
};

// Lan's saved internal art deliberately differs from the catalog default (squad-practice seed).
// The full roster unlocks the bandits line, so its errand is seeded complete.
export const squadProgress = () => ({
	items: createStarterItemProgress(),
	quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
	questLines: {
		...createInitialQuestLines(),
		bandits_at_the_gate: { stepIndex: 1, stepProgress: 0 }
	},
	roster: cloneRoster(FULL_ROSTER).map((entry) =>
		entry.discipleId === 'lan' ? { ...entry, internalArtId: 'iron_body' as const } : entry
	),
	learnedArtIds: [],
	seenArtIds: ['sect_sword_form', 'sect_breathing'],
	cultivation: 0,
	artMastery: {},
	firstWinsClaimed: []
});

/**
 * Pure source for the v6 seed init script, so an MCP runner installs the exact same
 * sessionStorage-guarded progress payload that the Playwright `seedProgress` helper installs.
 */
export function seedInitScript(progress: unknown): string {
	return [
		'(() => {',
		"if (sessionStorage.getItem('battle-audio-seeded') === '1') return;",
		"sessionStorage.setItem('battle-audio-seeded', '1');",
		"localStorage.setItem('cassiopeia.gameProgress.v6', " +
			JSON.stringify(JSON.stringify(progress)) +
			');',
		'})();'
	].join('\n');
}
