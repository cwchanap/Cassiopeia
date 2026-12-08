import { describe, expect, it } from 'vitest';
import { createInputController } from './createInputController';

describe('focused interactive controls', () => {
	it('does not prevent native Space, Enter or arrow key behavior on a button', () => {
		const host = document.createElement('div');
		const button = document.createElement('button');
		document.body.append(host, button);
		const input = createInputController(host);
		for (const key of [' ', 'Enter', 'ArrowDown']) {
			const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
			button.dispatchEvent(event);
			expect(event.defaultPrevented, key).toBe(false);
		}
		expect(input.getSnapshot().battleIntents).toEqual([]);
		for (const key of ['m', 'j', '1', 'Escape', 'b']) {
			button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		}
		expect(input.getSnapshot()).toMatchObject({
			battleIntents: [],
			pause: true,
			toggleInventory: true
		});
		input.dispose();
		host.remove();
		button.remove();
	});

	it('opens the arts scroll with U over a focused non-editing HUD control', () => {
		const host = document.createElement('div');
		const button = document.createElement('button');
		document.body.append(host, button);
		const input = createInputController(host);
		const event = new KeyboardEvent('keydown', { key: 'u', bubbles: true, cancelable: true });
		button.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(input.getSnapshot().toggleArts).toBe(true);
		input.dispose();
		host.remove();
		button.remove();
	});

	it('keeps U out of every editable form, including inherited contenteditable', () => {
		const host = document.createElement('div');
		const plaintext = document.createElement('div');
		plaintext.setAttribute('contenteditable', 'plaintext-only');
		const bare = document.createElement('div');
		bare.setAttribute('contenteditable', '');
		const inherited = document.createElement('div');
		inherited.setAttribute('contenteditable', 'true');
		const child = document.createElement('span');
		inherited.append(child);
		document.body.append(host, plaintext, bare, inherited);
		const input = createInputController(host);
		try {
			for (const editor of [plaintext, bare, child]) {
				editor.dispatchEvent(
					new KeyboardEvent('keydown', { key: 'u', bubbles: true, cancelable: true })
				);
				expect(input.getSnapshot().toggleArts).toBe(false);
			}
		} finally {
			input.dispose();
			host.remove();
			plaintext.remove();
			bare.remove();
			inherited.remove();
		}
	});

	it('keeps exploration movement and interaction out of an open dialog', () => {
		const host = document.createElement('div');
		const dialog = document.createElement('div');
		dialog.setAttribute('role', 'dialog');
		const close = document.createElement('button');
		dialog.append(close);
		document.body.append(host, dialog);
		const input = createInputController(host);
		close.focus();
		try {
			close.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
			expect(input.getSnapshot()).toMatchObject({ moveX: 0, moveZ: 0, battleIntents: [] });

			close.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
			expect(input.getSnapshot()).toMatchObject({ interact: false, battleIntents: [] });

			for (const key of ['Escape', 'b']) {
				close.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
			}
			expect(input.getSnapshot()).toMatchObject({ pause: true, toggleInventory: true });
		} finally {
			input.dispose();
			host.remove();
			dialog.remove();
		}
	});

	it('returns arrow keys to battle when a focused region cannot scroll', () => {
		const host = document.createElement('div');
		const region = document.createElement('div');
		region.setAttribute('role', 'region');
		region.tabIndex = 0;
		document.body.append(host, region);
		const input = createInputController(host);
		try {
			expect(region.scrollHeight).toBeLessThanOrEqual(region.clientHeight + 1);
			const arrow = new KeyboardEvent('keydown', {
				key: 'ArrowDown',
				bubbles: true,
				cancelable: true
			});
			region.dispatchEvent(arrow);
			expect(arrow.defaultPrevented).toBe(true);
			const snapshot = input.getSnapshot();
			expect(snapshot.battleIntents).toEqual([
				{ sequence: 1, intent: { type: 'cursor', dx: 0, dz: 1 } }
			]);
			expect(snapshot.moveZ).not.toBe(0);
		} finally {
			input.dispose();
			host.remove();
			region.remove();
		}
	});

	it('leaves only horizontal arrows with a horizontally overflowing region', () => {
		const host = document.createElement('div');
		const region = document.createElement('div');
		region.setAttribute('role', 'region');
		region.tabIndex = 0;
		region.style.maxWidth = '20px';
		region.style.overflowX = 'auto';
		const wideContent = document.createElement('div');
		wideContent.style.display = 'inline-block';
		wideContent.style.width = '60px';
		wideContent.style.height = '1px';
		region.append(wideContent);
		document.body.append(host, region);
		const input = createInputController(host);
		try {
			expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
			expect(region.scrollHeight).toBeLessThanOrEqual(region.clientHeight + 1);
			const horizontal = new KeyboardEvent('keydown', {
				key: 'ArrowLeft',
				bubbles: true,
				cancelable: true
			});
			region.dispatchEvent(horizontal);
			expect(horizontal.defaultPrevented).toBe(false);
			expect(input.getSnapshot().battleIntents).toEqual([]);

			input.clear();
			const vertical = new KeyboardEvent('keydown', {
				key: 'ArrowUp',
				bubbles: true,
				cancelable: true
			});
			region.dispatchEvent(vertical);
			expect(vertical.defaultPrevented).toBe(true);
			expect(input.getSnapshot().battleIntents).toEqual([
				{ sequence: 1, intent: { type: 'cursor', dx: 0, dz: -1 } }
			]);
		} finally {
			input.dispose();
			host.remove();
			region.remove();
		}
	});

	it('leaves arrow keys to a focusable scrolling region but keeps battle hotkeys active', () => {
		const host = document.createElement('div');
		const region = document.createElement('div');
		region.setAttribute('role', 'region');
		region.tabIndex = 0;
		region.style.maxHeight = '20px';
		region.style.overflow = 'auto';
		const tallContent = document.createElement('div');
		tallContent.style.height = '60px';
		region.append(tallContent);
		document.body.append(host, region);
		const input = createInputController(host);
		const arrow = new KeyboardEvent('keydown', {
			key: 'ArrowDown',
			bubbles: true,
			cancelable: true
		});
		region.dispatchEvent(arrow);
		expect(arrow.defaultPrevented).toBe(false);
		expect(input.getSnapshot().battleIntents).toEqual([]);

		for (const key of ['m', 'j', 'Enter', 'w']) {
			region.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		}
		const snapshot = input.getSnapshot();
		expect(snapshot.battleIntents).toEqual([
			{ sequence: 1, intent: { type: 'moveMode' } },
			{ sequence: 2, intent: { type: 'selectMove', slot: 'basic' } },
			{ sequence: 3, intent: { type: 'confirm' } },
			{ sequence: 4, intent: { type: 'cursor', dx: 0, dz: -1 } }
		]);
		expect(snapshot.moveZ).not.toBe(0);
		input.dispose();
		host.remove();
		region.remove();
	});
});
