import { DISCIPLES } from './battle';
import type { DiscipleId, EncounterId } from './battle';
import type { ItemReward, QuestTargetId, Vec2, VillagerId } from './types';

export type QuestStepKind =
	| 'talk'
	| 'dashMarkers'
	| 'receiveItem'
	| 'object'
	| 'collect'
	| 'battle';

export type QuestStep = {
	id: string;
	kind: QuestStepKind;
	targetId: QuestTargetId;
	title: string;
	instruction: string;
	grant?: ItemReward;
	/** Collect-step pickup points, visited in order; every collect step authors some. */
	points?: readonly Vec2[];
	/** The encounter a battle step starts and completes; every battle step authors one. */
	encounterId?: EncounterId;
	/** What the target says while this line step is active; falls back to questLines. */
	lines?: readonly string[];
};

export type QuestLineId =
	| 'mei_darts'
	| 'shi_spar'
	| 'lan_medicine'
	| 'tao_pair_spar'
	| 'bandits_at_the_gate';

export type QuestUnlock = { kind: 'firstDayComplete' } | { kind: 'companions'; count: number };

export type QuestLine = {
	id: QuestLineId;
	/** Chain title shown on the quest scroll. */
	title: string;
	unlock: QuestUnlock;
	steps: readonly QuestStep[];
	/** Joins on completion; the line is closed once this disciple has joined. */
	joins?: DiscipleId;
};

export type VillagerContent = {
	id: VillagerId;
	name: string;
	position: Vec2;
	heading: number;
	/** Set when this villager is a squad disciple; links the battle actor and portrait. */
	discipleId?: DiscipleId;
	questLines: string[];
	/** Offered at the village post once the first-day quest is complete. */
	practiceLines?: string[];
	/** Said instead of the ambient lines once the first-day quest is complete; starts nothing. */
	afterFirstDayLines?: string[];
	ambientLines: string[];
};

export const PLAYER_SPAWN: Vec2 = { x: 0, z: 0 };

export const DASH_MARKERS: Vec2[] = [
	{ x: 0, z: -3 },
	{ x: 0, z: -6.5 },
	{ x: 0, z: -10 }
];

export const SHRINE_BELL: { id: 'shrine_bell'; name: string; position: Vec2 } = {
	id: 'shrine_bell',
	name: 'Shrine Bell',
	position: { x: -44, z: -14 }
};

export const PRACTICE_DART: { id: 'practice_dart'; name: string } = {
	id: 'practice_dart',
	name: 'Practice Dart'
};

export const VILLAGERS: VillagerContent[] = [
	{
		id: 'elder_shen',
		name: 'Elder Shen',
		position: { x: -4, z: -3 },
		heading: Math.PI * 0.25,
		questLines: [
			'So you are the new initiate. Bow, and let me look at you.',
			'Good. From today you train beneath this roof.',
			'The gate markers on the north road come first — dash through all three in order.'
		],
		// CASSIO-29 writes his cultivation lines; they go here as `afterFirstDayLines`.
		ambientLines: ['The mountain rewards those who keep climbing.']
	},
	{
		id: 'senior_brother_lu',
		name: 'Senior Brother Lu',
		position: { x: 2.6, z: 1 },
		heading: -Math.PI * 0.5,
		questLines: [
			'Elder Shen sent you? Then you can stand in the ring.',
			'Enough talk — show me what those legs can do!'
		],
		practiceLines: [
			'So the initiate can hold a blade. Good.',
			'The training yard is yours now — bring the others and we will drill as a squad.'
		],
		ambientLines: ['Earn your introduction first, initiate.']
	},
	{
		id: 'auntie_qin',
		name: 'Auntie Qin',
		position: { x: 1.2, z: -9.5 },
		heading: 0,
		questLines: [
			"Elder Shen's new sprout, aren't you? He sends every first-day disciple to me.",
			'Two Lesser Healing Pills, fresh from the Herbalist. The sect keeps the tab.',
			'Put one where your hand falls — open your bag and set it on a quick slot.'
		],
		ambientLines: ['The Herbalist keeps a poultice for every training bruise, little one.']
	},
	{
		id: 'old_zhu',
		name: 'Old Zhu',
		position: { x: -48, z: -15 },
		heading: Math.PI * 0.5,
		questLines: [],
		ambientLines: [
			'That bell has called disciples to dawn practice since before your elder was born.',
			'Ring it true, little one, and even the bamboo seems to stand a little straighter.'
		]
	},
	{
		id: 'peddler_wei',
		name: 'Peddler Wei',
		position: { x: 30, z: 38 },
		heading: -Math.PI * 0.5,
		questLines: [],
		ambientLines: [
			'Charms, tonics, fresh river pears — Jadebank Market stocks whatever the mountain forgets.',
			'Cross the last bridge before dusk, disciple. The boardwalk lamps are kind, but the river mist is not.'
		]
	},
	{
		id: 'junior_sister_mei',
		name: DISCIPLES.mei.name,
		discipleId: 'mei',
		position: { x: 16, z: 2.5 },
		heading: -Math.PI * 0.5,
		questLines: [],
		ambientLines: [
			'Willow Darts keeps my hands busy, but the river keeps eating my practice darts.',
			'If you find any lying on the west bank, bring them back before the reeds do.'
		]
	},
	{
		id: 'brother_shi',
		name: DISCIPLES.shi.name,
		discipleId: 'shi',
		position: { x: -3.5, z: 3.5 },
		heading: Math.PI * 0.75,
		questLines: [],
		ambientLines: [
			'The staff is not about strength. It is about where you stand when the strength arrives.',
			'Come at me properly, initiate — the yard keeps the score, not the bruises.'
		]
	},
	{
		id: 'sister_lan',
		name: DISCIPLES.lan.name,
		discipleId: 'lan',
		position: { x: -40.5, z: -15.5 },
		heading: Math.PI * 0.5,
		questLines: [],
		ambientLines: [
			'The shrine keeps me breathing, but Auntie Qin keeps me standing.',
			'Stand quietly here and even the bamboo joins the lesson.'
		]
	},
	{
		id: 'brother_tao',
		name: DISCIPLES.tao.name,
		discipleId: 'tao',
		position: { x: 4.6, z: 2.6 },
		heading: Math.PI,
		questLines: [],
		ambientLines: [
			'Two against two is the oldest lesson in the yard: trust your partner or lose twice.',
			'Lu and I spar most evenings. You should watch before you try it.'
		]
	}
];

export const QUEST_STEPS: QuestStep[] = [
	{
		id: 'pay_respects',
		kind: 'talk',
		targetId: 'elder_shen',
		title: '拜师 Pay Respects',
		instruction: 'Pay respects to Elder Shen in the courtyard'
	},
	{
		id: 'lightness_training',
		kind: 'dashMarkers',
		targetId: 'gate_markers',
		title: '轻功 Lightness Training',
		instruction: 'Dash through the three gate markers in order'
	},
	{
		id: 'fetch_medicine',
		kind: 'receiveItem',
		targetId: 'auntie_qin',
		title: '取药 Fetch Medicine',
		instruction:
			'Fetch medicine from Auntie Qin by the Herbalist and assign a pill to a quick slot',
		grant: { itemId: 'lesser_healing_pill', count: 2 }
	},
	{
		id: 'ring_shrine_bell',
		kind: 'object',
		targetId: 'shrine_bell',
		title: '鸣钟 Ring the Shrine Bell',
		instruction: 'Ring the shrine bell at the Whispering Bamboo Shrine west of the village'
	},
	{
		id: 'spar',
		kind: 'battle',
		targetId: 'senior_brother_lu',
		title: '切磋 Spar',
		instruction: 'Speak with Senior Brother Lu and win the spar',
		encounterId: 'first_day_spar'
	}
];

/** Mei's three dart pickups on the river's west bank, in walking order. */
export const MEI_DART_POINTS: readonly Vec2[] = [
	{ x: 16.8, z: -9 },
	{ x: 16.8, z: 9 },
	{ x: 16.8, z: 16 }
];

/** Authored order is the tracking priority for open lines. */
export const QUEST_LINES: readonly QuestLine[] = [
	{
		id: 'mei_darts',
		title: "Junior Sister Mei's Darts",
		unlock: { kind: 'firstDayComplete' },
		joins: 'mei',
		steps: [
			{
				id: 'mei_talk_start',
				kind: 'talk',
				targetId: 'junior_sister_mei',
				title: '梅 Find the Darts',
				instruction: 'Speak with Junior Sister Mei at the west end of the bridge',
				lines: [
					'You found me. My darts did not.',
					'Three of them rolled into the west bank grass — I marked the spots.',
					'Bring them back and I will show you how a Willow throws.'
				]
			},
			{
				id: 'mei_collect_darts',
				kind: 'collect',
				targetId: 'practice_dart',
				title: '梅 Pick Up the Darts',
				instruction: "Pick up the three practice darts on the river's west bank",
				points: MEI_DART_POINTS
			},
			{
				id: 'mei_talk_return',
				kind: 'talk',
				targetId: 'junior_sister_mei',
				title: '梅 Return to Mei',
				instruction: 'Return the darts to Junior Sister Mei',
				lines: [
					'All three? You walk quickly for a first-day initiate.',
					'Welcome to the squad — Willow Darts flies at your side now.'
				]
			}
		]
	},
	{
		id: 'shi_spar',
		title: "Brother Shi's Challenge",
		unlock: { kind: 'firstDayComplete' },
		joins: 'shi',
		steps: [
			{
				id: 'shi_battle',
				kind: 'battle',
				targetId: 'brother_shi',
				title: '石 Accept the Challenge',
				instruction: 'Speak with Brother Shi in the courtyard and win his spar',
				encounterId: 'shi_spar',
				lines: [
					'You are the one who out-stepped Lu? Then out-step me.',
					'The yard rules: one of me, one of you. Begin when you are ready.'
				]
			}
		]
	},
	{
		id: 'lan_medicine',
		title: 'Medicine for Sister Lan',
		unlock: { kind: 'firstDayComplete' },
		joins: 'lan',
		steps: [
			{
				id: 'lan_talk_qin',
				kind: 'talk',
				targetId: 'auntie_qin',
				title: '岚 Ask Auntie Qin',
				instruction: 'Ask Auntie Qin about Sister Lan',
				lines: [
					'Sister Lan? She prays at the bamboo shrine almost every morning.',
					'Her joints ache in the river mist — she could use a friendly face.'
				]
			},
			{
				id: 'lan_talk_lan',
				kind: 'talk',
				targetId: 'sister_lan',
				title: '岚 Visit Sister Lan',
				instruction: 'Visit Sister Lan at the Whispering Bamboo Shrine',
				lines: [
					'Auntie Qin sent you? She worries like the mountain leans — constantly.',
					'Sit with me a while. A disciple who watches the bamboo breathe learns the sect faster.'
				]
			}
		]
	},
	{
		id: 'tao_pair_spar',
		title: 'Two Against Two',
		unlock: { kind: 'firstDayComplete' },
		joins: 'tao',
		steps: [
			{
				id: 'tao_battle',
				kind: 'battle',
				targetId: 'brother_tao',
				title: '陶 Two Against Two',
				instruction: 'Speak with Brother Tao and win the pair spar with Senior Brother Lu',
				encounterId: 'tao_pair_spar',
				lines: [
					'Lu speaks well of your footwork. Let us see it against two.',
					'My partner and I start easy — mostly. Lu fights at your side.'
				]
			}
		]
	},
	{
		id: 'bandits_at_the_gate',
		title: 'Bandits at the Gate',
		unlock: { kind: 'companions', count: 4 },
		steps: [
			{
				id: 'bandits_battle',
				kind: 'battle',
				targetId: 'elder_shen',
				title: '敌 Drive Off the Bandits',
				instruction: 'Speak with Elder Shen to drive the bandits from the shrine grove',
				encounterId: 'bandits_at_the_gate',
				lines: [
					'Bandits hold the shrine grove — the bell we rang this morning is theirs tonight.',
					'Choose four companions to march with you. Begin the march when the deployment is set.'
				]
			}
		]
	}
];

export function getVillager(id: VillagerId): VillagerContent {
	const villager = VILLAGERS.find((entry) => entry.id === id);
	if (!villager) {
		throw new Error(`Unknown villager: ${id}`);
	}
	return villager;
}
