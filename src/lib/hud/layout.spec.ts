import { describe, expect, it } from 'vitest';
import { hudLayout, type HudLayoutInput } from './layout';
import type { GameModeKind } from '$lib/game/simulation/types';

const cases: {
	mode: GameModeKind;
	isPaused: boolean;
	bagOpen: boolean;
	feedbackIsRejection: boolean;
}[] = [];
for (const mode of ['explore', 'dialogue', 'battle'] as const) {
	for (const isPaused of [false, true]) {
		for (const bagOpen of [false, true]) {
			cases.push({ mode, isPaused, bagOpen, feedbackIsRejection: false });
		}
	}
}

function layout(
	mode: GameModeKind,
	isPaused = false,
	bagOpen = false,
	feedbackIsRejection = false
) {
	return hudLayout({ mode, isPaused, bagOpen, feedbackIsRejection } satisfies HudLayoutInput);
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

	it('keeps the battle HUD and vitals while hiding exploration chrome', () => {
		const l = layout('battle');
		expect(l.vitals).toBe(true);
		expect(l.battle).toBe(true);
		expect(l.quest).toBeNull();
		expect(l.map).toBe(false);
		expect(l.anchors).toBe(false);
		expect(l.techniques).toBe(false);
		expect(l.dialogue).toBe(false);
		expect(l.banner).toBe(false);
		expect(l.damageNumbers).toBe(true);
	});

	it('keeps the battle HUD visible while paused, without detail numbers or quest chrome', () => {
		const l = layout('battle', true);
		expect(l.battle).toBe(true);
		expect(l.vitals).toBe(true);
		expect(l.damageNumbers).toBe(false);
		expect(l.quest).toBeNull();
	});

	it('hides the battle HUD when the bag is open and keeps rejection feedback visible', () => {
		const l = layout('battle', false, true, true);
		expect(l.battle).toBe(false);
		expect(l.vitals).toBe(false);
		expect(l.quest).toBeNull();
		expect(l.itemFeedback).toBe(true);
	});

	it('keeps item feedback visible while the bag is open in explore', () => {
		const l = layout('explore', false, true);
		expect(l.itemFeedback).toBe(true);
		expect(l.damageNumbers).toBe(false);
		expect(l.map).toBe(false);
		expect(l.banner).toBe(false);
	});

	it('lets blocked-action rejections override the dialogue scroll and overlays', () => {
		expect(layout('dialogue', false, false, true).itemFeedback).toBe(true);
		expect(layout('explore', true, false, true).itemFeedback).toBe(true);
		expect(layout('explore', false, true, true).itemFeedback).toBe(true);
	});

	it('hides the dialogue scroll when paused or bagged', () => {
		expect(layout('dialogue', true).dialogue).toBe(false);
		expect(layout('dialogue', false, true).dialogue).toBe(false);
	});

	it('produces a stable flag set for every mode/overlay combination', () => {
		for (const input of cases) {
			const l = hudLayout(input);
			if (input.bagOpen) {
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
			if (input.mode === 'dialogue' && !input.isPaused && !input.bagOpen) {
				expect(l.dialogue).toBe(true);
			}
			if (input.mode === 'battle' && !input.isPaused && !input.bagOpen) {
				expect(l.battle).toBe(true);
				expect(l.quest).toBeNull();
				expect(l.techniques).toBe(false);
			}
		}
	});
});
