import { page, userEvent } from 'vitest/browser';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	cloneRoster,
	FULL_ROSTER,
	type ArtMastery,
	type DiscipleId,
	type OpenPoints
} from '$lib/game/simulation/battle';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { ArtId, HudArtsSnapshot } from '$lib/game/simulation/types';
import ArtsScroll from './ArtsScroll.svelte';
import { MOVE_ART } from './labels';
import './hud.css';

/** The real projection, not a hand-built fixture; only the roster and seen arts vary. */
function artsSnapshot(
	options: {
		roster?: typeof FULL_ROSTER;
		seen?: ArtId[];
		learned?: ArtId[];
		cultivation?: number;
		mastery?: ArtMastery;
	} = {}
): HudArtsSnapshot {
	const state = createInitialGameState({
		roster: options.roster ? cloneRoster(options.roster) : undefined,
		learnedArtIds: options.learned ?? [],
		seenArtIds: options.seen,
		cultivation: options.cultivation,
		artMastery: options.mastery
	});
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
	const onOpenPoint = vi.fn();
	const onRaiseArt = vi.fn();
	const onResetPoints = vi.fn();
	const view = render(ArtsScroll, {
		target: host,
		props: { arts, onClose, onEquip, onInspect, onOpenPoint, onRaiseArt, onResetPoints }
	});
	return { view, host, onClose, onEquip, onInspect, onOpenPoint, onRaiseArt, onResetPoints };
}

const text = (element: Element | null) =>
	element?.textContent?.replaceAll(/\s+/g, ' ').trim() ?? '';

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
			// The equipped external art is the one in the detail panel until another is picked.
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				'sect_sword_form'
			);
			expect(host.querySelectorAll('.move-card')).toHaveLength(3);
			expect(host.querySelector('[data-testid="arts-library-sect_sword_form"]')).not.toBeNull();
			expect(host.querySelector('[data-testid="arts-library-sect_breathing"]')).not.toBeNull();
			// The second sword art is in the library from the first day, still New.
			expect(host.querySelector('[data-testid="arts-new-pine_wind_sword"]')).not.toBeNull();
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

	it('draws a plain figure for a disciple who has no portrait yet', async () => {
		const arts = artsSnapshot();
		const view = mount({
			...arts,
			roster: arts.roster.map((card) => ({
				...card,
				discipleId: 'new_recruit' as DiscipleId
			}))
		});
		try {
			const picture = view.host.querySelector('.disciple-row .portrait-frame')!;
			expect(picture.querySelector('.portrait')).toBeNull();
			expect(picture.querySelector('.fallback [data-icon="figure"]')).not.toBeNull();
		} finally {
			await view.view.unmount();
			view.host.remove();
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

	it('goes back to the equipped art when the disciple or the changed slot changes', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			await page.getByTestId('arts-library-iron_body').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				'iron_body'
			);
			expect(host.querySelector('[data-testid="arts-equip"]')).not.toBeNull();

			await page.getByTestId('arts-disciple-mei').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				'willow_darts'
			);
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();
			expect(
				host.querySelector('[data-testid="arts-disciple-mei"]')?.getAttribute('aria-pressed')
			).toBe('true');

			await page.getByTestId('arts-library-flying_locust_stones').click();
			await page.getByTestId('arts-change-external').click();
			expect(host.querySelector('[data-testid="arts-preview"]')?.getAttribute('data-art-id')).toBe(
				'willow_darts'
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
						`${row.querySelector<HTMLElement>('.weapon-badge .stat-icon')?.dataset.icon}: ${row.querySelector<HTMLElement>('.weapon-badge')?.title}, ${row.querySelector('.disciple-weapon')?.textContent}`
				);
			expect(badges()).toEqual([
				'sword: Sword, Sword',
				'sabre: Sabre, Sabre',
				'dart: Hidden weapons, Hidden weapons',
				'staff: Staff, Staff',
				'palm: Palm, Palm',
				'spear: Spear, Spear'
			]);

			await page.getByTestId('arts-disciple-lu').click();
			const weapon = host.querySelector<HTMLElement>('[data-testid="arts-weapon"]')!;
			expect(weapon.textContent).toBe('Weapon: Sabre');
			expect(
				host.querySelector('.library-group-title .weapon-badge [data-icon="sabre"]')
			).not.toBeNull();
			const badge = host.querySelector<HTMLElement>(
				'[data-testid="arts-disciple-lu"] .weapon-badge'
			)!;
			expect(getComputedStyle(badge).backgroundColor).toBe('rgb(168, 44, 34)');
			// The weapon is named in the text beside it, so the badge only has a tooltip.
			expect(badge.title).toBe('Sabre');
			expect(badge.getAttribute('aria-hidden')).toBe('true');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lists own weapon arts, then internal arts, then the arts of other weapons', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER, learned: ['stone_palm'] }));
		const groups = () =>
			[...host.querySelectorAll<HTMLElement>('.library-group')].map((group) => [
				text(group.querySelector('.library-group-title')),
				[...group.querySelectorAll<HTMLElement>('.library-tile')].map(
					(row) =>
						`${row.dataset.testid?.replace('arts-library-', '')}: ${row.querySelector('.library-status')?.textContent}`
				)
			]);
		try {
			await page.getByTestId('arts-disciple-lan').click();
			expect(groups()).toEqual([
				['Palm arts', ['stone_palm: Select', 'cotton_palm: Equipped']],
				[
					'Internal arts',
					['sect_breathing: Select', 'iron_body: Select', 'flowing_cloud_steps: Equipped']
				],
				[
					'Other weapons',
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
				'Sabre arts',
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
			await page.getByTestId('arts-change-external').click();
			expect(preview.dataset.artId).toBe('cotton_palm');
			expect(preview.textContent).not.toContain('Only Sister Lan can use this art.');
			expect(host.querySelector('[data-testid="arts-equipped"]')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws a painted icon for every art and every move', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			expect(host.querySelector('.item-medallion')).toBeNull();
			for (const [artId, moveIds] of [
				['flowing_water_sabre', ['drawn_blade', 'cut_the_stream', 'cross_the_river']],
				['monk_staff', ['staff_sweep', 'crossing_staff', 'whirling_staff']]
			] as const) {
				await page.getByTestId(`arts-library-${artId}`).click();
				for (const moveId of moveIds) {
					const icon = host.querySelector<HTMLElement>(
						`[data-testid="arts-move-${moveId}"] .item-art`
					)!;
					expect(icon.dataset.atlas).toBe('arts');
					expect(getComputedStyle(icon).backgroundImage).toContain('ink-icons-arts.png');
					const row = Math.floor(MOVE_ART[moveId].index / 4);
					expect(getComputedStyle(icon).backgroundPositionY).toBe(`${row * 10}%`);
				}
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
			const values = [...preview.querySelectorAll('.stats .stat-value')].map(text);
			expect(values).toEqual([
				String(ironBody.sheet.maxHealth),
				String(ironBody.sheet.maxQi),
				String(ironBody.sheet.power),
				String(ironBody.sheet.agility),
				String(ironBody.sheet.movement)
			]);
			// Less qi than Lan has now, and hits that hurt less; what the art leaves alone is not listed.
			expect(text(preview.querySelector('.stats [data-stat="maxQi"] .stat-note'))).toBe(
				`${ironBody.sheet.maxQi - lan.sheet.maxQi}`
			);
			expect([...preview.querySelectorAll('.passive-stats .stat-chip')].map(text)).toEqual([
				`Qi regen ${ironBody.sheet.qiRegen}`,
				`Damage taken ${ironBody.sheet.damageTakenPercent}%`
			]);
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
			expect(host.querySelector('[data-testid="arts-new-sect_sword_form"]')).toBeNull();
			expect(host.querySelector('[data-testid="arts-new-iron_body"]')).not.toBeNull();
			await page.getByTestId('arts-library-iron_body').click();
			expect(onInspect).toHaveBeenCalledWith('iron_body');
			// Internal arts are open to everyone, so the preview names who practises one today.
			expect(host.querySelector('[data-testid="arts-preview"]')?.textContent).toContain(
				'Practised by Senior Brother Lu, Brother Shi'
			);
			expect(host.querySelector('[data-testid="arts-new-iron_body"]')).not.toBeNull();

			await view.rerender({
				arts: artsSnapshot({ roster: FULL_ROSTER, seen: ['sect_sword_form', 'iron_body'] })
			});
			expect(host.querySelector('[data-testid="arts-new-iron_body"]')).toBeNull();
			expect(host.querySelector('[data-testid="arts-new-monk_staff"]')).not.toBeNull();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('marks the equipped art and offers Equip only for another one', async () => {
		const { view, host, onEquip } = mount(artsSnapshot());
		try {
			const preview = host.querySelector<HTMLElement>('[data-testid="arts-preview"]')!;
			expect(text(host.querySelector('[data-testid="arts-equipped"]'))).toBe('Equipped');
			expect(host.querySelector('[data-testid="arts-equip"]')).toBeNull();

			await page.getByTestId('arts-library-pine_wind_sword').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'pine_wind_sword');
			expect(preview.textContent).toContain('Needles on Snow');
			expect(host.querySelector('[data-testid="arts-equipped"]')).toBeNull();
			await page.getByTestId('arts-equip').click();
			expect(onEquip).toHaveBeenCalledExactlyOnceWith('hero', 'pine_wind_sword');
			// The button goes away once the art is equipped, so focus moves on before that.
			expect(document.activeElement).toBe(
				host.querySelector('[data-testid="arts-library-pine_wind_sword"]')
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('opens a slot on its own art with only the arts that fit it', async () => {
		const { view, host } = mount(artsSnapshot());
		try {
			await page.getByTestId('arts-change-internal').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'sect_breathing');
			expect(host.querySelectorAll('[data-category="external"]')).toHaveLength(0);
			await page.getByTestId('arts-change-internal').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'sect_sword_form');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names every icon and number for the pointer and for a screen reader', async () => {
		const { view, host } = mount(artsSnapshot({ roster: FULL_ROSTER }));
		try {
			await page.getByTestId('arts-library-cotton_palm').click();
			const card = host.querySelector('[data-testid="arts-move-melting_snow"]')!;
			expect([...card.querySelectorAll('.stat-chip')].map(text)).toEqual([
				'Base damage 22',
				'Qi cost 45',
				'Qi drained 20'
			]);
			for (const chip of host.querySelectorAll<HTMLElement>('.stat-chip')) {
				expect(chip.title).toBe(text(chip.querySelector('.sr-only')));
			}
			await page.getByTestId('arts-library-breaking_sabre').click();
			expect(
				text(
					host.querySelector('[data-testid="arts-move-cleave_armour"] [data-stat="ignoreGuard"]')
				)
			).toBe('ignores Guard');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('renders a diagram in every move card with real costs', async () => {
		const arts = artsSnapshot({ roster: FULL_ROSTER });
		const { view, host } = mount(arts);
		const darts = arts.library.external.find((entry) => entry.artId === 'willow_darts')!.moves;
		try {
			expect(host.querySelectorAll('.move-card')).toHaveLength(3);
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
				expect(text(card.querySelector('[data-stat="qiCost"]'))).toBe(`Qi cost ${move.qiCost}`);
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
				'Selected art'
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
			await page.getByTestId('arts-library-flying_locust_stones').click();
			await expect
				.element(page.getByTestId('arts-preview'))
				.toHaveAttribute('data-art-id', 'flying_locust_stones');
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

describe('ArtsScroll mastery', () => {
	beforeAll(async () => {
		await page.viewport(1280, 900);
	});

	const byId = (host: HTMLElement, id: string) =>
		host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
	const levels = (host: HTMLElement) =>
		[...host.querySelectorAll<HTMLElement>('[data-testid="arts-preview"] .level')].map(
			(level) => `${level.dataset.status}: ${text(level)}`
		);

	it('shows the ten levels of the selected art and raises it for its cost', async () => {
		const { view, host, onRaiseArt } = mount(
			artsSnapshot({ cultivation: 30, mastery: { sect_sword_form: 5 } })
		);
		try {
			await userEvent.click(byId(host, 'arts-library-sect_sword_form'));
			expect(levels(host)).toEqual([
				'reached: 1 Novice Level 1 Novice Reached All three moves, as written in the manual',
				'reached: 2 Level 2 Reached Damage +5%',
				'reached: 3 Level 3 Reached Damage +5%',
				'reached: 4 Adept Level 4 Adept Reached Damage +5% Every move deals 15% more damage',
				'reached: 5 Level 5 Reached Damage +5%',
				'next: 6 Level 6 Next, 30 Damage +5%',
				'locked: 7 Master Level 7 Master Later, 40 Damage +5% Piercing Thrust reaches a third cell',
				'locked: 8 Level 8 Later, 50 Damage +5%',
				'locked: 9 Level 9 Later, 60 Damage +5%',
				'locked: 10 Perfected Level 10 Perfected Later, 80 Damage +5% Sword Cut reaches a second cell'
			]);
			expect(text(byId(host, 'arts-next-gain'))).toBe('6 Damage +5%');
			expect(text(byId(host, 'arts-next-milestone'))).toBe(
				'7 Master Piercing Thrust reaches a third cell'
			);

			expect(text(byId(host, 'arts-raise'))).toBe('Raise 30');
			expect(byId(host, 'arts-raise').getAttribute('aria-label')).toBe('Raise to level 6 for 30');
			await userEvent.click(byId(host, 'arts-raise'));
			expect(onRaiseArt).toHaveBeenCalledExactlyOnceWith('sect_sword_form', 6);
			// Focus leaves the button, so a held Enter cannot buy the level after it unseen.
			expect(document.activeElement).toBe(byId(host, 'arts-library-sect_sword_form'));
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('marks no cell on the way to Adept, which only raises numbers', async () => {
		const { view, host } = mount(artsSnapshot());
		try {
			expect(host.querySelector('[data-mark="added"]')).toBeNull();
			expect(text(byId(host, 'arts-next-milestone'))).toBe(
				'4 Adept Every move deals 15% more damage'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('keeps the internal slot open for the next disciple, so Raise is for a listed art', async () => {
		const { view, host, onRaiseArt } = mount(
			artsSnapshot({ roster: FULL_ROSTER, cultivation: 140 })
		);
		try {
			await userEvent.click(byId(host, 'arts-change-internal'));
			await userEvent.click(byId(host, 'arts-disciple-lu'));
			expect(byId(host, 'arts-preview').dataset.artId).toBe('iron_body');

			byId(host, 'arts-raise').focus();
			await userEvent.keyboard('{Enter}');
			expect(onRaiseArt).toHaveBeenCalledExactlyOnceWith('iron_body', 2);
			// Focus leaves the button, so holding Enter cannot buy the level after it.
			expect(document.activeElement).toBe(byId(host, 'arts-library-iron_body'));
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('does not buy the level after with the second half of a double click', async () => {
		const { view, host, onRaiseArt } = mount(artsSnapshot({ cultivation: 140 }));
		try {
			await userEvent.click(byId(host, 'arts-library-sect_breathing'));
			await userEvent.dblClick(byId(host, 'arts-raise'));
			expect(onRaiseArt).toHaveBeenCalledExactlyOnceWith('sect_breathing', 2);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('marks the cell that Master adds and names what it gives', async () => {
		const { view, host } = mount(
			artsSnapshot({ cultivation: 100, mastery: { sect_sword_form: 6 } })
		);
		try {
			await userEvent.click(byId(host, 'arts-library-sect_sword_form'));
			const thrust = host.querySelector(
				'[data-testid="arts-preview"] [data-testid="arts-move-piercing_thrust"]'
			)!;
			expect(thrust.querySelectorAll('[data-mark="added"]')).toHaveLength(1);
			expect(thrust.textContent).toContain('17 base damage +25%');
			expect(text(thrust.querySelector('[data-stat="baseDamage"]'))).toContain('+25%');
			expect(text(byId(host, 'arts-next-gain'))).toBe('7 Damage +5%');
			expect(text(byId(host, 'arts-next-milestone'))).toContain(
				'Piercing Thrust reaches a third cell'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('lets a Raise the sect cannot pay for take focus and explain itself', async () => {
		const { view, host, onRaiseArt } = mount(
			artsSnapshot({ cultivation: 39, mastery: { sect_sword_form: 6 } })
		);
		try {
			const raise = byId(host, 'arts-raise');
			expect(raise.getAttribute('aria-disabled')).toBe('true');
			expect(raise.title).toBe('Level 7 needs 40, the sect has 39');

			raise.focus();
			expect(document.activeElement).toBe(raise);
			// The simulation refuses the command and shows the reason, so nothing moves here.
			await userEvent.keyboard('{Enter}');
			expect(onRaiseArt).toHaveBeenCalledExactlyOnceWith('sect_sword_form', 7);
			expect(document.activeElement).toBe(raise);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows on the move cards what Master Cotton Palm gives back', async () => {
		const { view, host } = mount(
			artsSnapshot({ roster: FULL_ROSTER, mastery: { cotton_palm: 7 } })
		);
		try {
			await userEvent.click(byId(host, 'arts-library-cotton_palm'));
			const returned = (moveId: string) =>
				text(host.querySelector(`[data-testid="arts-move-${moveId}"] [data-stat="qiReturn"]`));
			expect(returned('brushing_willow')).toBe('');
			expect(returned('silk_winding')).toBe('Drained qi gained 50%');
			expect(returned('melting_snow')).toBe('Drained qi gained 50%');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('offers nothing more once an art is Perfected, and says what that gives', async () => {
		const { view, host } = mount(
			artsSnapshot({ cultivation: 500, mastery: { sect_breathing: 10 } })
		);
		try {
			await userEvent.click(byId(host, 'arts-library-sect_breathing'));
			expect(levels(host).every((level) => level.startsWith('reached: '))).toBe(true);
			expect(byId(host, 'arts-raise')).toBeNull();
			expect(byId(host, 'arts-next-gain')).toBeNull();
			expect(byId(host, 'arts-next-milestone')).toBeNull();
			expect(text(byId(host, 'arts-last-milestone'))).toBe('10 Perfected Qi regen rises by 4 more');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it("raises another weapon's art, because mastery belongs to the sect", async () => {
		const { view, host, onRaiseArt } = mount(
			artsSnapshot({ roster: FULL_ROSTER, cultivation: 40 })
		);
		try {
			await userEvent.click(byId(host, 'arts-library-cotton_palm'));
			expect(byId(host, 'arts-equip')).toBeNull();
			await userEvent.click(byId(host, 'arts-raise'));
			expect(onRaiseArt).toHaveBeenCalledExactlyOnceWith('cotton_palm', 2);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it("shows every art's level in the library and the slots, with raised arts in green", async () => {
		const { view, host } = mount(
			artsSnapshot({ mastery: { sect_sword_form: 5, sect_breathing: 10 } })
		);
		try {
			const mark = (id: string) => byId(host, id).querySelector<HTMLElement>('.level-mark')!;
			expect(text(mark('arts-library-sect_sword_form'))).toBe('5 Level 5 Adept');
			expect(text(mark('arts-library-sect_breathing'))).toBe('10 Level 10 Perfected');
			expect(text(mark('arts-library-pine_wind_sword'))).toBe('1 Level 1 Novice');
			expect(text(mark('arts-external-card'))).toBe('5 Adept Level 5 Adept');
			expect(text(mark('arts-internal-card'))).toBe('10 Perfected Level 10 Perfected');
			const colour = (artId: string) => getComputedStyle(mark(`arts-library-${artId}`)).color;
			expect(colour('sect_sword_form')).toBe(colour('sect_breathing'));
			expect(colour('sect_sword_form')).not.toBe(colour('pine_wind_sword'));
			expect(host.querySelector<HTMLElement>('.levels')!.title).toBe(
				'Mastery belongs to the sect. Anyone who equips the art fights at its current level.'
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});

describe('ArtsScroll meridians', () => {
	beforeAll(async () => {
		await page.viewport(1280, 900);
	});

	const byId = (host: HTMLElement, id: string) =>
		host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;
	const text = (host: HTMLElement, id: string) =>
		byId(host, id).textContent!.replaceAll(/\s+/g, ' ').trim();

	/** The hero as in the mockup: Conception whole and the first Pericardium point open. */
	const GROWN_ROSTER = FULL_ROSTER.map((entry) =>
		entry.discipleId === 'hero'
			? { ...entry, openPoints: { conception: 3, pericardium: 1 } }
			: entry
	);

	async function mountMeridians(options: Parameters<typeof artsSnapshot>[0] = {}) {
		const mounted = mount(artsSnapshot(options));
		await userEvent.click(byId(mounted.host, 'arts-tab-meridians'));
		return mounted;
	}

	it('switches between the two tabs and keeps the shared cultivation in view', async () => {
		const { view, host } = mount(artsSnapshot({ cultivation: 50 }));
		try {
			expect(byId(host, 'arts-tab-arts').getAttribute('aria-pressed')).toBe('true');
			expect(byId(host, 'arts-sheet')).not.toBeNull();
			expect(byId(host, 'meridian-chart')).toBeNull();
			expect(text(host, 'arts-cultivation')).toBe('50');

			await userEvent.click(byId(host, 'arts-tab-meridians'));
			expect(byId(host, 'arts-tab-meridians').getAttribute('aria-pressed')).toBe('true');
			expect(byId(host, 'arts-sheet')).toBeNull();
			expect(byId(host, 'meridian-chart')).not.toBeNull();
			expect(text(host, 'arts-cultivation')).toBe('50');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('opens the selected point for its cost and shows the stat before and after', async () => {
		const { view, host, onOpenPoint } = await mountMeridians({
			roster: GROWN_ROSTER,
			cultivation: 50
		});
		try {
			await userEvent.click(byId(host, 'meridian-point-pericardium-1'));
			expect(text(host, 'meridian-point-title')).toBe('Inner Pass');
			expect(byId(host, 'meridian-point-card').textContent).toContain(
				'Pericardium meridian, point 2 of 3'
			);
			expect(text(host, 'meridian-change')).toBe('Power 13 → 14');
			expect(text(host, 'meridian-stat-power')).toBe('Power 13 → 14');
			expect(text(host, 'meridian-stat-maxQi')).toBe('Qi 130');

			const open = byId(host, 'meridian-open');
			expect(open.textContent!.trim()).toBe('Open point for 20');
			await userEvent.click(open);
			expect(onOpenPoint).toHaveBeenCalledExactlyOnceWith('hero', 'pericardium', 1);
			// Focus leaves the button for the point that comes next, so Enter cannot buy it unseen.
			expect(document.activeElement).toBe(byId(host, 'meridian-point-pericardium-2'));
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		{ point: 'conception-0', label: 'Already open', change: 'Qi +10' },
		{ point: 'pericardium-2', label: 'Open Inner Pass first', change: 'Power +1' },
		{ point: 'pericardium-1', label: 'Needs 20 cultivation', change: 'Power 13 → 14' }
	])('refuses $point with the reason "$label"', async ({ point, label, change }) => {
		const { view, host } = await mountMeridians({ roster: GROWN_ROSTER, cultivation: 19 });
		try {
			await userEvent.click(byId(host, `meridian-point-${point}`));
			const open = byId(host, 'meridian-open');
			expect(open.textContent!.trim()).toBe(label);
			expect(open.disabled).toBe(true);
			expect(text(host, 'meridian-change')).toBe(change);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names the point that opens next, not another locked one', async () => {
		const { view, host } = await mountMeridians({ cultivation: 100 });
		try {
			await userEvent.click(byId(host, 'meridian-point-kidney-2'));
			expect(text(host, 'meridian-open')).toBe('Open Bubbling Spring first');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('moves on to the next point after opening one, and back to the first after a reset', async () => {
		const { view, host } = await mountMeridians({ cultivation: 100 });
		const heroWith = (openPoints: OpenPoints) =>
			view.rerender({
				arts: artsSnapshot({
					cultivation: 100,
					roster: FULL_ROSTER.map((entry) =>
						entry.discipleId === 'hero' ? { ...entry, openPoints } : entry
					)
				})
			});
		try {
			await userEvent.click(byId(host, 'meridian-point-kidney-0'));
			await userEvent.click(byId(host, 'meridian-open'));
			expect(text(host, 'meridian-point-title')).toBe('Bubbling Spring');
			await heroWith({ kidney: 1 });
			expect(text(host, 'meridian-point-title')).toBe('Great Ravine');
			expect(text(host, 'meridian-open')).toBe('Open point for 20');

			await userEvent.click(byId(host, 'meridian-reset'));
			await heroWith({});
			expect(text(host, 'meridian-point-title')).toBe('Bubbling Spring');
			expect(document.activeElement).toBe(byId(host, 'meridian-point-kidney-0'));
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('opens one point per double click', async () => {
		const { view, host, onOpenPoint } = await mountMeridians({ cultivation: 100 });
		try {
			await userEvent.dblClick(byId(host, 'meridian-open'));
			expect(onOpenPoint).toHaveBeenCalledOnce();
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('starts each disciple on a point they can open next', async () => {
		const roster = GROWN_ROSTER.map((entry) =>
			entry.discipleId === 'mei' ? { ...entry, openPoints: { conception: 3 } } : entry
		);
		const { view, host } = await mountMeridians({ roster });
		try {
			// The meridian already begun comes first, then the first one that is not whole.
			expect(text(host, 'meridian-point-title')).toBe('Inner Pass');
			await userEvent.click(byId(host, 'arts-disciple-lu'));
			expect(text(host, 'meridian-point-title')).toBe('Origin Pass');
			await userEvent.click(byId(host, 'arts-disciple-mei'));
			expect(text(host, 'meridian-point-title')).toBe('Gate of Life');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('names what the third point also completes', async () => {
		const { view, host } = await mountMeridians();
		try {
			await userEvent.click(byId(host, 'meridian-point-governing-1'));
			expect(byId(host, 'meridian-point-card').textContent).not.toContain('Take 10% less damage');
			await userEvent.click(byId(host, 'meridian-point-governing-2'));
			expect(byId(host, 'meridian-point-card').textContent).toContain('Take 10% less damage');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('shows each disciple their own points and marks the whole meridians', async () => {
		const { view, host } = await mountMeridians({ roster: GROWN_ROSTER });
		try {
			const open = () =>
				host.querySelectorAll('[data-testid^="meridian-point-"][data-status="open"]').length;
			expect(open()).toBe(4);
			expect(byId(host, 'meridian-effect-conception').dataset.done).toBe('true');
			expect(byId(host, 'meridian-effect-pericardium').dataset.done).toBe('false');
			expect(byId(host, 'arts-disciple-hero').getAttribute('aria-label')).toBe(
				'Initiate, 4 of 12 points open'
			);

			await userEvent.click(byId(host, 'arts-disciple-lu'));
			expect(open()).toBe(0);
			expect(text(host, 'meridian-disciple')).toBe('Senior Brother Lu');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('resets the selected disciple and has nothing to reset without open points', async () => {
		const { view, host, onResetPoints } = await mountMeridians({ roster: GROWN_ROSTER });
		try {
			await userEvent.click(byId(host, 'meridian-reset'));
			expect(onResetPoints).toHaveBeenCalledExactlyOnceWith('hero');

			await userEvent.click(byId(host, 'arts-disciple-lu'));
			expect(byId(host, 'meridian-reset').disabled).toBe(true);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it.each([
		{ width: 1600, height: 900 },
		{ width: 1180, height: 720 },
		{ width: 960, height: 720 },
		{ width: 400, height: 860 }
	])('keeps the twelve labels apart in a $width x $height window', async ({ width, height }) => {
		await page.viewport(width, height);
		const allOpen = FULL_ROSTER.map((entry) => ({
			...entry,
			openPoints: { conception: 3, governing: 3, pericardium: 3, kidney: 3 }
		}));
		// The page's panel takes this much off the window.
		const host = createHost(Math.min(width - 28, 1180) - 52, height - 130);
		const { view } = mount(artsSnapshot({ roster: allOpen }), host);
		try {
			byId(host, 'arts-tab-meridians').click();
			await expect.poll(() => byId(host, 'meridian-chart')).not.toBeNull();
			const chart = byId(host, 'meridian-chart').getBoundingClientRect();
			const labels = [...host.querySelectorAll<HTMLElement>('.point-label')].map((label) => ({
				name: label.textContent!.trim(),
				box: label.getBoundingClientRect()
			}));
			expect(labels).toHaveLength(12);
			for (const [index, { name, box }] of labels.entries()) {
				expect(box.left, name).toBeGreaterThanOrEqual(chart.left - 1);
				expect(box.right, name).toBeLessThanOrEqual(chart.right + 1);
				for (const other of labels.slice(index + 1)) {
					const apart =
						box.right <= other.box.left ||
						other.box.right <= box.left ||
						box.bottom <= other.box.top + 1 ||
						other.box.bottom <= box.top + 1;
					expect(apart, `${name} / ${other.name}`).toBe(true);
				}
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
