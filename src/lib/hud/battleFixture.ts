import {
	cloneRoster,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	type EncounterPlacements
} from '$lib/game/simulation/battle';
import { createBattleSession, stepBattleSession } from '$lib/game/simulation/battleSession';
import { createStarterItemProgress } from '$lib/game/simulation/items';
import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
import type { HudBattle } from '$lib/game/simulation/types';
import { battleLayout } from './layout';

/** The real authored 1v1 spar snapshot used by every battle component test. */
export function createBattleHud(): HudBattle {
	const state = createInitialGameState(createStarterItemProgress());
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		)
	};
	return toHudSnapshot(state).battle!;
}

const DEFAULT_SQUAD_PLACEMENTS: EncounterPlacements = {
	hero: { x: 1, z: 3 },
	lu: { x: 2, z: 2 },
	mei: { x: 1, z: 2 },
	shi: { x: 2, z: 3 },
	lan: { x: 1, z: 4 }
};

/** Five squad fighters against the authored five practice enemies: the actual ten-fighter HUD. */
export function createSquadBattleHud(
	placements: EncounterPlacements = DEFAULT_SQUAD_PLACEMENTS
): HudBattle {
	const state = createInitialGameState(createStarterItemProgress());
	state.roster = cloneRoster(FULL_ROSTER);
	state.mode = {
		kind: 'battle',
		session: createBattleSession(
			createBattle(createEncounterSetup('practice_spar', placements, state.roster, state.items))
				.state,
			'practice_spar'
		)
	};
	return toHudSnapshot(state).battle!;
}

/** The real 1v1 spar aimed at Lu with an engine-accepted forecast and a guarding counter. */
export function createBattleHudWithForecast(): HudBattle {
	const state = createInitialGameState(createStarterItemProgress());
	const battle = createBattle(
		createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items)
	).state;
	const hero = battle.fighters.find((fighter) => fighter.id === 'hero')!;
	hero.cell = { x: 4, z: 3 };
	hero.health = 40;
	const lu = battle.fighters.find((fighter) => fighter.id === 'lu')!;
	lu.guarding = true;
	// Facing north turns the westward strike into a real engine-reported side hit.
	lu.facing = 'N';
	state.mode = {
		kind: 'battle',
		session: createBattleSession(battle, 'first_day_spar')
	};
	const session = state.mode.session;
	if (session.phase !== 'combat') throw new Error('expected a combat session');
	stepBattleSession(
		session,
		[{ type: 'selectMove', slot: 'finisher' }],
		1 / 60,
		true,
		state.items.quickSlots
	);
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
