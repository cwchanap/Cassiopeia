import type { BattleCameraInsets, WuxiaViewport } from '$lib/game/render/camera';
import type { GameModeKind } from '$lib/game/simulation/types';

export type HudLayoutInput = {
	mode: GameModeKind;
	isPaused: boolean;
	bagOpen: boolean;
	feedbackIsRejection: boolean;
	battleResultOpen: boolean;
};

export type QuestScrollMode = 'full' | 'line' | null;

export type HudLayout = {
	vitals: boolean;
	quest: QuestScrollMode;
	map: boolean;
	anchors: boolean;
	techniques: boolean;
	battle: boolean;
	dialogue: boolean;
	banner: boolean;
	damageNumbers: boolean;
	itemFeedback: boolean;
};

export function hudLayout({
	mode,
	isPaused,
	bagOpen,
	feedbackIsRejection,
	battleResultOpen
}: HudLayoutInput): HudLayout {
	const overlay = isPaused || bagOpen;
	return {
		vitals: mode === 'explore' && !bagOpen,
		quest: mode === 'explore' && !overlay ? 'full' : null,
		map: mode === 'explore' && !overlay,
		anchors: mode === 'explore' && !overlay,
		techniques: mode === 'explore',
		battle: mode === 'battle' && !bagOpen,
		dialogue: mode === 'dialogue' && !overlay,
		banner: mode === 'explore' && !overlay,
		damageNumbers: mode !== 'dialogue' && !overlay && !battleResultOpen,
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

export type BattleLayout = {
	insets: BattleCameraInsets;
	clear: { left: number; top: number; right: number; bottom: number };
	panels: BattlePanelSizing;
	/** False when the clear band or the lower panel band cannot stay usable. */
	supported: boolean;
	cssVars: Record<string, string>;
};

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

function rank(size: BattleBreakpoint): number {
	return size === WIDE ? 2 : size === COMPACT ? 1 : 0;
}

function byRank(value: number): BattleBreakpoint {
	return value === 2 ? WIDE : value === 1 ? COMPACT : NARROW;
}

function battleBreakpoint(width: number, height: number): BattleBreakpoint {
	// Compact panels leave too little room for the feedback slot below 1100 px, so that range
	// keeps the narrow table instead of squeezing the toast into the action band.
	const horizontal = width >= 1400 ? WIDE : width >= 1100 ? COMPACT : NARROW;
	const vertical = height >= 800 ? WIDE : height >= 680 ? COMPACT : NARROW;
	return byRank(Math.min(rank(horizontal), rank(vertical)));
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

export function battleLayout(viewport: WuxiaViewport): BattleLayout {
	const size = battleBreakpoint(viewport.width, viewport.height);
	const insets = battleInsets(size);
	const clear = {
		left: insets.left,
		top: insets.top,
		right: Math.max(0, viewport.width - insets.right),
		bottom: Math.max(0, viewport.height - insets.bottom)
	};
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
		insets,
		clear,
		panels,
		// The fighter plate and action bar share one bottom band, so a narrower window overlaps them.
		supported:
			usableHeight >= BATTLE_MIN_USABLE_HEIGHT &&
			viewport.width >= 2 * size.inset + size.fighterWidth + size.actionsWidth,
		cssVars: {
			'--battle-clear-left': `${clear.left}px`,
			'--battle-clear-top': `${clear.top}px`,
			'--battle-clear-right': `${clear.right}px`,
			'--battle-clear-bottom': `${clear.bottom}px`,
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
export function getBattleInsets(viewport: WuxiaViewport): BattleCameraInsets {
	return battleInsets(battleBreakpoint(viewport.width, viewport.height));
}
