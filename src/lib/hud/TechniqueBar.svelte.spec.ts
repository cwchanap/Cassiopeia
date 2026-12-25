import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { GameModeKind, HudQuickSlot } from '$lib/game/simulation/types';
import { BATTLE_ICON_CELLS, HUD_HANZI_LABELS, ITEM_ART, atlasBackgroundPosition } from './labels';
import type { ItemArt } from './labels';
import TechniqueBar from './TechniqueBar.svelte';
import './hud.css';

const quickSlots: HudQuickSlot[] = [
	{ slot: 1, itemId: 'lesser_healing_pill', label: 'Heal Pill', count: 3, usable: false },
	// Real slots never take a manual; it is the one item whose art sits on the battle icon sheet.
	{ slot: 2, itemId: 'manual_stone_palm', label: 'Stone Palm', count: 1, usable: false },
	{ slot: 3, itemId: null, label: 'Empty', count: 0, usable: false }
];

function renderBar(
	mode: GameModeKind = 'explore',
	isPaused = false,
	itemArt: Record<string, ItemArt> = ITEM_ART
) {
	const host = document.createElement('div');
	host.className = 'hud-layer';
	host.style.pointerEvents = 'none';
	document.body.append(host);
	const onToggleBag = vi.fn();
	const onToggleArts = vi.fn();
	const view = render(TechniqueBar, {
		target: host,
		props: {
			mode,
			isPaused,
			dashCooldown: 0,
			dashCooldownMax: 3,
			quickSlots,
			itemArt,
			onToggleBag,
			onToggleArts
		}
	});
	return { host, view, onToggleBag, onToggleArts };
}

describe('TechniqueBar', () => {
	it('adds the Arts button with a U hint beside Qinggong in the widened techniques grid', async () => {
		const { host, view, onToggleArts } = renderBar();
		try {
			const arts = host.querySelector<HTMLButtonElement>('[data-testid="arts-toggle"]')!;
			expect(arts.getAttribute('aria-label')).toBe('Open arts (U)');
			expect(arts.getAttribute('aria-keyshortcuts')).toBe('U');
			expect(arts.textContent).toContain('Arts');
			expect(arts.textContent).toContain('U');

			const variants = host.querySelectorAll('.technique');
			expect(variants).toHaveLength(2);
			expect(
				getComputedStyle(host.querySelector('.techniques')!).gridTemplateColumns.split(' ')
			).toHaveLength(2);

			await arts.click();
			expect(onToggleArts).toHaveBeenCalledOnce();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lets the passive Qinggong medallion pass pointers through while Arts stays clickable', async () => {
		const { host, view } = renderBar();
		try {
			const techniques = host.querySelector('.techniques')!;
			const qinggong = host.querySelector('.technique:not(.arts-button)')!;
			const arts = host.querySelector('.arts-button')!;

			expect(getComputedStyle(techniques).pointerEvents).toBe('none');
			expect(getComputedStyle(qinggong).pointerEvents).toBe('none');
			expect(getComputedStyle(arts).pointerEvents).toBe('auto');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		['while paused', 'explore', true],
		['in dialogue', 'dialogue', false]
	] as const)('disables the Arts and bag buttons %s', async (_label, mode, isPaused) => {
		const { host, view } = renderBar(mode, isPaused);
		try {
			expect(host.querySelector<HTMLButtonElement>('[data-testid="arts-toggle"]')!.disabled).toBe(
				true
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="bag-toggle"]')!.disabled).toBe(
				true
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps the bag control and draws item art from the hud and battle icon sheets', async () => {
		const { host, view, onToggleBag } = renderBar();
		try {
			const bag = host.querySelector<HTMLButtonElement>('[data-testid="bag-toggle"]')!;
			expect(bag.getAttribute('aria-keyshortcuts')).toBe('I B');
			await bag.click();
			expect(onToggleBag).toHaveBeenCalledOnce();

			const atlas = host.querySelector('[data-testid="quick-slot-1"] .item-art');
			expect(atlas).not.toBeNull();
			expect((atlas as HTMLElement).dataset.atlas).toBe('hud');
			const manual = host.querySelector<HTMLElement>('[data-testid="quick-slot-2"] .item-art');
			expect(manual?.dataset.atlas).toBe('battle');
			expect(parseFloat(getComputedStyle(manual!).backgroundPosition)).toBeCloseTo(
				parseFloat(atlasBackgroundPosition(BATTLE_ICON_CELLS.manual)),
				3
			);
			expect(getComputedStyle(manual!).backgroundPositionY).toBe('25%');
			expect(host.querySelector('[data-testid="quick-slot-2"] .item-medallion')).toBeNull();
			expect(host.querySelector('[data-testid="quick-slot-3"] .empty-mark')?.textContent).toBe('◇');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws a Hanzi medallion for an item that has no painted icon yet', async () => {
		const { host, view } = renderBar('explore', false, {
			...ITEM_ART,
			manual_stone_palm: { kind: 'hanzi', hanzi: HUD_HANZI_LABELS.manual }
		});
		try {
			const slot = host.querySelector('[data-testid="quick-slot-2"]')!;
			expect(slot.querySelector('.item-medallion')?.textContent).toBe(HUD_HANZI_LABELS.manual);
			expect(slot.querySelector('.item-art')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
