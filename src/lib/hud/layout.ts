import type { BattleCameraInsets, BattlePhase, WuxiaViewport } from '$lib/game/render/camera';
import type { GameModeKind, GameOverlay } from '$lib/game/simulation/types';

export type HudLayoutInput = {
	mode: GameModeKind;
	isPaused: boolean;
	/** The modal village overlay that owns focus; null when none is open. */
	overlay: GameOverlay | null;
	feedbackIsRejection: boolean;
	battleResultOpen: boolean;
	/** Which battle-phase HUD owns the screen; village modes ignore it. */
	battlePhase?: BattlePhase;
};

export type QuestScrollMode = 'full' | 'line' | null;

export type HudLayout = {
	vitals: boolean;
	quest: QuestScrollMode;
	map: boolean;
	anchors: boolean;
	techniques: boolean;
	/** Combat HUD; mutually exclusive with deployment. */
	battle: boolean;
	/** Deployment HUD during the placement phase. */
	deployment: boolean;
	dialogue: boolean;
	banner: boolean;
	damageNumbers: boolean;
	itemFeedback: boolean;
};

export function hudLayout({
	mode,
	isPaused,
	overlay,
	feedbackIsRejection,
	battleResultOpen,
	battlePhase = 'combat'
}: HudLayoutInput): HudLayout {
	const overlayOpen = overlay !== null;
	const modal = isPaused || overlayOpen;
	return {
		vitals: mode === 'explore' && !overlayOpen,
		quest: mode === 'explore' && !modal ? 'full' : null,
		map: mode === 'explore' && !modal,
		anchors: mode === 'explore' && !modal,
		techniques: mode === 'explore',
		battle: mode === 'battle' && !overlayOpen && battlePhase === 'combat',
		deployment: mode === 'battle' && !overlayOpen && battlePhase === 'deployment',
		dialogue: mode === 'dialogue' && !modal,
		banner: mode === 'explore' && !modal,
		damageNumbers: mode !== 'dialogue' && !modal && !battleResultOpen,
		itemFeedback: feedbackIsRejection || (mode !== 'dialogue' && !isPaused && !battleResultOpen)
	};
}

export type BattlePanelSizing = {
	inset: number;
	forecast: { width: number; lane: number };
	fighter: { width: number; height: number };
	actions: { width: number; height: number };
	tracker: { bottom: number; height: number };
	feedback: { bottom: number; width: number; centre: number };
	/** Objective card reservation; the squad turn-order lane stops before it. */
	objective: { width: number };
};

/** Deployment chrome reservations: top banner/opponents card and the bottom roster tray. */
export type DeploymentPanelSizing = {
	inset: number;
	banner: { width: number; height: number };
	opponents: { width: number; height: number };
	tray: {
		width: number;
		height: number;
		card: { width: number; height: number; columns: 3 | 6; rows: 1 | 2 };
		begin: { width: number };
		gap: number;
	};
};

export type BattleClear = { left: number; top: number; right: number; bottom: number };

export type CombatBattleLayout = {
	phase: 'combat';
	insets: BattleCameraInsets;
	clear: BattleClear;
	panels: BattlePanelSizing;
	/** False when the clear band or the lower panel band cannot stay usable. */
	supported: boolean;
	cssVars: Record<string, string>;
};

export type DeploymentBattleLayout = {
	phase: 'deployment';
	insets: BattleCameraInsets;
	clear: BattleClear;
	panels: DeploymentPanelSizing;
	/** False when the clear band or the roster tray cannot fit. */
	supported: boolean;
	cssVars: Record<string, string>;
};

export type BattleLayout = CombatBattleLayout | DeploymentBattleLayout;

/** Below this usable clear-field height the 8x8 board's cells shrink under ~27 px. */
const BATTLE_MIN_USABLE_HEIGHT = 160;

/** The objective card's max width; BattleHud sizes it with the same reservation. */
const BATTLE_OBJECTIVE_WIDTH = 264;

type BattleBreakpoint = {
	inset: number;
	topBand: number;
	bottomBand: number;
	forecastWidth: number;
	forecastLane: number;
	fighterWidth: number;
	fighterHeight: number;
	actionsWidth: number;
	actionsHeight: number;
	trackerBottom: number;
	trackerHeight: number;
	plateHeadroom: number;
	markerMargin: number;
};

// The only viewport breakpoints for the battle chrome. Camera insets and CSS variables both come
// from these values, so the renderer and the panel layout cannot drift apart.
const WIDE: BattleBreakpoint = {
	inset: 26,
	topBand: 174,
	bottomBand: 248,
	forecastWidth: 318,
	forecastLane: 344,
	fighterWidth: 388,
	fighterHeight: 150,
	actionsWidth: 690,
	actionsHeight: 132,
	trackerBottom: 196,
	trackerHeight: 44,
	plateHeadroom: 72,
	markerMargin: 14
};

const COMPACT: BattleBreakpoint = {
	inset: 18,
	topBand: 146,
	bottomBand: 208,
	forecastWidth: 254,
	forecastLane: 272,
	fighterWidth: 330,
	fighterHeight: 132,
	actionsWidth: 560,
	actionsHeight: 116,
	trackerBottom: 160,
	trackerHeight: 40,
	plateHeadroom: 60,
	markerMargin: 12
};

const NARROW: BattleBreakpoint = {
	inset: 14,
	topBand: 124,
	bottomBand: 184,
	forecastWidth: 196,
	forecastLane: 210,
	fighterWidth: 272,
	fighterHeight: 116,
	actionsWidth: 452,
	actionsHeight: 100,
	trackerBottom: 140,
	trackerHeight: 36,
	plateHeadroom: 50,
	markerMargin: 10
};

type DeploymentBreakpoint = {
	inset: number;
	topBand: number;
	bottomBand: number;
	bannerWidth: number;
	bannerHeight: number;
	opponentsWidth: number;
	opponentsHeight: number;
	trayHeight: number;
	cardWidth: number;
	cardHeight: number;
	cardColumns: 3 | 6;
	cardRows: 1 | 2;
	beginWidth: number;
	gap: number;
};

// Deployment reserves the top banner/opponents card and the bottom roster tray. The wide tray
// keeps six cards in one row; the narrow tray wraps them into two rows of three.
const DEPLOY_WIDE: DeploymentBreakpoint = {
	inset: 26,
	// Inset plus the opponents card height; the bottom tray is shorter than the combat panels.
	topBand: 174,
	bottomBand: 238,
	bannerWidth: 380,
	bannerHeight: 68,
	opponentsWidth: 320,
	opponentsHeight: 148,
	trayHeight: 212,
	cardWidth: 186,
	cardHeight: 104,
	cardColumns: 6,
	cardRows: 1,
	beginWidth: 224,
	gap: 10
};

const DEPLOY_COMPACT: DeploymentBreakpoint = {
	inset: 18,
	topBand: 150,
	bottomBand: 214,
	bannerWidth: 340,
	bannerHeight: 58,
	opponentsWidth: 288,
	opponentsHeight: 132,
	trayHeight: 196,
	cardWidth: 150,
	cardHeight: 96,
	cardColumns: 6,
	cardRows: 1,
	beginWidth: 190,
	gap: 8
};

const DEPLOY_NARROW: DeploymentBreakpoint = {
	inset: 14,
	topBand: 128,
	bottomBand: 196,
	// A centered 240 px banner clears the 220 px right-aligned opponents card by 22 px at the
	// 752 px floor: 240 <= 752 - 2 * 14 - 2 * 220 - 2 * 12.
	bannerWidth: 240,
	bannerHeight: 48,
	opponentsWidth: 220,
	opponentsHeight: 112,
	trayHeight: 182,
	cardWidth: 150,
	cardHeight: 68,
	cardColumns: 3,
	cardRows: 2,
	beginWidth: 180,
	gap: 8
};

function byRank(value: number): BattleBreakpoint {
	return value === 2 ? WIDE : value === 1 ? COMPACT : NARROW;
}

function deployByRank(value: number): DeploymentBreakpoint {
	return value === 2 ? DEPLOY_WIDE : value === 1 ? DEPLOY_COMPACT : DEPLOY_NARROW;
}

function breakpointRank(width: number, height: number): number {
	// Compact panels leave too little room for the feedback slot below 1100 px, so that range
	// keeps the narrow table instead of squeezing the toast into the action band.
	const horizontal = width >= 1400 ? 2 : width >= 1100 ? 1 : 0;
	const vertical = height >= 800 ? 2 : height >= 680 ? 1 : 0;
	return Math.min(horizontal, vertical);
}

function battleBreakpoint(width: number, height: number): BattleBreakpoint {
	return byRank(breakpointRank(width, height));
}

/**
 * Pick the richest deployment tier whose roster tray actually fits. Stepping down instead of
 * choosing by rank alone keeps support monotonic across breakpoints: at 1100 px the compact
 * tray needs 1174 px, so the narrow tier stays in use until compact truly fits.
 */
function deploymentBreakpoint(width: number, height: number): DeploymentBreakpoint {
	for (let rank = breakpointRank(width, height); rank >= 0; rank -= 1) {
		const size = deployByRank(rank);
		if (width >= deploymentTrayWidth(size)) return size;
	}
	return DEPLOY_NARROW;
}

function battleInsets(size: BattleBreakpoint): BattleCameraInsets {
	return {
		left: 0,
		top: size.topBand,
		right: size.forecastLane,
		bottom: size.bottomBand,
		headroom: size.plateHeadroom,
		markerMargin: size.markerMargin
	};
}

function deploymentInsets(size: DeploymentBreakpoint): BattleCameraInsets {
	return {
		left: 0,
		top: size.topBand,
		right: 0,
		bottom: size.bottomBand,
		headroom: size.cardRows === 2 ? 56 : 64,
		markerMargin: size.inset
	};
}

/** The roster tray plus its Begin region must fit inside the viewport width. */
function deploymentTrayWidth(size: DeploymentBreakpoint): number {
	const cardGaps = (size.cardColumns - 1) * size.gap;
	return 2 * size.inset + size.cardColumns * size.cardWidth + cardGaps + size.gap + size.beginWidth;
}

function clearRect(viewport: WuxiaViewport, insets: BattleCameraInsets): BattleClear {
	return {
		left: insets.left,
		top: insets.top,
		right: Math.max(0, viewport.width - insets.right),
		bottom: Math.max(0, viewport.height - insets.bottom)
	};
}

function clearVars(clear: BattleClear): Record<string, string> {
	return {
		'--battle-clear-left': `${clear.left}px`,
		'--battle-clear-top': `${clear.top}px`,
		'--battle-clear-right': `${clear.right}px`,
		'--battle-clear-bottom': `${clear.bottom}px`
	};
}

export function battleLayout(viewport: WuxiaViewport): CombatBattleLayout;
export function battleLayout(viewport: WuxiaViewport, phase: 'deployment'): DeploymentBattleLayout;
export function battleLayout(viewport: WuxiaViewport, phase: 'combat'): CombatBattleLayout;
export function battleLayout(
	viewport: WuxiaViewport,
	phase: BattlePhase
): CombatBattleLayout | DeploymentBattleLayout;
export function battleLayout(
	viewport: WuxiaViewport,
	phase: BattlePhase = 'combat'
): CombatBattleLayout | DeploymentBattleLayout {
	return phase === 'deployment' ? deploymentLayout(viewport) : combatLayout(viewport);
}

function deploymentLayout(viewport: WuxiaViewport): DeploymentBattleLayout {
	const size = deploymentBreakpoint(viewport.width, viewport.height);
	const insets = deploymentInsets(size);
	const clear = clearRect(viewport, insets);
	const usableHeight =
		viewport.height - insets.top - insets.bottom - insets.headroom - insets.markerMargin;
	const panels: DeploymentPanelSizing = {
		inset: size.inset,
		banner: { width: size.bannerWidth, height: size.bannerHeight },
		opponents: { width: size.opponentsWidth, height: size.opponentsHeight },
		tray: {
			width: Math.max(0, viewport.width - 2 * size.inset),
			height: size.trayHeight,
			card: {
				width: size.cardWidth,
				height: size.cardHeight,
				columns: size.cardColumns,
				rows: size.cardRows
			},
			begin: { width: size.beginWidth },
			gap: size.gap
		}
	};

	return {
		phase: 'deployment',
		insets,
		clear,
		panels,
		// Begin must never hand a supported deployment to an unsupported combat layout.
		supported:
			usableHeight >= BATTLE_MIN_USABLE_HEIGHT &&
			viewport.width >= deploymentTrayWidth(size) &&
			combatLayout(viewport).supported,
		cssVars: {
			...clearVars(clear),
			'--deployment-inset': `${panels.inset}px`,
			'--deployment-banner-width': `${panels.banner.width}px`,
			'--deployment-banner-height': `${panels.banner.height}px`,
			'--deployment-opponents-width': `${panels.opponents.width}px`,
			'--deployment-opponents-height': `${panels.opponents.height}px`,
			'--deployment-tray-width': `${panels.tray.width}px`,
			'--deployment-tray-height': `${panels.tray.height}px`,
			'--deployment-card-width': `${panels.tray.card.width}px`,
			'--deployment-card-height': `${panels.tray.card.height}px`,
			'--deployment-card-columns': `${panels.tray.card.columns}`,
			'--deployment-card-rows': `${panels.tray.card.rows}`,
			'--deployment-begin-width': `${panels.tray.begin.width}px`,
			'--deployment-gap': `${panels.tray.gap}px`
		}
	};
}

function combatLayout(viewport: WuxiaViewport): CombatBattleLayout {
	const size = battleBreakpoint(viewport.width, viewport.height);
	const insets = battleInsets(size);
	const clear = clearRect(viewport, insets);
	const usableHeight =
		viewport.height - insets.top - insets.bottom - insets.headroom - insets.markerMargin;
	const panelGap = viewport.width - 2 * size.inset - size.fighterWidth - size.actionsWidth;
	// Keep 12 px between the toast and both lower panels at every supported width. The slot is
	// allowed to narrow rather than overlap the action panel.
	const feedbackWidth = Math.max(0, panelGap - 24);
	const feedbackCentre = Math.min(
		Math.max(size.inset + size.fighterWidth + panelGap / 2, feedbackWidth / 2),
		viewport.width - feedbackWidth / 2
	);
	const panels: BattlePanelSizing = {
		inset: size.inset,
		forecast: { width: size.forecastWidth, lane: size.forecastLane },
		fighter: { width: size.fighterWidth, height: size.fighterHeight },
		actions: { width: size.actionsWidth, height: size.actionsHeight },
		tracker: { bottom: size.trackerBottom, height: size.trackerHeight },
		feedback: {
			bottom: size.inset,
			width: feedbackWidth,
			centre: feedbackCentre
		},
		objective: { width: BATTLE_OBJECTIVE_WIDTH }
	};

	return {
		phase: 'combat',
		insets,
		clear,
		panels,
		// The fighter plate and action bar share one bottom band, so a narrower window overlaps them.
		supported:
			usableHeight >= BATTLE_MIN_USABLE_HEIGHT &&
			viewport.width >= 2 * size.inset + size.fighterWidth + size.actionsWidth,
		cssVars: {
			...clearVars(clear),
			'--battle-panel-inset': `${panels.inset}px`,
			'--battle-forecast-width': `${panels.forecast.width}px`,
			'--battle-forecast-lane': `${panels.forecast.lane}px`,
			'--battle-fighter-width': `${panels.fighter.width}px`,
			'--battle-fighter-height': `${panels.fighter.height}px`,
			'--battle-actions-width': `${panels.actions.width}px`,
			'--battle-actions-height': `${panels.actions.height}px`,
			'--battle-tracker-bottom': `${panels.tracker.bottom}px`,
			'--battle-tracker-height': `${panels.tracker.height}px`,
			'--battle-feedback-bottom': `${panels.feedback.bottom}px`,
			'--battle-feedback-width': `${panels.feedback.width}px`,
			'--battle-feedback-centre': `${panels.feedback.centre}px`,
			'--battle-objective-width': `${panels.objective.width}px`
		}
	};
}

/** Renderer-side inset contract; game code stays independent of the HUD implementation. */
export function getBattleInsets(
	viewport: WuxiaViewport,
	phase: BattlePhase = 'combat'
): BattleCameraInsets {
	return phase === 'deployment'
		? deploymentInsets(deploymentBreakpoint(viewport.width, viewport.height))
		: battleInsets(battleBreakpoint(viewport.width, viewport.height));
}

/** Route CSS, focus/input gates and the scene camera share one supported-viewport decision. */
export function isBattleViewportSupported(
	viewport: WuxiaViewport,
	phase: BattlePhase = 'combat'
): boolean {
	return battleLayout(viewport, phase).supported;
}
