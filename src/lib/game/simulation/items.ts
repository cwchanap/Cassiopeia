import { msg, type Message } from '$lib/i18n/message';
import type { BattlePillId } from './battle';
import type {
	ArtId,
	EquipmentLoadout,
	EquipmentSlot,
	HudInventoryItem,
	HudInventoryManual,
	HudInventorySnapshot,
	HudQuickSlot,
	ItemDefinition,
	ItemId,
	ItemProgress,
	ItemReward,
	PlayerItemStats,
	QuickSlotNumber
} from './types';

export const PLAYER_BASE_HEALTH = 100;
export const PLAYER_BASE_QI = 100;
const STARTING_REWARD_SEED = 7;
const SAVE_VERSION = 1;

const BATTLE_PILLS: readonly BattlePillId[] = ['lesser_healing_pill', 'lesser_qi_pill'];

const emptyStats = {
	powerBonus: 0,
	maxHealthBonus: 0,
	maxQiBonus: 0
};

export const ITEM_CATALOG: Record<ItemId, ItemDefinition> = {
	lesser_healing_pill: {
		id: 'lesser_healing_pill',
		name: 'Lesser Healing Pill',
		shortName: 'Heal Pill',
		kind: 'consumable',
		description: 'Restores 35 health.',
		consumable: { resource: 'health', amount: 35 }
	},
	lesser_qi_pill: {
		id: 'lesser_qi_pill',
		name: 'Lesser Qi Pill',
		shortName: 'Qi Pill',
		kind: 'consumable',
		description: 'Restores 35 qi.',
		consumable: { resource: 'qi', amount: 35 }
	},
	training_sword: {
		id: 'training_sword',
		name: 'Training Sword',
		shortName: 'Sword',
		kind: 'equipment',
		description: 'A basic practice blade. Power +2.',
		equipmentSlot: 'weapon',
		stats: {
			...emptyStats,
			powerBonus: 2
		}
	},
	linen_training_robe: {
		id: 'linen_training_robe',
		name: 'Linen Training Robe',
		shortName: 'Robe',
		kind: 'equipment',
		description: 'Simple training robes. Max health +10.',
		equipmentSlot: 'robe',
		stats: {
			...emptyStats,
			maxHealthBonus: 10
		}
	},
	tempered_practice_sword: {
		id: 'tempered_practice_sword',
		name: 'Tempered Practice Sword',
		shortName: 'Temp. Sword',
		kind: 'equipment',
		description: 'A better balanced practice blade. Power +4.',
		equipmentSlot: 'weapon',
		stats: {
			...emptyStats,
			powerBonus: 4
		}
	},
	reinforced_training_robe: {
		id: 'reinforced_training_robe',
		name: 'Reinforced Training Robe',
		shortName: 'Rein. Robe',
		kind: 'equipment',
		description: 'Layered robes for harder sparring. Max health +20.',
		equipmentSlot: 'robe',
		stats: {
			...emptyStats,
			maxHealthBonus: 20
		}
	},
	jade_breathing_charm: {
		id: 'jade_breathing_charm',
		name: 'Jade Breathing Charm',
		shortName: 'Jade Charm',
		kind: 'equipment',
		description:
			'A small charm used for breath control. Max qi +20. Its battle qi effect is not yet active.',
		equipmentSlot: 'accessory',
		stats: {
			...emptyStats,
			maxQiBonus: 20
		}
	},
	manual_stone_palm: {
		id: 'manual_stone_palm',
		name: 'Manual: Stone Palm',
		shortName: 'Stone Palm',
		kind: 'manual',
		description: 'Teaches the Stone Palm external art.',
		teachesArtId: 'stone_palm'
	},
	jade_coin: {
		id: 'jade_coin',
		name: 'Jade Coin',
		shortName: 'Coin',
		kind: 'currency',
		description: 'Jade currency traded with the village.'
	},
	manual_still_lake: {
		id: 'manual_still_lake',
		name: 'Manual: Still Lake Method',
		shortName: 'Still Lake',
		kind: 'manual',
		description: 'Teaches the Still Lake Method internal art.',
		teachesArtId: 'still_lake_method'
	}
};

export const REWARD_TABLE: ItemReward[] = [
	{ itemId: 'lesser_healing_pill', count: 2 },
	{ itemId: 'lesser_qi_pill', count: 2 },
	{ itemId: 'tempered_practice_sword', count: 1 },
	{ itemId: 'reinforced_training_robe', count: 1 },
	{ itemId: 'jade_breathing_charm', count: 1 }
];

const equipmentSlotLabels: Record<EquipmentSlot, string> = {
	weapon: 'Weapon',
	robe: 'Robe',
	accessory: 'Accessory'
};

export function createStarterItemProgress(): ItemProgress {
	return {
		version: SAVE_VERSION,
		inventory: {
			lesser_healing_pill: 3,
			lesser_qi_pill: 2,
			training_sword: 1,
			linen_training_robe: 1
		},
		equipment: {
			weapon: 'training_sword',
			robe: 'linen_training_robe',
			accessory: null
		},
		quickSlots: {
			1: 'lesser_healing_pill',
			2: 'lesser_qi_pill',
			3: null
		},
		rewardSeed: STARTING_REWARD_SEED,
		lastReward: null
	};
}

export function isItemProgressSave(raw: unknown): raw is Record<string, unknown> {
	return isRecord(raw) && raw.version === SAVE_VERSION && hasRequiredSaveSections(raw);
}

export function parseItemProgress(raw: unknown): ItemProgress | null {
	if (!isItemProgressSave(raw)) {
		return null;
	}

	const inventory = normalizeInventory(raw.inventory);
	const equipment = normalizeEquipment(raw.equipment, inventory);
	const quickSlots = normalizeQuickSlots(raw.quickSlots, inventory);
	const rewardSeed =
		typeof raw.rewardSeed === 'number' && Number.isFinite(raw.rewardSeed) && raw.rewardSeed > 0
			? Math.floor(raw.rewardSeed)
			: 1;
	const lastReward = normalizeReward(raw.lastReward);

	return {
		version: SAVE_VERSION,
		inventory,
		equipment,
		quickSlots,
		rewardSeed,
		lastReward
	};
}

export function normalizeItemProgress(raw: unknown): ItemProgress {
	return parseItemProgress(raw) ?? createStarterItemProgress();
}

export function cloneItemProgress(progress: ItemProgress): ItemProgress {
	return normalizeItemProgress(JSON.parse(JSON.stringify(progress)));
}

export function derivePlayerItemStats(progress: ItemProgress): PlayerItemStats {
	const stats: PlayerItemStats = {
		maxHealthBonus: 0,
		maxQiBonus: 0,
		powerBonus: 0
	};

	for (const itemId of Object.values(progress.equipment)) {
		if (!itemId) {
			continue;
		}

		const item = ITEM_CATALOG[itemId];
		if (!item.stats) {
			continue;
		}

		stats.maxHealthBonus += item.stats.maxHealthBonus;
		stats.maxQiBonus += item.stats.maxQiBonus;
		stats.powerBonus += item.stats.powerBonus;
	}

	return stats;
}

/**
 * Copies the two battle pill counts back into the persistent inventory and clears a quick slot
 * whose shared pill ran out. Called once when victory finalizes.
 */
export function reconcileBattlePills(
	progress: ItemProgress,
	bag: Partial<Record<BattlePillId, number>>
): void {
	for (const pillId of BATTLE_PILLS) {
		const count = bag[pillId] ?? 0;
		if (count > 0) {
			progress.inventory[pillId] = count;
		} else {
			delete progress.inventory[pillId];
		}
	}

	for (const slot of [1, 2, 3] as QuickSlotNumber[]) {
		const itemId = progress.quickSlots[slot];
		if (itemId && isBattlePill(itemId) && (progress.inventory[itemId] ?? 0) <= 0) {
			progress.quickSlots[slot] = null;
		}
	}
}

export function isBattlePill(itemId: ItemId | null | undefined): itemId is BattlePillId {
	return itemId === 'lesser_healing_pill' || itemId === 'lesser_qi_pill';
}

export function equipItem(progress: ItemProgress, itemId: ItemId): Message {
	const item = ITEM_CATALOG[itemId];

	if ((progress.inventory[itemId] ?? 0) <= 0) {
		return msg('{item} is unavailable', { item: item.name });
	}

	if (!item.equipmentSlot) {
		return msg('{item} cannot be equipped', { item: item.name });
	}

	progress.equipment[item.equipmentSlot] = itemId;
	return msg('Equipped {item}', { item: item.name });
}

export function assignQuickSlot(
	progress: ItemProgress,
	slot: QuickSlotNumber,
	itemId: ItemId | null
): Message {
	if (itemId === null) {
		progress.quickSlots[slot] = null;
		return msg('Cleared slot {slot}', { slot });
	}

	const item = ITEM_CATALOG[itemId];
	if ((progress.inventory[itemId] ?? 0) <= 0) {
		return msg('{item} is unavailable', { item: item.name });
	}

	if (!item.consumable) {
		return msg('{item} cannot be assigned', { item: item.name });
	}

	progress.quickSlots[slot] = itemId;
	return msg('Assigned {item} to slot {slot}', { item: item.name, slot });
}

export function grantItem(progress: ItemProgress, itemId: ItemId, count: number): void {
	progress.inventory[itemId] = (progress.inventory[itemId] ?? 0) + count;
}

export function grantVictoryReward(progress: ItemProgress): ItemReward {
	const nextSeed = nextRewardSeed(progress.rewardSeed);
	const reward = REWARD_TABLE[nextSeed % REWARD_TABLE.length];

	progress.rewardSeed = nextSeed;
	progress.lastReward = reward;
	grantItem(progress, reward.itemId, reward.count);

	return reward;
}

export function formatReward(reward: ItemReward | null): Message | null {
	if (!reward) {
		return null;
	}

	return msg('{item} x{count}', { item: ITEM_CATALOG[reward.itemId].name, count: reward.count });
}

export function createHudInventorySnapshot(
	progress: ItemProgress,
	knownArtIds: ReadonlySet<ArtId>,
	feedback: Message | null,
	feedbackIsRejection = false
): HudInventorySnapshot {
	const items = Object.entries(progress.inventory)
		.filter((entry): entry is [ItemId, number] => isItemId(entry[0]) && entry[1] > 0)
		.map(([itemId, count]) => toHudInventoryItem(progress, itemId, count));
	const manuals: HudInventoryManual[] = [];
	for (const { itemId, name, description, count } of items) {
		const item = ITEM_CATALOG[itemId];
		if (item.kind !== 'manual' || !item.teachesArtId) {
			continue;
		}
		const known = knownArtIds.has(item.teachesArtId);
		manuals.push({
			itemId,
			name,
			description,
			count,
			known
		});
	}

	return {
		consumables: items.filter((item) => item.kind === 'consumable'),
		equipment: items.filter((item) => item.kind === 'equipment'),
		manuals,
		currency: items.filter((item) => item.kind === 'currency'),
		equipmentSlots: (['weapon', 'robe', 'accessory'] as EquipmentSlot[]).map((slot) => ({
			slot,
			label: equipmentSlotLabels[slot],
			item: progress.equipment[slot]
				? toHudInventoryItem(
						progress,
						progress.equipment[slot],
						progress.inventory[progress.equipment[slot]] ?? 0
					)
				: null
		})),
		quickSlots: ([1, 2, 3] as QuickSlotNumber[]).map((slot) => toHudQuickSlot(progress, slot)),
		feedback,
		feedbackIsRejection,
		lastRewardText: formatReward(progress.lastReward)
	};
}

function toHudInventoryItem(
	progress: ItemProgress,
	itemId: ItemId,
	count: number
): HudInventoryItem {
	const item = ITEM_CATALOG[itemId];
	return {
		itemId,
		name: item.name,
		shortName: item.shortName,
		kind: item.kind,
		description: item.description,
		count,
		equipmentSlot: item.equipmentSlot ?? null,
		isEquipped: Object.values(progress.equipment).includes(itemId)
	};
}

function toHudQuickSlot(progress: ItemProgress, slot: QuickSlotNumber): HudQuickSlot {
	const itemId = progress.quickSlots[slot];
	if (!itemId) {
		return {
			slot,
			itemId: null,
			label: 'Empty',
			count: 0,
			usable: false
		};
	}

	const item = ITEM_CATALOG[itemId];
	const count = progress.inventory[itemId] ?? 0;
	return {
		slot,
		itemId,
		label: item.shortName,
		count,
		// Exploration quick slots are read-only loadout indicators for quest step 3.
		usable: false
	};
}

function normalizeInventory(raw: unknown): ItemProgress['inventory'] {
	if (!isRecord(raw)) {
		return {};
	}

	const inventory: ItemProgress['inventory'] = {};
	for (const [key, value] of Object.entries(raw)) {
		if (!isItemId(key) || typeof value !== 'number' || !Number.isFinite(value)) {
			continue;
		}
		// The battle bag only accepts safe positive integers; drop out-of-range saved counts.
		const count = Math.floor(value);
		if (Number.isSafeInteger(count) && count > 0) {
			inventory[key] = count;
		}
	}

	return inventory;
}

function normalizeEquipment(raw: unknown, inventory: ItemProgress['inventory']): EquipmentLoadout {
	const equipment: EquipmentLoadout = {
		weapon: null,
		robe: null,
		accessory: null
	};

	if (!isRecord(raw)) {
		return equipment;
	}

	for (const slot of Object.keys(equipment) as EquipmentSlot[]) {
		const itemId = raw[slot];
		if (!isItemId(itemId) || (inventory[itemId] ?? 0) <= 0) {
			continue;
		}

		const item = ITEM_CATALOG[itemId];
		if (item.equipmentSlot === slot) {
			equipment[slot] = itemId;
		}
	}

	return equipment;
}

function normalizeQuickSlots(
	raw: unknown,
	inventory: ItemProgress['inventory']
): ItemProgress['quickSlots'] {
	const quickSlots: ItemProgress['quickSlots'] = {
		1: null,
		2: null,
		3: null
	};

	if (!isRecord(raw)) {
		return quickSlots;
	}

	for (const slot of [1, 2, 3] as QuickSlotNumber[]) {
		const itemId = raw[String(slot)];
		if (isItemId(itemId) && ITEM_CATALOG[itemId].consumable && (inventory[itemId] ?? 0) > 0) {
			quickSlots[slot] = itemId;
		}
	}

	return quickSlots;
}

function normalizeReward(raw: unknown): ItemReward | null {
	if (!isRecord(raw) || !isItemId(raw.itemId) || typeof raw.count !== 'number') {
		return null;
	}

	const count = Math.floor(raw.count);
	return count > 0 ? { itemId: raw.itemId, count } : null;
}

function nextRewardSeed(seed: number): number {
	return (seed * 1664525 + 1013904223) >>> 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasRequiredSaveSections(raw: Record<string, unknown>): boolean {
	return (
		isRecord(raw.inventory) &&
		isRecord(raw.equipment) &&
		isRecord(raw.quickSlots) &&
		typeof raw.rewardSeed === 'number' &&
		Number.isFinite(raw.rewardSeed)
	);
}

function isItemId(value: unknown): value is ItemId {
	return typeof value === 'string' && value in ITEM_CATALOG;
}
