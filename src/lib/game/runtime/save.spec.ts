import { describe, expect, it } from 'vitest';
import { equipArt, inspectArt } from '$lib/game/simulation/arts';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import {
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	cloneRoster,
	type RosterEntry
} from '$lib/game/simulation/battle';
import { createInitialQuestLines } from '$lib/game/simulation/quest';
import { createInitialGameState } from '$lib/game/simulation/state';
import type { ArtId, QuestProgress } from '$lib/game/simulation/types';
import type { QuestLineId } from '$lib/game/simulation/villageContent';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import {
	AUDIO_SETTINGS_KEY,
	LOCALE_KEY,
	DEFAULT_AUDIO_SETTINGS,
	GAME_SAVE_KEY,
	loadAudioSettings,
	loadGameProgress,
	loadLocale,
	progressOf,
	saveAudioSettings,
	saveGameProgress,
	saveLocale
} from './save';

const LEGACY_V5_SAVE_KEY = 'cassiopeia.gameProgress.v5';
const LEGACY_V4_SAVE_KEY = 'cassiopeia.gameProgress.v4';
const LEGACY_V3_SAVE_KEY = 'cassiopeia.gameProgress.v3';
const LEGACY_V2_SAVE_KEY = 'cassiopeia.gameProgress.v2';
const LEGACY_ITEM_SAVE_KEY = 'cassiopeia.itemProgress.v1';

const HERO_SEEN_ART_IDS: ArtId[] = ['sect_sword_form', 'sect_breathing'];

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
	const values = new Map(Object.entries(initial));

	return {
		get length() {
			return values.size;
		},
		clear() {
			values.clear();
		},
		getItem(key: string) {
			return values.get(key) ?? null;
		},
		key(index: number) {
			return Array.from(values.keys())[index] ?? null;
		},
		removeItem(key: string) {
			values.delete(key);
		},
		setItem(key: string, value: string) {
			values.set(key, value);
		}
	};
}

function starterItemsJson(): Record<string, unknown> {
	return JSON.parse(JSON.stringify(createStarterItemProgress()));
}

function heroRoster(): RosterEntry[] {
	return cloneRoster(DEFAULT_HERO_ROSTER);
}

function freshQuestLines(): Record<QuestLineId, QuestProgress> {
	return createInitialQuestLines();
}

/** Raw quest-line payload with one authored line omitted, so the loader must reject the save. */
function questLinesWithout(lineId: QuestLineId): Record<string, unknown> {
	const lines: Record<string, unknown> = freshQuestLines();
	delete lines[lineId];
	return lines;
}

function validSave(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		items: starterItemsJson(),
		quest: { stepIndex: 1, stepProgress: 0 },
		questLines: freshQuestLines(),
		roster: heroRoster(),
		learnedArtIds: [],
		seenArtIds: [...HERO_SEEN_ART_IDS],
		cultivation: 0,
		artMastery: {},
		firstWinsClaimed: [],
		...overrides
	};
}

function expectFreshStart(progress: ReturnType<typeof loadGameProgress>): void {
	expect(progress.items.inventory.lesser_healing_pill).toBe(3);
	expect(progress.items.equipment.weapon).toBe('training_sword');
	expect(progress.quest).toEqual({ stepIndex: 0, stepProgress: 0 });
	expect(progress.questLines).toEqual(freshQuestLines());
	expect(progress.roster).toEqual(heroRoster());
	expect(progress.learnedArtIds).toEqual([]);
	expect(progress.seenArtIds).toEqual(HERO_SEEN_ART_IDS);
	expect(progress.firstWinsClaimed).toEqual([]);
}

describe('game progress save adapter', () => {
	it('loads the starter kit, hero roster and fresh arts state when storage is empty', () => {
		expectFreshStart(loadGameProgress(createMemoryStorage()));
	});

	it('round-trips items, quest, quest lines, roster, library, seen arts and claims through the v6 key', () => {
		const storage = createMemoryStorage();
		const items = createStarterItemProgress();
		items.inventory.lesser_healing_pill = 9;
		const roster = cloneRoster(FULL_ROSTER);
		roster[4] = { ...roster[4], externalArtId: 'stone_palm' };
		const learnedArtIds: ArtId[] = ['stone_palm'];
		const seenArtIds: ArtId[] = ['stone_palm', 'sect_sword_form'];
		// A mid-errand line and a completed line both have to survive verbatim.
		const questLines = {
			...freshQuestLines(),
			mei_darts: { stepIndex: 1, stepProgress: 2 },
			bandits_at_the_gate: { stepIndex: 1, stepProgress: 0 }
		};

		expect(
			saveGameProgress(
				{
					items,
					quest: { stepIndex: 1, stepProgress: 0 },
					questLines,
					roster,
					learnedArtIds,
					seenArtIds,
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: ['practice_spar']
				},
				storage
			)
		).toBe(true);

		const parsed = JSON.parse(storage.getItem(GAME_SAVE_KEY) ?? '{}');
		expect(Object.keys(parsed).sort()).toEqual([
			'artMastery',
			'cultivation',
			'firstWinsClaimed',
			'items',
			'learnedArtIds',
			'quest',
			'questLines',
			'roster',
			'seenArtIds'
		]);
		expect(parsed.version).toBeUndefined();
		expect(parsed.items.version).toBe(1);
		expect(parsed.items.inventory.lesser_healing_pill).toBe(9);
		expect(parsed.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(parsed.questLines).toEqual(questLines);
		expect(parsed.roster).toEqual(roster);
		expect(parsed.learnedArtIds).toEqual(learnedArtIds);
		expect(parsed.seenArtIds).toEqual(seenArtIds);
		expect(parsed.firstWinsClaimed).toEqual(['practice_spar']);
		expect(storage.getItem(LEGACY_V5_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_V4_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_V3_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_V2_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_ITEM_SAVE_KEY)).toBeNull();

		const loaded = loadGameProgress(storage);
		expect(loaded.items.inventory.lesser_healing_pill).toBe(9);
		expect(loaded.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(loaded.questLines).toEqual(questLines);
		expect(loaded.roster).toEqual(roster);
		expect(loaded.learnedArtIds).toEqual(['stone_palm']);
		expect(loaded.seenArtIds).toEqual(['sect_sword_form', 'stone_palm']);
		expect(loaded.firstWinsClaimed).toEqual(['practice_spar']);
	});

	it('round-trips equipped second arts that no manual taught', () => {
		const storage = createMemoryStorage();
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);
		for (const [discipleId, artId] of [
			['hero', 'pine_wind_sword'],
			['lu', 'breaking_sabre'],
			['mei', 'flying_locust_stones'],
			['shi', 'drifting_wind_staff'],
			['tao', 'wandering_dragon_spear']
		] as const) {
			expect(equipArt(state, discipleId, artId).accepted, artId).toBe(true);
		}
		expect(inspectArt(state, 'pine_wind_sword').accepted).toBe(true);

		expect(saveGameProgress(progressOf(state), storage)).toBe(true);
		const loaded = loadGameProgress(storage);

		expect(loaded.roster).toEqual(state.roster);
		expect(loaded.learnedArtIds).toEqual([]);
		expect(loaded.seenArtIds).toEqual(['sect_sword_form', 'pine_wind_sword', 'sect_breathing']);
	});

	it('normalizes roster order and drops non-roster fields on write', () => {
		const storage = createMemoryStorage();
		const reversedWithExtras = [...cloneRoster(FULL_ROSTER)]
			.reverse()
			.map((entry, index) =>
				index === 0 ? { ...entry, cell: { x: 1, z: 1 }, health: 99 } : entry
			) as RosterEntry[];

		expect(
			saveGameProgress(
				{
					items: createStarterItemProgress(),
					quest: { stepIndex: 1, stepProgress: 0 },
					questLines: freshQuestLines(),
					roster: reversedWithExtras,
					learnedArtIds: [],
					seenArtIds: [...HERO_SEEN_ART_IDS],
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: []
				},
				storage
			)
		).toBe(true);

		const stored = JSON.parse(storage.getItem(GAME_SAVE_KEY) ?? '{}');
		expect(stored.roster).toEqual(cloneRoster(FULL_ROSTER));
		for (const entry of stored.roster) {
			expect(Object.keys(entry).sort()).toEqual(['discipleId', 'externalArtId', 'internalArtId']);
		}
		expect(stored.roster).not.toContainEqual(expect.objectContaining({ cell: expect.anything() }));
	});

	it('ignores inherited toJSON when normalizing roster entries', () => {
		const storage = createMemoryStorage();
		const [hero, lu] = cloneRoster(FULL_ROSTER);
		// JSON.stringify would call this inherited hook and strip Lu's arts before validation.
		const tamperedLu = Object.assign(Object.create({ toJSON: () => ({ discipleId: 'lu' }) }), lu);

		expect(
			saveGameProgress(
				{
					items: createStarterItemProgress(),
					quest: { stepIndex: 1, stepProgress: 0 },
					questLines: freshQuestLines(),
					roster: [hero, tamperedLu] as RosterEntry[],
					learnedArtIds: [],
					seenArtIds: [...HERO_SEEN_ART_IDS],
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: []
				},
				storage
			)
		).toBe(true);

		const stored = JSON.parse(storage.getItem(GAME_SAVE_KEY) ?? '{}');
		expect(stored.roster).toEqual(cloneRoster(FULL_ROSTER).slice(0, 2));
	});

	it('loads and normalizes saved progress at a later step', () => {
		const items = starterItemsJson();
		items.inventory = { lesser_healing_pill: 1, not_real: 50 };
		items.equipment = { weapon: null, robe: null, accessory: null };
		items.quickSlots = { 1: 'lesser_healing_pill', 2: null, 3: null };
		items.rewardSeed = 4;
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({
				items,
				quest: { stepIndex: 1, stepProgress: 0 },
				questLines: freshQuestLines(),
				roster: [
					{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'iron_body' },
					{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' }
				],
				learnedArtIds: ['stone_palm', 'iron_body'],
				seenArtIds: [],
				cultivation: 0,
				artMastery: {},
				firstWinsClaimed: []
			})
		});

		const progress = loadGameProgress(storage);

		expect(progress.items.inventory).toEqual({ lesser_healing_pill: 1 });
		expect(progress.items.quickSlots[1]).toBe('lesser_healing_pill');
		expect(progress.items.rewardSeed).toBe(4);
		expect(progress.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		// Saved arts survive, and entries come back in catalog order regardless of save order.
		expect(progress.roster).toEqual([
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' },
			{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'iron_body' }
		]);
		expect(progress.learnedArtIds).toEqual(['stone_palm', 'iron_body']);
	});

	it('restores a completed quest with the full roster', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(
				validSave({
					quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
					roster: cloneRoster(FULL_ROSTER)
				})
			)
		});

		const progress = loadGameProgress(storage);
		expect(progress.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(progress.roster).toEqual(cloneRoster(FULL_ROSTER));
	});

	it('dedupes and orders catalog art IDs while dropping unknown ones', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(
				validSave({
					learnedArtIds: ['stone_palm', 'not_real', 'stone_palm', 'sect_sword_form', 7],
					seenArtIds: ['stone_palm', 'sect_sword_form', 'sect_breathing', 'nope', null],
					firstWinsClaimed: ['practice_spar', 'not_an_encounter', 'first_day_spar', 'practice_spar']
				})
			)
		});

		const progress = loadGameProgress(storage);
		expect(progress.learnedArtIds).toEqual(['sect_sword_form', 'stone_palm']);
		expect(progress.seenArtIds).toEqual(['sect_sword_form', 'stone_palm', 'sect_breathing']);
		// Claims validate as catalog encounters regardless of whether they still pay a first win.
		expect(progress.firstWinsClaimed).toEqual(['first_day_spar', 'practice_spar']);
	});

	it('restores the first wins of every practice grade in order', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(
				validSave({
					firstWinsClaimed: [
						'practice_spar_5',
						'practice_spar_2',
						'practice_spar',
						'practice_spar_1',
						'practice_spar_6'
					]
				})
			)
		});

		expect(loadGameProgress(storage).firstWinsClaimed).toEqual([
			'practice_spar',
			'practice_spar_2',
			'practice_spar_5'
		]);
	});

	it('keeps seen catalog arts without requiring the sect to know them', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(
				validSave({ seenArtIds: ['willow_darts', 'monk_staff', 'not_real'] })
			)
		});

		expect(loadGameProgress(storage).seenArtIds).toEqual(['willow_darts', 'monk_staff']);
	});

	it('accepts a claimed first-day spar even though it has no first-win rewards', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ firstWinsClaimed: ['first_day_spar'] }))
		});

		expect(loadGameProgress(storage).firstWinsClaimed).toEqual(['first_day_spar']);
	});

	it('rejects missing or non-array progression arrays to fresh progress', () => {
		for (const field of ['learnedArtIds', 'seenArtIds', 'firstWinsClaimed']) {
			const missing = validSave();
			delete missing[field];
			expectFreshStart(
				loadGameProgress(createMemoryStorage({ [GAME_SAVE_KEY]: JSON.stringify(missing) }))
			);

			for (const badValue of [null, 'sect_sword_form', 3, { 0: 'sect_sword_form' }]) {
				const invalid = validSave({ [field]: badValue });
				expectFreshStart(
					loadGameProgress(createMemoryStorage({ [GAME_SAVE_KEY]: JSON.stringify(invalid) }))
				);
			}
		}
	});

	it('rejects mastery of an art the sect does not know', () => {
		const load = (overrides: Record<string, unknown>) =>
			loadGameProgress(
				createMemoryStorage({ [GAME_SAVE_KEY]: JSON.stringify(validSave(overrides)) })
			);
		expectFreshStart(load({ artMastery: { stone_palm: 10 } }));

		const learned = load({ artMastery: { stone_palm: 10 }, learnedArtIds: ['stone_palm'] });
		expect(learned.artMastery).toEqual({ stone_palm: 10 });
	});

	it('rejects a roster whose equipped art is absent from the derived library', () => {
		const unknownEquip = validSave({
			roster: [
				{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
				{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'flowing_cloud_steps' }
			]
		});
		expectFreshStart(
			loadGameProgress(createMemoryStorage({ [GAME_SAVE_KEY]: JSON.stringify(unknownEquip) }))
		);

		const learnedEquip = validSave({
			roster: [
				{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
				{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'flowing_cloud_steps' }
			],
			learnedArtIds: ['stone_palm']
		});
		const progress = loadGameProgress(
			createMemoryStorage({ [GAME_SAVE_KEY]: JSON.stringify(learnedEquip) })
		);
		expect(progress.roster[1].externalArtId).toBe('stone_palm');
		expect(progress.learnedArtIds).toEqual(['stone_palm']);
	});

	// Its mastery stages 1 and 2 would otherwise read as levels 1 and 2.
	it('ignores the v5 save key without migrating it', () => {
		const storage = createMemoryStorage({
			[LEGACY_V5_SAVE_KEY]: JSON.stringify(validSave({ quest: { stepIndex: 3, stepProgress: 0 } }))
		});

		expectFreshStart(loadGameProgress(storage));
		expect(storage.getItem(LEGACY_V5_SAVE_KEY)).not.toBeNull();
	});

	it('ignores the v4 save key without migrating it', () => {
		const storage = createMemoryStorage({
			[LEGACY_V4_SAVE_KEY]: JSON.stringify(validSave({ quest: { stepIndex: 3, stepProgress: 0 } }))
		});

		expectFreshStart(loadGameProgress(storage));
		expect(storage.getItem(LEGACY_V4_SAVE_KEY)).not.toBeNull();
	});

	it('ignores the v3 save key without migrating it', () => {
		const storage = createMemoryStorage({
			[LEGACY_V3_SAVE_KEY]: JSON.stringify(validSave({ quest: { stepIndex: 3, stepProgress: 0 } }))
		});

		expectFreshStart(loadGameProgress(storage));
		expect(storage.getItem(LEGACY_V3_SAVE_KEY)).not.toBeNull();
	});

	it('ignores the v2 save key without migrating it', () => {
		const storage = createMemoryStorage({
			[LEGACY_V2_SAVE_KEY]: JSON.stringify({
				items: starterItemsJson(),
				quest: { stepIndex: 3, stepProgress: 0 }
			})
		});

		expectFreshStart(loadGameProgress(storage));
		expect(storage.getItem(LEGACY_V2_SAVE_KEY)).not.toBeNull();
	});

	it('ignores the legacy v1 item key entirely', () => {
		const legacyItems = starterItemsJson();
		legacyItems.inventory = { lesser_qi_pill: 9 };
		const storage = createMemoryStorage({
			[LEGACY_ITEM_SAVE_KEY]: JSON.stringify(legacyItems)
		});

		expectFreshStart(loadGameProgress(storage));
	});

	it('falls back to fresh progress when JSON is invalid', () => {
		expectFreshStart(loadGameProgress(createMemoryStorage({ [GAME_SAVE_KEY]: '{' })));
	});

	it('discards the whole save when the quest half is missing or invalid', () => {
		const items = starterItemsJson();
		items.inventory = { lesser_healing_pill: 9 };
		const roster = cloneRoster(FULL_ROSTER);

		const missingQuest = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ quest: undefined, items, roster }))
		});
		expectFreshStart(loadGameProgress(missingQuest));

		const invalidQuest = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ quest: { stepIndex: 99, stepProgress: 0 } }))
		});
		expectFreshStart(loadGameProgress(invalidQuest));

		const mismatchedProgress = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ quest: { stepIndex: 0, stepProgress: 3 } }))
		});
		expectFreshStart(loadGameProgress(mismatchedProgress));
	});

	it('discards the whole save when the items half is missing', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ items: undefined }))
		});

		expectFreshStart(loadGameProgress(storage));
	});

	it('discards the whole save when item data fails structural validation', () => {
		const wrongVersion = starterItemsJson();
		wrongVersion.version = 2;
		const badVersion = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ items: wrongVersion }))
		});
		expectFreshStart(loadGameProgress(badVersion));

		const missingSections = starterItemsJson();
		delete missingSections.quickSlots;
		const badSections = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify(validSave({ items: missingSections }))
		});
		expectFreshStart(loadGameProgress(badSections));
	});

	it('discards the whole save when the roster is missing or malformed', () => {
		const malformed: Record<string, unknown>[] = [
			{ roster: undefined },
			{ roster: [] },
			{ roster: 'hero' },
			{ roster: [null] },
			{
				roster: [
					{ discipleId: 'nobody', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' }
				]
			},
			{
				roster: [
					{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' },
					{ discipleId: 'hero', externalArtId: 'willow_darts', internalArtId: 'iron_body' }
				]
			},
			{
				roster: [
					{ discipleId: 'hero', externalArtId: 'sect_breathing', internalArtId: 'iron_body' }
				]
			},
			{
				roster: [
					{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_sword_form' }
				]
			},
			{
				roster: [
					{ discipleId: 'mei', externalArtId: 'willow_darts', internalArtId: 'flowing_cloud_steps' }
				]
			}
		];

		for (const invalid of malformed) {
			const storage = createMemoryStorage({
				[GAME_SAVE_KEY]: JSON.stringify(validSave(invalid))
			});
			expectFreshStart(loadGameProgress(storage));
		}
	});

	it('discards the whole save when a quest line is missing or invalid', () => {
		for (const lineId of [
			'mei_darts',
			'shi_spar',
			'lan_medicine',
			'tao_pair_spar',
			'bandits_at_the_gate'
		] as const) {
			expectFreshStart(
				loadGameProgress(
					createMemoryStorage({
						[GAME_SAVE_KEY]: JSON.stringify(validSave({ questLines: questLinesWithout(lineId) }))
					})
				)
			);
		}

		for (const badLines of [
			undefined,
			[],
			'lines',
			{ ...freshQuestLines(), mei_darts: { stepIndex: 0, stepProgress: 3 } },
			{ ...freshQuestLines(), bandits_at_the_gate: { stepIndex: 5, stepProgress: 0 } },
			{ ...freshQuestLines(), lan_medicine: 'lost' },
			{ ...freshQuestLines(), tao_pair_spar: { stepIndex: 0, stepProgress: -1 } }
		]) {
			expectFreshStart(
				loadGameProgress(
					createMemoryStorage({
						[GAME_SAVE_KEY]: JSON.stringify(validSave({ questLines: badLines }))
					})
				)
			);
		}
	});

	it('projects only persistent state through progressOf', () => {
		const state = createInitialGameState();
		state.overlay = 'arts';
		state.itemFeedback = 'Equipped';
		state.itemFeedbackRemaining = 2;
		state.learnedArtIds = ['stone_palm'];
		state.seenArtIds = ['sect_sword_form', 'stone_palm'];
		state.firstWinsClaimed = ['practice_spar'];

		const progress = progressOf(state);
		expect(Object.keys(progress).sort()).toEqual([
			'artMastery',
			'cultivation',
			'firstWinsClaimed',
			'items',
			'learnedArtIds',
			'quest',
			'questLines',
			'roster',
			'seenArtIds'
		]);
		expect(progress.quest).toEqual(state.quest);
		expect(progress.questLines).toEqual(state.questLines);
		expect(progress.learnedArtIds).toEqual(['stone_palm']);
		expect(progress.seenArtIds).toEqual(['sect_sword_form', 'stone_palm']);
		expect(progress.firstWinsClaimed).toEqual(['practice_spar']);
	});

	it('copies persistent records and arrays so later state mutations cannot rewrite progress', () => {
		const state = createInitialGameState();
		const progress = progressOf(state);

		state.items.inventory.lesser_healing_pill = 1;
		state.quest.stepIndex = 99;
		state.questLines.mei_darts.stepIndex = 99;
		state.roster[0] = { ...state.roster[0], externalArtId: 'willow_darts' };
		state.learnedArtIds.push('stone_palm');
		state.seenArtIds.push('stone_palm');
		state.firstWinsClaimed.push('practice_spar');

		expect(progress.items.inventory.lesser_healing_pill).toBe(3);
		expect(progress.quest).toEqual({ stepIndex: 0, stepProgress: 0 });
		expect(progress.questLines).toEqual(freshQuestLines());
		expect(progress.roster[0].externalArtId).toBe('sect_sword_form');
		expect(progress.learnedArtIds).toEqual([]);
		expect(progress.seenArtIds).toEqual(HERO_SEEN_ART_IDS);
		expect(progress.firstWinsClaimed).toEqual([]);
	});

	it('returns false when storage writes fail', () => {
		const storage = createMemoryStorage();
		storage.setItem = () => {
			throw new Error('quota');
		};

		expect(
			saveGameProgress(
				{
					items: createStarterItemProgress(),
					quest: { stepIndex: 0, stepProgress: 0 },
					questLines: freshQuestLines(),
					roster: heroRoster(),
					learnedArtIds: [],
					seenArtIds: [...HERO_SEEN_ART_IDS],
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: []
				},
				storage
			)
		).toBe(false);
	});

	it('handles inaccessible default browser storage', () => {
		const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

		Object.defineProperty(globalThis, 'window', {
			configurable: true,
			get() {
				return {
					get localStorage() {
						throw new Error('SecurityError');
					}
				};
			}
		});

		try {
			expectFreshStart(loadGameProgress());
			expect(
				saveGameProgress({
					items: createStarterItemProgress(),
					quest: { stepIndex: 0, stepProgress: 0 },
					questLines: freshQuestLines(),
					roster: heroRoster(),
					learnedArtIds: [],
					seenArtIds: [...HERO_SEEN_ART_IDS],
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: []
				})
			).toBe(false);
		} finally {
			if (originalWindow) {
				Object.defineProperty(globalThis, 'window', originalWindow);
			} else {
				delete (globalThis as { window?: Window }).window;
			}
		}
	});
});

describe('audio settings save adapter', () => {
	it('returns the defaults when the key is missing or storage is empty', () => {
		expect(loadAudioSettings(createMemoryStorage())).toEqual(DEFAULT_AUDIO_SETTINGS);
	});

	it('returns the defaults for malformed or non-record payloads', () => {
		for (const raw of ['not json', '[]', 'null', '42', '"muted"']) {
			expect(loadAudioSettings(createMemoryStorage({ [AUDIO_SETTINGS_KEY]: raw }))).toEqual(
				DEFAULT_AUDIO_SETTINGS
			);
		}
	});

	it('validates muted and clamps volume field by field', () => {
		const storage = createMemoryStorage({
			[AUDIO_SETTINGS_KEY]: JSON.stringify({ muted: true, volume: 1.7 })
		});
		expect(loadAudioSettings(storage)).toEqual({ muted: true, volume: 1 });
		expect(
			loadAudioSettings(
				createMemoryStorage({ [AUDIO_SETTINGS_KEY]: JSON.stringify({ muted: true, volume: -0.5 }) })
			)
		).toEqual({ muted: true, volume: 0 });
		expect(
			loadAudioSettings(
				createMemoryStorage({
					[AUDIO_SETTINGS_KEY]: JSON.stringify({ muted: 'yes', volume: Number.NaN })
				})
			)
		).toEqual(DEFAULT_AUDIO_SETTINGS);
		expect(
			loadAudioSettings(
				createMemoryStorage({
					[AUDIO_SETTINGS_KEY]: JSON.stringify({ muted: false, volume: 'loud' })
				})
			)
		).toEqual({ muted: false, volume: DEFAULT_AUDIO_SETTINGS.volume });
	});

	it('round-trips settings through the dedicated key', () => {
		const storage = createMemoryStorage();

		expect(saveAudioSettings({ muted: true, volume: 0.35 }, storage)).toBe(true);
		expect(JSON.parse(storage.getItem(AUDIO_SETTINGS_KEY) ?? '{}')).toEqual({
			muted: true,
			volume: 0.35
		});
		expect(loadAudioSettings(storage)).toEqual({ muted: true, volume: 0.35 });
		expect(storage.getItem(GAME_SAVE_KEY)).toBeNull();
	});

	it('normalizes on write so stored values always parse', () => {
		const storage = createMemoryStorage();

		expect(saveAudioSettings({ muted: 'truthy' as unknown as boolean, volume: 9 }, storage)).toBe(
			true
		);
		expect(loadAudioSettings(storage)).toEqual({ muted: false, volume: 1 });
	});

	it('tolerates a throwing storage on both read and write', () => {
		const throwing: Storage = {
			get length() {
				return 0;
			},
			clear() {},
			getItem() {
				throw new Error('SecurityError');
			},
			key() {
				return null;
			},
			removeItem() {},
			setItem() {
				throw new Error('QuotaExceededError');
			}
		};

		expect(loadAudioSettings(throwing)).toEqual(DEFAULT_AUDIO_SETTINGS);
		expect(saveAudioSettings({ muted: true, volume: 0.2 }, throwing)).toBe(false);
	});

	it('keeps the audio key independent of the gameplay progress key', () => {
		const storage = createMemoryStorage();
		expect(
			saveGameProgress(
				{
					items: createStarterItemProgress(),
					quest: { stepIndex: 1, stepProgress: 0 },
					questLines: freshQuestLines(),
					roster: heroRoster(),
					learnedArtIds: [],
					seenArtIds: [...HERO_SEEN_ART_IDS],
					cultivation: 0,
					artMastery: {},
					firstWinsClaimed: []
				},
				storage
			)
		).toBe(true);
		expect(saveAudioSettings({ muted: true, volume: 0 }, storage)).toBe(true);

		expect(storage.getItem(GAME_SAVE_KEY)).not.toContain('muted');
		expect(JSON.parse(storage.getItem(AUDIO_SETTINGS_KEY) ?? '{}')).toEqual({
			muted: true,
			volume: 0
		});
		// A corrupt audio payload never touches gameplay progress.
		storage.setItem(AUDIO_SETTINGS_KEY, '{broken');
		const progress = loadGameProgress(storage);
		expect(progress.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(progress.roster).toEqual(heroRoster());
	});
});

describe('language setting', () => {
	it('follows the browser until the player picks a language', () => {
		const storage = createMemoryStorage();
		expect(loadLocale(['ja-JP', 'en'], storage)).toBe('ja');
		expect(saveLocale('zh', storage)).toBe(true);
		expect(loadLocale(['ja-JP', 'en'], storage)).toBe('zh');
		expect(storage.getItem(GAME_SAVE_KEY)).toBeNull();
	});

	it('ignores a stored language the game does not have', () => {
		expect(loadLocale(['en-US'], createMemoryStorage({ [LOCALE_KEY]: 'fr' }))).toBe('en');
	});
});
