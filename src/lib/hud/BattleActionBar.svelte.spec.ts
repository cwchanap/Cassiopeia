import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { battleLayout } from './layout';
import { createBattleHud, createBattleHudWithForecast, createHudHost } from './battleFixture';
import { MOVE_ART_INDEX, atlasBackgroundPosition } from './labels';
import BattleActionBar from './BattleActionBar.svelte';
import './hud.css';

function renderBar(overrides: Partial<ReturnType<typeof createBattleHud>> = {}) {
	const battle = { ...createBattleHud(), ...overrides };
	const host = createHudHost(1180, 720);
	const onIntent = vi.fn();
	const onPause = vi.fn();
	const onPointerActivate = vi.fn();
	const view = render(BattleActionBar, {
		target: host,
		props: { battle, isPaused: false, onIntent, onPause, onPointerActivate }
	});
	return { battle, host, view, onIntent, onPause, onPointerActivate };
}

describe('BattleActionBar', () => {
	it('shows J/K/L move badges with qi and targeting hints, item slots and disabled reasons', async () => {
		const { host, view } = renderBar();
		try {
			const moves = host.querySelectorAll<HTMLButtonElement>('[data-testid^="battle-move-"]');
			expect(moves).toHaveLength(3);
			expect(host.querySelector('[data-testid="battle-move-basic"]')?.textContent).toContain('J');
			expect(host.querySelector('[data-testid="battle-move-technique"]')?.textContent).toContain(
				'K'
			);
			expect(host.querySelector('[data-testid="battle-move-finisher"]')?.textContent).toContain(
				'L'
			);
			expect(host.querySelector('[data-testid="battle-move-basic"]')?.textContent).toContain(
				'Range 1'
			);
			expect(host.querySelector('[data-testid="battle-move-technique"]')?.textContent).toContain(
				'Line 2'
			);
			expect(host.querySelector('[data-testid="battle-move-finisher"]')?.textContent).toContain(
				'Arc'
			);
			for (const [slot, qi] of [
				['basic', '0 qi'],
				['technique', '25 qi'],
				['finisher', '45 qi']
			]) {
				expect(host.querySelector(`[data-testid="battle-move-${slot}"]`)?.textContent).toContain(
					qi
				);
			}
			expect(MOVE_ART_INDEX).toMatchObject({
				sword_cut: 2,
				piercing_thrust: 1,
				cloud_sweep: 3
			});
			for (const [slot, moveId] of [
				['basic', 'sword_cut'],
				['technique', 'piercing_thrust'],
				['finisher', 'cloud_sweep']
			] as const) {
				const art = host.querySelector<HTMLElement>(
					`[data-testid="battle-move-${slot}"] .move-art`
				);
				expect(art).not.toBeNull();
				expect(art!.closest('.move-circle')?.getAttribute('aria-hidden')).toBe('true');
				expect(parseFloat(art!.style.backgroundPosition)).toBeCloseTo(
					parseFloat(atlasBackgroundPosition(MOVE_ART_INDEX[moveId]!)),
					3
				);
				expect(art!.style.backgroundPosition.endsWith('0%')).toBe(true);
				expect(getComputedStyle(art!).backgroundImage).toContain('hud-atlas.png');
				const key = getComputedStyle(art!.parentElement!.querySelector('.move-key')!);
				const qi = getComputedStyle(art!.parentElement!.querySelector('.move-qi')!);
				expect(key.backgroundColor).toBe('rgb(27, 24, 21)');
				expect(key.color).toBe('rgb(233, 196, 106)');
				expect(qi.backgroundColor).toBe('rgb(27, 24, 21)');
				expect(qi.color).toBe('rgb(236, 226, 204)');
			}
			const basic = host.querySelector<HTMLButtonElement>('[data-testid="battle-move-basic"]')!;
			expect(basic.disabled).toBe(true);
			expect(basic.dataset.reason).toBe('No target in range');
			expect(basic.title).toContain('No target in range');
			expect(basic.getAttribute('aria-label')).toContain('Sword Cut');
			expect(basic.getAttribute('aria-label')).toContain('No target in range');

			const quickSlots = host.querySelectorAll<HTMLButtonElement>(
				'[data-testid^="battle-quick-slot-"]'
			);
			expect(quickSlots).toHaveLength(3);
			expect(quickSlots[0].textContent).toContain('1');
			expect(quickSlots[1].textContent).toContain('2');
			expect(quickSlots[2].textContent).toContain('3');
			expect(quickSlots[0].textContent).toContain('×3');
			expect(quickSlots[1].textContent).toContain('×2');
			expect(quickSlots[2].dataset.item).toBe('');
			expect(quickSlots[2].textContent).toContain('◇');
			expect(host.textContent).toContain('Sect Sword Form');

			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-move"]')?.disabled).toBe(
				false
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-guard"]')?.disabled).toBe(
				false
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-gather"]')?.disabled).toBe(
				false
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-face"]')?.disabled).toBe(
				true
			);
			expect(
				host.querySelector<HTMLButtonElement>('[data-testid="battle-confirm"]')?.disabled
			).toBe(true);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-cancel"]')?.disabled).toBe(
				true
			);
			// With no cancellable selection, Esc pauses, so only Pause advertises it.
			expect(host.querySelector('[data-testid="battle-pause"] kbd')?.textContent).toBe('Esc');
			expect(host.querySelector('[data-testid="battle-cancel"] kbd')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('advertises Esc on Back while aiming and moves it to Resume while paused', async () => {
		const battle = createBattleHudWithForecast();
		const host = createHudHost(1180, 720);
		const view = render(BattleActionBar, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const back = host.querySelector<HTMLButtonElement>('[data-testid="battle-cancel"]')!;
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			expect(battle.selection.mode).toBe('aim');
			expect(back.disabled).toBe(false);
			expect(back.getAttribute('aria-label')).toBe('Back (Esc)');
			expect(back.querySelector('kbd')?.textContent).toBe('Esc');
			expect(pause.querySelector('kbd')).toBeNull();
			expect(pause.getAttribute('aria-label')).toBe('Pause');

			await view.rerender({ battle, isPaused: true });
			expect(back.disabled).toBe(true);
			expect(back.querySelector('kbd')).toBeNull();
			expect(pause.getAttribute('aria-label')).toBe('Resume (Esc)');
			expect(pause.querySelector('kbd')?.textContent).toBe('Esc');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('marks the selected move with the gold ring', async () => {
		const battle = createBattleHud();
		battle.selection = { ...battle.selection, mode: 'aim', moveId: 'cloud_sweep' };
		const host = createHudHost(1180, 720);
		const view = render(BattleActionBar, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const finisher = host.querySelector<HTMLElement>('[data-testid="battle-move-finisher"]')!;
			expect(finisher.dataset.selected).toBe('true');
			expect(finisher.getAttribute('aria-pressed')).toBe('true');
			expect(getComputedStyle(finisher.querySelector('.move-circle')!).boxShadow).toContain(
				'rgb(233, 196, 106)'
			);
			expect(
				host.querySelector<HTMLElement>('[data-testid="battle-move-basic"]')!.dataset.selected
			).toBe('false');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('turns the Face control into End turn and sends confirm while facing', async () => {
		const battle = createBattleHud();
		battle.phase = 'facing';
		battle.selection = { ...battle.selection, mode: 'facing' };
		battle.faceEnabled = true;
		battle.confirmEnabled = true;
		const host = createHudHost(1180, 720);
		const onIntent = vi.fn();
		const view = render(BattleActionBar, {
			target: host,
			props: { battle, isPaused: false, onIntent, onPause: () => {} }
		});
		try {
			const face = host.querySelector<HTMLButtonElement>('[data-testid="battle-face"]')!;
			expect(face.getAttribute('aria-label')).toBe('End turn (Enter)');
			expect(face.textContent).toContain('Enter');
			expect(face.textContent).toContain('End turn');
			face.click();
			expect(onIntent.mock.calls).toEqual([[{ type: 'confirm' }]]);

			await view.rerender({
				battle: {
					...createBattleHud(),
					faceEnabled: true
				}
			});
			const idleFace = host.querySelector<HTMLButtonElement>('[data-testid="battle-face"]')!;
			expect(idleFace.getAttribute('aria-label')).toBe('Face (E)');
			expect(idleFace.textContent).toContain('E');
			expect(idleFace.textContent).toContain('Face');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('routes one intent per pointer activation and restores scene focus', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const { host, view, onIntent, onPause, onPointerActivate } = renderBar();
		try {
			await page.getByTestId('battle-guard').click();
			expect(onIntent.mock.calls).toEqual([[{ type: 'guard' }]]);
			expect(onPointerActivate).toHaveBeenCalledOnce();

			await page.getByTestId('battle-pause').click();
			expect(onPause).toHaveBeenCalledOnce();
			expect(onPointerActivate).toHaveBeenCalledTimes(2);
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('uses native keyboard activation with one intent and keeps focus', async () => {
		const { host, view, onIntent, onPointerActivate } = renderBar();
		try {
			const gather = host.querySelector<HTMLButtonElement>('[data-testid="battle-gather"]')!;
			gather.focus();
			await userEvent.keyboard('{Enter}');
			expect(onIntent.mock.calls).toEqual([[{ type: 'gatherQi' }]]);
			expect(onPointerActivate).not.toHaveBeenCalled();
			expect(document.activeElement).toBe(gather);

			onIntent.mockClear();
			await userEvent.keyboard(' ');
			expect(onIntent.mock.calls).toEqual([[{ type: 'gatherQi' }]]);
			expect(document.activeElement).toBe(gather);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('disables the controls during pause except pause/resume, and read-only enemy turns', async () => {
		const battle = createBattleHud();
		const host = createHudHost(1180, 720);
		const onPause = vi.fn();
		const view = render(BattleActionBar, {
			target: host,
			props: { battle, isPaused: true, onIntent: () => {}, onPause }
		});
		try {
			for (const id of [
				'battle-move',
				'battle-move-basic',
				'battle-guard',
				'battle-gather',
				'battle-face',
				'battle-confirm',
				'battle-cancel',
				'battle-quick-slot-1'
			]) {
				expect(host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.disabled).toBe(true);
			}
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			expect(pause.disabled).toBe(false);
			expect(pause.textContent).toContain('Resume');

			await view.rerender({
				battle: {
					...battle,
					activeId: 'lu',
					activeIsHero: false,
					phase: 'busy',
					moveEnabled: false,
					guardEnabled: false,
					gatherEnabled: false,
					faceEnabled: false,
					confirmEnabled: false,
					cancelEnabled: false
				},
				isPaused: false
			});
			for (const id of [
				'battle-move',
				'battle-guard',
				'battle-gather',
				'battle-face',
				'battle-confirm',
				'battle-cancel'
			]) {
				expect(host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.disabled).toBe(true);
			}
			expect(
				host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')?.textContent
			).toContain('Pause');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps pointer pause/resume and the AI-error retry/return exits', async () => {
		const battle = createBattleHud();
		battle.error = 'Lu could not act: planner failure';
		const host = createHudHost(1180, 720);
		const onIntent = vi.fn();
		const onPause = vi.fn();
		const view = render(BattleActionBar, {
			target: host,
			props: { battle, isPaused: false, onIntent, onPause }
		});
		try {
			expect(host.querySelector('[role="alert"]')?.textContent).toContain('planner failure');
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			pause.click();
			expect(onPause).toHaveBeenCalledOnce();

			await view.rerender({ isPaused: true });
			expect(pause.textContent).toContain('Resume');
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]')?.disabled).toBe(
				true
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-return"]')?.disabled).toBe(
				true
			);
			pause.click();
			expect(onPause).toHaveBeenCalledTimes(2);

			await view.rerender({ isPaused: false });
			host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]')!.click();
			host.querySelector<HTMLButtonElement>('[data-testid="battle-return"]')!.click();
			expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }], [{ type: 'return' }]]);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps a keyboard-scrollable overflow fallback below supported sizes', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(320, 640);
		const host = createHudHost(320, 640);
		const view = render(BattleActionBar, {
			target: host,
			props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const bar = host.querySelector<HTMLElement>('[data-testid="battle-controls"]')!;
			expect(bar.tabIndex).toBe(0);
			expect(getComputedStyle(bar).overflow).toBe('auto');
			expect(bar.scrollWidth).toBeGreaterThan(bar.clientWidth);
			expect(bar.querySelectorAll('button').length).toBeGreaterThan(0);
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it.each([
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('fits the lower-right action band at %i x %i', async (width, height) => {
		const host = createHudHost(width, height);
		const view = render(BattleActionBar, {
			target: host,
			props: { battle: createBattleHud(), isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const bar = host.querySelector<HTMLElement>('[data-testid="battle-controls"]')!;
			const rect = bar.getBoundingClientRect();
			const layout = battleLayout({ width, height });
			expect(Math.round(rect.right)).toBe(width - layout.panels.inset);
			expect(Math.round(rect.bottom)).toBe(height - layout.panels.inset);
			expect(Math.round(rect.width)).toBe(layout.panels.actions.width);
			expect(Math.round(rect.height)).toBe(layout.panels.actions.height);
			expect(bar.scrollHeight).toBeLessThanOrEqual(bar.clientHeight + 1);
			expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
			for (const button of bar.querySelectorAll<HTMLElement>('button')) {
				const box = button.getBoundingClientRect();
				expect(box.left).toBeGreaterThanOrEqual(rect.left - 0.5);
				expect(box.right).toBeLessThanOrEqual(rect.right + 0.5);
				expect(box.top).toBeGreaterThanOrEqual(rect.top - 0.5);
				expect(box.bottom).toBeLessThanOrEqual(rect.bottom + 0.5);
			}
			expect(rect.left).toBeGreaterThanOrEqual(
				layout.panels.inset + layout.panels.fighter.width + 11.9
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
