import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import {
	assignQuickSlot,
	createHudInventorySnapshot,
	createStarterItemProgress,
	derivePlayerItemStats,
	equipItem,
	formatReward,
	grantItem,
	grantVictoryReward,
	isItemProgressSave,
	ITEM_CATALOG,
	normalizeItemProgress,
	reconcileBattlePills,
	REWARD_TABLE
} from './items';
import type { ArtId, ItemProgress } from './types';

describe('item system rules', () => {
	it('creates the approved starter kit', () => {
		const progress = createStarterItemProgress();

		expect(progress.inventory.lesser_healing_pill).toBe(3);
		expect(progress.inventory.lesser_qi_pill).toBe(2);
		expect(progress.inventory.training_sword).toBe(1);
		expect(progress.inventory.linen_training_robe).toBe(1);
		expect(progress.equipment.weapon).toBe('training_sword');
		expect(progress.equipment.robe).toBe('linen_training_robe');
		expect(progress.equipment.accessory).toBeNull();
		expect(progress.quickSlots[1]).toBe('lesser_healing_pill');
		expect(progress.quickSlots[2]).toBe('lesser_qi_pill');
		expect(progress.quickSlots[3]).toBeNull();
	});

	it('derives player stats from equipped gear', () => {
		const progress = createStarterItemProgress();

		expect(derivePlayerItemStats(progress)).toEqual({
			maxHealthBonus: 10,
			maxQiBonus: 0,
			powerBonus: 2
		});
	});

	it('normalizes invalid save data against the current catalog', () => {
		const raw = {
			version: 1,
			inventory: {
				lesser_healing_pill: 1,
				not_real: 99,
				training_sword: -2,
				tempered_practice_sword: 1
			},
			equipment: {
				weapon: 'tempered_practice_sword',
				robe: 'training_sword',
				accessory: 'not_real'
			},
			quickSlots: {
				1: 'lesser_healing_pill',
				2: 'training_sword',
				3: 'not_real'
			},
			rewardSeed: 0,
			lastReward: {
				itemId: 'lesser_qi_pill',
				count: 2
			}
		};

		const normalized = normalizeItemProgress(raw);

		expect(normalized.inventory).toEqual({
			lesser_healing_pill: 1,
			tempered_practice_sword: 1
		});
		expect(normalized.equipment.weapon).toBe('tempered_practice_sword');
		expect(normalized.equipment.robe).toBeNull();
		expect(normalized.equipment.accessory).toBeNull();
		expect(normalized.quickSlots[1]).toBe('lesser_healing_pill');
		expect(normalized.quickSlots[2]).toBeNull();
		expect(normalized.quickSlots[3]).toBeNull();
		expect(normalized.rewardSeed).toBe(1);
		expect(normalized.lastReward).toEqual({ itemId: 'lesser_qi_pill', count: 2 });
	});

	it('falls back to the starter kit for unusable save data', () => {
		const normalized = normalizeItemProgress({ version: 99, inventory: null });

		expect(normalized.inventory.lesser_healing_pill).toBe(3);
		expect(normalized.equipment.weapon).toBe('training_sword');
	});

	it('falls back to the starter kit when required save sections are missing', () => {
		const normalized = normalizeItemProgress({ version: 1 });

		expect(normalized).toEqual(createStarterItemProgress());
	});

	it('marks only structurally complete v1 saves as restorable item progress', () => {
		expect(isItemProgressSave(createStarterItemProgress())).toBe(true);
		expect(
			isItemProgressSave({
				version: 1,
				inventory: { not_real: 9 },
				equipment: { weapon: 'not_real' },
				quickSlots: {},
				rewardSeed: 0
			})
		).toBe(true);
		expect(isItemProgressSave({ ...createStarterItemProgress(), version: 2 })).toBe(false);
		expect(isItemProgressSave({ version: 1 })).toBe(false);
		expect(isItemProgressSave('starter')).toBe(false);
	});

	it('labels the charm battle qi effect as not yet active', () => {
		expect(ITEM_CATALOG.jade_breathing_charm.description).toMatch(
			/battle qi effect is not yet active/i
		);
	});

	it('drops non-safe saved counts without losing valid entries', () => {
		const normalized = normalizeItemProgress({
			version: 1,
			inventory: {
				lesser_healing_pill: 9007199254740992,
				lesser_qi_pill: 2,
				training_sword: 1.9
			},
			equipment: { weapon: 'training_sword', robe: null, accessory: null },
			quickSlots: { 1: 'lesser_healing_pill', 2: 'lesser_qi_pill', 3: null },
			rewardSeed: 7,
			lastReward: null
		});

		expect(normalized.inventory).toEqual({ lesser_qi_pill: 2, training_sword: 1 });
		expect(normalized.quickSlots[1]).toBeNull();
		expect(normalized.quickSlots[2]).toBe('lesser_qi_pill');
	});

	it('reconciles spent battle pills and clears depleted quick slots', () => {
		const progress = createStarterItemProgress();
		progress.quickSlots[3] = 'lesser_healing_pill';

		reconcileBattlePills(progress, { lesser_healing_pill: 1, lesser_qi_pill: 0 });

		expect(progress.inventory.lesser_healing_pill).toBe(1);
		expect(progress.inventory.lesser_qi_pill).toBeUndefined();
		expect(progress.quickSlots[1]).toBe('lesser_healing_pill');
		expect(progress.quickSlots[2]).toBeNull();
		expect(progress.quickSlots[3]).toBe('lesser_healing_pill');
	});

	it('equips valid gear and rejects invalid equipment requests', () => {
		const progress = createStarterItemProgress();
		progress.inventory.tempered_practice_sword = 1;

		expect(english(equipItem(progress, 'tempered_practice_sword'))).toBe(
			'Equipped Tempered Practice Sword'
		);
		expect(progress.equipment.weapon).toBe('tempered_practice_sword');

		expect(english(equipItem(progress, 'lesser_healing_pill'))).toBe(
			'Lesser Healing Pill cannot be equipped'
		);
		expect(progress.equipment.weapon).toBe('tempered_practice_sword');
	});

	it('assigns only consumables to quick slots', () => {
		const progress = createStarterItemProgress();

		expect(english(assignQuickSlot(progress, 3, 'lesser_qi_pill'))).toBe(
			'Assigned Lesser Qi Pill to slot 3'
		);
		expect(progress.quickSlots[3]).toBe('lesser_qi_pill');

		expect(english(assignQuickSlot(progress, 1, 'training_sword'))).toBe(
			'Training Sword cannot be assigned'
		);
		expect(progress.quickSlots[1]).toBe('lesser_healing_pill');

		expect(english(assignQuickSlot(progress, 2, null))).toBe('Cleared slot 2');
		expect(progress.quickSlots[2]).toBeNull();
	});

	it('rejects quick-slot assignments the inventory cannot back', () => {
		const progress = createStarterItemProgress();
		progress.inventory.lesser_qi_pill = 0;

		expect(english(assignQuickSlot(progress, 3, 'lesser_qi_pill'))).toBe(
			'Lesser Qi Pill is unavailable'
		);
		expect(progress.quickSlots[3]).toBeNull();
	});

	it('grants items through the shared inventory increment', () => {
		const progress = createStarterItemProgress();

		grantItem(progress, 'lesser_healing_pill', 2);
		expect(progress.inventory.lesser_healing_pill).toBe(5);

		grantItem(progress, 'jade_breathing_charm', 1);
		expect(progress.inventory.jade_breathing_charm).toBe(1);
	});

	it('pins the starter seed reward used by the browser victory journey', () => {
		expect(grantVictoryReward(createStarterItemProgress())).toEqual({
			itemId: 'reinforced_training_robe',
			count: 1
		});
	});

	it('grants deterministic victory rewards and formats reward feedback', () => {
		const first = createStarterItemProgress();
		const second: ItemProgress = {
			...createStarterItemProgress(),
			rewardSeed: first.rewardSeed
		};

		const firstReward = grantVictoryReward(first);
		const secondReward = grantVictoryReward(second);

		expect(firstReward).toEqual(secondReward);
		expect(first.lastReward).toEqual(firstReward);
		expect(first.rewardSeed).toBe(second.rewardSeed);
		expect(english(formatReward(firstReward))).toMatch(/x[12]$/);
		expect(first.inventory[firstReward.itemId]).toBeGreaterThanOrEqual(firstReward.count);
	});

	it('authors the Stone Palm manual without a use effect, slot or random reward', () => {
		const manual = ITEM_CATALOG.manual_stone_palm;

		expect(manual.name).toBe('Manual: Stone Palm');
		expect(manual.kind).toBe('manual');
		expect(manual.teachesArtId).toBe('stone_palm');
		expect(manual.consumable).toBeUndefined();
		expect(manual.equipmentSlot).toBeUndefined();
		expect(manual.stats).toBeUndefined();
		expect(REWARD_TABLE.some((reward) => reward.itemId === 'manual_stone_palm')).toBe(false);
	});

	it('authors the Jade Coin currency and the Still Lake manual, both outside the random reward', () => {
		expect(ITEM_CATALOG.jade_coin).toMatchObject({
			name: 'Jade Coin',
			kind: 'currency'
		});
		expect(ITEM_CATALOG.jade_coin.consumable).toBeUndefined();
		expect(ITEM_CATALOG.jade_coin.equipmentSlot).toBeUndefined();
		expect(ITEM_CATALOG.jade_coin.stats).toBeUndefined();
		expect(ITEM_CATALOG.manual_still_lake).toMatchObject({
			name: 'Manual: Still Lake Method',
			kind: 'manual',
			teachesArtId: 'still_lake_method'
		});
		expect(REWARD_TABLE.some((reward) => reward.itemId === 'jade_coin')).toBe(false);
		expect(REWARD_TABLE.some((reward) => reward.itemId === 'manual_still_lake')).toBe(false);
	});

	it('projects owned currency into its own section without touching consumables', () => {
		const progress = createStarterItemProgress();
		grantItem(progress, 'jade_coin', 50);

		const snapshot = createHudInventorySnapshot(progress, new Set<ArtId>(), null);
		expect(snapshot.currency).toEqual([
			{
				itemId: 'jade_coin',
				name: 'Jade Coin',
				shortName: 'Coin',
				kind: 'currency',
				description: 'Jade currency traded with the village.',
				count: 50,
				equipmentSlot: null,
				isEquipped: false
			}
		]);
		expect(snapshot.consumables.every((item) => item.kind === 'consumable')).toBe(true);
		expect(snapshot.currency.every((item) => item.kind === 'currency')).toBe(true);

		const empty = createHudInventorySnapshot(createStarterItemProgress(), new Set<ArtId>(), null);
		expect(empty.currency).toEqual([]);
	});

	it('parses manuals as inventory while refusing pills, quick slots and equipment', () => {
		const progress = createStarterItemProgress();
		grantItem(progress, 'manual_stone_palm', 2);

		// A malformed save can put the manual in an equipment or quick-slot input; normalization
		// must drop both while keeping the inventory copy.
		const raw = JSON.parse(JSON.stringify(progress));
		raw.equipment.weapon = 'manual_stone_palm';
		raw.quickSlots[3] = 'manual_stone_palm';
		const normalized = normalizeItemProgress(raw);
		expect(normalized.inventory.manual_stone_palm).toBe(2);
		expect(normalized.equipment.weapon).toBeNull();
		expect(normalized.quickSlots[3]).toBeNull();
		expect(Object.values(normalized.equipment)).not.toContain('manual_stone_palm');
		expect(Object.values(normalized.quickSlots)).not.toContain('manual_stone_palm');

		expect(english(equipItem(progress, 'manual_stone_palm'))).toBe(
			'Manual: Stone Palm cannot be equipped'
		);
		expect(progress.equipment.weapon).toBe('training_sword');
		expect(english(assignQuickSlot(progress, 3, 'manual_stone_palm'))).toBe(
			'Manual: Stone Palm cannot be assigned'
		);
		expect(progress.quickSlots[3]).toBeNull();
	});

	it('projects manuals with count and the derived known flag', () => {
		const progress = createStarterItemProgress();
		grantItem(progress, 'manual_stone_palm', 1);

		const unread = createHudInventorySnapshot(progress, new Set<ArtId>(), null);
		expect(unread.manuals).toEqual([
			{
				itemId: 'manual_stone_palm',
				name: 'Manual: Stone Palm',
				description: 'Teaches the Stone Palm external art.',
				count: 1,
				known: false
			}
		]);
		expect(unread.consumables.map((item) => item.itemId)).not.toContain('manual_stone_palm');
		expect(unread.equipment.map((item) => item.itemId)).not.toContain('manual_stone_palm');

		const known = createHudInventorySnapshot(progress, new Set<ArtId>(['stone_palm']), null);
		expect(known.manuals[0]).toMatchObject({ count: 1, known: true });

		progress.inventory.manual_stone_palm = 0;
		expect(createHudInventorySnapshot(progress, new Set<ArtId>(), null).manuals).toEqual([]);
	});
});
