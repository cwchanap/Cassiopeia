import { page, userEvent } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { GameState } from '$lib/game/simulation/types';
import Page from './+page.svelte';

const runtimeProbe = vi.hoisted(() => ({
	frames: 0,
	state: null as GameState | null
}));

vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: () => ({
		render: (state: GameState) => {
			runtimeProbe.frames += 1;
			runtimeProbe.state = state;
			return null;
		},
		dispose: () => {}
	})
}));

it('returns focus to the pointer opener after tabbing and assigning a quick slot', async () => {
	const reducedMotion = [...document.styleSheets]
		.flatMap((sheet) => [...sheet.cssRules])
		.find(
			(rule) =>
				rule instanceof CSSMediaRule &&
				rule.conditionText === '(prefers-reduced-motion: reduce)' &&
				rule.cssText.includes('.hud-layer')
		) as CSSMediaRule;
	expect(reducedMotion).toBeDefined();
	const styles = document.createElement('style');
	styles.textContent = [...reducedMotion.cssRules].map((rule) => rule.cssText).join('\n');
	document.head.append(styles);
	try {
		render(Page);
		const opener = page.getByTestId('bag-toggle');
		await opener.click();
		await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
		await expect.poll(() => document.activeElement?.getAttribute('data-testid')).toBe('bag-close');
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		expect(
			document.querySelector('[data-testid="bag-panel"]')?.contains(document.activeElement)
		).toBe(true);
		await expect.element(page.getByTestId('bag-item-training_sword')).toHaveTextContent('Equipped');
		await page.getByTestId('bag-assign-lesser_qi_pill-slot-3').click();
		await expect
			.element(page.getByTestId('item-feedback'))
			.toHaveTextContent('Assigned Lesser Qi Pill to slot 3');
		await expect
			.element(page.getByTestId('bag-assign-lesser_qi_pill-slot-3'))
			.toHaveAttribute('aria-pressed', 'true');
		await page.getByTestId('bag-close').click();
		await expect.poll(() => document.activeElement?.getAttribute('data-testid')).toBe('bag-toggle');
		await expect.element(page.getByTestId('quick-slot-3')).toHaveTextContent('Qi Pill');
	} finally {
		styles.remove();
	}
});

it('falls back to the scene host after a keyboard-opened overlay started from body focus', async () => {
	const view = render(Page);
	try {
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
		expect(document.activeElement).toBe(document.body);
		await userEvent.keyboard('i');
		await expect.element(page.getByTestId('bag-panel')).toBeInTheDocument();
		await expect.poll(() => document.activeElement?.getAttribute('data-testid')).toBe('bag-close');
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => document.querySelector('[data-testid="bag-panel"]')).toBeNull();
		await expect.poll(() => document.activeElement?.getAttribute('data-testid')).toBe('scene-host');
		expect(page.getByTestId('pause-panel').all()).toHaveLength(0);
	} finally {
		await view.unmount();
	}
});

it('leaves the village still through the scrim and close of both overlays', async () => {
	const startFrames = runtimeProbe.frames;
	const view = render(Page);
	try {
		await expect.poll(() => runtimeProbe.frames).toBeGreaterThan(startFrames + 2);
		for (const [shortcut, scrimId, panelId] of [
			['i', 'bag-overlay', 'bag-panel'],
			['u', 'arts-overlay', 'arts-panel']
		] as const) {
			if (document.activeElement instanceof HTMLElement) {
				document.activeElement.blur();
			}
			await userEvent.keyboard(shortcut);
			await expect.element(page.getByTestId(panelId)).toBeInTheDocument();
			const baseline = { ...runtimeProbe.state!.player.position };

			const scrim = page.getByTestId(scrimId).element();
			const press = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
			scrim.dispatchEvent(press);
			expect(press.defaultPrevented).toBe(true);
			expect(getComputedStyle(scrim).pointerEvents).toBe('auto');
			await userEvent.keyboard('d');
			await userEvent.keyboard('{ArrowUp}');

			const during = runtimeProbe.frames;
			await expect.poll(() => runtimeProbe.frames).toBeGreaterThan(during + 2);
			expect(runtimeProbe.state!.overlay).toBe(shortcut === 'i' ? 'bag' : 'arts');
			expect(runtimeProbe.state!.player.position).toEqual(baseline);

			await userEvent.keyboard('{Escape}');
			await expect.poll(() => document.querySelector(`[data-testid="${panelId}"]`)).toBeNull();
			await expect.poll(() => runtimeProbe.state!.overlay).toBeNull();
			const after = runtimeProbe.frames;
			await expect.poll(() => runtimeProbe.frames).toBeGreaterThan(after + 2);
			expect(runtimeProbe.state!.player.position).toEqual(baseline);
		}
	} finally {
		await view.unmount();
	}
});
