import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { HudBattle, HudBattleReward } from '$lib/game/simulation/types';
import {
	createBanditBattleHud,
	createBattleHud,
	createHudHost,
	createSquadBattleHud
} from './battleFixture';
import BattleResultScroll from './BattleResultScroll.svelte';
import { BATTLE_ICON_CELLS, atlasBackgroundPosition } from './labels';
import { ENCOUNTERS, FULL_ROSTER } from '$lib/game/simulation/battle';
import { ITEM_CATALOG } from '$lib/game/simulation/items';
import { knownArts } from '$lib/game/simulation/arts';
import './hud.css';

function resultBattle(outcome: 'victory' | 'defeat' = 'victory'): HudBattle {
	const battle = createBattleHud();
	battle.phase = 'result';
	battle.step = null;
	battle.result =
		outcome === 'victory'
			? {
					outcome,
					rewards: [
						{
							itemId: 'reinforced_training_robe',
							count: 1,
							kind: 'equipment',
							description: 'Layered robes for harder sparring. Max health +20.',
							isNewArt: false
						}
					],
					questAdvanced: true,
					rounds: 5
				}
			: { outcome, rewards: [], questAdvanced: false, rounds: 3 };
	return battle;
}

describe('BattleResultScroll', () => {
	it.each([
		{ practiceGrade: 2 as const, text: 'Grade 2' },
		{ practiceGrade: undefined, text: undefined }
	])('names the practice grade $practiceGrade', async ({ practiceGrade, text }) => {
		const host = createHudHost(1180, 720);
		const battle = resultBattle();
		battle.result!.practiceGrade = practiceGrade;
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			expect(host.querySelector('[data-testid="battle-result-grade"]')?.textContent).toBe(text);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		{ name: 'a victory that paid cultivation', cultivation: 20, text: 'Cultivation +20' },
		{ name: 'a defeat, which pays none', cultivation: undefined, text: undefined }
	])('shows the cultivation of $name', async ({ cultivation, text }) => {
		const host = createHudHost(1180, 720);
		const battle = resultBattle(cultivation ? 'victory' : 'defeat');
		battle.result!.cultivation = cultivation;
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const row = host.querySelector('[data-testid="battle-result-cultivation"]');
			expect(row?.querySelector('.reward-copy')?.textContent?.trim()).toBe(text);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the real outcome, rounds, reward and quest update over a dim board', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const overlay = host.querySelector<HTMLElement>('[data-testid="battle-result-overlay"]')!;
			expect(getComputedStyle(overlay).pointerEvents).toBe('auto');
			expect(getComputedStyle(overlay).backgroundColor).toContain('0.62');
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.dataset.outcome).toBe('victory');
			expect(result.textContent).toContain('Victory');
			expect(result.textContent).toContain('5 rounds');
			expect(result.textContent).toContain('Reinforced Training Robe x1');
			expect(result.textContent).toContain('Objective complete');
			expect(getComputedStyle(result.querySelector('.result-title')!).color).toBe(
				'rgb(27, 24, 21)'
			);
			expect(result.querySelector('[data-testid="battle-result-reward"] .item-art')).not.toBeNull();
			const actions = result.querySelectorAll<HTMLButtonElement>('.result-actions button');
			expect(actions[0].dataset.testid).toBe('battle-return');
			expect(actions[0].classList.contains('primary')).toBe(true);
			expect(result.querySelector('[data-testid="battle-retry"]')?.textContent).toContain(
				'Spar again'
			);
			expect(result.querySelector('[data-testid="battle-steps"]')).toBeNull();
			expect(result.textContent).not.toContain('Won:');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws a manual reward with its painted icon', async () => {
		const battle = resultBattle('victory');
		battle.result = {
			outcome: 'victory',
			rewards: [
				{
					itemId: 'manual_stone_palm',
					count: 1,
					kind: 'manual',
					description: 'Sentinel: the first copy reveals Stone Palm.',
					isNewArt: true
				}
			],
			questAdvanced: false,
			rounds: 5
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.textContent).toContain('Manual: Stone Palm x1');
			const reward = result.querySelector('[data-testid="battle-result-reward"]')!;
			const manualArt = reward.querySelector<HTMLElement>('.item-art');
			expect(manualArt?.dataset.atlas).toBe('battle');
			expect(parseFloat(getComputedStyle(manualArt!).backgroundPosition)).toBeCloseTo(
				parseFloat(atlasBackgroundPosition(BATTLE_ICON_CELLS.manual)),
				3
			);
			expect(getComputedStyle(manualArt!).backgroundPositionY).toBe('25%');
			expect(getComputedStyle(manualArt!).backgroundSize).toBe('400% 500%');
			expect(getComputedStyle(manualArt!).backgroundImage).toContain('ink-icons-battle.png');
			expect(reward.querySelector('.item-medallion')).toBeNull();
			expect(reward.querySelector('[data-testid="battle-result-new-art"]')?.textContent).toBe(
				'New art'
			);
			expect(reward.textContent).toContain('Sentinel: the first copy reveals Stone Palm.');
			expect(reward.textContent).not.toContain('Teaches the Stone Palm external art.');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the projected manual description without a badge for a known art', async () => {
		const battle = resultBattle('victory');
		battle.result = {
			outcome: 'victory',
			rewards: [
				{
					itemId: 'manual_stone_palm',
					count: 1,
					kind: 'manual',
					description: 'Sentinel: the known art needs no New badge.',
					isNewArt: false
				}
			],
			questAdvanced: false,
			rounds: 5
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const reward = host.querySelector('[data-testid="battle-result-reward"]')!;
			expect(reward.querySelector('[data-testid="battle-result-new-art"]')).toBeNull();
			expect(reward.textContent).not.toContain('New art');
			expect(reward.textContent).toContain('Sentinel: the known art needs no New badge.');
			expect(reward.textContent).not.toContain('Teaches the Stone Palm external art.');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names the bandit victory and pays its coin through the item art map', async () => {
		const battle = createBanditBattleHud();
		battle.phase = 'result';
		battle.step = null;
		const known = knownArts(FULL_ROSTER, []);
		battle.result = {
			outcome: 'victory',
			rewards: (ENCOUNTERS.bandits_at_the_gate.outcomePolicy.firstWinRewards ?? []).map(
				(reward): HudBattleReward => ({
					...reward,
					kind: ITEM_CATALOG[reward.itemId].kind,
					description: ITEM_CATALOG[reward.itemId].description,
					isNewArt:
						ITEM_CATALOG[reward.itemId].kind === 'manual' &&
						ITEM_CATALOG[reward.itemId].teachesArtId !== undefined &&
						!known.has(ITEM_CATALOG[reward.itemId].teachesArtId!)
				})
			),
			questAdvanced: true,
			rounds: 7
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			await expect
				.element(page.getByRole('dialog', { name: 'Battle victory' }))
				.toBeInTheDocument();
			const rows = host.querySelectorAll<HTMLElement>('[data-testid="battle-result-reward"]');
			expect(rows).toHaveLength(4);
			expect(rows[0].textContent).toContain('Jade Coin x50');
			const coinMedallion = rows[0].querySelector<HTMLElement>('.item-medallion');
			expect(coinMedallion).not.toBeNull();
			expect(coinMedallion?.querySelector('[data-icon="coin"]')).not.toBeNull();
			expect(rows[0].querySelector('.item-art')).toBeNull();
			expect(rows[1].textContent).toContain('Lesser Healing Pill x2');
			expect(rows[2].textContent).toContain('Lesser Qi Pill x2');
			expect(rows[3].textContent).toContain('Manual: Still Lake Method x1');
			expect(rows[3].querySelector('[data-testid="battle-result-new-art"]')?.textContent).toBe(
				'New art'
			);
			expect(host.querySelector('[data-testid="battle-result-quest"]')?.textContent).toContain(
				'Objective complete'
			);
			expect(host.querySelector('[data-testid="battle-result-join"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('announces the joined disciple beside the objective on a winning errand', async () => {
		const battle = resultBattle('victory');
		battle.result = { ...battle.result!, questAdvanced: true, joinedName: 'Junior Sister Mei' };
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const quest = host.querySelector<HTMLElement>('[data-testid="battle-result-quest"]')!;
			expect(quest.textContent).toContain('Objective complete');
			const join = quest.querySelector<HTMLElement>('[data-testid="battle-result-join"]')!;
			expect(join.textContent).toContain('Junior Sister Mei joined the squad');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders every projected reward in a mixed result with its actual count', async () => {
		const battle = resultBattle('victory');
		battle.result = {
			outcome: 'victory',
			rewards: [
				{
					itemId: 'lesser_healing_pill',
					count: 2,
					kind: 'consumable',
					description: 'Restores 30 health.',
					isNewArt: false
				},
				{
					itemId: 'manual_stone_palm',
					count: 1,
					kind: 'manual',
					description: 'Teaches the Stone Palm external art.',
					isNewArt: true
				},
				{
					itemId: 'reinforced_training_robe',
					count: 1,
					kind: 'equipment',
					description: 'Layered robes for harder sparring. Max health +20.',
					isNewArt: false
				}
			],
			questAdvanced: true,
			rounds: 6
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const rows = host.querySelectorAll<HTMLElement>('[data-testid="battle-result-reward"]');
			expect(rows).toHaveLength(3);
			expect(rows[0].textContent).toContain('Lesser Healing Pill x2');
			expect(rows[0].querySelector('.item-art')).not.toBeNull();
			expect(rows[0].textContent).not.toContain('New art');
			expect(rows[1].textContent).toContain('Manual: Stone Palm x1');
			expect(rows[1].querySelector<HTMLElement>('.item-art')?.dataset.atlas).toBe('battle');
			expect(rows[1].querySelector('.item-medallion')).toBeNull();
			expect(rows[1].querySelector('[data-testid="battle-result-new-art"]')?.textContent).toBe(
				'New art'
			);
			expect(rows[1].textContent).toContain('Teaches the Stone Palm external art.');
			expect(rows[2].textContent).toContain('Reinforced Training Robe x1');
			expect(rows[2].querySelector('.item-art')).not.toBeNull();
			expect(host.querySelector('[data-testid="battle-result-quest"]')?.textContent).toContain(
				'Objective complete'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('uses the singular round label for a one-round spar', async () => {
		const battle = resultBattle('defeat');
		battle.result = { ...battle.result!, rounds: 1 };
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.textContent).toContain('1 round');
			expect(result.textContent).not.toContain('1 rounds');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows a defeat with no reward or quest update and a retry action', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('defeat'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.dataset.outcome).toBe('defeat');
			expect(result.textContent).toContain('Defeat');
			expect(result.textContent).toContain('3 rounds');
			expect(result.textContent).not.toContain('Reinforced Training Robe');
			expect(result.textContent).not.toContain('Objective complete');
			expect(result.querySelector('[data-testid="battle-result-reward"]')).toBeNull();
			expect(result.querySelector('[data-testid="battle-retry"]')?.textContent).toContain('Retry');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('drops a previous reward when a replay result has no grant', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.textContent).toContain('Reinforced Training Robe x1');
			await view.rerender({
				battle: {
					...resultBattle('victory'),
					result: { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 5 }
				}
			});
			expect(result.textContent).not.toContain('Reinforced Training Robe');
			expect(result.textContent).not.toContain('Objective complete');
			expect(result.querySelector('[data-testid="battle-result-reward"]')).toBeNull();
			expect(result.textContent).toContain('Victory');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('focuses and traps the modal, routes R/Enter without duplicating native activation', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const host = createHudHost(1180, 720);
		const scene = document.createElement('div');
		scene.tabIndex = 0;
		scene.style.cssText = 'position:absolute;inset:0';
		host.prepend(scene);
		const onIntent = vi.fn();
		const onPointerActivate = vi.fn(() => scene.focus());
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent,
				onPause: () => {},
				onPointerActivate
			}
		});
		let unmounted = false;
		try {
			const result = page.getByTestId('battle-result').element() as HTMLElement;
			const retry = page.getByTestId('battle-retry').element() as HTMLButtonElement;
			const returnButton = page.getByTestId('battle-return').element() as HTMLButtonElement;
			const pause = page.getByTestId('battle-pause').element() as HTMLButtonElement;
			await expect.poll(() => document.activeElement).toBe(result);
			expect(onPointerActivate).not.toHaveBeenCalled();

			// Focus cannot escape to the dimmed scene while the modal is open.
			scene.focus();
			await expect.poll(() => document.activeElement).toBe(returnButton);
			result.focus();

			// Board-4 hierarchy: Return is the first/primary result action.
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(returnButton);
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(retry);
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(pause);
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(returnButton);
			await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
			expect(document.activeElement).toBe(pause);

			// A blurred modal still reclaims Tab instead of leaking to the scene.
			(document.activeElement as HTMLElement).blur();
			await userEvent.keyboard('{Tab}');
			expect(result.contains(document.activeElement)).toBe(true);
			result.focus();
			await userEvent.keyboard('{Enter}');
			expect(onIntent.mock.calls).toEqual([[{ type: 'return' }]]);
			onIntent.mockClear();
			await userEvent.keyboard('r');
			expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }]]);
			onIntent.mockClear();

			retry.focus();
			await userEvent.keyboard('{Enter}');
			expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }]]);
			onIntent.mockClear();
			returnButton.focus();
			await userEvent.keyboard('{Enter}');
			expect(onIntent.mock.calls).toEqual([[{ type: 'return' }]]);
			expect(onPointerActivate).not.toHaveBeenCalled();

			const dispatchKey = (key: string, init: KeyboardEventInit = {}) => {
				result.dispatchEvent(
					new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
				);
			};
			onIntent.mockClear();
			result.focus();
			// A held Enter and modified R/Enter must not dismiss the result.
			dispatchKey('Enter', { repeat: true });
			dispatchKey('Enter', { ctrlKey: true });
			dispatchKey('r', { repeat: true });
			dispatchKey('r', { ctrlKey: true });
			dispatchKey('R', { metaKey: true });
			dispatchKey('r', { altKey: true });
			expect(onIntent).not.toHaveBeenCalled();
			dispatchKey('Enter');
			expect(onIntent.mock.calls).toEqual([[{ type: 'return' }]]);
			onIntent.mockClear();
			dispatchKey('r');
			expect(onIntent.mock.calls).toEqual([[{ type: 'retry' }]]);
			expect(onPointerActivate).not.toHaveBeenCalled();
			onIntent.mockClear();

			await view.unmount();
			unmounted = true;
			await expect.poll(() => document.activeElement).toBe(scene);
			expect(onPointerActivate).toHaveBeenCalledOnce();
		} finally {
			if (!unmounted) await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('cancels repeated Enter on a focused action button without canceling a fresh press', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const returnButton = host.querySelector<HTMLButtonElement>('[data-testid="battle-return"]')!;
			returnButton.focus();
			const repeated = new KeyboardEvent('keydown', {
				key: 'Enter',
				bubbles: true,
				cancelable: true,
				repeat: true
			});
			expect(returnButton.dispatchEvent(repeated)).toBe(false);
			expect(repeated.defaultPrevented).toBe(true);

			const fresh = new KeyboardEvent('keydown', {
				key: 'Enter',
				bubbles: true,
				cancelable: true
			});
			expect(returnButton.dispatchEvent(fresh)).toBe(true);
			expect(fresh.defaultPrevented).toBe(false);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('stops propagation for the dialog-level Enter shortcut', async () => {
		const host = createHudHost(1180, 720);
		const onIntent = vi.fn();
		const propagated = vi.fn();
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle: resultBattle('victory'), isPaused: false, onIntent, onPause: () => {} }
		});
		window.addEventListener('keydown', propagated);
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			result.focus();
			result.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
			expect(onIntent).toHaveBeenCalledWith({ type: 'return' });
			expect(propagated).not.toHaveBeenCalled();
		} finally {
			window.removeEventListener('keydown', propagated);
			await view.unmount();
			host.remove();
		}
	});

	it('traps focus, suppresses paused R/Enter exits and keeps pointer/keyboard Resume', async () => {
		const host = createHudHost(1180, 720);
		const onIntent = vi.fn();
		const onPause = vi.fn();
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: true,
				onIntent,
				onPause
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			await expect.poll(() => document.activeElement).toBe(result);
			await userEvent.keyboard('{Enter}');
			await userEvent.keyboard('r');
			expect(onIntent).not.toHaveBeenCalled();
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]')?.disabled).toBe(
				true
			);
			expect(host.querySelector<HTMLButtonElement>('[data-testid="battle-return"]')?.disabled).toBe(
				true
			);
			await userEvent.keyboard('{Tab}');
			expect(document.activeElement).toBe(pause);
			expect(pause.textContent).toContain('Resume');
			await userEvent.keyboard('{Enter}');
			expect(onPause).toHaveBeenCalledOnce();
			expect(onIntent).not.toHaveBeenCalled();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps pointer pause/resume and the exit actions working in the result dialog', async () => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1180, 720);
		const host = createHudHost(1180, 720);
		const onIntent = vi.fn();
		const onPause = vi.fn();
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle: resultBattle('victory'), isPaused: false, onIntent, onPause }
		});
		try {
			const pause = page.getByTestId('battle-pause');
			await pause.click();
			expect(onPause).toHaveBeenCalledOnce();
			expect(onIntent).not.toHaveBeenCalled();

			await view.rerender({ isPaused: true });
			await expect.element(page.getByTestId('battle-result-paused')).toBeInTheDocument();
			await expect.element(page.getByTestId('battle-retry')).toBeDisabled();
			await expect.element(page.getByTestId('battle-return')).toBeDisabled();
			expect(pause.element().textContent).toContain('Resume');
			await pause.click();
			expect(onPause).toHaveBeenCalledTimes(2);

			await view.rerender({ isPaused: false });
			await page.getByTestId('battle-return').click();
			expect(onIntent).toHaveBeenLastCalledWith({ type: 'return' });
			await page.getByTestId('battle-retry').click();
			expect(onIntent).toHaveBeenLastCalledWith({ type: 'retry' });
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('keeps focus in the dialog when a focused result button is disabled on pause', async () => {
		const battle = resultBattle('victory');
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const retry = host.querySelector<HTMLButtonElement>('[data-testid="battle-retry"]')!;
			await expect.poll(() => document.activeElement).toBe(result);
			retry.focus();
			expect(document.activeElement).toBe(retry);

			// Esc moves focus off the soon-to-be-disabled button before the page pauses.
			await userEvent.keyboard('{Escape}');
			expect(document.activeElement).toBe(result);
			await view.rerender({ isPaused: true });
			await expect.poll(() => document.activeElement).toBe(result);
			expect(retry.disabled).toBe(true);

			await view.rerender({ isPaused: false });
			expect(document.activeElement).toBe(result);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps rejection feedback inside the scroll and clear of its buttons', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				feedback: 'Cannot change your loadout during the spar',
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const feedback = host.querySelector<HTMLElement>('[data-testid="battle-result-feedback"]')!;
			expect(feedback.textContent).toContain('Cannot change your loadout during the spar');
			expect(feedback.getAttribute('role')).toBe('status');
			expect(feedback.parentElement).toBe(result);
			expect(host.querySelector('[data-testid="item-feedback"]')).toBeNull();
			expect(host.querySelector('[data-testid="battle-steps"]')).toBeNull();
			const feedbackBox = feedback.getBoundingClientRect();
			for (const id of ['battle-retry', 'battle-return']) {
				const box = host.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
				const overlaps =
					feedbackBox.left < box.right &&
					box.left < feedbackBox.right &&
					feedbackBox.top < box.bottom &&
					box.top < feedbackBox.bottom;
				expect(overlaps).toBe(false);
			}
			expect(feedbackBox.right).toBeLessThanOrEqual(result.getBoundingClientRect().right + 0.5);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		[320, 640],
		[960, 640],
		[1180, 720],
		[1600, 900]
	])('fits the scroll without clipping at %i x %i', async (width, height) => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(width, height);
		const host = createHudHost(width, height);
		const battle = resultBattle('victory');
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle,
				isPaused: false,
				feedback: 'Cannot change your loadout during the spar',
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const box = result.getBoundingClientRect();
			expect(box.left).toBeGreaterThanOrEqual(0);
			expect(box.top).toBeGreaterThanOrEqual(0);
			expect(box.right).toBeLessThanOrEqual(width);
			expect(box.bottom).toBeLessThanOrEqual(height);
			expect(result.scrollHeight).toBeLessThanOrEqual(result.clientHeight + 1);
			for (const id of ['battle-retry', 'battle-return']) {
				const button = host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
				const buttonBox = button.getBoundingClientRect();
				expect(buttonBox.left).toBeGreaterThanOrEqual(box.left - 0.5);
				expect(buttonBox.right).toBeLessThanOrEqual(box.right + 0.5);
				expect(buttonBox.top).toBeGreaterThanOrEqual(box.top - 0.5);
				expect(buttonBox.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
			}
		} finally {
			await view.unmount();
			host.remove();
			await page.viewport(viewport.width, viewport.height);
		}
	});

	it('ignores a repeated Esc instead of stealing focus', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			pause.focus();
			expect(document.activeElement).toBe(pause);
			result.dispatchEvent(
				new KeyboardEvent('keydown', {
					key: 'Escape',
					bubbles: true,
					cancelable: true,
					repeat: true
				})
			);
			expect(document.activeElement).toBe(pause);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('wraps a blurred Shift+Tab to the last result action', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const pause = host.querySelector<HTMLButtonElement>('[data-testid="battle-pause"]')!;
			(document.activeElement as HTMLElement | null)?.blur?.();
			await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
			expect(document.activeElement).toBe(pause);
			expect(result.contains(document.activeElement)).toBe(true);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('updates the round count when the result settles', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			expect(host.querySelector('.result-rounds')?.textContent).toContain('5');
			await view.rerender({
				battle: {
					...resultBattle('victory'),
					result: { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 6 }
				}
			});
			expect(host.querySelector('.result-rounds')?.textContent).toContain('6');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders an empty round count instead of leaking undefined', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: {
					...resultBattle('victory'),
					result: {
						outcome: 'victory',
						rewards: [],
						questAdvanced: false,
						rounds: undefined as unknown as number
					}
				},
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			expect(result.textContent).toContain('rounds');
			expect(result.textContent).not.toContain('undefined');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('only suppresses pointerdown on the dimmed scrim itself', async () => {
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: {
				battle: resultBattle('victory'),
				isPaused: false,
				onIntent: () => {},
				onPause: () => {}
			}
		});
		try {
			const overlay = host.querySelector<HTMLElement>('[data-testid="battle-result-overlay"]')!;
			const result = host.querySelector<HTMLElement>('[data-testid="battle-result"]')!;
			const onScrim = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
			expect(overlay.dispatchEvent(onScrim)).toBe(false);
			const onDialog = new PointerEvent('pointerdown', { bubbles: true, cancelable: true });
			expect(result.dispatchEvent(onDialog)).toBe(true);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('uses the encounter descriptor replay label for practice', async () => {
		const battle = {
			...createSquadBattleHud(),
			phase: 'result' as const,
			step: null,
			result: { outcome: 'victory' as const, rewards: [], questAdvanced: false, rounds: 9 }
		};
		const host = createHudHost(1180, 720);
		const view = render(BattleResultScroll, {
			target: host,
			props: { battle, isPaused: false, onIntent: () => {}, onPause: () => {} }
		});
		try {
			expect(host.querySelector('[data-testid="battle-retry"]')?.textContent).toContain(
				'Practice again'
			);
			expect(host.querySelector('[data-testid="battle-retry"]')?.textContent).toContain('(R)');
			await view.rerender({
				battle: { ...battle, result: { ...battle.result, outcome: 'defeat' } }
			});
			expect(host.querySelector('[data-testid="battle-retry"]')?.textContent).toContain('Retry');
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
