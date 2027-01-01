import { screenDirectionToWorld } from '$lib/game/render/camera';
import type { BattleIntent, BattleIntentEvent, InputSnapshot } from '$lib/game/simulation/types';

export type InputController = {
	getSnapshot(): InputSnapshot;
	/** In battle, focused HUD controls keep ownership of gameplay keys. */
	setBattleActive(active: boolean): void;
	/** Drops held keys and edge-triggered intents after a mode/session change. */
	clear(): void;
	dispose(): void;
};

const trackedKeys = new Set([
	'w',
	'a',
	's',
	'd',
	'arrowup',
	'arrowdown',
	'arrowleft',
	'arrowright'
]);

const CURSOR_STEPS: Record<string, BattleIntent> = {
	w: { type: 'cursor', dx: 0, dz: -1 },
	arrowup: { type: 'cursor', dx: 0, dz: -1 },
	s: { type: 'cursor', dx: 0, dz: 1 },
	arrowdown: { type: 'cursor', dx: 0, dz: 1 },
	a: { type: 'cursor', dx: -1, dz: 0 },
	arrowleft: { type: 'cursor', dx: -1, dz: 0 },
	d: { type: 'cursor', dx: 1, dz: 0 },
	arrowright: { type: 'cursor', dx: 1, dz: 0 }
};

const TEXT_INPUT = 'input, textarea, select, [contenteditable="true"]';
const INTERACTIVE = `${TEXT_INPUT}, button, a[href], [role="button"], [role="link"], [role="dialog"], [role="menuitem"], [role="region"][tabindex]`;

export function createInputController(
	target: HTMLElement,
	nextSequence: () => number = createSequence(),
	onPointer?: (kind: 'hover' | 'click' | 'exit', x: number, y: number) => void
): InputController {
	const heldKeys = new Set<string>();
	let battleActive = false;
	let dash = false;
	let interact = false;
	let pause = false;
	let toggleInventory = false;
	let toggleArts = false;
	let battleIntents: BattleIntentEvent[] = [];

	target.tabIndex = 0;

	function onKeydown(event: KeyboardEvent): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const key = event.key.toLowerCase();
		const focused = event.target instanceof HTMLElement ? event.target : null;
		// isContentEditable also covers bare and plaintext-only contenteditable hosts and their
		// inherited descendants, which the selector alone would miss.
		const editing = focused?.isContentEditable === true || (focused?.matches(TEXT_INPUT) ?? false);
		const regionOwnsFocus = focused?.matches('[role="region"][tabindex]') ?? false;
		const verticalOverflow = focused !== null && focused.scrollHeight > focused.clientHeight + 1;
		const horizontalOverflow = focused !== null && focused.scrollWidth > focused.clientWidth + 1;
		const regionScrollKey =
			regionOwnsFocus &&
			((verticalOverflow && (key === 'arrowup' || key === 'arrowdown' || key === ' ')) ||
				(horizontalOverflow && (key === 'arrowleft' || key === 'arrowright')));
		const interactive = focused?.closest(INTERACTIVE) != null;
		const inDialog = focused?.closest('[role="dialog"]') != null;
		const explorationKey = key === 'e' || ['w', 'a', 's', 'd'].includes(key);
		// Battle keeps every gameplay key off focused HUD controls. Exploration only yields native
		// activation, arrows and battle hotkeys, so closing the bag does not strand movement on its
		// restored Bag button.
		const controlOwnsKey =
			editing ||
			(regionOwnsFocus
				? regionScrollKey
				: interactive &&
					(battleActive ||
						inDialog ||
						key === 'enter' ||
						key === ' ' ||
						key.startsWith('arrow') ||
						!explorationKey));

		if (!controlOwnsKey && (trackedKeys.has(key) || key === ' ' || key === 'enter')) {
			event.preventDefault();
		}

		if (event.repeat) {
			return;
		}

		if (trackedKeys.has(key) && !controlOwnsKey) {
			heldKeys.add(key);
			pushBattleIntent(CURSOR_STEPS[key]);
		}

		// Escape and the existing Bag I/B and Arts U shortcuts stay usable over focused HUD
		// buttons. U is one-shot; stepGame refuses the arts scroll in battle and other modes.
		if (key === 'escape') {
			pause = true;
			return;
		}
		if (!editing && (key === 'i' || key === 'b')) {
			toggleInventory = true;
			return;
		}
		if (!editing && key === 'u' && !event.shiftKey) {
			toggleArts = true;
			return;
		}

		// Let native activation in a focused button/dialog work instead of duplicating it.
		if (controlOwnsKey) {
			return;
		}

		if (key === ' ') dash = true;
		else if (key === 'e') {
			interact = true;
			pushBattleIntent({ type: 'faceMode' });
		} else if (key === 'm') pushBattleIntent({ type: 'moveMode' });
		else if (key === 'enter') pushBattleIntent({ type: 'confirm' });
		else if (key === 'j') pushBattleIntent({ type: 'selectMove', slot: 'basic' });
		else if (key === 'k') pushBattleIntent({ type: 'selectMove', slot: 'technique' });
		else if (key === 'l') pushBattleIntent({ type: 'selectMove', slot: 'finisher' });
		else if (key === 'g') pushBattleIntent({ type: 'guard' });
		else if (key === 'q') pushBattleIntent({ type: 'gatherQi' });
		else if (key === 'r') pushBattleIntent({ type: 'retry' });
		else if (key === '[') pushBattleIntent({ type: 'stepGrade', by: -1 });
		else if (key === ']') pushBattleIntent({ type: 'stepGrade', by: 1 });
		else if (key === '1' || key === '2' || key === '3') {
			pushBattleIntent({ type: 'useQuickSlot', slot: Number(key) as 1 | 2 | 3 });
		}
	}

	function onKeyup(event: KeyboardEvent): void {
		heldKeys.delete(event.key.toLowerCase());
	}

	function onFocusin(event: FocusEvent): void {
		const target = event.target instanceof HTMLElement ? event.target : null;
		// isContentEditable covers bare and plaintext-only hosts and their descendants,
		// which the INTERACTIVE selector alone misses — same predicate as keydown.
		if (target !== null && (target.isContentEditable || target.closest(INTERACTIVE) !== null)) {
			heldKeys.clear();
		}
	}

	function onPointerdown(event: PointerEvent): void {
		if (event.button !== 0) return;
		target.focus();
		onPointer?.('click', event.clientX, event.clientY);
	}

	function onPointermove(event: PointerEvent): void {
		onPointer?.('hover', event.clientX, event.clientY);
	}

	function onPointerleave(event: PointerEvent): void {
		onPointer?.('exit', event.clientX, event.clientY);
	}

	function getSnapshot(): InputSnapshot {
		const move = screenDirectionToWorld(
			Number(heldKeys.has('d') || heldKeys.has('arrowright')) -
				Number(heldKeys.has('a') || heldKeys.has('arrowleft')),
			Number(heldKeys.has('s') || heldKeys.has('arrowdown')) -
				Number(heldKeys.has('w') || heldKeys.has('arrowup'))
		);
		const snapshot: InputSnapshot = {
			moveX: move.x,
			moveZ: move.z,
			dash,
			interact,
			pause,
			toggleInventory,
			toggleArts,
			battleIntents,
			reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
		};

		dash = false;
		interact = false;
		pause = false;
		toggleInventory = false;
		toggleArts = false;
		battleIntents = [];

		return snapshot;
	}

	function clear(): void {
		heldKeys.clear();
		dash = false;
		interact = false;
		pause = false;
		toggleInventory = false;
		toggleArts = false;
		battleIntents = [];
	}

	function pushBattleIntent(intent: BattleIntent): void {
		battleIntents.push({ sequence: nextSequence(), intent });
	}

	window.addEventListener('keydown', onKeydown);
	window.addEventListener('keyup', onKeyup);
	window.addEventListener('focusin', onFocusin);
	target.addEventListener('pointerdown', onPointerdown);
	target.addEventListener('pointermove', onPointermove);
	target.addEventListener('pointerleave', onPointerleave);

	return {
		getSnapshot,
		setBattleActive(active) {
			battleActive = active;
		},
		clear,
		dispose() {
			window.removeEventListener('keydown', onKeydown);
			window.removeEventListener('keyup', onKeyup);
			window.removeEventListener('focusin', onFocusin);
			target.removeEventListener('pointerdown', onPointerdown);
			target.removeEventListener('pointermove', onPointermove);
			target.removeEventListener('pointerleave', onPointerleave);
		}
	};
}

function createSequence(): () => number {
	let sequence = 0;
	return () => ++sequence;
}
