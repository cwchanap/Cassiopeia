import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInputController } from './createInputController';

type Listener = (event: {
	key?: string;
	repeat?: boolean;
	target?: unknown;
	ctrlKey?: boolean;
	metaKey?: boolean;
	altKey?: boolean;
	shiftKey?: boolean;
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
			toggleArts: false,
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

	it('emits U as a consumable edge and ignores repeats, modifiers and editing', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: 'u', target: null, preventDefault: () => {} });
		expect(input.getSnapshot().toggleArts).toBe(true);
		expect(input.getSnapshot().toggleArts).toBe(false);

		keydown({ key: 'u', repeat: true, target: null, preventDefault: () => {} });
		keydown({ key: 'u', ctrlKey: true, target: null, preventDefault: () => {} });
		keydown({ key: 'u', metaKey: true, target: null, preventDefault: () => {} });
		keydown({ key: 'u', altKey: true, target: null, preventDefault: () => {} });
		keydown({ key: 'U', shiftKey: true, target: null, preventDefault: () => {} });
		expect(input.getSnapshot().toggleArts).toBe(false);

		keydown({ key: 'u', target: null, preventDefault: () => {} });
		input.clear();
		expect(input.getSnapshot().toggleArts).toBe(false);

		class Editor {
			scrollHeight = 0;
			clientHeight = 0;
			scrollWidth = 0;
			clientWidth = 0;
			matches() {
				return true;
			}
			closest() {
				return null;
			}
		}
		vi.stubGlobal('HTMLElement', Editor);
		keydown({ key: 'u', target: new Editor(), preventDefault: () => {} });
		expect(input.getSnapshot().toggleArts).toBe(false);
		input.dispose();
	});

	it('keeps K as the only technique edge in battle without arts noise', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;
		input.setBattleActive(true);

		keydown({ key: 'k', target: null, preventDefault: () => {} });

		const snapshot = input.getSnapshot();
		expect(snapshot.battleIntents).toEqual([
			{ sequence: 1, intent: { type: 'selectMove', slot: 'technique' } }
		]);
		expect(snapshot.toggleArts).toBe(false);
		input.dispose();
	});

	it('leaves Ctrl, Meta and Alt shortcuts to the browser and OS', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;
		const preventDefault = vi.fn();

		keydown({ key: 'r', ctrlKey: true, target: null, preventDefault });
		keydown({ key: 'l', metaKey: true, target: null, preventDefault });
		keydown({ key: 'b', ctrlKey: true, target: null, preventDefault });
		keydown({ key: 'ArrowLeft', altKey: true, target: null, preventDefault });

		expect(preventDefault).not.toHaveBeenCalled();
		expect(input.getSnapshot()).toMatchObject({
			moveX: 0,
			moveZ: 0,
			toggleInventory: false,
			battleIntents: []
		});
		input.dispose();
	});

	it('puts keyboard quick slots in the same sequenced battle stream', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: '1', target: null, preventDefault: () => {} });
		expect(input.getSnapshot().battleIntents).toEqual([
			{ sequence: 1, intent: { type: 'useQuickSlot', slot: 1 } }
		]);
	});

	it('stops held movement when focus moves to a HUD button without consuming Enter', () => {
		class HudButton {
			matches() {
				return false;
			}
			closest(selector: string) {
				return selector.includes('button') ? this : null;
			}
		}
		vi.stubGlobal('HTMLElement', HudButton);
		const button = new HudButton();
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: 'w', preventDefault: () => {} });
		expect(input.getSnapshot().moveZ).toBeCloseTo(-Math.SQRT1_2);
		listeners.get('focusin')?.({ target: button });
		expect(input.getSnapshot()).toMatchObject({ moveX: 0, moveZ: 0 });

		const preventDefault = vi.fn();
		keydown({ key: 'Enter', target: button, preventDefault });
		expect(preventDefault).not.toHaveBeenCalled();
		expect(input.getSnapshot().battleIntents).toEqual([]);
		keydown({ key: 'w', repeat: true, preventDefault: () => {} });
		expect(input.getSnapshot().moveZ).toBe(0);
		input.dispose();
	});

	it('stops held movement when focus moves into a bare contenteditable editor', () => {
		class BareEditor {
			isContentEditable = true;
			matches() {
				return false;
			}
			closest() {
				return null;
			}
		}
		vi.stubGlobal('HTMLElement', BareEditor);
		const editor = new BareEditor();
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		keydown({ key: 'w', preventDefault: () => {} });
		expect(input.getSnapshot().moveZ).toBeCloseTo(-Math.SQRT1_2);
		listeners.get('focusin')?.({ target: editor });
		expect(input.getSnapshot()).toMatchObject({ moveX: 0, moveZ: 0 });
		input.dispose();
	});

	it('keeps movement and E live over a focused HUD button while Enter and Space stay native', () => {
		class HudButton {
			matches() {
				return false;
			}
			closest(selector: string) {
				return selector.includes('button') ? this : null;
			}
		}
		vi.stubGlobal('HTMLElement', HudButton);
		const button = new HudButton();
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;

		const movePrevent = vi.fn();
		keydown({ key: 'w', target: button, preventDefault: movePrevent });
		expect(movePrevent).toHaveBeenCalledOnce();
		expect(input.getSnapshot().moveZ).toBeCloseTo(-Math.SQRT1_2);

		keydown({ key: 'e', target: button, preventDefault: () => {} });
		expect(input.getSnapshot().interact).toBe(true);

		const enterPrevent = vi.fn();
		keydown({ key: 'Enter', target: button, preventDefault: enterPrevent });
		const spacePrevent = vi.fn();
		keydown({ key: ' ', target: button, preventDefault: spacePrevent });
		expect(enterPrevent).not.toHaveBeenCalled();
		expect(spacePrevent).not.toHaveBeenCalled();
		expect(input.getSnapshot()).toMatchObject({ dash: false, battleIntents: [] });

		listeners.get('keyup')?.({ key: 'w' });
		input.setBattleActive(true);
		const battlePrevent = vi.fn();
		keydown({ key: 'w', target: button, preventDefault: battlePrevent });
		keydown({ key: 'e', target: button, preventDefault: battlePrevent });
		keydown({ key: 'k', target: button, preventDefault: battlePrevent });
		expect(battlePrevent).not.toHaveBeenCalled();
		expect(input.getSnapshot()).toMatchObject({
			moveZ: 0,
			interact: false,
			battleIntents: [],
			toggleArts: false
		});
		input.dispose();
	});

	it('queues each spar shortcut exactly once even when the key repeats', () => {
		const input = createInputController(new FakeElement() as unknown as HTMLElement);
		const keydown = listeners.get('keydown')!;
		for (const key of ['m', 'Enter', 'j', 'k', 'l', 'g', 'q', 'e', 'r', '[', ']']) {
			const preventDefault = () => {};
			keydown({ key, preventDefault });
			keydown({ key, repeat: true, preventDefault });
		}
		expect(input.getSnapshot().battleIntents).toEqual([
			{ sequence: 1, intent: { type: 'moveMode' } },
			{ sequence: 2, intent: { type: 'confirm' } },
			{ sequence: 3, intent: { type: 'selectMove', slot: 'basic' } },
			{ sequence: 4, intent: { type: 'selectMove', slot: 'technique' } },
			{ sequence: 5, intent: { type: 'selectMove', slot: 'finisher' } },
			{ sequence: 6, intent: { type: 'guard' } },
			{ sequence: 7, intent: { type: 'gatherQi' } },
			{ sequence: 8, intent: { type: 'faceMode' } },
			{ sequence: 9, intent: { type: 'retry' } },
			{ sequence: 10, intent: { type: 'stepGrade', by: -1 } },
			{ sequence: 11, intent: { type: 'stepGrade', by: 1 } }
		]);
		expect(input.getSnapshot().battleIntents).toEqual([]);
		input.dispose();
	});

	it('forwards pointer positions and removes listeners on disposal', () => {
		const host = new FakeElement();
		const pointer = vi.fn();
		const input = createInputController(host as unknown as HTMLElement, () => 1, pointer);
		const move = host.addEventListener.mock.calls.find(([type]) => type === 'pointermove')![1];
		const down = host.addEventListener.mock.calls.find(([type]) => type === 'pointerdown')![1];
		const leave = host.addEventListener.mock.calls.find(([type]) => type === 'pointerleave')![1];
		move({ clientX: 30, clientY: 40 });
		down({ clientX: 50, clientY: 60, button: 2 });
		down({ clientX: 50, clientY: 60, button: 0 });
		leave({ clientX: 70, clientY: 80 });
		expect(pointer.mock.calls).toEqual([
			['hover', 30, 40],
			['click', 50, 60],
			['exit', 70, 80]
		]);
		input.dispose();
		expect(host.removeEventListener).toHaveBeenCalledWith('pointermove', move);
		expect(host.removeEventListener).toHaveBeenCalledWith('pointerdown', down);
		expect(host.removeEventListener).toHaveBeenCalledWith('pointerleave', leave);
	});
});
