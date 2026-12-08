import type { BattleSide, MoveId } from '$lib/game/simulation/battle';
import type { ItemId, VillagerId } from '$lib/game/simulation/types';

export const HUD_HANZI_LABELS = {
	health: '气血',
	qi: '内力',
	rankSeal: '初',
	qinggong: '轻功',
	bag: '行囊',
	dialogue: '对话',
	north: '北',
	manual: '秘'
} as const;

export const VILLAGER_TITLES: Partial<Record<VillagerId, string>> = {
	elder_shen: '沈长老',
	senior_brother_lu: '陆师兄'
};

export const REGION_TITLES: Record<string, string> = {
	'Whispering Bamboo Shrine': '竹语祠',
	'Cloudrest Monastery': '云栖寺',
	'Jadebank Market': '玉岸集'
};

export const VILLAGER_PORTRAIT_INDEX: Record<VillagerId, number> = {
	elder_shen: 1,
	senior_brother_lu: 2,
	auntie_qin: 3,
	old_zhu: 4,
	peddler_wei: 5
};

/** Both atlases are 4 x 2 cells; CSS background-position percentages for one cell. */
export function atlasBackgroundPosition(index: number): string {
	return `${((index % 4) * 100) / 3}% ${index < 4 ? 0 : 100}%`;
}

/** ink-portraits.png cells: one atlas for portraits, distinct from hud-atlas.png below. */
export const BATTLE_PORTRAIT_INDEX: Record<string, number> = {
	hero: 0,
	lu: VILLAGER_PORTRAIT_INDEX.senior_brother_lu
};

/** Supported hanzi for battle chrome; every value is in the shipped font subset. */
export const BATTLE_HANZI_LABELS = {
	spar: '切磋',
	victory: '胜',
	guard: '守',
	gather: '蓄',
	health: '气血',
	qi: '内力',
	arts: '剑招',
	enemy: '敌',
	medicine: '药',
	side: '侧',
	rear: '背'
} as const;

/** Deployment chrome hanzi; every value is in the shipped font subset. */
export const DEPLOYMENT_HANZI_LABELS = {
	deployment: '布阵'
} as const;

/**
 * Single-glyph portrait fallback per fighter; the medallion takes the side's color.
 * Every roster disciple has a glyph so squad cards and plates share one medallion.
 * 败 is deliberately absent from the licensed subset, so a defeat result uses the English
 * title instead of a wrong glyph (documented deferred parity gap).
 */
export const BATTLE_FIGHTER_FALLBACK_HANZI: Record<string, string> = {
	hero: '初',
	lu: '陆',
	mei: '梅',
	shi: '石',
	lan: '岚',
	tao: '陶'
};

export function battleFallbackHanzi(id: string, side?: BattleSide): string {
	return (
		BATTLE_FIGHTER_FALLBACK_HANZI[id] ??
		(side === 'squad' ? BATTLE_FIGHTER_FALLBACK_HANZI.hero : BATTLE_HANZI_LABELS.enemy)
	);
}

/** One item icon: an unchanged hud-atlas cell or an explicit Hanzi medallion. */
export type ItemArt =
	| { readonly kind: 'atlas'; readonly index: number }
	| { readonly kind: 'hanzi'; readonly hanzi: string };

/**
 * Exhaustive item art, shared by the village bag, quick slots and the battle result scroll.
 * Manuals have no atlas cell, so they draw the 秘 medallion instead of borrowing wrong art.
 */
export const ITEM_ART: Record<ItemId, ItemArt> = {
	lesser_healing_pill: { kind: 'atlas', index: 4 },
	lesser_qi_pill: { kind: 'atlas', index: 5 },
	training_sword: { kind: 'atlas', index: 2 },
	linen_training_robe: { kind: 'atlas', index: 7 },
	tempered_practice_sword: { kind: 'atlas', index: 2 },
	reinforced_training_robe: { kind: 'atlas', index: 7 },
	jade_breathing_charm: { kind: 'atlas', index: 3 },
	manual_stone_palm: { kind: 'hanzi', hanzi: HUD_HANZI_LABELS.manual }
};

/**
 * hud-atlas.png cells for the sword arts used by the spar: 2 straight jian (Sword Cut),
 * 1 motion trail (Piercing Thrust), 3 qi/cloud burst (Cloud Sweep). Unmapped future moves
 * fall back to no icon rather than wrong art.
 */
export const MOVE_ART_INDEX: Partial<Record<MoveId, number>> = {
	sword_cut: 2,
	piercing_thrust: 1,
	cloud_sweep: 3
};
