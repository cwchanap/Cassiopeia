import { page, userEvent } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';

vi.mock('$lib/game/render/createWuxiaScene', () => ({
	createWuxiaScene: () => ({ render: () => undefined, dispose: () => {} })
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
