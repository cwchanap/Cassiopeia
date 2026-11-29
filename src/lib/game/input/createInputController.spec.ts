import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInputController } from './createInputController';

type Listener = (event: {
	key: string;
	repeat?: boolean;
	target?: unknown;
	preventDefault?: () => void;
}) => void;

const listeners = new Map<string, Listener>();

class FakeElement {
	tabIndex = 0;
	addEventListener = vi.fn();
	removeEventListener = vi.fn();
	focus = vi.fn();
}

describe('input reset', () => {
	beforeEach(() => {
		listeners.clear();
		vi.stubGlobal('window', {
			addEventListener: vi.fn((type: string, listener: Listener) => {
				listeners.set(type, listener);
			}),
			removeEventListener: vi.fn(),
			matchMedia: vi.fn(() => ({ matches: false }))
		});
		vi.stubGlobal('HTMLElement', class {});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('drops held movement and edge intents and ignores physical-key repeats', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: 'd', target: null, preventDefault: () => {} });
		keydown({ key: ' ', target: null, preventDefault: () => {} });
		const held = input.getSnapshot();
		expect(held.moveX).toBeCloseTo(Math.SQRT1_2);
		expect(held.dash).toBe(true);

		input.clear();
		expect(input.getSnapshot()).toMatchObject({
			moveX: 0,
			moveZ: 0,
			dash: false,
			interact: false,
			pause: false,
			toggleInventory: false,
			battleIntents: []
		});

		keydown({ key: 'd', repeat: true, target: null, preventDefault: () => {} });
		keydown({ key: ' ', repeat: true, target: null, preventDefault: () => {} });
		const repeated = input.getSnapshot();
		expect(repeated.moveX).toBe(0);
		expect(repeated.moveZ).toBe(0);
		expect(repeated.dash).toBe(false);
		expect(repeated.battleIntents).toEqual([]);
	});

	it('puts keyboard quick slots in the same sequenced battle stream', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: '1', target: null, preventDefault: () => {} });
		expect(input.getSnapshot().battleIntents).toEqual([
			{ sequence: 1, intent: { type: 'useQuickSlot', slot: 1 } }
		]);
	});
});
