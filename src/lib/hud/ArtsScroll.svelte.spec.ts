import { page, userEvent } from 'vitest/browser';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { cloneRoster, FULL_ROSTER } from '$lib/game/simulation/battle';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { ArtId, HudArtsSnapshot } from '$lib/game/simulation/types';
import ArtsScroll from './ArtsScroll.svelte';
import './hud.css';

/** The real projection, not a hand-built fixture; only the roster and seen arts vary. */
function artsSnapshot(
	options: { roster?: typeof FULL_ROSTER; seen?: ArtId[]; learned?: ArtId[] } = {}
): HudArtsSnapshot {
	const state = createInitialGameState(
		undefined,
		undefined,
		options.roster ? cloneRoster(options.roster) : undefined,
		options.learned ?? [],
		options.seen
	);
	state.overlay = 'arts';
	return toHudSnapshot(state).arts!;
}

function createHost(width = 1128, height = 818): HTMLDivElement {
	const host = document.createElement('div');
	host.className = 'hud-layer';
	host.style.cssText = `position:fixed;top:0;left:0;width:${width}px;height:${height}px;`;
	document.body.append(host);
	return host;
}

function mount(arts: HudArtsSnapshot, host = createHost()) {
	const onClose = vi.fn();
	const onEquip = vi.fn();
	const onInspect = vi.fn();
	const view = render(ArtsScroll, {
		target: host,
		props: { arts, onClose, onEquip, onInspect }
	});
	return { view, host, onClose, onEquip, onInspect };
}

describe('ArtsScroll', () => {
	beforeAll(async () => {
		// Pointer-driven tests need the full scroll on screen (the default page is mobile-sized).
		await page.viewport(1280, 900);
	});

	it('defaults to the hero and shows only joined disciples and their known library', async () => {
		const { view, host } = mount(artsSnapshot());
		try {
			expect(host.querySelectorAll('.disciple-row')).toHaveLength(1);
			expect(
				host.querySelector('[data-testid="arts-disciple-hero"]')?.getAttribute('aria-pressed')
			).toBe('true');
			expect(host.querySelector('#arts-sheet-title')?.textContent).toBe('Initiate');
			expect(host.textContent).toContain('Sect Sword Form');
			expect(host.textContent).toContain('Sect Breathing Method');
			expect(host.querySelectorAll('[data-testid="arts-external-card"] .move-card')).toHaveLength(
				3
			);
			expect(host.querySelector('[data-testid="arts-library-sect_sword_form"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="arts-library-sect_breathing"]')).not.toBeNull();
			// The second sword art is in the library from the first day, still New.
			expect(
				host.querySelector('[data-testid="arts-library-pine_wind_sword"] .new-pill')
			).not.toBeNull();
			expect(host.querySelector('[data-testid="arts-library-monk_staff"]')).toBeNull();
			expect(host.querySelector('[data-testid="arts-library-willow_darts"]')).toBeNull();
			// The sword form reuses the hud sword icon; the breathing method has its own battle icon.
			expect(
				host.querySelector<HTMLElement>('[data-testid="arts-icon-sect_sword_form"]')?.dataset.atlas
			).toBe('hud');
			const breathing = host.querySelector<HTMLElement>('[data-testid="arts-icon-sect_breathing"]');
			expect(breathing?.dataset.atlas).toBe('battle');
			expect(getComputedStyle(breathing!).backgroundImage).toContain('ink-icons-battle.png');
			expect(host.textContent).not.toContain('Junior Sister Mei');
			expect(host.textContent).not.toContain('Brother Shi');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lists two joined disciples without unrecruited cards or their arts', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER.slice(0, 2) }));
		try {
			const rows = [...host.querySelectorAll('.disciple-row')].map((row) =>
				row.getAttribute('data-testid')
			);
			expect(rows).toEqual(['arts-disciple-hero', 'arts-disciple-lu']);
			expect(host.querySelector('[data-testid="arts-disciple-mei"]')).toBeNull();
			expect(host.querySelector('[data-testid="arts-library-iron_body"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="arts-library-willow_darts"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('resets the candidate when the disciple or the changed slot changes', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			await page.getByTestId('arts-library-iron_body').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				'iron_body'
			);
			expect(host.querySelector('[data-testid="arts-equip"]')).not.toBeNull();

			await page.getByTestId('arts-disciple-mei').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				''
			);
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();
			expect(
				host.querySelector('[data-testid="arts-disciple-mei"]')?.getAttribute('aria-pressed')
			).toBe('true');

			await page.getByTestId('arts-library-willow_darts').click();
			await page.getByTestId('arts-change-external').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				''
			);
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows every disciple with their weapon badge and marks the selected one', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			const badges = () =>
				[...host.querySelectorAll('.disciple-row')].map(
					(row) =>
						`${row.querySelector('.weapon-badge')?.textContent} ${row.querySelector('.disciple-weapon')?.textContent}`
				);
			expect(badges()).toEqual([
				'剑 Sword',
				'刀 Sabre',
				'暗 Hidden weapons',
				'棍 Staff',
				'掌 Palm',
				'枪 Spear'
			]);

			await page.getByTestId('arts-disciple-lu').click();
			const weapon = host.querySelector<HTMLElement>('[data-testid="arts-weapon"]')!;
			expect(weapon.textContent).toBe('Weapon: Sabre');
			expect(host.querySelector('.sheet-head .weapon-badge')?.textContent).toBe('刀');
			const badge = host.querySelector<HTMLElement>(
				'[data-testid="arts-disciple-lu"] .weapon-badge'
			)!;
			expect(getComputedStyle(badge).backgroundColor).toBe('rgb(168, 44, 34)');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lists own weapon arts, then internal arts, then the arts of other weapons', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER, learned: ['stone_palm'] }));
		const groups = () =>
			[...host.querySelectorAll<HTMLElement>('.library-group')].map((group) => [
				group.querySelector('.library-group-title')?.textContent?.trim(),
				[...group.querySelectorAll<HTMLElement>('.library-row')].map(
					(row) =>
						`${row.dataset.testid?.replace('arts-library-', '')}: ${row.querySelector('.library-status')?.textContent}`
				)
			]);
		try {
			await page.getByTestId('arts-disciple-lan').click();
			expect(groups()).toEqual([
				['Palm arts, for Sister Lan', ['stone_palm: Select', 'cotton_palm: Equipped']],
				[
					'Internal arts, for everyone',
					['sect_breathing: Select', 'iron_body: Select', 'flowing_cloud_steps: Equipped']
				],
				[
					'Arts of other weapons',
					[
						'sect_sword_form: Sword, for Initiate',
						'pine_wind_sword: Sword, for Initiate',
						'flowing_water_sabre: Sabre, for Senior Brother Lu',
						'breaking_sabre: Sabre, for Senior Brother Lu',
						'willow_darts: Hidden weapons, for Junior Sister Mei',
						'flying_locust_stones: Hidden weapons, for Junior Sister Mei',
						'monk_staff: Staff, for Brother Shi',
						'drifting_wind_staff: Staff, for Brother Shi',
						'vanguard_spear: Spear, for Brother Tao',
						'wandering_dragon_spear: Spear, for Brother Tao'
					]
				]
			]);

			await page.getByTestId('arts-disciple-lu').click();
			expect(groups()[0]).toEqual([
				'Sabre arts, for Senior Brother Lu',
				['flowing_water_sabre: Equipped', 'breaking_sabre: Select']
			]);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it("reads another weapon's art without offering to equip it", async () => {
		const { view, host, onInspect } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			await page.getByTestId('arts-library-cotton_palm').click();
			expect(onInspect).toHaveBeenLastCalledWith('cotton_palm');
			const preview = host.querySelector<HTMLElement>('[data-testid="arts-preview"]')!;
			expect(preview.textContent).toContain('Silk Winding');
			expect(preview.textContent).toContain('drains 20 qi from each target');
			expect(preview.textContent).toContain('Only Sister Lan can use this art.');
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();

			await page.getByTestId('arts-disciple-lan').click();
			await page.getByTestId('arts-library-cotton_palm').click();
			expect(host.querySelector('[data-testid="arts-equip"]')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws a Hanzi medallion for an art with no painted icon', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			for (const [artId, hanzi] of [
				['flowing_water_sabre', '刀'],
				['cotton_palm', '绵'],
				['vanguard_spear', '枪'],
				['pine_wind_sword', '松'],
				['breaking_sabre', '阵'],
				['flying_locust_stones', '蝗'],
				['drifting_wind_staff', '风'],
				['wandering_dragon_spear', '龙']
			]) {
				const icon = host.querySelector<HTMLElement>(`[data-testid="arts-icon-${artId}"]`)!;
				expect(icon.textContent).toBe(hanzi);
				expect(icon.dataset.atlas).toBeUndefined();
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('filters the library to the changed category and clears an active filter', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			await page.getByTestId('arts-change-internal').click();
			await expect.element(page.getByTestId('arts-library-iron_body')).toBeInTheDocument();
			expect(host.querySelectorAll('[data-category="internal"]')).toHaveLength(3);
			expect(host.querySelectorAll('[data-category="external"]')).toHaveLength(0);

			await page.getByTestId('arts-change-internal').click();
			expect(host.querySelectorAll('[data-category="internal"]')).toHaveLength(3);
			expect(host.querySelectorAll('[data-category="external"]')).toHaveLength(11);
			expect(
				host.querySelector('[data-testid="arts-change-internal"]')?.getAttribute('aria-pressed')
			).toBe('false');

			await page.getByTestId('arts-change-external').click();
			await expect.element(page.getByTestId('arts-library-monk_staff')).toBeInTheDocument();
			expect(host.querySelectorAll('[data-category="external"]')).toHaveLength(11);
			expect(host.querySelectorAll('[data-category="internal"]')).toHaveLength(0);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('previews the candidate in its own slot and equips exactly that art', async () => {
		const arts = artsSnapshot({ roster: FULL_ROSTER, learned: ['stone_palm'] });
		const { view, host, onEquip, onInspect } = mount(arts);
		const lan = arts.roster.find((entry) => entry.discipleId === 'lan')!;
		const ironBody = lan.internalSheets.find((entry) => entry.artId === 'iron_body')!;
		try {
			await page.getByTestId('arts-disciple-lan').click();

			await page.getByTestId('arts-change-external').click();
			await page.getByTestId('arts-library-stone_palm').click();
			expect(onInspect).toHaveBeenLastCalledWith('stone_palm');
			const preview = host.querySelector<HTMLElement>('[data-testid="arts-preview"]')!;
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'stone_palm');
			expect(preview.textContent).toContain('Stone Palm');
			expect(preview.textContent).toContain('Palm Strike');
			// The current card is unchanged until the explicit Equip command is sent.
			expect(
				host.querySelector('[data-testid="arts-external-card"]')?.getAttribute('data-art-id')
			).toBe('cotton_palm');
			await page.getByTestId('arts-equip').click();
			expect(onEquip).toHaveBeenLastCalledWith('lan', 'stone_palm');

			await page.getByTestId('arts-change-internal').click();
			await page.getByTestId('arts-library-iron_body').click();
			expect(onInspect).toHaveBeenLastCalledWith('iron_body');
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'iron_body');
			const values = [...preview.querySelectorAll('.stats dd')].map((cell) =>
				cell.textContent?.trim()
			);
			expect(values).toEqual([
				String(ironBody.sheet.maxHealth),
				String(ironBody.sheet.maxQi),
				String(ironBody.sheet.power),
				String(ironBody.sheet.agility),
				String(ironBody.sheet.movement)
			]);
			expect(preview.textContent).toContain(`${ironBody.sheet.qiRegen}`);
			await page.getByTestId('arts-equip').click();
			expect(onEquip).toHaveBeenLastCalledWith('lan', 'iron_body');
			expect(
				host.querySelector('[data-testid="arts-internal-card"]')?.getAttribute('data-art-id')
			).toBe('flowing_cloud_steps');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows New until the inspected snapshot clears it', async () => {
		const { view, host, onInspect } = mount(
			artsSnapshot({ roster: FULL_ROSTER, seen: ['sect_sword_form'] })
		);
		try {
			expect(
				host.querySelector('[data-testid="arts-library-sect_sword_form"] .new-pill')
			).toBeNull();
			expect(host.querySelector('[data-testid="arts-library-iron_body"] .new-pill')).not.toBeNull();
			await page.getByTestId('arts-library-iron_body').click();
			expect(onInspect).toHaveBeenCalledWith('iron_body');
			// Internal arts are open to everyone, so the preview names who practises one today.
			expect(host.querySelector('[data-testid="arts-preview"]')?.textContent).toContain(
				'Practised by Senior Brother Lu, Brother Shi'
			);
			expect(host.querySelector('[data-testid="arts-library-iron_body"] .new-pill')).not.toBeNull();

			await view.rerender({
				arts: artsSnapshot({ roster: FULL_ROSTER, seen: ['sect_sword_form', 'iron_body'] })
			});
			expect(host.querySelector('[data-testid="arts-library-iron_body"] .new-pill')).toBeNull();
			expect(
				host.querySelector('[data-testid="arts-library-monk_staff"] .new-pill')
			).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the candidate preview before any equip with a dashed cinnabar border', async () => {
		const { view, host, onEquip } = mount(artsSnapshot());
		try {
			const preview = host.querySelector<HTMLElement>('[data-testid="arts-preview"]')!;
			expect(preview).not.toBeNull();
			expect(preview.textContent).toContain('Choose an art');
			expect(getComputedStyle(preview).borderStyle).toBe('dashed');
			expect(getComputedStyle(preview).borderTopColor).toBe('rgb(168, 44, 34)');
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();

			await page.getByTestId('arts-library-sect_sword_form').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'sect_sword_form');
			expect(preview.textContent).toContain('Sword Cut');
			expect(host.querySelector('[data-testid="arts-equip"]')).not.toBeNull();
			await page.getByTestId('arts-equip').click();
			expect(onEquip).toHaveBeenCalledWith('hero', 'sect_sword_form');
			expect(host.querySelector('[data-testid="arts-preview"]')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders a diagram in every current and candidate move card with real costs', async () => {
		const arts = artsSnapshot({ roster: FULL_ROSTER });
		const { view, host } = mount(arts);
		const darts = arts.library.external.find((entry) => entry.artId === 'willow_darts')!.moves;
		try {
			expect(host.querySelectorAll('[data-testid="arts-external-card"] .move-card')).toHaveLength(
				3
			);
			for (const card of host.querySelectorAll('.move-card')) {
				expect(card.querySelectorAll('.move-diagram')).toHaveLength(1);
				expect(card.querySelector('figcaption')?.textContent).toContain('North is up');
			}

			await page.getByTestId('arts-library-willow_darts').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'willow_darts');
			expect(host.querySelectorAll('[data-testid="arts-preview"] .move-card')).toHaveLength(3);
			for (const move of darts) {
				const slot = host.querySelector<HTMLElement>(
					`[data-testid="arts-preview"] [data-testid="arts-move-diagram-${move.moveId}"]`
				)!;
				expect(slot.querySelector('.move-diagram')).not.toBeNull();
				if (move.targeting.shape === 'single') {
					expect(slot.textContent).toContain(`Range ${move.targeting.range}`);
				}
				const card = slot.closest<HTMLElement>('.move-card')!;
				expect(card.querySelector('.move-cost')?.textContent).toBe(
					move.qiCost === 0 ? 'No qi' : `${move.qiCost} qi`
				);
			}
			const dartCaption = host.querySelector(
				'[data-testid="arts-preview"] [data-testid="arts-move-diagram-twin_darts"] figcaption'
			);
			expect(dartCaption?.textContent).toContain('Range 4');
			expect(dartCaption?.textContent).toContain('never the whole ray');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('exposes named regions, keyboard buttons and a working close', async () => {
		const { view, host, onClose } = mount(artsSnapshot());
		try {
			expect(host.querySelector('[aria-label="Joined disciples"]')).not.toBeNull();
			expect(host.querySelector('[aria-label="Sect library"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('aria-label')).toBe(
				'Candidate preview'
			);
			expect(host.querySelectorAll('button').length).toBeGreaterThan(0);
			for (const button of host.querySelectorAll('button')) {
				expect(button.getAttribute('type')).toBe('button');
			}

			const close = host.querySelector<HTMLButtonElement>('[data-testid="arts-close"]')!;
			expect(close.textContent).toContain('Close');
			close.focus();
			await userEvent.keyboard('{Enter}');
			expect(onClose).toHaveBeenCalledOnce();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('reveals the candidate preview and Equip when a library row is selected', async () => {
		const host = createHost(1100, 640);
		const { view } = mount(artsSnapshot({ roster: FULL_ROSTER }), host);
		try {
			await page.getByTestId('arts-disciple-mei').click();
			await page.getByTestId('arts-library-willow_darts').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'willow_darts');
			const sheet = host.querySelector<HTMLElement>('.sheet')!.getBoundingClientRect();
			for (const id of ['arts-preview', 'arts-equip']) {
				const box = host
					.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
					.getBoundingClientRect();
				expect(box.top).toBeGreaterThanOrEqual(sheet.top - 0.5);
				expect(box.bottom).toBeLessThanOrEqual(sheet.bottom + 0.5);
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows the newly eligible arts when switching disciples in a scrolled library', async () => {
		const host = createHost(1100, 640);
		const { view } = mount(
			artsSnapshot({ roster: FULL_ROSTER, learned: ['stone_palm', 'still_lake_method'] }),
			host
		);
		try {
			const library = host.querySelector<HTMLElement>('.library')!;
			library.scrollTop = library.scrollHeight;
			expect(library.scrollTop).toBeGreaterThan(0);
			await page.getByTestId('arts-library-stone_palm').click();
			await page.getByTestId('arts-disciple-lan').click();
			await expect.element(page.getByTestId('arts-weapon')).toHaveTextContent('Weapon: Palm');

			// Measured before any click on the row, because a click would scroll it into view.
			const bounds = library.getBoundingClientRect();
			const row = host
				.querySelector<HTMLElement>('[data-testid="arts-library-stone_palm"]')!
				.getBoundingClientRect();
			expect(row.top).toBeGreaterThanOrEqual(bounds.top - 0.5);
			expect(row.bottom).toBeLessThanOrEqual(bounds.bottom + 0.5);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps three columns that scroll at the 1600x900 and 1180x720 reference sizes', async () => {
		for (const [width, height] of [
			[1128, 818],
			[1100, 640]
		] as const) {
			const host = createHost(width, height);
			const { view } = mount(artsSnapshot({ roster: FULL_ROSTER }), host);
			try {
				const columns = host.querySelector<HTMLElement>('.arts-columns')!;
				expect(getComputedStyle(columns).gridTemplateColumns.split(' ')).toHaveLength(3);
				for (const column of host.querySelectorAll<HTMLElement>('.column')) {
					expect(getComputedStyle(column).overflowY).toBe('auto');
				}
				expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);

				const sheet = host.querySelector<HTMLElement>('.sheet')!;
				const diagrams = [...host.querySelectorAll<HTMLElement>('.move-diagram')];
				expect(diagrams).toHaveLength(3);
				for (const diagram of diagrams) {
					const card = diagram.closest<HTMLElement>('.move-card')!;
					const cardRect = card.getBoundingClientRect();
					expect(diagram.getBoundingClientRect().left).toBeGreaterThanOrEqual(cardRect.left - 0.5);
					for (const part of diagram.querySelectorAll<HTMLElement>(
						'.move-diagram-board, figcaption'
					)) {
						expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(cardRect.right + 0.5);
					}
					expect(cardRect.right).toBeLessThanOrEqual(sheet.getBoundingClientRect().right + 0.5);
				}

				if (height === 640) {
					expect(sheet.scrollHeight).toBeGreaterThan(sheet.clientHeight);
				}
				const last = diagrams.at(-1)!;
				last.scrollIntoView({ block: 'nearest' });
				const sheetRect = sheet.getBoundingClientRect();
				const lastRect = last.getBoundingClientRect();
				expect(lastRect.height).toBeGreaterThan(0);
				expect(lastRect.top).toBeGreaterThanOrEqual(sheetRect.top - 0.5);
				expect(lastRect.bottom).toBeLessThanOrEqual(sheetRect.bottom + 0.5);
			} finally {
				await view.unmount();
				host.remove();
			}
		}
	});
});
