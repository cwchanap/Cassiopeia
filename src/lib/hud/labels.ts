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
 * Icon sheets: 'hud' is hud-atlas.png and 'battle' is ink-icons-battle.png, selected the same way
 * as portraits. Sect Sword Form has no battle cell because it reuses the sword at hud cell 2.
 */
export type IconCell = { readonly atlas: 'hud' | 'battle'; readonly index: number };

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

/** One item, art or move icon: a painted cell, or a Hanzi medallion where nothing is painted yet. */
export type IconArt =
	| ({ readonly kind: 'atlas' } & IconCell)
	| { readonly kind: 'hanzi'; readonly hanzi: string };

const atlasArt = (cell: IconCell): IconArt => ({ kind: 'atlas', ...cell });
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

/** One icon per art, drawn on the arts scroll library rows. */
export const ART_ICON: Record<ArtId, IconArt> = {
	sect_sword_form: atlasArt(hudIcon(2)),
	pine_wind_sword: hanziArt('松'),
	flowing_water_sabre: hanziArt('刀'),
	breaking_sabre: hanziArt('阵'),
	willow_darts: atlasArt(battleIcon(BATTLE_ICON_CELLS.willowDarts)),
	flying_locust_stones: hanziArt('蝗'),
	monk_staff: atlasArt(battleIcon(BATTLE_ICON_CELLS.monkStaff)),
	drifting_wind_staff: hanziArt('风'),
	stone_palm: atlasArt(battleIcon(BATTLE_ICON_CELLS.stonePalm)),
	cotton_palm: hanziArt('绵'),
	vanguard_spear: hanziArt('枪'),
	wandering_dragon_spear: hanziArt('龙'),
	sect_breathing: atlasArt(battleIcon(BATTLE_ICON_CELLS.sectBreathing)),
	iron_body: atlasArt(battleIcon(BATTLE_ICON_CELLS.ironBody)),
	flowing_cloud_steps: atlasArt(battleIcon(BATTLE_ICON_CELLS.flowingCloudSteps)),
	// Still Lake Method has no painted cell yet; it reuses the Sect Breathing medallion.
	still_lake_method: atlasArt(battleIcon(BATTLE_ICON_CELLS.sectBreathing))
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
 * Move icons. The sword moves keep their own hud-atlas cells (2 straight jian for Sword Cut,
 * 1 motion trail for Piercing Thrust, 3 qi burst for Cloud Sweep); the other arts draw one icon
 * for all three of their moves. A future move without an entry draws no icon rather than wrong art.
 */
export const MOVE_ART: Partial<Record<MoveId, IconArt>> = {
	sword_cut: atlasArt(hudIcon(2)),
	piercing_thrust: atlasArt(hudIcon(1)),
	cloud_sweep: atlasArt(hudIcon(3)),
	needles_on_snow: ART_ICON.pine_wind_sword,
	wind_through_pines: ART_ICON.pine_wind_sword,
	roar_of_the_pines: ART_ICON.pine_wind_sword,
	drawn_blade: ART_ICON.flowing_water_sabre,
	cut_the_stream: ART_ICON.flowing_water_sabre,
	cross_the_river: ART_ICON.flowing_water_sabre,
	split_the_hill: ART_ICON.breaking_sabre,
	cleave_armour: ART_ICON.breaking_sabre,
	sweep_the_field: ART_ICON.breaking_sabre,
	dart_toss: ART_ICON.willow_darts,
	twin_darts: ART_ICON.willow_darts,
	falling_willow: ART_ICON.willow_darts,
	testing_stone: ART_ICON.flying_locust_stones,
	flying_locust: ART_ICON.flying_locust_stones,
	string_of_stones: ART_ICON.flying_locust_stones,
	staff_sweep: ART_ICON.monk_staff,
	crossing_staff: ART_ICON.monk_staff,
	whirling_staff: ART_ICON.monk_staff,
	part_the_grass: ART_ICON.drifting_wind_staff,
	face_the_wind: ART_ICON.drifting_wind_staff,
	returning_wind: ART_ICON.drifting_wind_staff,
	palm_strike: ART_ICON.stone_palm,
	mountain_palm: ART_ICON.stone_palm,
	stone_breaker: ART_ICON.stone_palm,
	brushing_willow: ART_ICON.cotton_palm,
	silk_winding: ART_ICON.cotton_palm,
	melting_snow: ART_ICON.cotton_palm,
	lift_the_curtain: ART_ICON.vanguard_spear,
	long_drive: ART_ICON.vanguard_spear,
	break_the_ranks: ART_ICON.vanguard_spear,
	probe_the_sea: ART_ICON.wandering_dragon_spear,
	pierce_the_clouds: ART_ICON.wandering_dragon_spear,
	tail_sweep: ART_ICON.wandering_dragon_spear
};
