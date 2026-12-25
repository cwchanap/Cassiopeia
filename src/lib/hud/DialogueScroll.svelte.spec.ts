import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getVillager, QUEST_LINES, QUEST_STEPS } from '$lib/game/simulation/villageContent';
import type { HudQuestStep } from '$lib/game/simulation/types';
import DialogueScroll from './DialogueScroll.svelte';

const elder = getVillager('elder_shen');
const lu = getVillager('senior_brother_lu');
const mei = getVillager('junior_sister_mei');

function firstDayQuest(stepIndex: number): HudQuestStep {
	return {
		chainId: 'first_day',
		chainTitle: 'First Day at the Sect',
		stepIndex,
		stepCount: QUEST_STEPS.length,
		title: QUEST_STEPS[stepIndex].title,
		instruction: QUEST_STEPS[stepIndex].instruction
	};
}

function meiQuest(stepIndex: number): HudQuestStep {
	const line = QUEST_LINES[0];
	return {
		chainId: line.id,
		chainTitle: line.title,
		stepIndex,
		stepCount: line.steps.length,
		title: line.steps[stepIndex].title,
		instruction: line.steps[stepIndex].instruction
	};
}

describe('DialogueScroll', () => {
	it('shows the current quest context during dialogue and removes it after completion', async () => {
		const dialogue = {
			villagerId: 'elder_shen' as const,
			speaker: elder.name,
			line: elder.questLines[0],
			lineIndex: 0,
			lineCount: elder.questLines.length
		};
		const quest = firstDayQuest(0);
		const { rerender } = render(DialogueScroll, { props: { dialogue, quest } });

		const context = page.getByTestId('dialogue-quest-context');
		await expect.element(context).toHaveTextContent(quest.title);
		await expect.element(context).toHaveTextContent('Step 1 of 5');

		await rerender({ dialogue, quest: null });
		expect(context.all()).toHaveLength(0);
	});

	it('shows the speaker, line, progress dots and E Continue hint on the prompt', async () => {
		render(DialogueScroll, {
			props: {
				dialogue: {
					villagerId: 'elder_shen',
					speaker: elder.name,
					line: elder.questLines[1],
					lineIndex: 1,
					lineCount: elder.questLines.length
				}
			}
		});

		const prompt = page.getByTestId('game-prompt');
		await expect.element(prompt).toBeInTheDocument();
		await expect.element(prompt).toHaveTextContent(`${elder.name}:`);
		await expect.element(prompt).toHaveTextContent(elder.questLines[1]);

		expect(page.getByTestId('dialogue-line-dot').all()).toHaveLength(elder.questLines.length);
		const dots = page.getByTestId('dialogue-line-dot').all();
		expect(await dots[0].element()).toHaveClass('done');
		expect(await dots[1].element()).toHaveClass('current');
		expect(await dots[2].element()).not.toHaveClass('done');

		await expect.element(page.getByText('Continue')).toBeInTheDocument();
	});

	it('maps each villager to its own portrait atlas cell', async () => {
		const { container, rerender } = render(DialogueScroll, {
			props: {
				dialogue: {
					villagerId: 'elder_shen',
					speaker: elder.name,
					line: elder.ambientLines[0],
					lineIndex: 0,
					lineCount: elder.ambientLines.length
				}
			}
		});

		const portrait = container.querySelector<HTMLElement>('[data-testid="dialogue-portrait"]')!;
		expect(portrait).toHaveClass('portrait');
		expect(getComputedStyle(portrait).backgroundPosition).toBe('33.3333% 0%');
		expect(container.querySelector('.speaker-title')?.textContent?.trim()).toBe('沈长老');
		expect(container.querySelector('.speaker-title')?.getAttribute('aria-hidden')).toBe('true');

		await rerender({
			dialogue: {
				villagerId: 'peddler_wei',
				speaker: getVillager('peddler_wei').name,
				line: getVillager('peddler_wei').ambientLines[0],
				lineIndex: 0,
				lineCount: 1
			}
		});

		const moved = container.querySelector<HTMLElement>('[data-testid="dialogue-portrait"]')!;
		expect(getComputedStyle(moved).backgroundPosition).toBe('33.3333% 100%');
		expect(container.querySelector('.speaker-title')?.textContent?.trim()).toBe('对话');
	});

	it('renders Senior Brother Lu with his portrait cell for the duel intro', async () => {
		const { container } = render(DialogueScroll, {
			props: {
				dialogue: {
					villagerId: 'senior_brother_lu',
					speaker: lu.name,
					line: lu.questLines[0],
					lineIndex: 0,
					lineCount: lu.questLines.length
				}
			}
		});

		const portrait = container.querySelector<HTMLElement>('[data-testid="dialogue-portrait"]')!;
		expect(getComputedStyle(portrait).backgroundPosition).toBe('66.6667% 0%');
		expect(container.querySelector('.speaker-title')?.textContent?.trim()).toBe('陆师兄');
		await expect.element(page.getByTestId('game-prompt')).toHaveTextContent(`${lu.name}:`);
	});

	it('renders a disciple villager from the battle atlas with the errand step count', async () => {
		const lines = QUEST_LINES[0].steps[0].lines!;
		const { container } = render(DialogueScroll, {
			props: {
				dialogue: {
					villagerId: 'junior_sister_mei',
					speaker: mei.name,
					line: lines[0],
					lineIndex: 0,
					lineCount: lines.length
				},
				quest: meiQuest(0)
			}
		});

		const portrait = container.querySelector<HTMLElement>('[data-testid="dialogue-portrait"]')!;
		expect(portrait.getAttribute('data-atlas')).toBe('battle');
		await expect.element(page.getByTestId('game-prompt')).toHaveTextContent(lines[0]);
		expect(page.getByTestId('dialogue-line-dot').all()).toHaveLength(lines.length);
		const context = page.getByTestId('dialogue-quest-context');
		await expect.element(context).toHaveTextContent(meiQuest(0).title);
		await expect.element(context).toHaveTextContent('Step 1 of 3');
	});
});
