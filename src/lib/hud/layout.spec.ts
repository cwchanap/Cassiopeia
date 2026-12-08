import { describe, expect, it } from 'vitest';
import {
	battleLayout,
	getBattleInsets,
	hudLayout,
	isBattleViewportSupported,
	type HudLayoutInput
} from './layout';
import type { GameModeKind, GameOverlay } from '$lib/game/simulation/types';
import type { BattlePhase, WuxiaViewport } from '$lib/game/render/camera';

const cases: {
	mode: GameModeKind;
	isPaused: boolean;
	overlay: GameOverlay | null;
	feedbackIsRejection: boolean;
	battleResultOpen: boolean;
}[] = [];
for (const mode of ['explore', 'dialogue', 'battle'] as const) {
	for (const isPaused of [false, true]) {
		for (const overlay of [null, 'bag', 'arts'] as const) {
			for (const battleResultOpen of [false, true]) {
				cases.push({
					mode,
					isPaused,
					overlay,
					feedbackIsRejection: false,
					battleResultOpen
				});
			}
		}
	}
}

function layout(
	mode: GameModeKind,
	isPaused = false,
	overlay: GameOverlay | null = null,
	feedbackIsRejection = false,
	battleResultOpen = false,
	battlePhase: BattlePhase = 'combat'
) {
	return hudLayout({
		mode,
		isPaused,
		overlay,
		feedbackIsRejection,
		battleResultOpen,
		battlePhase
	} satisfies HudLayoutInput);
}

describe('hudLayout', () => {
	it('shows full chrome in plain exploration', () => {
		const l = layout('explore');
		expect(l).toEqual({
			vitals: true,
			quest: 'full',
			map: true,
			anchors: true,
			techniques: true,
			battle: false,
			deployment: false,
			dialogue: false,
			banner: true,
			damageNumbers: true,
			itemFeedback: true
		});
	});

	it('hides the HUD behind the dialogue scroll, including stale item feedback', () => {
		const l = layout('dialogue');
		expect(l.dialogue).toBe(true);
		expect(l.vitals).toBe(false);
		expect(l.quest).toBeNull();
		expect(l.map).toBe(false);
		expect(l.anchors).toBe(false);
		expect(l.techniques).toBe(false);
		expect(l.battle).toBe(false);
		expect(l.banner).toBe(false);
		expect(l.damageNumbers).toBe(false);
		expect(l.itemFeedback).toBe(false);
	});

	it('keeps the battle HUD while hiding village vitals and exploration chrome', () => {
		const l = layout('battle');
		expect(l.vitals).toBe(false);
		expect(l.battle).toBe(true);
		expect(l.deployment).toBe(false);
		expect(l.quest).toBeNull();
		expect(l.map).toBe(false);
		expect(l.anchors).toBe(false);
		expect(l.techniques).toBe(false);
		expect(l.dialogue).toBe(false);
		expect(l.banner).toBe(false);
		expect(l.damageNumbers).toBe(true);
	});

	it('routes the deployment phase to its own HUD instead of combat chrome', () => {
		const deployment = layout('battle', false, null, false, false, 'deployment');
		expect(deployment.deployment).toBe(true);
		expect(deployment.battle).toBe(false);
		// The village HUD, technique bar and turn-order/action bar stay hidden in either phase.
		expect(deployment.vitals).toBe(false);
		expect(deployment.techniques).toBe(false);
		expect(deployment.map).toBe(false);
		expect(deployment.quest).toBeNull();
		expect(deployment.dialogue).toBe(false);
		expect(deployment.banner).toBe(false);

		// Village modes never render the deployment HUD, whatever phase is supplied.
		expect(layout('explore', false, null, false, false, 'deployment').deployment).toBe(false);
		expect(layout('dialogue', false, null, false, false, 'deployment').deployment).toBe(false);
		// The bag hides either phase's HUD.
		expect(layout('battle', false, 'bag', false, false, 'deployment').deployment).toBe(false);
	});

	it('keeps the battle HUD visible while paused, without detail numbers or quest chrome', () => {
		const l = layout('battle', true);
		expect(l.battle).toBe(true);
		expect(l.vitals).toBe(false);
		expect(l.damageNumbers).toBe(false);
		expect(l.quest).toBeNull();
	});

	it('hides the battle HUD when the bag is open and keeps rejection feedback visible', () => {
		const l = layout('battle', false, 'bag', true);
		expect(l.battle).toBe(false);
		expect(l.vitals).toBe(false);
		expect(l.quest).toBeNull();
		expect(l.itemFeedback).toBe(true);
	});

	it('keeps item feedback visible while the bag is open in explore', () => {
		const l = layout('explore', false, 'bag');
		expect(l.itemFeedback).toBe(true);
		expect(l.damageNumbers).toBe(false);
		expect(l.map).toBe(false);
		expect(l.banner).toBe(false);
	});

	it('lets blocked-action rejections override the dialogue scroll and overlays', () => {
		expect(layout('dialogue', false, null, true).itemFeedback).toBe(true);
		expect(layout('explore', true, null, true).itemFeedback).toBe(true);
		expect(layout('explore', false, 'bag', true).itemFeedback).toBe(true);
	});

	it('hides the dialogue scroll when paused or bagged', () => {
		expect(layout('dialogue', true).dialogue).toBe(false);
		expect(layout('dialogue', false, 'bag').dialogue).toBe(false);
	});

	it('suppresses lethal damage numbers and non-rejection feedback over the result scroll', () => {
		const l = layout('battle', false, null, false, true);
		expect(l.battle).toBe(true);
		expect(l.damageNumbers).toBe(false);
		expect(l.itemFeedback).toBe(false);
	});

	it('still routes rejection feedback while the result scroll is open', () => {
		const l = layout('battle', false, null, true, true);
		expect(l.damageNumbers).toBe(false);
		expect(l.itemFeedback).toBe(true);
	});

	it('hides the same village chrome behind either modal overlay', () => {
		for (const overlay of ['bag', 'arts'] as const) {
			const l = layout('explore', false, overlay);
			expect(l.vitals).toBe(false);
			expect(l.quest).toBeNull();
			expect(l.map).toBe(false);
			expect(l.anchors).toBe(false);
			expect(l.banner).toBe(false);
			expect(l.damageNumbers).toBe(false);
			// The technique bar mounts inert behind the overlay; the page owns focus and hiding.
			expect(l.techniques).toBe(true);
		}
	});

	it('produces a stable flag set for every mode/overlay/result combination', () => {
		for (const input of cases) {
			const l = hudLayout(input);
			if (input.overlay) {
				expect(l.vitals).toBe(false);
				expect(l.battle).toBe(false);
				expect(l.map).toBe(false);
				expect(l.anchors).toBe(false);
				expect(l.banner).toBe(false);
				expect(l.damageNumbers).toBe(false);
				expect(l.dialogue).toBe(false);
				expect(l.quest).toBeNull();
			}
			if (input.isPaused) {
				expect(l.map).toBe(false);
				expect(l.anchors).toBe(false);
				expect(l.banner).toBe(false);
				expect(l.damageNumbers).toBe(false);
				expect(l.itemFeedback).toBe(false);
				expect(l.quest).toBeNull();
			}
			if (input.battleResultOpen) {
				expect(l.damageNumbers).toBe(false);
				expect(l.itemFeedback).toBe(input.feedbackIsRejection);
			}
			if (input.mode === 'battle' && !input.isPaused && !input.overlay) {
				expect(l.battle).toBe(true);
				expect(l.deployment).toBe(false);
				expect(l.quest).toBeNull();
				expect(l.techniques).toBe(false);
				expect(l.vitals).toBe(false);
			}
			expect(l.battle && l.deployment).toBe(false);
		}
	});
});

describe('battleLayout', () => {
	const viewports: WuxiaViewport[] = [
		{ width: 960, height: 640 },
		{ width: 1180, height: 720 },
		{ width: 1600, height: 900 }
	];

	it.each(viewports)('keeps every panel band and slot ordered at $width x $height', (viewport) => {
		const { insets, clear, panels, cssVars } = battleLayout(viewport);
		const trackerTop = viewport.height - panels.tracker.bottom - panels.tracker.height;
		const fighterTop = viewport.height - panels.inset - panels.fighter.height;
		const actionsTop = viewport.height - panels.inset - panels.actions.height;

		expect(clear.left).toBe(insets.left);
		expect(clear.top).toBe(insets.top);
		expect(clear.right).toBe(viewport.width - insets.right);
		expect(clear.bottom).toBe(viewport.height - insets.bottom);
		expect(clear.bottom).toBeLessThanOrEqual(trackerTop);
		expect(trackerTop).toBeLessThanOrEqual(fighterTop);
		expect(trackerTop).toBeLessThanOrEqual(actionsTop);
		expect(insets.headroom).toBeGreaterThan(0);
		expect(insets.markerMargin).toBeGreaterThan(0);
		expect(panels.forecast.width).toBeLessThan(panels.forecast.lane);
		expect(cssVars['--battle-clear-right']).toBe(`${clear.right}px`);
	});

	it.each(viewports)(
		'reserves centred feedback between the lower panels at $width x $height',
		(viewport) => {
			const { panels, clear } = battleLayout(viewport);
			const feedbackLeft = panels.feedback.centre - panels.feedback.width / 2;
			const feedbackRight = panels.feedback.centre + panels.feedback.width / 2;

			expect(panels.feedback.bottom).toBe(panels.inset);
			expect(feedbackLeft).toBeGreaterThanOrEqual(panels.inset + panels.fighter.width);
			expect(feedbackRight).toBeLessThanOrEqual(
				viewport.width - panels.inset - panels.actions.width
			);
			expect(panels.feedback.bottom).toBeLessThan(viewport.height - clear.bottom);
		}
	);

	it('keeps the feedback slot clear of both lower panels at every supported width', () => {
		for (const width of [960, 1000, 1099, 1100, 1180, 1399, 1400, 1600]) {
			const { panels } = battleLayout({ width, height: 720 });
			const feedbackLeft = panels.feedback.centre - panels.feedback.width / 2;
			const feedbackRight = panels.feedback.centre + panels.feedback.width / 2;
			const fighterRight = panels.inset + panels.fighter.width;
			const actionsLeft = width - panels.inset - panels.actions.width;

			expect(feedbackLeft - fighterRight, `fighter gap at ${width}`).toBeGreaterThanOrEqual(11.9);
			expect(actionsLeft - feedbackRight, `actions gap at ${width}`).toBeGreaterThanOrEqual(11.9);
		}
	});

	it('keeps the feedback slot inside the viewport below supported sizes', () => {
		const tiny = battleLayout({ width: 320, height: 640 }).panels.feedback;

		expect(tiny.centre - tiny.width / 2).toBeGreaterThanOrEqual(0);
		expect(tiny.centre + tiny.width / 2).toBeLessThanOrEqual(320);
	});

	it.each(viewports)('marks $width x $height as a supported battle viewport', (viewport) => {
		expect(battleLayout(viewport).supported).toBe(true);
	});

	it('marks short or narrow windows unsupported while keeping the supported floor playable', () => {
		for (const height of [360, 400, 520]) {
			expect(battleLayout({ width: 1280, height }).supported, `height ${height}`).toBe(false);
		}
		expect(battleLayout({ width: 1280, height: 540 }).supported).toBe(true);
		// NARROW keeps the fighter plate and action bar exactly 752 px wide including insets.
		expect(battleLayout({ width: 752, height: 640 }).supported).toBe(true);
		for (const width of [375, 720, 751]) {
			expect(battleLayout({ width, height: 640 }).supported, `width ${width}`).toBe(false);
		}
	});

	it('keeps the lower panels disjoint at every supported width', () => {
		for (const width of [752, 800, 960, 1180, 1600]) {
			const { panels } = battleLayout({ width, height: 640 });
			const fighterRight = panels.inset + panels.fighter.width;
			const actionsLeft = width - panels.inset - panels.actions.width;
			expect(actionsLeft, `width ${width}`).toBeGreaterThanOrEqual(fighterRight);
		}
	});

	it('uses shorter panel bands on wide but short screens', () => {
		const short = battleLayout({ width: 1536, height: 730 });
		const tall = battleLayout({ width: 1536, height: 900 });

		expect(short.insets.top).toBeLessThan(tall.insets.top);
		expect(short.insets.bottom).toBeLessThan(tall.insets.bottom);
		expect(short.insets.top + short.insets.bottom).toBeLessThanOrEqual(354);
	});

	it('adapts compact panel sizing without scaling the shared text sizes', () => {
		const wide = battleLayout({ width: 1600, height: 900 });
		const compact = battleLayout({ width: 1180, height: 720 });
		const narrow = battleLayout({ width: 960, height: 640 });

		expect(compact.panels.fighter.width).toBeLessThan(wide.panels.fighter.width);
		expect(narrow.panels.fighter.width).toBeLessThan(compact.panels.fighter.width);
		expect(compact.panels.inset).toBeLessThan(wide.panels.inset);
		expect(narrow.panels.inset).toBeLessThan(compact.panels.inset);
	});

	it('defaults to combat and keeps the solo layout unchanged', () => {
		for (const viewport of viewports) {
			expect(battleLayout(viewport)).toEqual(battleLayout(viewport, 'combat'));
			expect(getBattleInsets(viewport)).toEqual(getBattleInsets(viewport, 'combat'));
			expect(isBattleViewportSupported(viewport)).toBe(true);
		}
	});
});

describe('deployment layout', () => {
	const viewports: WuxiaViewport[] = [
		{ width: 960, height: 640 },
		{ width: 1180, height: 720 },
		{ width: 1600, height: 900 }
	];

	// The banner is centered and the opponents card is right-aligned inside the top inset.
	function deploymentCards(viewport: WuxiaViewport) {
		const { panels, insets } = battleLayout(viewport, 'deployment');
		const top = panels.inset;
		return {
			banner: {
				left: (viewport.width - panels.banner.width) / 2,
				right: (viewport.width + panels.banner.width) / 2,
				top,
				bottom: top + panels.banner.height
			},
			opponents: {
				left: viewport.width - panels.inset - panels.opponents.width,
				right: viewport.width - panels.inset,
				top,
				bottom: top + panels.opponents.height
			},
			panels,
			insets
		};
	}

	function intersects(
		a: { left: number; right: number; top: number; bottom: number },
		b: { left: number; right: number; top: number; bottom: number }
	): boolean {
		return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
	}

	it.each(viewports)('reserves the tray and top cards at $width x $height', (viewport) => {
		const layout = battleLayout(viewport, 'deployment');
		expect(layout.phase).toBe('deployment');
		const { insets, clear, panels } = layout;

		expect(clear.top).toBe(insets.top);
		expect(clear.bottom).toBe(viewport.height - insets.bottom);
		expect(clear.right).toBe(viewport.width);
		expect(panels.inset + panels.opponents.height).toBeLessThanOrEqual(insets.top);
		expect(panels.inset + panels.tray.height).toBeLessThanOrEqual(insets.bottom);
		expect(layout.supported).toBe(true);
		expect(layout.cssVars['--deployment-tray-height']).toBe(`${panels.tray.height}px`);
		expect(layout.cssVars['--battle-clear-top']).toBe(`${clear.top}px`);
	});

	it.each(viewports)(
		'fits every roster card and Begin inside the tray at $width x $height',
		(viewport) => {
			const { panels } = battleLayout(viewport, 'deployment');
			const { card, begin, gap } = panels.tray;
			const needed =
				2 * panels.inset + card.columns * card.width + (card.columns - 1) * gap + gap + begin.width;

			expect(needed).toBeLessThanOrEqual(viewport.width);
			expect(panels.tray.width).toBe(viewport.width - 2 * panels.inset);
			expect(card.rows * card.height + (card.rows - 1) * gap).toBeLessThanOrEqual(
				panels.tray.height
			);
		}
	);

	it('keeps the compact tray single-row with the reference card and Begin widths', () => {
		const { panels } = battleLayout({ width: 1180, height: 720 }, 'deployment');

		expect(panels.tray.card.columns).toBe(6);
		expect(panels.tray.card.rows).toBe(1);
		expect(panels.tray.card.width).toBe(150);
		expect(panels.tray.begin.width).toBe(190);
	});

	it('wraps the narrow tray into two rows of three cards', () => {
		const { panels, insets } = battleLayout({ width: 960, height: 640 }, 'deployment');

		expect(panels.tray.card.columns).toBe(3);
		expect(panels.tray.card.rows).toBe(2);
		expect(insets.bottom).toBeGreaterThanOrEqual(panels.tray.height);
	});

	it('shares the supported floor with combat so Begin never lands in a resized fallback', () => {
		for (const width of [375, 720, 751]) {
			expect(isBattleViewportSupported({ width, height: 640 }, 'deployment')).toBe(false);
			expect(isBattleViewportSupported({ width, height: 640 }, 'combat')).toBe(false);
		}
		for (const height of [360, 400, 520]) {
			expect(isBattleViewportSupported({ width: 1280, height }, 'deployment')).toBe(false);
		}
		expect(isBattleViewportSupported({ width: 752, height: 640 }, 'deployment')).toBe(true);
		expect(isBattleViewportSupported({ width: 752, height: 640 }, 'combat')).toBe(true);
	});

	it('never marks deployment supported when combat is unsupported', () => {
		const widths = [375, 751, 752, 959, 960, 1099, 1100, 1173, 1174, 1399, 1400, 1451, 1452, 1600];
		const heights = [360, 400, 520, 527, 528, 639, 640, 679, 680, 799, 800, 900];
		for (const width of widths) {
			for (const height of heights) {
				const viewport = { width, height };
				if (battleLayout(viewport, 'deployment').supported) {
					expect(
						battleLayout(viewport, 'combat').supported,
						`combat unsupported at ${width} x ${height}`
					).toBe(true);
				}
			}
		}
	});

	it('keeps deployment enabled on both sides of the compact breakpoint', () => {
		for (const width of [1099, 1100, 1150, 1173]) {
			const layout = battleLayout({ width, height: 720 }, 'deployment');
			expect(layout.supported, `width ${width}`).toBe(true);
			// The compact tray needs 1174 px, so the narrow tier stays in use until it fits.
			expect(layout.panels.tray.card.columns, `width ${width}`).toBe(3);
		}
		const compact = battleLayout({ width: 1174, height: 720 }, 'deployment');
		expect(compact.panels.tray.card.columns).toBe(6);
		expect(compact.panels.inset).toBe(18);
		expect(compact.supported).toBe(true);
	});

	it('chooses the widest tier whose tray fits instead of the viewport rank', () => {
		// Rank alone asks for WIDE at 1400 x 900, but the wide tray needs 1452 px.
		const wideFallback = battleLayout({ width: 1400, height: 900 }, 'deployment');
		expect(wideFallback.panels.inset).toBe(18);
		expect(wideFallback.supported).toBe(true);

		const wide = battleLayout({ width: 1452, height: 900 }, 'deployment');
		expect(wide.panels.inset).toBe(26);
		expect(wide.panels.tray.card.columns).toBe(6);
		expect(wide.supported).toBe(true);
	});

	it('never loses deployment support as the window widens', () => {
		for (const height of [640, 720, 900]) {
			let previous = false;
			for (const width of [
				752, 800, 900, 960, 1099, 1100, 1150, 1173, 1174, 1180, 1300, 1399, 1400, 1451, 1452, 1600
			]) {
				const supported = isBattleViewportSupported({ width, height }, 'deployment');
				if (previous) expect(supported, `${width} x ${height}`).toBe(true);
				previous = supported;
			}
			expect(isBattleViewportSupported({ width: 752, height }, 'deployment')).toBe(true);
		}
	});

	it('keeps the banner and opponents card apart at the smallest supported size', () => {
		let smallest = 0;
		for (let width = 320; width <= 1600; width += 1) {
			if (isBattleViewportSupported({ width, height: 640 }, 'deployment')) {
				smallest = width;
				break;
			}
		}
		expect(smallest).toBe(752);

		for (const viewport of [
			{ width: smallest, height: 640 },
			{ width: 960, height: 640 },
			{ width: 1180, height: 720 },
			{ width: 1600, height: 900 }
		]) {
			const { banner, opponents, panels, insets } = deploymentCards(viewport);
			expect(banner.right, `${viewport.width} x ${viewport.height}`).toBeLessThanOrEqual(
				opponents.left
			);
			expect(intersects(banner, opponents)).toBe(false);
			expect(
				panels.inset + Math.max(panels.banner.height, panels.opponents.height)
			).toBeLessThanOrEqual(insets.top);
		}
	});

	it('uses different clear bands for deployment and combat', () => {
		for (const viewport of viewports) {
			const deployment = battleLayout(viewport, 'deployment');
			const combat = battleLayout(viewport, 'combat');
			expect(deployment.phase).toBe('deployment');
			expect(combat.phase).toBe('combat');
			expect(deployment.insets).not.toEqual(combat.insets);
			expect(deployment.insets.bottom).not.toBe(combat.insets.bottom);
			expect(getBattleInsets(viewport, 'deployment')).toEqual(deployment.insets);
		}
	});
});
