import type {
	BattleSide,
	MeridianStat,
	MoveId,
	Terrain,
	WeaponId
} from '$lib/game/simulation/battle';
import type { ArtId, ItemId, VillagerId } from '$lib/game/simulation/types';
import type { StatIconName } from './statGlyphs';

export const HUD_HANZI_LABELS = {
	health: '气血',
	qi: '内力',
	rankSeal: '初',
	qinggong: '轻功',
	bag: '行囊',
	dialogue: '对话',
	north: '北',
	manual: '秘',
	arts: '武学',
	meridians: '经脉',
	cultivation: '修为',
	cultivationSeal: '修'
} as const;

/** What one point of a meridian adds to its stat. */
export const MERIDIAN_BONUS_LABELS: Record<MeridianStat, string> = {
	maxHealth: '+{amount} health',
	maxQi: '+{amount} max qi',
	power: '+{amount} power',
	agility: '+{amount} agility'
};

export const VILLAGER_TITLES: Partial<Record<VillagerId, string>> = {
	elder_shen: '沈长老',
	senior_brother_lu: '陆师兄'
};

export const REGION_TITLES: Record<string, string> = {
	'Whispering Bamboo Shrine': '竹语祠',
	'Cloudrest Monastery': '云栖寺',
	'Jadebank Market': '玉岸集'
};

/**
 * Every portrait atlas is a 4 x 2 grid of equal square cells. A portrait cell names its sheet:
 * 'village' is ink-portraits.png and 'battle' is ink-portraits-battle.png; hud.css maps the
 * sheet to its image through the `data-atlas` attribute on the drawing element.
 */
export type PortraitCell = { readonly atlas: 'village' | 'battle'; readonly index: number };

const villagePortrait = (index: number): PortraitCell => ({ atlas: 'village', index });
const battlePortrait = (index: number): PortraitCell => ({ atlas: 'battle', index });

/** Dialogue portrait cell per villager; the four disciple villagers reuse their battle cells. */
export const VILLAGER_PORTRAITS: Record<VillagerId, PortraitCell> = {
	elder_shen: villagePortrait(1),
	senior_brother_lu: villagePortrait(2),
	auntie_qin: villagePortrait(3),
	old_zhu: villagePortrait(4),
	peddler_wei: villagePortrait(5),
	junior_sister_mei: battlePortrait(0),
	brother_shi: battlePortrait(1),
	sister_lan: battlePortrait(2),
	brother_tao: battlePortrait(3)
};

/**
 * Returns the background position for a four-column atlas cell. Multi-row sheets define
 * `--atlas-row-step` beside `background-size` in hud.css; two-row sheets use the 100% fallback.
 */
export function atlasBackgroundPosition(index: number): string {
	return `${((index % 4) * 100) / 3}% calc(${Math.floor(index / 4)} * var(--atlas-row-step, 100%))`;
}

/**
 * Portrait cell per fighter id; a fighter without an entry draws its hanzi medallion instead.
 * Cell order is fixed by assets/wuxia/battle-art-prompts.txt. The painted Gate Bandit
 * (battle 7) and Bandit Chief (village 6) map to the bandit encounter; the four blades and two
 * archers deliberately share the one painted bandit look.
 */
export const BATTLE_PORTRAITS: Record<string, PortraitCell> = {
	hero: villagePortrait(0),
	lu: villagePortrait(VILLAGER_PORTRAITS.senior_brother_lu.index),
	mei: battlePortrait(0),
	shi: battlePortrait(1),
	lan: battlePortrait(2),
	tao: battlePortrait(3),
	practice_palm_1: battlePortrait(4),
	practice_palm_2: battlePortrait(4),
	practice_palm_3: battlePortrait(4),
	practice_senior: battlePortrait(5),
	practice_darts: battlePortrait(6),
	bandit_chief: villagePortrait(6),
	bandit_blade_1: battlePortrait(7),
	bandit_blade_2: battlePortrait(7),
	bandit_blade_3: battlePortrait(7),
	bandit_blade_4: battlePortrait(7),
	bandit_archer_1: battlePortrait(7),
	bandit_archer_2: battlePortrait(7),
	tao_partner: battlePortrait(4)
};

/** Supported hanzi for battle chrome; every value is in the shipped font subset. */
export const BATTLE_HANZI_LABELS = {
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

/**
 * Icon sheets: 'hud' is hud-atlas.png, 'battle' is ink-icons-battle.png and 'arts' is
 * ink-icons-arts.png, selected the same way as portraits. Sect Sword Form has no cell of its own
 * because it reuses the sword at hud cell 2.
 */
export type IconCell = { readonly atlas: 'hud' | 'battle' | 'arts'; readonly index: number };

const hudIcon = (index: number): IconCell => ({ atlas: 'hud', index });

/** ink-icons-battle.png cells, in the order fixed by assets/wuxia/battle-art-prompts.txt. */
export const BATTLE_ICON_CELLS = {
	stonePalm: 0,
	monkStaff: 1,
	willowDarts: 2,
	sectBreathing: 3,
	ironBody: 4,
	flowingCloudSteps: 5,
	manual: 6,
	guard: 7
} as const;

const battleIcon = (index: number): IconCell => ({ atlas: 'battle', index });

export type AtlasArt = { readonly kind: 'atlas' } & IconCell;

/** One item icon: a painted cell, or a Hanzi medallion where nothing is painted yet. */
export type IconArt = AtlasArt | { readonly kind: 'hanzi'; readonly hanzi: string };

const atlasArt = (cell: IconCell): AtlasArt => ({ kind: 'atlas', ...cell });
const hanziArt = (hanzi: string): IconArt => ({ kind: 'hanzi', hanzi });

/** Terrain names on the battle cell tag. */
export const TERRAIN_LABELS: Record<Terrain, string> = {
	ground: 'Ground',
	obstacle: 'Obstacle',
	water: 'Water',
	bamboo: 'Bamboo'
};

/** Every number of the arts scroll is an icon; its name is the tooltip and the spoken label. */
export const STAT_CHIPS = {
	maxHealth: { icon: 'health', name: 'Health' },
	maxQi: { icon: 'qi', name: 'Qi' },
	power: { icon: 'power', name: 'Power' },
	agility: { icon: 'agility', name: 'Agility' },
	movement: { icon: 'movement', name: 'Movement' },
	qiRegen: { icon: 'qiRegen', name: 'Qi regen' },
	gatherBonus: { icon: 'gather', name: 'Gather' },
	damageTakenPercent: { icon: 'guard', name: 'Damage taken' },
	moveBonus: { icon: 'movement', name: 'Move bonus' },
	baseDamage: { icon: 'power', name: 'Base damage' },
	qiCost: { icon: 'qi', name: 'Qi cost' },
	ignoreGuard: { icon: 'pierce', name: 'ignores Guard' },
	qiDrain: { icon: 'drain', name: 'Qi drained' },
	qiReturn: { icon: 'qiRegen', name: 'Drained qi gained' }
} as const satisfies Record<string, { icon: StatIconName; name: string }>;

export type StatChipId = keyof typeof STAT_CHIPS;

export const CORE_STATS = ['maxHealth', 'maxQi', 'power', 'agility', 'movement'] as const;

/** Weapon name and badge glyph, shown on roster rows and the disciple sheet. */
export const WEAPON_LABELS: Record<WeaponId, { readonly name: string; readonly hanzi: string }> = {
	sword: { name: 'Sword', hanzi: '剑' },
	sabre: { name: 'Sabre', hanzi: '刀' },
	hidden_weapons: { name: 'Hidden weapons', hanzi: '暗' },
	staff: { name: 'Staff', hanzi: '棍' },
	palm: { name: 'Palm', hanzi: '掌' },
	spear: { name: 'Spear', hanzi: '枪' }
};

/** ink-icons-arts.png holds these arts, then the moves below, in the order of ARTS_ICONS in the
 * build script. */
const PAINTED_ARTS = [
	'pine_wind_sword',
	'flowing_water_sabre',
	'breaking_sabre',
	'flying_locust_stones',
	'drifting_wind_staff',
	'cotton_palm',
	'vanguard_spear',
	'wandering_dragon_spear',
	'still_lake_method'
] as const satisfies readonly ArtId[];

const PAINTED_MOVES = [
	'needles_on_snow',
	'wind_through_pines',
	'roar_of_the_pines',
	'drawn_blade',
	'cut_the_stream',
	'cross_the_river',
	'split_the_hill',
	'cleave_armour',
	'sweep_the_field',
	'dart_toss',
	'twin_darts',
	'falling_willow',
	'testing_stone',
	'flying_locust',
	'string_of_stones',
	'staff_sweep',
	'crossing_staff',
	'whirling_staff',
	'part_the_grass',
	'face_the_wind',
	'returning_wind',
	'palm_strike',
	'mountain_palm',
	'stone_breaker',
	'brushing_willow',
	'silk_winding',
	'melting_snow',
	'lift_the_curtain',
	'long_drive',
	'break_the_ranks',
	'probe_the_sea',
	'pierce_the_clouds',
	'tail_sweep'
] as const satisfies readonly MoveId[];

const artsIcons = <Id extends string>(ids: readonly Id[], first: number) =>
	Object.fromEntries(
		ids.map((id, i) => [id, atlasArt({ atlas: 'arts', index: first + i })])
	) as Record<Id, AtlasArt>;

/** One painted icon per art. */
export const ART_ICON: Record<ArtId, AtlasArt> = {
	sect_sword_form: atlasArt(hudIcon(2)),
	willow_darts: atlasArt(battleIcon(BATTLE_ICON_CELLS.willowDarts)),
	monk_staff: atlasArt(battleIcon(BATTLE_ICON_CELLS.monkStaff)),
	stone_palm: atlasArt(battleIcon(BATTLE_ICON_CELLS.stonePalm)),
	sect_breathing: atlasArt(battleIcon(BATTLE_ICON_CELLS.sectBreathing)),
	iron_body: atlasArt(battleIcon(BATTLE_ICON_CELLS.ironBody)),
	flowing_cloud_steps: atlasArt(battleIcon(BATTLE_ICON_CELLS.flowingCloudSteps)),
	...artsIcons(PAINTED_ARTS, 0)
};

/**
 * Exhaustive item art, shared by the village bag, quick slots and the battle result scroll.
 * An item without a painted icon draws a Hanzi medallion instead of borrowing wrong art.
 */
export const ITEM_ART: Record<ItemId, IconArt> = {
	lesser_healing_pill: atlasArt(hudIcon(4)),
	lesser_qi_pill: atlasArt(hudIcon(5)),
	training_sword: atlasArt(hudIcon(2)),
	linen_training_robe: atlasArt(hudIcon(7)),
	tempered_practice_sword: atlasArt(hudIcon(2)),
	reinforced_training_robe: atlasArt(hudIcon(7)),
	jade_breathing_charm: atlasArt(hudIcon(3)),
	manual_stone_palm: atlasArt(battleIcon(BATTLE_ICON_CELLS.manual)),
	jade_coin: hanziArt('玉'),
	manual_still_lake: atlasArt(battleIcon(BATTLE_ICON_CELLS.manual))
};

/**
 * One painted icon per move. The sword moves use hud-atlas cells: 2 straight jian for Sword Cut,
 * 1 motion trail for Piercing Thrust, 3 qi burst for Cloud Sweep.
 */
export const MOVE_ART: Record<MoveId, AtlasArt> = {
	sword_cut: atlasArt(hudIcon(2)),
	piercing_thrust: atlasArt(hudIcon(1)),
	cloud_sweep: atlasArt(hudIcon(3)),
	...artsIcons(PAINTED_MOVES, PAINTED_ARTS.length)
};
