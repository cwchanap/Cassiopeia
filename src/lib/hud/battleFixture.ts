import { createBattle, createSparSetup } from '$lib/game/simulation/battle';
import { createBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudBattle } from '$lib/game/simulation/types';
import { battleLayout } from './layout';

/** The real authored 1v1 spar snapshot used by every battle component test. */
export function createBattleHud(): HudBattle {
	const state = createInitialGameState(createStarterItemProgress());
	state.mode = {
		kind: 'battle',
		session: createBattleSession(createBattle(createSparSetup(state.items)).state)
	};
	return toHudSnapshot(state).battle!;
}

/** An absolutely positioned HUD host with the shared battle CSS variables applied. */
export function createHudHost(width: number, height: number): HTMLDivElement {
	const host = document.createElement('div');
	host.className = 'hud-layer battle-test-host';
	host.style.cssText = `position:fixed;inset:0;width:${width}px;height:${height}px;line-height:1.5`;
	const base = document.createElement('style');
	base.textContent =
		'.battle-test-host * { box-sizing: border-box } .battle-test-host button { font: inherit }';
	host.append(base);
	for (const [name, value] of Object.entries(battleLayout({ width, height }).cssVars)) {
		host.style.setProperty(name, value);
	}
	document.body.append(host);
	return host;
}
