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

	it('leaves arrow keys to a focusable scrolling region', () => {
		const host = document.createElement('div');
		const region = document.createElement('div');
		region.setAttribute('role', 'region');
		region.tabIndex = 0;
		document.body.append(host, region);
		const input = createInputController(host);
		const event = new KeyboardEvent('keydown', {
			key: 'ArrowDown',
			bubbles: true,
			cancelable: true
		});
		region.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(input.getSnapshot().battleIntents).toEqual([]);
		input.dispose();
		host.remove();
		region.remove();
	});
});
