import type { Message } from '$lib/i18n/message';
import type {
	ArtMastery,
	BattleEvent,
	BattleForecast,
	BattleMoveTarget,
	BattleOutcome,
	BattlePillId,
	BattleSide,
	BattleState,
	Cell,
	DiscipleId,
	EncounterId,
	EncounterPlacements,
	ExternalArtId,
	Facing,
	FirstWinId,
	InternalArtId,
	MasteryLevel,
	Meridian,
	MeridianId,
	MeridianPoint,
	MoveId,
	MoveSlot,
	MoveTargeting,
	PracticeGradeId,
	ReachableCell,
	RosterEntry,
	Terrain,
	WeaponId
} from './battle';
import type { MoveDiagram } from './moveDiagrams';
import type { QuestLineId } from './villageContent';

export type VillagerId =
	| 'elder_shen'
	| 'senior_brother_lu'
	| 'auntie_qin'
	| 'old_zhu'
	| 'peddler_wei'
	| 'junior_sister_mei'
	| 'brother_shi'
	| 'sister_lan'
	| 'brother_tao';

export type InteractTargetId = VillagerId | 'shrine_bell' | 'practice_dart';

export type InteractTarget = {
	id: InteractTargetId;
	position: Vec2;
};

export type GameMode =
	| { kind: 'explore' }
	| { kind: 'dialogue'; villagerId: VillagerId; lineIndex: number }
	| { kind: 'battle'; session: BattleModeSession };

export type GameModeKind = GameMode['kind'];

/** The one modal village overlay. */
export type GameOverlay = 'bag' | 'arts';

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
	/** The U arts edge; battle and overlay refusal rules live in stepGame. */
	toggleArts: boolean;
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

/** Any catalog art a disciple can know or equip; the sect library spans both categories. */
export type ArtId = ExternalArtId | InternalArtId;

export type ItemId =
	| 'lesser_healing_pill'
	| 'lesser_qi_pill'
	| 'training_sword'
	| 'linen_training_robe'
	| 'tempered_practice_sword'
	| 'reinforced_training_robe'
	| 'jade_breathing_charm'
	| 'manual_stone_palm'
	| 'jade_coin'
	| 'manual_still_lake';

export type ItemKind = 'consumable' | 'equipment' | 'manual' | 'currency';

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
	/** The catalog art a manual teaches; manuals have no use effect or equipment slot. */
	teachesArtId?: ArtId;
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
	| { type: 'readManual'; itemId: ItemId }
	| { type: 'equipArt'; discipleId: DiscipleId; artId: ArtId }
	| { type: 'inspectArt'; artId: ArtId }
	| { type: 'openPoint'; discipleId: DiscipleId; meridianId: MeridianId; point: number }
	| { type: 'resetPoints'; discipleId: DiscipleId }
	| { type: 'raiseArt'; artId: ArtId; level: MasteryLevel }
	| { type: 'toggleArts' }
	| { type: 'closeArts' }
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

/** A bag manual: knowledge only, so it has no use or equipment affordance. */
export type HudInventoryManual = {
	itemId: ItemId;
	name: string;
	description: string;
	count: number;
	/** The taught art is already in the derived sect library. */
	known: boolean;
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
	consumables: HudInventoryItem[];
	equipment: HudInventoryItem[];
	manuals: HudInventoryManual[];
	currency: HudInventoryItem[];
	equipmentSlots: HudEquipmentSlot[];
	quickSlots: HudQuickSlot[];
	feedback: Message | null;
	feedbackIsRejection: boolean;
	lastRewardText: Message | null;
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
	/** Living initiative this round, in turn order. */
	order: string[];
	/** Fighters in `order` that already took their turn. */
	actedIds: string[];
	/** Last settled next-round preview from getTurnOrder; empty once terminal. */
	nextRound: string[];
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
	/** Rewards this session actually granted; empty for defeats and rewardless replays. */
	rewards: ItemReward[];
	/** True when this win advanced the first-day step or an open quest line. */
	questAdvanced: boolean;
	/** Catalog name of the disciple the winning errand joined; a join posts no toast. */
	joinedName?: string;
	/** Cultivation this win earned; absent for a defeat. */
	cultivation?: number;
	rounds: number;
};

export type BattleEffect = {
	id: number;
	position: Vec2;
	age: number;
	damage: number;
	/** The side of the fighter that took the hit; drives ally/enemy damage-number styling. */
	side: BattleSide;
};

/** Battle-board geometry derived by the simulation for the renderer. */
export type BattleOverlayState = {
	active: boolean;
	reachable: ReachableCell[];
	targets: BattleMoveTarget[];
};

/** One battle-mode owner: authoritative state, presentation, playback and selection. */
export type BattleSession = {
	phase: 'combat';
	/** The authored encounter this session started from; Retry restarts the same one. */
	encounterId: EncounterId;
	/** The practice grade being fought, which Retry keeps; 1 for a battle without grades. */
	grade: PracticeGradeId;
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

/**
 * The deployment roster screen. Committed placements stay here and never enter the save; only
 * the persistent roster does. No battle engine state exists until Begin.
 */
export type DeploymentSession = {
	phase: 'deployment';
	encounterId: EncounterId;
	/** The picked practice grade, for this session only; 1 for a battle without grades. */
	grade: PracticeGradeId;
	/** Committed starting cells keyed by disciple; the hero is always present. */
	placements: EncounterPlacements;
	/** The disciple being placed or repositioned; null when nothing is selected. */
	selectedDiscipleId: DiscipleId | null;
	cursor: Cell;
	/** Battle edges received with a pause edge; they re-enter arrival order after resume. */
	queuedIntents: BattleIntentEvent[];
};

export type BattleModeSession = DeploymentSession | BattleSession;

/** Neutral UI facts emitted beside engine events; they need no battle to interpret. */
export type BattleUiNotice = { type: 'uiSelect' } | { type: 'uiConfirm' } | { type: 'uiCancel' };

/** Everything the presentation layer may play: real engine events plus the UI facts. */
export type BattlePresentationNotice = BattleEvent | BattleUiNotice;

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
	| { type: 'selectDisciple'; discipleId: DiscipleId }
	| { type: 'reserveDisciple'; discipleId: DiscipleId }
	| { type: 'beginBattle' }
	| { type: 'stepGrade'; by: -1 | 1 }
	| { type: 'pickGrade'; grade: PracticeGradeId }
	| { type: 'selectMove'; slot: MoveSlot }
	| { type: 'guard' }
	| { type: 'gatherQi' }
	| { type: 'faceMode' }
	| { type: 'useQuickSlot'; slot: QuickSlotNumber }
	| { type: 'cancel' }
	| { type: 'retry' }
	| { type: 'return' };

export type HudBattlePhase = 'select' | 'facing' | 'busy' | 'result';

/** The optional movement / action / facing steps of the hero's turn. */
export type HudBattleStep = 'move' | 'act' | 'face';

/** One fighter as the HUD presents it: shown resources plus stable identity and stats. */
export type HudBattleFighter = {
	id: string;
	side: BattleSide;
	name: string;
	shortName: string;
	pose: BattlePose;
	cell: Cell;
	/** Interpolated board position from battleShownPosition. */
	position: Vec2;
	health: number;
	maxHealth: number;
	qi: number;
	maxQi: number;
	facing: Facing;
	guarding: boolean;
	power: number;
	agility: number;
	moveBudget: number;
	externalArtId: ExternalArtId;
	externalArtName: string;
	internalArtId: InternalArtId;
	internalArtName: string;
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
	targeting: MoveTargeting;
	enabled: boolean;
	reason: string | null;
};

/** The selected/hovered cell's terrain and weighted reachable cost. */
export type HudBattleCellTag = {
	cell: Cell;
	/** World centre of the cell for projected overlays. */
	world: Vec2;
	terrain: Terrain;
	/** Reachable movement cost, or null when the cell cannot be entered. */
	cost: number | null;
	budget: number;
};

/** Accepted forecastMove rows, plus the selected aim's affected area. */
export type HudBattleForecast = BattleForecast & {
	cells: Cell[];
	targetIds: string[];
};

export type HudBattleQuickSlot = {
	slot: QuickSlotNumber;
	pillId: BattlePillId | null;
	label: string;
	count: number;
	usable: boolean;
};

/** One granted reward as the result scroll presents it; catalog data only, never library state. */
export type HudBattleReward = ItemReward & {
	kind: ItemKind;
	description: string;
	/** A manual teaching an art the sect does not know yet. */
	isNewArt: boolean;
};

/** Granted rewards stay plain `ItemReward[]`; this projection reads them for the HUD. */
export type HudBattleResult = Omit<BattleResult, 'rewards'> & {
	rewards: HudBattleReward[];
	/** The practice grade this battle was fought at; absent for a battle without grades. */
	practiceGrade?: PracticeGradeId;
};

/** Plain battle HUD data; legal options come from authoritative state, stats from `shown`. */
export type HudBattle = {
	round: number;
	activeId: string;
	/** Stable hero identity for defeat, equipment and solo logic; never the active actor. */
	heroId: string;
	activeName: string;
	activeIsSquad: boolean;
	phase: HudBattlePhase;
	fighters: Record<string, HudBattleFighter>;
	order: string[];
	actedIds: string[];
	nextRound: string[];
	objective: string;
	/** Neutral battle chrome beside the objective: the encounter's name and single glyph. */
	name: string;
	hanzi: string;
	/** Result-scroll labels from the same encounter descriptor. */
	retryLabel: string;
	replayLabel: string;
	remainingFoes: number;
	step: HudBattleStep | null;
	prompt: Message;
	selection: HudBattleSelection;
	moves: HudBattleMove[];
	moveCost: number | null;
	cellTag: HudBattleCellTag;
	forecast: HudBattleForecast | null;
	quickSlots: HudBattleQuickSlot[];
	moveEnabled: boolean;
	guardEnabled: boolean;
	gatherEnabled: boolean;
	faceEnabled: boolean;
	confirmEnabled: boolean;
	cancelEnabled: boolean;
	result: HudBattleResult | null;
	error: string | null;
};

/** One roster card on the deployment tray, derived from the persistent roster and placements. */
export type HudDeploymentCard = {
	discipleId: DiscipleId;
	name: string;
	shortName: string;
	externalArtId: ExternalArtId;
	externalArtName: string;
	internalArtId: InternalArtId;
	internalArtName: string;
	placed: boolean;
	cell: Cell | null;
	selected: boolean;
	canSelect: boolean;
	canReserve: boolean;
};

/** One fixed opponent in the deployment preview; no live combat resource exists yet. */
export type HudDeploymentEnemy = {
	id: string;
	name: string;
	shortName: string;
	cell: Cell;
	/** World centre of the authored start cell for projected overlays. */
	position: Vec2;
	/** Authored starting health; the deployment preview shows it full, not a combat resource. */
	maxHealth: number;
	archetype: 'aggressor' | 'marksman' | 'guardian';
	externalArtId: ExternalArtId;
	externalArtName: string;
	internalArtId: InternalArtId;
	internalArtName: string;
};

/** Plain deployment HUD data; every placement decision is owned by the deployment reducer. */
export type HudDeployment = {
	encounterId: EncounterId;
	name: string;
	objective: string;
	roster: HudDeploymentCard[];
	placements: { discipleId: DiscipleId; cell: Cell }[];
	startingCells: Cell[];
	enemies: HudDeploymentEnemy[];
	/** Committed fighters including the hero. */
	count: number;
	maxCount: number;
	selectedDiscipleId: DiscipleId | null;
	cursor: Cell;
	cursorWorld: Vec2;
	prompt: Message;
	beginEnabled: boolean;
	cancelEnabled: boolean;
	/** The grade card; null for an encounter without grades. */
	practice: HudPracticeGrade | null;
};

/** The picked practice grade among the five, its opponents' strength and what a win pays. */
export type HudPracticeGrade = {
	grade: PracticeGradeId;
	dots: { grade: PracticeGradeId; status: 'won' | 'open' | 'locked' }[];
	healthPercent: number;
	power: number;
	/** The named stage of the opponents' arts. */
	stage: { name: string; hanzi: string };
	firstWin: number;
	repeatWin: number;
	firstWinClaimed: boolean;
};

/** One of an art's ten mastery levels, in the scroll's words. */
export type HudMasteryLevel = {
	level: MasteryLevel;
	cost: number;
	/** What this level adds to the one before. */
	gain: Message;
	/** The four named levels; `effect` is the art's own there, and Novice has none. */
	milestone: { name: string; hanzi: string; effect: Message | null } | null;
	/** Levels are reached in order: only the first missing one is `next`. */
	status: 'reached' | 'next' | 'locked';
};

/** Exactly what the next battle fields for one disciple under one internal art. */
export type HudArtsSheet = {
	maxHealth: number;
	maxQi: number;
	power: number;
	agility: number;
	movement: number;
	qiRegen: number;
	gatherBonus: number;
	damageTakenPercent: number;
	moveBonus: number;
};

/** One move at the sect's level of its art, with the north-facing illustration. */
export type HudArtsMoveCard = {
	slot: MoveSlot;
	moveId: MoveId;
	name: string;
	qiCost: number;
	baseDamage: number;
	/** What the sect's mastery adds to the damage; 0 at level 1. */
	damageBonusPercent: number;
	targeting: MoveTargeting;
	ignoreGuard: boolean;
	qiDrain: number;
	/** The share of the drained qi that the attacker gains. */
	qiReturnPercent: number;
	description: Message;
	diagram: MoveDiagram;
};

export type HudArtsPractitioner = {
	discipleId: DiscipleId;
	name: string;
};

export type HudArtsExternalEntry = {
	artId: ExternalArtId;
	name: string;
	description: string;
	isNew: boolean;
	weaponId: WeaponId;
	/** The one disciple who can use this art, joined or not. */
	user: HudArtsPractitioner;
	/** All ten, with those the sect reached; everyone who equips the art fights at the last one. */
	levels: HudMasteryLevel[];
	moves: HudArtsMoveCard[];
};

export type HudArtsInternalEntry = {
	artId: InternalArtId;
	name: string;
	description: string;
	isNew: boolean;
	/** Joined disciples currently fielding this art, in roster order. */
	practitioners: HudArtsPractitioner[];
	levels: HudMasteryLevel[];
};

/** The available sect library, grouped by category in stable catalog order. */
export type HudArtsLibrary = {
	external: HudArtsExternalEntry[];
	internal: HudArtsInternalEntry[];
};

export type HudArtsInternalSheet = {
	artId: InternalArtId;
	name: string;
	sheet: HudArtsSheet;
};

/** One joined disciple: current slots and next-battle sheet plus internal-art candidates. */
export type HudArtsCard = {
	discipleId: DiscipleId;
	name: string;
	shortName: string;
	weaponId: WeaponId;
	externalArtId: ExternalArtId;
	externalArtName: string;
	internalArtId: InternalArtId;
	internalArtName: string;
	sheet: HudArtsSheet;
	/** One sheet per known internal art (the current art included), catalog order. */
	internalSheets: HudArtsInternalSheet[];
	/** The same four meridians for everyone, with this disciple's progress. */
	meridians: HudMeridian[];
	/** What a reset of this disciple returns. */
	cultivationSpent: number;
};

export type HudMeridianPoint = MeridianPoint & {
	cost: number;
	/** Points open in order: only the first closed one is `next`. */
	status: 'open' | 'next' | 'locked';
};

export type HudMeridian = Omit<Meridian, 'points' | 'effect'> & {
	points: HudMeridianPoint[];
	openCount: number;
	/** The disciple's sheet with one more point open; null once the meridian is whole. */
	nextSheet: HudArtsSheet | null;
};

/** The arts scroll read model; projected only while the arts overlay owns focus. */
export type HudArtsSnapshot = {
	/** The squad's shared pool. */
	cultivation: number;
	roster: HudArtsCard[];
	library: HudArtsLibrary;
};

export type GameState = {
	mode: GameMode;
	paused: boolean;
	quest: QuestProgress;
	prompt: Message | null;
	player: FighterState;
	effects: DashEffect[];
	elapsed: number;
	nextEffectId: number;
	items: ItemProgress;
	/** Per-errand step progress, fresh until the first day completes. */
	questLines: Record<QuestLineId, QuestProgress>;
	/** One pool the whole squad spends on acupoints and arts. */
	cultivation: number;
	/** Persistent membership, equipped arts and open points; never derived from quest progress on load. */
	roster: RosterEntry[];
	/** Arts learned from manuals; joined disciples' catalog arts are derived, never stored here. */
	learnedArtIds: ArtId[];
	/** Arts the disciples have inspected; New is derived as known and unseen. */
	seenArtIds: ArtId[];
	/** The sect's level in each art it raised; nobody has to equip it. */
	artMastery: ArtMastery;
	/** First wins already paid, one for each practice grade; they also decide which grades are open. */
	firstWinsClaimed: FirstWinId[];
	/** The one open modal village overlay; at most one owns focus at a time. */
	overlay: GameOverlay | null;
	itemFeedback: Message | null;
	itemFeedbackRemaining: number;
	itemFeedbackIsRejection: boolean;
	interactTarget: InteractTarget | null;
	markerProgress: MarkerProgress | null;
};

/** Everything a save keeps; transient menu, battle and feedback state never enters it. */
export type GameProgress = Pick<
	GameState,
	| 'items'
	| 'cultivation'
	| 'quest'
	| 'questLines'
	| 'roster'
	| 'learnedArtIds'
	| 'seenArtIds'
	| 'artMastery'
	| 'firstWinsClaimed'
>;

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
	side: BattleSide;
};

export type HudInteractTarget = {
	id: InteractTargetId;
	name: string;
	position: Vec2;
};

export type HudQuestStep = {
	chainId: 'first_day' | QuestLineId;
	chainTitle: string;
	stepIndex: number;
	stepCount: number;
	title: string;
	instruction: string;
};

/** One open recruitment errand other than the tracked one, in authored order. */
export type HudOpenQuest = {
	chainId: QuestLineId;
	chainTitle: string;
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
	/** Open errands other than the tracked one, in authored order. */
	openQuests: HudOpenQuest[];
	villagers: HudVillager[];
	objective: string;
	markerProgress: MarkerProgress | null;
	prompt: Message | null;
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
	deployment: HudDeployment | null;
	/** The arts scroll projection; null unless the arts overlay owns focus. */
	arts: HudArtsSnapshot | null;
	isPaused: boolean;
	/** Which modal overlay owns focus. */
	overlay: GameOverlay | null;
	inventory: HudInventorySnapshot;
};
