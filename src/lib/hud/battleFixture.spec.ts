import { describe, expect, it } from 'vitest';
import { createBattleHudWithForecast } from './battleFixture';

describe('createBattleHudWithForecast', () => {
	it('keeps shown fighter state consistent with the forecast setup', () => {
		const hud = createBattleHudWithForecast();

		expect(hud.fighters.hero.cell).toEqual({ x: 4, z: 3 });
		expect(hud.fighters.hero.health).toBe(40);
		expect(hud.fighters.lu.guarding).toBe(true);
		expect(hud.fighters.lu.facing).toBe('N');
		const hit = hud.forecast?.hits.find((entry) => entry.targetId === 'lu');
		expect(hit?.facingPercent).toBe(125);
		expect(hit?.guardPercent).toBe(50);
	});
});
