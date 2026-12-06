import { describe, expect, it } from 'vitest';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import {
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	cloneRoster,
	type RosterEntry
} from '$lib/game/simulation/battle/squadContent';
import { QUEST_STEPS } from '$lib/game/simulation/villageContent';
import { GAME_SAVE_KEY, loadGameProgress, saveGameProgress } from './save';

const LEGACY_V2_SAVE_KEY = 'cassiopeia.gameProgress.v2';
const LEGACY_ITEM_SAVE_KEY = 'cassiopeia.itemProgress.v1';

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

function expectFreshStart(progress: ReturnType<typeof loadGameProgress>): void {
	expect(progress.items.inventory.lesser_healing_pill).toBe(3);
	expect(progress.items.equipment.weapon).toBe('training_sword');
	expect(progress.quest).toEqual({ stepIndex: 0, stepProgress: 0 });
	expect(progress.roster).toEqual(heroRoster());
}

describe('game progress save adapter', () => {
	it('loads the starter kit and hero roster when storage is empty', () => {
		expectFreshStart(loadGameProgress(createMemoryStorage()));
	});

	it('round-trips items, quest and roster through the v3 key', () => {
		const storage = createMemoryStorage();
		const items = createStarterItemProgress();
		items.inventory.lesser_healing_pill = 9;
		const roster = cloneRoster(FULL_ROSTER);
		roster[1] = { ...roster[1], externalArtId: 'willow_darts' };

		expect(
			saveGameProgress({ items, quest: { stepIndex: 1, stepProgress: 0 }, roster }, storage)
		).toBe(true);

		const parsed = JSON.parse(storage.getItem(GAME_SAVE_KEY) ?? '{}');
		expect(Object.keys(parsed).sort()).toEqual(['items', 'quest', 'roster']);
		expect(parsed.version).toBeUndefined();
		expect(parsed.items.version).toBe(1);
		expect(parsed.items.inventory.lesser_healing_pill).toBe(9);
		expect(parsed.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(parsed.roster).toEqual(roster);
		expect(storage.getItem(LEGACY_V2_SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_ITEM_SAVE_KEY)).toBeNull();

		const loaded = loadGameProgress(storage);
		expect(loaded.items.inventory.lesser_healing_pill).toBe(9);
		expect(loaded.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		expect(loaded.roster).toEqual(roster);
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
					roster: reversedWithExtras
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
					roster: [hero, tamperedLu] as RosterEntry[]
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
				roster: [
					{ discipleId: 'lu', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' },
					{ discipleId: 'hero', externalArtId: 'willow_darts', internalArtId: 'sect_breathing' }
				]
			})
		});

		const progress = loadGameProgress(storage);

		expect(progress.items.inventory).toEqual({ lesser_healing_pill: 1 });
		expect(progress.items.quickSlots[1]).toBe('lesser_healing_pill');
		expect(progress.items.rewardSeed).toBe(4);
		expect(progress.quest).toEqual({ stepIndex: 1, stepProgress: 0 });
		// Saved arts survive, and entries come back in catalog order regardless of save order.
		expect(progress.roster).toEqual([
			{ discipleId: 'hero', externalArtId: 'willow_darts', internalArtId: 'sect_breathing' },
			{ discipleId: 'lu', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' }
		]);
	});

	it('restores a completed quest with the full roster', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({
				items: starterItemsJson(),
				quest: { stepIndex: QUEST_STEPS.length, stepProgress: 0 },
				roster: cloneRoster(FULL_ROSTER)
			})
		});

		const progress = loadGameProgress(storage);
		expect(progress.quest).toEqual({ stepIndex: QUEST_STEPS.length, stepProgress: 0 });
		expect(progress.roster).toEqual(cloneRoster(FULL_ROSTER));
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
			[GAME_SAVE_KEY]: JSON.stringify({ items, roster })
		});
		expectFreshStart(loadGameProgress(missingQuest));

		const invalidQuest = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({
				items,
				quest: { stepIndex: 99, stepProgress: 0 },
				roster
			})
		});
		expectFreshStart(loadGameProgress(invalidQuest));

		const mismatchedProgress = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({
				items,
				quest: { stepIndex: 0, stepProgress: 3 },
				roster
			})
		});
		expectFreshStart(loadGameProgress(mismatchedProgress));
	});

	it('discards the whole save when the items half is missing', () => {
		const storage = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({
				quest: { stepIndex: 1, stepProgress: 0 },
				roster: cloneRoster(FULL_ROSTER)
			})
		});

		expectFreshStart(loadGameProgress(storage));
	});

	it('discards the whole save when item data fails structural validation', () => {
		const validQuest = { stepIndex: 1, stepProgress: 0 };
		const roster = cloneRoster(FULL_ROSTER);

		const wrongVersion = starterItemsJson();
		wrongVersion.version = 2;
		const badVersion = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({ items: wrongVersion, quest: validQuest, roster })
		});
		expectFreshStart(loadGameProgress(badVersion));

		const missingSections = starterItemsJson();
		delete missingSections.quickSlots;
		const badSections = createMemoryStorage({
			[GAME_SAVE_KEY]: JSON.stringify({ items: missingSections, quest: validQuest, roster })
		});
		expectFreshStart(loadGameProgress(badSections));
	});

	it('discards the whole save when the roster is missing or malformed', () => {
		const valid = { items: starterItemsJson(), quest: { stepIndex: 4, stepProgress: 0 } };
		const malformed: Record<string, unknown>[] = [
			{},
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
				[GAME_SAVE_KEY]: JSON.stringify({ ...valid, ...invalid })
			});
			expectFreshStart(loadGameProgress(storage));
		}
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
					roster: heroRoster()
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
					roster: heroRoster()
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
