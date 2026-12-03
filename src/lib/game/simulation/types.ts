import type {
	BattleEvent,
	BattleMoveTarget,
	BattleOutcome,
	BattlePillId,
	BattleState,
	Cell,
	Facing,
	MoveId,
	MoveSlot,
	ReachableCell
} from './battle/types';

export type VillagerId =
	| 'elder_shen'
	| 'senior_brother_lu'
	| 'auntie_qin'
	| 'old_zhu'
	| 'peddler_wei';

export type InteractTargetId = VillagerId | 'shrine_bell';

export type InteractTarget = {
	id: InteractTargetId;
	position: Vec2;
};

export type GameMode =
	| { kind: 'explore' }
	| { kind: 'dialogue'; villagerId: VillagerId; lineIndex: number }
	| { kind: 'battle'; session: BattleSession };

export type GameModeKind = GameMode['kind'];

export type QuestProgress = {
	stepIndex: number;
	stepProgress: number;
};

export type Vec2 = {
	x: number;
	z: number;
};

/** Village player state. Battle resources live in the spar session, never here. */
export type FighterState = {
	position: Vec2;
	heading: number;
	health: number;
	maxHealth: number;
	qi: number;
	maxQi: number;
	dashCooldown: number;
};

export type InputSnapshot = {
	moveX: number;
	moveZ: number;
	dash: boolean;
	interact: boolean;
	pause: boolean;
	toggleInventory: boolean;
	/** Arrival-sequenced raw battle edges; selection rules live in stepGame. */
	battleIntents: BattleIntentEvent[];
	reducedMotion: boolean;
};

/** Village dash flourish. Battle damage numbers live in the fight session. */
export type DashEffect = {
	id: number;
	position: Vec2;
	age: number;
};

export type ItemId =
	| 'lesser_healing_pill'
	| 'lesser_qi_pill'
	| 'training_sword'
	| 'linen_training_robe'
	| 'tempered_practice_sword'
	| 'reinforced_training_robe'
	| 'jade_breathing_charm';

export type ItemKind = 'consumable' | 'equipment';

export type EquipmentSlot = 'weapon' | 'robe' | 'accessory';

export type QuickSlotNumber = 1 | 2 | 3;

export type ConsumableEffect =
	| { resource: 'health'; amount: number }
	| { resource: 'qi'; amount: number };

export type EquipmentStats = {
	powerBonus: number;
	maxHealthBonus: number;
	maxQiBonus: number;
};

export type ItemDefinition = {
	id: ItemId;
	name: string;
	shortName: string;
	kind: ItemKind;
	description: string;
	consumable?: ConsumableEffect;
	equipmentSlot?: EquipmentSlot;
	stats?: EquipmentStats;
};

export type ItemInventory = Partial<Record<ItemId, number>>;

export type EquipmentLoadout = Record<EquipmentSlot, ItemId | null>;

export type QuickSlotLoadout = Record<QuickSlotNumber, ItemId | null>;

export type ItemReward = {
	itemId: ItemId;
	count: number;
};

export type ItemProgress = {
	version: 1;
	inventory: ItemInventory;
	equipment: EquipmentLoadout;
	quickSlots: QuickSlotLoadout;
	rewardSeed: number;
	lastReward: ItemReward | null;
};

/** Equipment bonuses only; village and battle add them to their own base stats. */
export type PlayerItemStats = {
	maxHealthBonus: number;
	maxQiBonus: number;
	powerBonus: number;
};

export type GameCommand =
	| { type: 'toggleInventory' }
	| { type: 'closeInventory' }
	| { type: 'equipItem'; itemId: ItemId }
	| { type: 'assignQuickSlot'; slot: QuickSlotNumber; itemId: ItemId | null }
	| { type: 'battleIntent'; intent: BattleIntent; sequence: number }
	| { type: 'togglePause' };

export type HudInventoryItem = {
	itemId: ItemId;
	name: string;
	shortName: string;
	kind: ItemKind;
	description: string;
	count: number;
	equipmentSlot: EquipmentSlot | null;
	isEquipped: boolean;
};

export type HudEquipmentSlot = {
	slot: EquipmentSlot;
	label: string;
	item: HudInventoryItem | null;
};

export type HudQuickSlot = {
	slot: QuickSlotNumber;
	itemId: ItemId | null;
	label: string;
	count: number;
	/** Exploration slots are read-only loadout indicators; battle uses its own. */
	usable: boolean;
};

export type HudInventorySnapshot = {
	isOpen: boolean;
	consumables: HudInventoryItem[];
	equipment: HudInventoryItem[];
	equipmentSlots: HudEquipmentSlot[];
	quickSlots: HudQuickSlot[];
	feedback: string | null;
	feedbackIsRejection: boolean;
	lastRewardText: string | null;
};

export type MarkerProgress = {
	current: number;
	total: number;
};

export type BattlePose = 'idle' | 'strike' | 'guard' | 'hit' | 'defeated';

export type BattleShownFighter = {
	cell: Cell;
	facing: Facing;
	health: number;
	maxHealth: number;
	qi: number;
	maxQi: number;
	guarding: boolean;
	pose: BattlePose;
};

/** Presentation-only battle view folded from events; authoritative rules stay in `battle`. */
export type BattleShown = {
	round: number;
	activeId: string | null;
	outcome: BattleOutcome;
	fighters: Record<string, BattleShownFighter>;
	bag: Partial<Record<BattlePillId, number>>;
};

export type BattleSelectionMode = 'idle' | 'move' | 'aim' | 'facing';

export type BattleSelection = {
	mode: BattleSelectionMode;
	cursor: Cell;
	moveId: MoveId | null;
	aim: Cell | null;
	facing: Facing;
	/** A pointer selected this aim once; a second click on it confirms. */
	confirmed: boolean;
};

export type BattleResult = {
	outcome: Exclude<BattleOutcome, 'ongoing'>;
	rewardText: string | null;
};

export type BattleEffect = {
	id: number;
	position: Vec2;
	age: number;
	damage: number;
	target: 'player' | 'rival';
};

/** Battle-board geometry derived by the simulation for the renderer. */
export type BattleOverlayState = {
	active: boolean;
	reachable: ReachableCell[];
	targets: BattleMoveTarget[];
};

/** One battle-mode owner: authoritative state, presentation, playback and selection. */
export type BattleSession = {
	battle: BattleState;
	shown: BattleShown;
	pending: (BattleEvent | { type: 'holdHit' })[];
	eventElapsed: number;
	selection: BattleSelection;
	result: BattleResult | null;
	finalized: boolean;
	effects: BattleEffect[];
	nextEffectId: number;
	aiError: string | null;
	overlay: BattleOverlayState;
	/** Battle edges received with a pause edge; they re-enter arrival order after resume. */
	queuedIntents: BattleIntentEvent[];
};

/** A raw battle edge with the monotonic arrival sequence shared by keyboard and HUD input. */
export type BattleIntentEvent = {
	sequence: number;
	intent: BattleIntent;
};

export type BattleIntent =
	| { type: 'moveMode' }
	| { type: 'cursor'; dx: number; dz: number }
	| { type: 'hoverCell' | 'clickCell'; cell: Cell }
	| { type: 'pointerExit' }
	| { type: 'confirm' }
	| { type: 'selectMove'; slot: MoveSlot }
	| { type: 'guard' }
	| { type: 'gatherQi' }
	| { type: 'faceMode' }
	| { type: 'useQuickSlot'; slot: QuickSlotNumber }
	| { type: 'cancel' }
	| { type: 'retry' }
	| { type: 'return' };

export type HudBattlePhase = 'select' | 'facing' | 'busy' | 'result';

export type HudBattleFighter = {
	cell: Cell;
	health: number;
	maxHealth: number;
	qi: number;
	maxQi: number;
	facing: Facing;
	guarding: boolean;
};

export type HudBattleSelection = {
	mode: BattleSelectionMode;
	cursor: Cell;
	moveId: MoveId | null;
	aim: Cell | null;
	facing: Facing;
};

export type HudBattleMove = {
	slot: MoveSlot;
	moveId: MoveId;
	name: string;
	qiCost: number;
	enabled: boolean;
	reason: string | null;
};

export type HudBattleForecast = {
	moveId: MoveId;
	aim: Cell;
	damage: number;
	counter: number;
	qiCost: number;
	actorHealthAfter: number;
	targetIds: string[];
	outcome: BattleOutcome;
};

export type HudBattleQuickSlot = {
	slot: QuickSlotNumber;
	pillId: BattlePillId | null;
	label: string;
	count: number;
	usable: boolean;
};

/** Plain battle HUD data; legal options come from authoritative state, stats from `shown`. */
export type HudBattle = {
	round: number;
	activeId: string;
	activeName: string;
	activeIsHero: boolean;
	phase: HudBattlePhase;
	hero: HudBattleFighter;
	rival: HudBattleFighter;
	selection: HudBattleSelection;
	moves: HudBattleMove[];
	moveCost: number | null;
	forecast: HudBattleForecast | null;
	quickSlots: HudBattleQuickSlot[];
	moveEnabled: boolean;
	guardEnabled: boolean;
	gatherEnabled: boolean;
	faceEnabled: boolean;
	confirmEnabled: boolean;
	cancelEnabled: boolean;
	result: BattleResult | null;
	error: string | null;
};

export type GameState = {
	mode: GameMode;
	paused: boolean;
	quest: QuestProgress;
	prompt: string | null;
	player: FighterState;
	effects: DashEffect[];
	elapsed: number;
	nextEffectId: number;
	items: ItemProgress;
	inventoryOpen: boolean;
	itemFeedback: string | null;
	itemFeedbackRemaining: number;
	itemFeedbackIsRejection: boolean;
	interactTarget: InteractTarget | null;
	markerProgress: MarkerProgress | null;
};

export type HudDialogue = {
	villagerId: VillagerId;
	speaker: string;
	line: string;
	lineIndex: number;
	lineCount: number;
};

export type HudDamageNumber = {
	id: number;
	position: Vec2;
	age: number;
	damage: number;
	target: 'player' | 'rival';
};

export type HudInteractTarget = {
	id: InteractTargetId;
	name: string;
	position: Vec2;
};

export type HudQuestStep = {
	stepIndex: number;
	title: string;
	instruction: string;
};

export type QuestTargetId = InteractTargetId | 'gate_markers';

export type HudQuestTarget = {
	id: QuestTargetId;
	position: Vec2;
};

export type HudVillager = {
	id: VillagerId;
	name: string;
	position: Vec2;
};

export type HudSnapshot = {
	mode: GameModeKind;
	quest: HudQuestStep | null;
	villagers: HudVillager[];
	objective: string;
	markerProgress: MarkerProgress | null;
	prompt: string | null;
	dialogue: HudDialogue | null;
	damageNumbers: HudDamageNumber[];
	interactTarget: HudInteractTarget | null;
	questTarget: HudQuestTarget | null;
	playerPosition: Vec2;
	region: string | null;
	playerHealth: number;
	playerMaxHealth: number;
	playerQi: number;
	playerMaxQi: number;
	dashCooldown: number;
	dashCooldownMax: number;
	battle: HudBattle | null;
	isPaused: boolean;
	inventory: HudInventorySnapshot;
};
