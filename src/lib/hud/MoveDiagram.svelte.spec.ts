import { page } from 'vitest/browser';
import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { cloneRoster, FULL_ROSTER } from '$lib/game/simulation/battle';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudArtsMoveCard } from '$lib/game/simulation/types';
import type { ArtMastery, MoveId } from '$lib/game/simulation/battle';
import MoveDiagram from './MoveDiagram.svelte';
import './hud.css';

/** The real frozen projection, so a diagram test proves what the scroll actually receives. */
function moveCard(moveId: MoveId, artMastery: ArtMastery = {}): HudArtsMoveCard {
	const state = createInitialGameState({ roster: cloneRoster(FULL_ROSTER), artMastery });
	state.overlay = 'arts';
	const arts = toHudSnapshot(state).arts!;
	for (const entry of arts.library.external) {
		const move = entry.moves.find((candidate) => candidate.moveId === moveId);
		if (move) {
			return move;
		}
	}
	throw new Error(`No projected move ${moveId}`);
}

function createHost(): HTMLDivElement {
	const host = document.createElement('div');
	host.className = 'hud-layer';
	host.style.cssText = 'position:fixed;top:0;left:0;padding:12px;';
	document.body.append(host);
	return host;
}

function mount(moveId: MoveId, options: { mastery?: ArtMastery; showNext?: boolean } = {}) {
	const host = createHost();
	const move = moveCard(moveId, options.mastery);
	const view = render(MoveDiagram, { target: host, props: { move, showNext: options.showNext } });
	return { view, host, move };
}

function captionText(host: HTMLElement): string {
	return host.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

describe('MoveDiagram', () => {
	beforeAll(async () => {
		await page.viewport(1280, 900);
	});

	it('renders exactly the projected north-facing 5x5 marks', async () => {
		const { view, host, move } = mount('twin_darts');
		try {
			expect(move.diagram.marks).toHaveLength(5);
			const cells = [...host.querySelectorAll<HTMLElement>('.move-diagram-cell')];
			expect(cells).toHaveLength(move.diagram.columns * move.diagram.rows);

			const rendered = move.diagram.marks.map((row, z) =>
				row.map((_, x) => cells[z * move.diagram.columns + x].dataset.mark)
			);
			expect(rendered).toEqual(move.diagram.marks.map((row) => row.map((mark) => mark ?? 'empty')));
			expect(host.querySelector('[data-cell="2,4"]')?.getAttribute('data-mark')).toBe('actor');
			expect(host.querySelector('[data-cell="2,0"]')?.getAttribute('data-mark')).toBe('affected');
			for (const z of [1, 2, 3]) {
				expect(host.querySelector(`[data-cell="2,${z}"]`)?.getAttribute('data-mark')).toBe('aim');
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('captions darts as one chosen cell four north, never the whole ray', async () => {
		const { view, host } = mount('twin_darts');
		try {
			const text = captionText(host);
			expect(text).toContain('North is up');
			expect(text).toContain('The chosen target is 4 cells north of you');
			expect(text).toContain(
				'The muted cells 1, 2 and 3 cells north, between you and the target, are other legal aims'
			);
			expect(text).toContain('Range 4');
			expect(text).toContain('only the chosen cinnabar cell is struck');
			expect(text).toContain('never the whole ray');
			expect(text).toContain('Illustrative unobstructed board');
			expect(text).not.toContain('entire ray');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('locates every line and arc cell relative to the actor', async () => {
		const line = mount('piercing_thrust');
		try {
			const text = captionText(line.host);
			expect(text).toContain('Line of 2');
			expect(text).toContain('The 2 struck cells lie 1 and 2 cells north of you, straight ahead');
			expect(text).toContain('every cinnabar cell is struck');
			expect(line.host.querySelectorAll('[data-mark="affected"]')).toHaveLength(2);
		} finally {
			await line.view.unmount();
			line.host.remove();
		}

		const arc = mount('cloud_sweep');
		try {
			const text = captionText(arc.host);
			expect(text).toContain('arc');
			expect(text).toContain(
				'The 3 struck cells sit 1 cell north of you: directly ahead, one cell to the left and one cell to the right'
			);
			expect(text).toContain('both flanks are struck');
			expect(arc.host.querySelectorAll('[data-mark="affected"]')).toHaveLength(3);
		} finally {
			await arc.view.unmount();
			arc.host.remove();
		}
	});

	it('exposes the caption as the description and hides the decorative grid', async () => {
		const { view, host } = mount('twin_darts');
		try {
			const figure = host.querySelector('figure')!;
			const caption = figure.querySelector('figcaption')!;
			expect(figure.classList.contains('move-diagram')).toBe(true);
			expect(caption.textContent?.trim()).not.toBe('');
			const board = figure.querySelector('[data-testid^="move-diagram-board-"]')!;
			expect(board.getAttribute('aria-hidden')).toBe('true');
			for (const cell of figure.querySelectorAll('.move-diagram-cell')) {
				expect(cell.getAttribute('tabindex')).toBeNull();
			}
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('draws actor ink, target cinnabar and muted aims with distinct styling', async () => {
		const { view, host } = mount('twin_darts');
		try {
			const actor = host.querySelector<HTMLElement>('[data-mark="actor"]')!;
			const affected = host.querySelector<HTMLElement>('[data-mark="affected"]')!;
			const aim = host.querySelector<HTMLElement>('[data-mark="aim"]')!;
			expect(getComputedStyle(actor).backgroundColor).toBe('rgb(27, 24, 21)');
			expect(getComputedStyle(affected).backgroundColor).toBe('rgb(168, 44, 34)');
			expect(getComputedStyle(aim).borderStyle).toBe('dashed');
			expect(getComputedStyle(aim).backgroundColor).not.toBe(
				getComputedStyle(affected).backgroundColor
			);
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('dashes the cell the next stage adds, in cinnabar and not as a hit', async () => {
		const { view, host } = mount('piercing_thrust', { mastery: { sect_sword_form: 1 } });
		try {
			const added = host.querySelector<HTMLElement>('[data-mark="added"]')!;
			expect(added.dataset.cell).toBe('2,1');
			expect(getComputedStyle(added).borderStyle).toBe('dashed');
			expect(getComputedStyle(added).borderTopColor).toBe('rgb(168, 44, 34)');
			expect(getComputedStyle(added).backgroundColor).not.toBe('rgb(168, 44, 34)');
			expect(captionText(host)).toContain('The next stage also reaches 3 cells north of you.');
		} finally {
			await view.unmount();
			host.remove();
		}
	});

	it('leaves the next stage out where only the move of today matters', async () => {
		const { view, host } = mount('piercing_thrust', {
			mastery: { sect_sword_form: 1 },
			showNext: false
		});
		try {
			expect(host.querySelector('[data-mark="added"]')).toBeNull();
			expect(host.querySelector('[data-cell="2,1"]')?.getAttribute('data-mark')).toBe('empty');
			expect(captionText(host)).not.toContain('next stage');
		} finally {
			await view.unmount();
			host.remove();
		}
	});
});
