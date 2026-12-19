import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import { QUEST_LINES, QUEST_STEPS } from '$lib/game/simulation/villageContent';
import type { HudOpenQuest, HudQuestStep } from '$lib/game/simulation/types';
import QuestScroll from './QuestScroll.svelte';
import './hud.css';

const FIRST_DAY_TITLE = 'First Day at the Sect';

function firstDayStep(stepIndex: number): HudQuestStep {
	return {
		chainId: 'first_day',
		chainTitle: FIRST_DAY_TITLE,
		stepIndex,
		stepCount: QUEST_STEPS.length,
		title: QUEST_STEPS[stepIndex].title,
		instruction: QUEST_STEPS[stepIndex].instruction
	};
}

function meiStep(stepIndex: number): HudQuestStep {
	const mei = QUEST_LINES[0];
	return {
		chainId: mei.id,
		chainTitle: mei.title,
		stepIndex,
		stepCount: mei.steps.length,
		title: mei.steps[stepIndex].title,
		instruction: mei.steps[stepIndex].instruction
	};
}

const ALSO_OPEN: HudOpenQuest[] = QUEST_LINES.slice(1, 3).map((line) => ({
	chainId: line.id,
	chainTitle: line.title
}));

describe('QuestScroll', () => {
	it('shows the chain title, five step dots and the current bilingual step', async () => {
		const step = firstDayStep(1);
		render(QuestScroll, {
			variant: 'full',
			modeLabel: 'Quest',
			region: null,
			quest: step,
			openQuests: [],
			objective: step.instruction,
			markerProgress: { current: 1, total: 3 }
		});

		await expect.element(page.getByTestId('objective-chip')).toBeInTheDocument();
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent(FIRST_DAY_TITLE);
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent(step.title);
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent(step.instruction);
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('1/3');
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('Step 2 of 5');
		expect(page.getByTestId('quest-step-dot').all()).toHaveLength(5);
	});

	it('tracks an errand chain with its own step count and the also-open list', async () => {
		const step = meiStep(1);
		render(QuestScroll, {
			variant: 'full',
			modeLabel: 'Quest',
			region: null,
			quest: step,
			openQuests: ALSO_OPEN,
			objective: step.instruction,
			markerProgress: { current: 1, total: 3 }
		});

		const chip = page.getByTestId('objective-chip');
		await expect.element(chip).toHaveTextContent(meiStep(1).chainTitle);
		await expect.element(chip).toHaveTextContent(step.title);
		await expect.element(chip).toHaveTextContent('Step 2 of 3');
		expect(page.getByTestId('quest-step-dot').all()).toHaveLength(3);

		const openList = page.getByTestId('open-quests');
		await expect.element(openList).toHaveTextContent('Also open');
		for (const entry of ALSO_OPEN) {
			await expect.element(openList).toHaveTextContent(entry.chainTitle);
		}
		await expect.element(chip).not.toHaveTextContent(FIRST_DAY_TITLE);
	});

	it('keeps the also-open list out of the full variant when nothing else is open', async () => {
		const step = meiStep(0);
		render(QuestScroll, {
			variant: 'full',
			modeLabel: 'Quest',
			region: null,
			quest: step,
			openQuests: [],
			objective: step.instruction,
			markerProgress: null
		});

		expect(page.getByTestId('open-quests').all()).toHaveLength(0);
	});

	it('collapses to a single line in the duel variant', async () => {
		render(QuestScroll, {
			variant: 'line',
			modeLabel: 'Duel',
			region: null,
			quest: firstDayStep(4),
			openQuests: [],
			objective: QUEST_STEPS[4].instruction,
			markerProgress: null
		});

		await expect
			.element(page.getByTestId('objective-chip'))
			.toHaveTextContent(QUEST_STEPS[4].title);
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('Step 5 of 5');
		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('with the rival');
		const title = document.querySelector<HTMLElement>('.quest-scroll strong')!;
		expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
		expect(page.getByTestId('quest-step-dot').all()).toHaveLength(0);
	});

	it('adds the duel suffix to the first-day spar only, never to an errand chain', async () => {
		const mei = QUEST_LINES[0];
		const { unmount } = render(QuestScroll, {
			variant: 'line',
			modeLabel: 'Battle',
			region: null,
			quest: meiStep(mei.steps.length - 1),
			openQuests: [],
			objective: mei.steps[mei.steps.length - 1].instruction,
			markerProgress: null
		});

		await expect.element(page.getByTestId('objective-chip')).toHaveTextContent('Step 3 of 3');
		await expect
			.element(page.getByTestId('objective-chip'))
			.not.toHaveTextContent('with the rival');
		await unmount();

		render(QuestScroll, {
			variant: 'line',
			modeLabel: 'Dialogue',
			region: null,
			quest: firstDayStep(0),
			openQuests: [],
			objective: QUEST_STEPS[0].instruction,
			markerProgress: null
		});
		await expect
			.element(page.getByTestId('objective-chip'))
			.not.toHaveTextContent('with the rival');
	});

	it('reveals the full duel objective on keyboard focus even when the HUD ignores pointer events', async () => {
		document.body.classList.add('hud-layer');
		document.body.style.pointerEvents = 'none';
		try {
			const quest = firstDayStep(4);
			const { container } = render(QuestScroll, {
				variant: 'line',
				modeLabel: 'Duel',
				region: null,
				quest,
				openQuests: [],
				objective: quest.instruction,
				markerProgress: null
			});
			const trigger = container.querySelector<HTMLButtonElement>('.quest-detail-trigger')!;
			const detail = container.querySelector<HTMLElement>('[role="tooltip"]')!;
			expect(trigger.textContent).toContain('Spar with the rival');
			expect(trigger.scrollWidth).toBeLessThanOrEqual(trigger.clientWidth);
			expect(getComputedStyle(trigger).pointerEvents).toBe('auto');
			expect(getComputedStyle(detail).visibility).toBe('hidden');
			trigger.focus();
			expect(getComputedStyle(detail).visibility).toBe('visible');
			expect(detail.textContent).toBe(quest.instruction);
			trigger.click();
			await tick();
			trigger.blur();
			expect(trigger.getAttribute('aria-pressed')).toBe('true');
			expect(getComputedStyle(detail).visibility).toBe('visible');
			trigger.click();
			await tick();
			expect(trigger.getAttribute('aria-pressed')).toBe('false');
			expect(getComputedStyle(detail).visibility).toBe('hidden');
		} finally {
			document.body.classList.remove('hud-layer');
			document.body.style.pointerEvents = '';
		}
	});

	it('stacks the bilingual step title on Cormorant then the small CJK serif fallback', async () => {
		document.body.classList.add('hud-layer');
		try {
			const step = firstDayStep(1);
			render(QuestScroll, {
				variant: 'full',
				modeLabel: 'Quest',
				region: null,
				quest: step,
				openQuests: [],
				objective: step.instruction,
				markerProgress: null
			});

			const strong = document.querySelector('.quest-scroll strong');
			expect(strong).not.toBeNull();
			const family = getComputedStyle(strong!).fontFamily;
			expect(family).toContain('Cormorant Garamond');
			expect(family).toContain('Songti SC');
			expect(family).toContain('Ma Shan Zheng');
			expect(family.indexOf('Songti SC')).toBeLessThan(family.indexOf('Ma Shan Zheng'));
		} finally {
			document.body.classList.remove('hud-layer');
		}
	});

	it('collapses to one visually rendered line with the long objective still exposed', async () => {
		document.body.classList.add('hud-layer');
		try {
			const longStep = QUEST_STEPS.reduce((a, b) =>
				a.instruction.length + a.title.length >= b.instruction.length + b.title.length ? a : b
			);
			const quest = firstDayStep(QUEST_STEPS.indexOf(longStep));
			render(QuestScroll, {
				variant: 'line',
				modeLabel: 'Duel',
				region: 'Jadebank Market',
				quest,
				openQuests: [],
				objective: longStep.instruction,
				markerProgress: null
			});

			const chip = document.querySelector<HTMLElement>('[data-testid="objective-chip"]');
			const strong = chip?.querySelector<HTMLElement>('strong');
			expect(strong).not.toBeNull();
			const strongRect = strong!.getBoundingClientRect();
			const chipRect = chip!.getBoundingClientRect();
			const lineHeight = parseFloat(getComputedStyle(strong!).lineHeight);
			expect(strongRect.height).toBeLessThanOrEqual(lineHeight * 1.5);
			expect(strongRect.right).toBeLessThanOrEqual(chipRect.right + 0.5);
			expect(strongRect.left).toBeGreaterThanOrEqual(chipRect.left - 0.5);
			expect(strong!.textContent).toContain(longStep.title);
			expect(chip!.textContent).toContain(longStep.instruction);
			expect(strong!.getAttribute('title')).toBe(`${longStep.title} · ${longStep.instruction}`);
		} finally {
			document.body.classList.remove('hud-layer');
		}
	});

	it('shows one free-roam line with no chain, dots or step count when nothing is open', async () => {
		render(QuestScroll, {
			variant: 'full',
			modeLabel: 'Quest',
			region: 'Jadebank Market',
			quest: null,
			openQuests: [],
			objective: 'Village at peace — free roam',
			markerProgress: null
		});

		const chip = page.getByTestId('objective-chip');
		await expect.element(chip).toHaveTextContent('free roam');
		await expect.element(chip).toHaveTextContent('Jadebank Market');
		await expect.element(chip).not.toHaveTextContent(FIRST_DAY_TITLE);
		await expect.element(chip).not.toHaveTextContent('Step');
		expect(page.getByTestId('quest-step-dot').all()).toHaveLength(0);
		expect(page.getByTestId('open-quests').all()).toHaveLength(0);
	});
});
