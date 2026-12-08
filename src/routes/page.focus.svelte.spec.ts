import { page, userEvent } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { GameState } from '$lib/game/simulation/types';
import Page from './+page.svelte';

const runtimeProbe = vi.hoisted(() => ({
	frames: 0,
	state: null as GameState | null
}));

async function waitForRenderFrames(count: number): Promise<void> {
	const target = runtimeProbe.frames + count;
	await expect.poll(() => runtimeProbe.frames).toBeGreaterThanOrEqual(target);
}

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

it('ignores a real scrim press and keeps held movement cleared through both overlays', async () => {
	const startFrames = runtimeProbe.frames;
	const view = render(Page);
	try {
		await expect.poll(() => runtimeProbe.frames).toBeGreaterThan(startFrames + 2);
		const sceneHost = page.getByTestId('scene-host').element();
		let scenePresses = 0;
		const countScenePress = () => {
			scenePresses += 1;
		};
		sceneHost.addEventListener('pointerdown', countScenePress, true);
		sceneHost.addEventListener('click', countScenePress, true);
		try {
			for (const [shortcut, scrimId, panelId, overlay] of [
				['i', 'bag-overlay', 'bag-panel', 'bag'],
				['u', 'arts-overlay', 'arts-panel', 'arts']
			] as const) {
				sceneHost.focus({ preventScroll: true });
				const beforeWalk = { ...runtimeProbe.state!.player.position };
				await userEvent.keyboard('{d>}');
				await expect.poll(() => runtimeProbe.state!.player.position).not.toEqual(beforeWalk);
				await userEvent.keyboard(shortcut);
				await expect.element(page.getByTestId(panelId)).toBeInTheDocument();
				const panel = page.getByTestId(panelId).element();
				const atOpen = { ...runtimeProbe.state!.player.position };
				await waitForRenderFrames(4);
				expect(runtimeProbe.state!.overlay).toBe(overlay);
				expect(runtimeProbe.state!.player.position).toEqual(atOpen);
				expect(panel.contains(document.activeElement)).toBe(true);

				// Real hit-tested press on visible scrim, clear of the centred panel.
				scenePresses = 0;
				await page.getByTestId(scrimId).click({ position: { x: 4, y: 4 } });
				expect(scenePresses).toBe(0);
				expect(panel.contains(document.activeElement)).toBe(true);

				// The movement key is still physically held; queued edges stay cleared.
				await waitForRenderFrames(4);
				expect(runtimeProbe.state!.player.position).toEqual(atOpen);
				await userEvent.keyboard('{Escape}');
				await expect.poll(() => document.querySelector(`[data-testid="${panelId}"]`)).toBeNull();
				await expect.poll(() => runtimeProbe.state!.overlay).toBeNull();
				await waitForRenderFrames(4);
				expect(runtimeProbe.state!.player.position).toEqual(atOpen);
				await userEvent.keyboard('{/d}');
			}
		} finally {
			sceneHost.removeEventListener('pointerdown', countScenePress, true);
			sceneHost.removeEventListener('click', countScenePress, true);
		}
	} finally {
		await view.unmount();
	}
});
