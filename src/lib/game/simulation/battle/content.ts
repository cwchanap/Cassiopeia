import type { Vec2 } from '../types';
import type {
	AiArchetypeId,
	AiArchetypeWeights,
	BattleAiProfile,
	BattleBoard,
	Cell,
	ExternalArtDefinition,
	ExternalArtId,
	FighterTemplate,
	InternalArtDefinition,
	InternalArtId,
	MasteryLevelDefinition,
	MoveDefinition,
	MoveId
} from './types';

/** Freezes a rules catalog through every nested definition so consumers cannot rewrite rules. */
export function deepFreeze<T>(value: T): T {
	if (typeof value === 'object' && value !== null) {
		for (const nested of Object.values(value)) {
			deepFreeze(nested);
		}
		Object.freeze(value);
	}
	return value;
}

export const AI_SHARED_WEIGHTS: Readonly<{
	damage: number;
	defeat: number;
	selfDefeat: number;
	qiSpent: number;
}> = deepFreeze({
	damage: 100,
	defeat: 3500,
	selfDefeat: -10000,
	qiSpent: -10
});

export const AI_ARCHETYPES: Readonly<Record<AiArchetypeId, AiArchetypeWeights>> = deepFreeze<
	Record<AiArchetypeId, AiArchetypeWeights>
>({
	aggressor: {
		weakTarget: 1200,
		flank: 300,
		counterLoss: -50,
		gatherQi: 18,
		guard: 0,
		bamboo: 100,
		threatCount: -100,
		rearThreat: -100,
		currentExposure: -100,
		rangeDeviation: -400,
		adjacentHostile: 0,
		postDistance: 0,
		preferredRange: 1
	},
	marksman: {
		weakTarget: 400,
		flank: 200,
		counterLoss: -150,
		gatherQi: 22,
		guard: 400,
		bamboo: 400,
		threatCount: -400,
		rearThreat: -200,
		currentExposure: -200,
		rangeDeviation: -400,
		adjacentHostile: -800,
		postDistance: 0,
		preferredRange: 3
	},
	guardian: {
		weakTarget: 300,
		flank: 200,
		counterLoss: -150,
		gatherQi: 20,
		guard: 600,
		bamboo: 300,
		threatCount: -200,
		rearThreat: -200,
		currentExposure: -200,
		rangeDeviation: -100,
		adjacentHostile: 0,
		postDistance: -500,
		preferredRange: 1
	}
});

export const MOVES: Readonly<Record<MoveId, MoveDefinition>> = deepFreeze<
	Record<MoveId, MoveDefinition>
>({
	sword_cut: {
		id: 'sword_cut',
		name: 'Sword Cut',
		externalArtId: 'sect_sword_form',
		baseDamage: 12,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	piercing_thrust: {
		id: 'piercing_thrust',
		name: 'Piercing Thrust',
		externalArtId: 'sect_sword_form',
		baseDamage: 17,
		qiCost: 25,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cloud_sweep: {
		id: 'cloud_sweep',
		name: 'Cloud Sweep',
		externalArtId: 'sect_sword_form',
		baseDamage: 24,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	needles_on_snow: {
		id: 'needles_on_snow',
		name: 'Needles on Snow',
		externalArtId: 'pine_wind_sword',
		baseDamage: 10,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	wind_through_pines: {
		id: 'wind_through_pines',
		name: 'Wind Through Pines',
		externalArtId: 'pine_wind_sword',
		baseDamage: 16,
		qiCost: 12,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	roar_of_the_pines: {
		id: 'roar_of_the_pines',
		name: 'Roar of the Pines',
		externalArtId: 'pine_wind_sword',
		baseDamage: 25,
		qiCost: 32,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	drawn_blade: {
		id: 'drawn_blade',
		name: 'Drawn Blade',
		externalArtId: 'flowing_water_sabre',
		baseDamage: 12,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cut_the_stream: {
		id: 'cut_the_stream',
		name: 'Cut the Stream',
		externalArtId: 'flowing_water_sabre',
		baseDamage: 15,
		qiCost: 22,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	cross_the_river: {
		id: 'cross_the_river',
		name: 'Cross the River',
		externalArtId: 'flowing_water_sabre',
		baseDamage: 26,
		qiCost: 45,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	split_the_hill: {
		id: 'split_the_hill',
		name: 'Split the Hill',
		externalArtId: 'breaking_sabre',
		baseDamage: 13,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	cleave_armour: {
		id: 'cleave_armour',
		name: 'Cleave Armour',
		externalArtId: 'breaking_sabre',
		baseDamage: 19,
		qiCost: 20,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: true,
		qiDrain: 0
	},
	sweep_the_field: {
		id: 'sweep_the_field',
		name: 'Sweep the Field',
		externalArtId: 'breaking_sabre',
		baseDamage: 22,
		qiCost: 50,
		targeting: { shape: 'arc' },
		ignoreGuard: true,
		qiDrain: 0
	},
	dart_toss: {
		id: 'dart_toss',
		name: 'Dart Toss',
		externalArtId: 'willow_darts',
		baseDamage: 7,
		qiCost: 0,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	twin_darts: {
		id: 'twin_darts',
		name: 'Twin Darts',
		externalArtId: 'willow_darts',
		baseDamage: 12,
		qiCost: 20,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false,
		qiDrain: 0
	},
	falling_willow: {
		id: 'falling_willow',
		name: 'Falling Willow',
		externalArtId: 'willow_darts',
		baseDamage: 20,
		qiCost: 40,
		targeting: { shape: 'single', range: 4 },
		ignoreGuard: false,
		qiDrain: 0
	},
	testing_stone: {
		id: 'testing_stone',
		name: 'Testing Stone',
		externalArtId: 'flying_locust_stones',
		baseDamage: 8,
		qiCost: 0,
		targeting: { shape: 'single', range: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	flying_locust: {
		id: 'flying_locust',
		name: 'Flying Locust',
		externalArtId: 'flying_locust_stones',
		baseDamage: 13,
		qiCost: 12,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	string_of_stones: {
		id: 'string_of_stones',
		name: 'String of Stones',
		externalArtId: 'flying_locust_stones',
		baseDamage: 18,
		qiCost: 28,
		targeting: { shape: 'single', range: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	staff_sweep: {
		id: 'staff_sweep',
		name: 'Staff Sweep',
		externalArtId: 'monk_staff',
		baseDamage: 9,
		qiCost: 0,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	crossing_staff: {
		id: 'crossing_staff',
		name: 'Crossing Staff',
		externalArtId: 'monk_staff',
		baseDamage: 14,
		qiCost: 25,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	whirling_staff: {
		id: 'whirling_staff',
		name: 'Whirling Staff',
		externalArtId: 'monk_staff',
		baseDamage: 21,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	part_the_grass: {
		id: 'part_the_grass',
		name: 'Part the Grass',
		externalArtId: 'drifting_wind_staff',
		baseDamage: 9,
		qiCost: 0,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	face_the_wind: {
		id: 'face_the_wind',
		name: 'Face the Wind',
		externalArtId: 'drifting_wind_staff',
		baseDamage: 14,
		qiCost: 15,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	returning_wind: {
		id: 'returning_wind',
		name: 'Returning Wind',
		externalArtId: 'drifting_wind_staff',
		baseDamage: 18,
		qiCost: 35,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	},
	palm_strike: {
		id: 'palm_strike',
		name: 'Palm Strike',
		externalArtId: 'stone_palm',
		baseDamage: 15,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	mountain_palm: {
		id: 'mountain_palm',
		name: 'Iron Palm',
		externalArtId: 'stone_palm',
		baseDamage: 23,
		qiCost: 12,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	stone_breaker: {
		id: 'stone_breaker',
		name: 'Stone Breaker',
		externalArtId: 'stone_palm',
		baseDamage: 36,
		qiCost: 35,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: true,
		qiDrain: 0
	},
	brushing_willow: {
		id: 'brushing_willow',
		name: 'Brushing Willow',
		externalArtId: 'cotton_palm',
		baseDamage: 11,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	silk_winding: {
		id: 'silk_winding',
		name: 'Silk Winding',
		externalArtId: 'cotton_palm',
		baseDamage: 15,
		qiCost: 20,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 20
	},
	melting_snow: {
		id: 'melting_snow',
		name: 'Melting Snow',
		externalArtId: 'cotton_palm',
		baseDamage: 22,
		qiCost: 45,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 20
	},
	lift_the_curtain: {
		id: 'lift_the_curtain',
		name: 'Lift the Curtain',
		externalArtId: 'vanguard_spear',
		baseDamage: 8,
		qiCost: 0,
		targeting: { shape: 'line', length: 2 },
		ignoreGuard: false,
		qiDrain: 0
	},
	long_drive: {
		id: 'long_drive',
		name: 'Long Drive',
		externalArtId: 'vanguard_spear',
		baseDamage: 13,
		qiCost: 25,
		targeting: { shape: 'line', length: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	break_the_ranks: {
		id: 'break_the_ranks',
		name: 'Break the Ranks',
		externalArtId: 'vanguard_spear',
		baseDamage: 20,
		qiCost: 45,
		targeting: { shape: 'line', length: 4 },
		ignoreGuard: false,
		qiDrain: 0
	},
	probe_the_sea: {
		id: 'probe_the_sea',
		name: 'Probe the Sea',
		externalArtId: 'wandering_dragon_spear',
		baseDamage: 10,
		qiCost: 0,
		targeting: { shape: 'single', range: 1 },
		ignoreGuard: false,
		qiDrain: 0
	},
	pierce_the_clouds: {
		id: 'pierce_the_clouds',
		name: 'Pierce the Clouds',
		externalArtId: 'wandering_dragon_spear',
		baseDamage: 13,
		qiCost: 18,
		targeting: { shape: 'line', length: 3 },
		ignoreGuard: false,
		qiDrain: 0
	},
	tail_sweep: {
		id: 'tail_sweep',
		name: 'Tail Sweep',
		externalArtId: 'wandering_dragon_spear',
		baseDamage: 18,
		qiCost: 38,
		targeting: { shape: 'arc' },
		ignoreGuard: false,
		qiDrain: 0
	}
});

/**
 * The ten levels of every art, and the one place that holds what a level costs and gives. `cost`
 * raises an art here from the level before; the numbers are totals at that level. A milestone with
 * an `effect` also switches on what each art authors under that name, from this level on.
 */
export const MASTERY_LEVELS: readonly MasteryLevelDefinition[] = deepFreeze<
	MasteryLevelDefinition[]
>([
	{
		level: 1,
		cost: 0,
		damagePercent: 100,
		maxQi: 0,
		qiRegen: 0,
		milestone: { name: 'Novice', hanzi: '入门', effect: null }
	},
	{ level: 2, cost: 10, damagePercent: 103, maxQi: 3, qiRegen: 0, milestone: null },
	{ level: 3, cost: 15, damagePercent: 106, maxQi: 6, qiRegen: 0, milestone: null },
	{
		level: 4,
		cost: 20,
		damagePercent: 110,
		maxQi: 10,
		qiRegen: 2,
		milestone: { name: 'Adept', hanzi: '小成', effect: null }
	},
	{ level: 5, cost: 25, damagePercent: 112, maxQi: 12, qiRegen: 2, milestone: null },
	{ level: 6, cost: 30, damagePercent: 114, maxQi: 14, qiRegen: 2, milestone: null },
	{
		level: 7,
		cost: 40,
		damagePercent: 116,
		maxQi: 16,
		qiRegen: 2,
		milestone: { name: 'Master', hanzi: '大成', effect: 'master' }
	},
	{ level: 8, cost: 50, damagePercent: 118, maxQi: 18, qiRegen: 2, milestone: null },
	{ level: 9, cost: 60, damagePercent: 120, maxQi: 20, qiRegen: 2, milestone: null },
	{
		level: 10,
		cost: 80,
		damagePercent: 122,
		maxQi: 22,
		qiRegen: 2,
		milestone: { name: 'Perfected', hanzi: '圆满', effect: 'perfected' }
	}
]);

export const EXTERNAL_ARTS: Readonly<Record<ExternalArtId, ExternalArtDefinition>> = deepFreeze<
	Record<ExternalArtId, ExternalArtDefinition>
>({
	sect_sword_form: {
		id: 'sect_sword_form',
		name: 'Sect Sword Form',
		weaponId: 'sword',
		moves: { basic: 'sword_cut', technique: 'piercing_thrust', finisher: 'cloud_sweep' },
		master: {
			description: 'Piercing Thrust reaches a third cell',
			moves: { technique: { targeting: { shape: 'line', length: 3 } } }
		},
		perfected: {
			description: 'Sword Cut reaches a second cell',
			moves: { basic: { targeting: { shape: 'single', range: 2 } } }
		}
	},
	pine_wind_sword: {
		id: 'pine_wind_sword',
		name: 'Pine Wind Sword',
		weaponId: 'sword',
		moves: {
			basic: 'needles_on_snow',
			technique: 'wind_through_pines',
			finisher: 'roar_of_the_pines'
		},
		master: {
			description: 'Roar of the Pines costs 24 qi, not 32',
			moves: { finisher: { qiCost: 24 } }
		},
		perfected: {
			description: 'Roar of the Pines reaches a third cell',
			moves: { finisher: { targeting: { shape: 'line', length: 3 } } }
		}
	},
	flowing_water_sabre: {
		id: 'flowing_water_sabre',
		name: 'Flowing Water Sabre',
		weaponId: 'sabre',
		moves: { basic: 'drawn_blade', technique: 'cut_the_stream', finisher: 'cross_the_river' },
		master: {
			description: 'Cross the River reaches a third cell',
			moves: { finisher: { targeting: { shape: 'line', length: 3 } } }
		},
		perfected: {
			description: 'Cut the Stream costs 12 qi, not 22',
			moves: { technique: { qiCost: 12 } }
		}
	},
	breaking_sabre: {
		id: 'breaking_sabre',
		name: 'Breaking Sabre',
		weaponId: 'sabre',
		moves: { basic: 'split_the_hill', technique: 'cleave_armour', finisher: 'sweep_the_field' },
		master: {
			description: 'Split the Hill also ignores Guard',
			moves: { basic: { ignoreGuard: true } }
		},
		perfected: {
			description: 'Sweep the Field costs 35 qi, not 50',
			moves: { finisher: { qiCost: 35 } }
		}
	},
	willow_darts: {
		id: 'willow_darts',
		name: 'Willow Darts',
		weaponId: 'hidden_weapons',
		moves: { basic: 'dart_toss', technique: 'twin_darts', finisher: 'falling_willow' },
		master: {
			description: 'Twin Darts reaches range 5, not 4',
			moves: { technique: { targeting: { shape: 'single', range: 5 } } }
		},
		perfected: {
			description: 'Falling Willow also ignores Guard',
			moves: { finisher: { ignoreGuard: true } }
		}
	},
	flying_locust_stones: {
		id: 'flying_locust_stones',
		name: 'Flying Locust Stones',
		weaponId: 'hidden_weapons',
		moves: { basic: 'testing_stone', technique: 'flying_locust', finisher: 'string_of_stones' },
		master: {
			description: 'Testing Stone reaches range 3, not 2',
			moves: { basic: { targeting: { shape: 'single', range: 3 } } }
		},
		perfected: {
			description: 'String of Stones reaches range 4, not 3',
			moves: { finisher: { targeting: { shape: 'single', range: 4 } } }
		}
	},
	monk_staff: {
		id: 'monk_staff',
		name: 'Monk Staff',
		weaponId: 'staff',
		moves: { basic: 'staff_sweep', technique: 'crossing_staff', finisher: 'whirling_staff' },
		master: {
			description: 'Whirling Staff costs 30 qi, not 45',
			moves: { finisher: { qiCost: 30 } }
		},
		perfected: {
			description: 'Whirling Staff also ignores Guard',
			moves: { finisher: { ignoreGuard: true } }
		}
	},
	drifting_wind_staff: {
		id: 'drifting_wind_staff',
		name: 'Drifting Wind Staff',
		weaponId: 'staff',
		moves: { basic: 'part_the_grass', technique: 'face_the_wind', finisher: 'returning_wind' },
		master: {
			description: 'Returning Wind costs 25 qi, not 35',
			moves: { finisher: { qiCost: 25 } }
		},
		perfected: {
			description: 'Face the Wind reaches a third cell',
			moves: { technique: { targeting: { shape: 'line', length: 3 } } }
		}
	},
	stone_palm: {
		id: 'stone_palm',
		name: 'Stone Palm',
		weaponId: 'palm',
		moves: { basic: 'palm_strike', technique: 'mountain_palm', finisher: 'stone_breaker' },
		master: {
			description: 'Iron Palm also ignores Guard',
			moves: { technique: { ignoreGuard: true } }
		},
		perfected: {
			description: 'Stone Breaker costs 25 qi, not 35',
			moves: { finisher: { qiCost: 25 } }
		}
	},
	cotton_palm: {
		id: 'cotton_palm',
		name: 'Cotton Palm',
		weaponId: 'palm',
		moves: { basic: 'brushing_willow', technique: 'silk_winding', finisher: 'melting_snow' },
		master: {
			description: 'Half of the qi it drains comes to the attacker',
			moves: { technique: { qiReturnPercent: 50 }, finisher: { qiReturnPercent: 50 } }
		},
		perfected: {
			description: 'All of the qi it drains comes to the attacker',
			moves: { technique: { qiReturnPercent: 100 }, finisher: { qiReturnPercent: 100 } }
		}
	},
	vanguard_spear: {
		id: 'vanguard_spear',
		name: 'Vanguard Spear',
		weaponId: 'spear',
		moves: { basic: 'lift_the_curtain', technique: 'long_drive', finisher: 'break_the_ranks' },
		master: {
			description: 'Lift the Curtain reaches a third cell',
			moves: { basic: { targeting: { shape: 'line', length: 3 } } }
		},
		perfected: {
			description: 'Long Drive reaches a fourth cell',
			moves: { technique: { targeting: { shape: 'line', length: 4 } } }
		}
	},
	wandering_dragon_spear: {
		id: 'wandering_dragon_spear',
		name: 'Wandering Dragon Spear',
		weaponId: 'spear',
		moves: { basic: 'probe_the_sea', technique: 'pierce_the_clouds', finisher: 'tail_sweep' },
		master: {
			description: 'Tail Sweep costs 28 qi, not 38',
			moves: { finisher: { qiCost: 28 } }
		},
		perfected: {
			description: 'Probe the Sea reaches a second cell',
			moves: { basic: { targeting: { shape: 'single', range: 2 } } }
		}
	}
});

export const INTERNAL_ARTS: Readonly<Record<InternalArtId, InternalArtDefinition>> = deepFreeze<
	Record<InternalArtId, InternalArtDefinition>
>({
	sect_breathing: {
		id: 'sect_breathing',
		name: 'Sect Breathing Method',
		maxQi: 100,
		qiRegen: 10,
		gatherBonus: 10,
		damageTakenPercent: 100,
		moveBonus: 0,
		master: { description: 'Gather restores 10 more qi', bonus: { gatherBonus: 10 } },
		perfected: { description: 'Qi regen rises by 4 more', bonus: { qiRegen: 4 } }
	},
	iron_body: {
		id: 'iron_body',
		name: 'Iron Body',
		maxQi: 70,
		qiRegen: 8,
		gatherBonus: 0,
		damageTakenPercent: 80,
		moveBonus: 0,
		master: { description: 'Take 70% of the damage, not 80%', bonus: { damageTakenPercent: -10 } },
		perfected: { description: 'Take 65% of the damage, not 70%', bonus: { damageTakenPercent: -5 } }
	},
	flowing_cloud_steps: {
		id: 'flowing_cloud_steps',
		name: 'Flowing Cloud Steps',
		maxQi: 90,
		qiRegen: 10,
		gatherBonus: 0,
		damageTakenPercent: 100,
		moveBonus: 1,
		master: {
			description: 'Hits from behind count as hits from the side',
			bonus: { rearHitsAsSide: true }
		},
		perfected: { description: 'Move one more cell', bonus: { moveBonus: 1 } }
	},
	still_lake_method: {
		id: 'still_lake_method',
		name: 'Still Lake Method',
		maxQi: 120,
		qiRegen: 12,
		gatherBonus: 15,
		damageTakenPercent: 100,
		moveBonus: 0,
		master: { description: 'Qi regen rises by 6 more', bonus: { qiRegen: 6 } },
		perfected: { description: 'Gather restores 15 more qi', bonus: { gatherBonus: 15 } }
	}
});

export const SECT_HERO_TEMPLATE: FighterTemplate = deepFreeze({
	maxHealth: 100,
	power: 10,
	agility: 20,
	externalArtId: 'sect_sword_form',
	internalArtId: 'sect_breathing'
});

export const SENIOR_BROTHER_LU_TEMPLATE: FighterTemplate = deepFreeze({
	maxHealth: 100,
	power: 9,
	agility: 10,
	externalArtId: 'flowing_water_sabre',
	internalArtId: 'sect_breathing'
});

/** 12 x 12 scripted-battle fixture. Grid unit tests author their own smaller maps. */
export const STARTER_BATTLE_TERRAIN: readonly string[] = deepFreeze([
	'............',
	'..T.....#...',
	'..T.....#...',
	'....~~......',
	'....~~......',
	'............',
	'..T.....T...',
	'............',
	'.....#......',
	'............',
	'............',
	'............'
]);

/**
 * First-day spar map over the courtyard pad: 8 x 8 cells of 1.5 m from the (-6,-6) corner.
 * Row 0 covers the three snapped training posts and the northeast bamboo; the other bamboo
 * cells sit on the west edge. The southeast bamboo stays perimeter scenery.
 */
export const SECT_TRAINING_YARD_TERRAIN: readonly string[] = deepFreeze([
	'..##.#.T',
	'T.......',
	'........',
	'........',
	'........',
	'........',
	'........',
	'T.......'
]);

/** Fixed world transform of the spar board: lower corner and 1.5 m cells. */
export const SECT_TRAINING_YARD_ORIGIN: Readonly<Cell> = deepFreeze({ x: -6, z: -6 });
export const SECT_TRAINING_YARD_CELL_SIZE = 1.5;

/** The authored yard as a battle board: terrain plus its fixed world transform. */
export const SECT_TRAINING_YARD_BOARD: BattleBoard = deepFreeze({
	terrain: SECT_TRAINING_YARD_TERRAIN,
	origin: SECT_TRAINING_YARD_ORIGIN
});

/**
 * Bamboo Shrine Grove skirmish map on the shrine's south lawn: 10 x 8 cells of 1.5 m from the
 * (-52.25,-14.75) corner. Row 0 is the north shrine bank with the bell and the lantern pair;
 * the stream crosses row 4 and the bridge at column 6 is its only crossing. Thickets (B) dress
 * the banks, and the south row keeps the grove's bamboo and stone lanterns.
 */
export const BAMBOO_SHRINE_GROVE_TERRAIN: readonly string[] = deepFreeze([
	'.....#....',
	'..#.....#.',
	'.B......B.',
	'....B.....',
	'~~~~~~=~~~',
	'..B....B..',
	'..........',
	'.T#.T.T.#T'
]);

export const BAMBOO_SHRINE_GROVE_BOARD: BattleBoard = deepFreeze({
	terrain: BAMBOO_SHRINE_GROVE_TERRAIN,
	origin: deepFreeze({ x: -52.25, z: -14.75 })
});

/** The terrain's obstacle cells are the three shared training posts. */
export const SECT_TRAINING_YARD_POST_CELLS: readonly Cell[] = deepFreeze(
	SECT_TRAINING_YARD_TERRAIN.flatMap((row, z) =>
		[...row].flatMap((char, x) => (char === '#' ? [{ x, z }] : []))
	)
);

export type SectTrainingYardDimensions = { columns: number; rows: number };

/** Board dimensions come from the authored terrain, never a second 8 x 8 copy. */
export function sectTrainingYardDimensions(
	terrain: readonly string[] = SECT_TRAINING_YARD_TERRAIN
): SectTrainingYardDimensions {
	if (terrain.length === 0) {
		throw new Error('training yard terrain needs at least one row');
	}
	const columns = terrain[0].length;
	if (columns === 0 || terrain.some((row) => row.length !== columns)) {
		throw new Error('training yard terrain must be a non-empty rectangle');
	}
	return { columns, rows: terrain.length };
}

/** Camera frame of one board: its centre and world size, for the fixed battle pose. */
export function boardFrame(board: BattleBoard): { centre: Vec2; width: number; depth: number } {
	const { columns, rows } = sectTrainingYardDimensions(board.terrain);
	const width = columns * SECT_TRAINING_YARD_CELL_SIZE;
	const depth = rows * SECT_TRAINING_YARD_CELL_SIZE;
	return {
		centre: { x: board.origin.x + width / 2, z: board.origin.z + depth / 2 },
		width,
		depth
	};
}

/** World centre of one cell on the given board; used by the simulation, HUD and renderer. */
export function sectTrainingYardCellCentre(
	cell: Cell,
	board: BattleBoard
): { x: number; z: number } {
	const { columns, rows } = sectTrainingYardDimensions(board.terrain);
	if (
		!Number.isInteger(cell.x) ||
		!Number.isInteger(cell.z) ||
		cell.x < 0 ||
		cell.x >= columns ||
		cell.z < 0 ||
		cell.z >= rows
	) {
		throw new Error(`cell outside the training yard: ${cell.x},${cell.z}`);
	}

	return {
		x: board.origin.x + (cell.x + 0.5) * SECT_TRAINING_YARD_CELL_SIZE,
		z: board.origin.z + (cell.z + 0.5) * SECT_TRAINING_YARD_CELL_SIZE
	};
}

/** Inverse picker for the pointer overlay: world point to a cell of the given board, or null. */
export function sectTrainingYardCellAt(
	position: { x: number; z: number },
	board: BattleBoard
): Cell | null {
	const { columns, rows } = sectTrainingYardDimensions(board.terrain);
	const x = Math.floor((position.x - board.origin.x) / SECT_TRAINING_YARD_CELL_SIZE);
	const z = Math.floor((position.z - board.origin.z) / SECT_TRAINING_YARD_CELL_SIZE);
	return x >= 0 && x < columns && z >= 0 && z < rows ? { x, z } : null;
}

/** Senior Brother Lu fights as the authored Aggressor; the AI profile stays caller-owned. */
export const LU_PROFILE: BattleAiProfile = deepFreeze({ archetype: 'aggressor' });
