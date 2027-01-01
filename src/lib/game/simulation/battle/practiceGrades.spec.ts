import { describe, expect, it } from 'vitest';
import { createStarterItemProgress } from '../items';
import {
	ENCOUNTERS,
	FULL_ROSTER,
	PRACTICE_GRADES,
	createBattle,
	createEncounterSetup,
	firstWinId,
	openPracticeGrades,
	type FirstWinId,
	type PracticeGradeId
} from './index';

function opponents(grade?: PracticeGradeId) {
	const setup = createEncounterSetup(
		'practice_spar',
		{},
		FULL_ROSTER,
		createStarterItemProgress(),
		undefined,
		grade
	);
	return createBattle(setup).state.fighters.filter((fighter) => fighter.side === 'enemy');
}

describe('practice grades', () => {
	it('keeps every multiplier and reward of a grade in one row', () => {
		expect(
			PRACTICE_GRADES.map((row) => [
				row.grade,
				row.healthPercent,
				row.power,
				row.artLevel,
				row.firstWin,
				row.repeatWin
			])
		).toEqual([
			[1, 100, 0, 1, 30, 5],
			[2, 120, 1, 4, 60, 15],
			[3, 140, 1, 7, 90, 25],
			[4, 170, 2, 7, 120, 40],
			[5, 200, 2, 10, 160, 60]
		]);
	});

	it.each<[PracticeGradeId, number[], number[], number, number]>([
		[1, [100, 75, 75, 75, 70], [9, 8, 8, 8, 8], 100, 0],
		[2, [120, 90, 90, 90, 84], [10, 9, 9, 9, 9], 115, 10],
		[3, [140, 105, 105, 105, 98], [10, 9, 9, 9, 9], 130, 16],
		[4, [170, 128, 128, 128, 119], [11, 10, 10, 10, 10], 130, 16],
		[5, [200, 150, 150, 150, 140], [11, 10, 10, 10, 10], 145, 22]
	])(
		'fields grade %i opponents with their own health, power and arts',
		(grade, health, power, damagePercent, extraQi) => {
			const fighters = opponents(grade);
			const today = opponents();

			expect(fighters.map((fighter) => fighter.maxHealth)).toEqual(health);
			expect(fighters.map((fighter) => fighter.health)).toEqual(health);
			expect(fighters.map((fighter) => fighter.power)).toEqual(power);
			for (const [index, fighter] of fighters.entries()) {
				expect(fighter.moves.basic.masteryPercent).toBe(damagePercent);
				expect(fighter.maxQi).toBe(today[index].maxQi + extraQi);
				expect(fighter.cell).toEqual(today[index].cell);
				expect(fighter.agility).toBe(today[index].agility);
			}
		}
	);

	it('gives raised opponents the milestone effects of their arts', () => {
		const senior = (grade: PracticeGradeId) => opponents(grade)[0].passives.damageTakenPercent;
		expect(senior(3)).toBeLessThan(senior(2));
		expect(senior(5)).toBeLessThan(senior(4));
	});

	it('matches the ungraded practice at grade 1', () => {
		expect(opponents(1)).toEqual(opponents());
	});

	it('never strengthens the squad', () => {
		const squad = (grade: PracticeGradeId) =>
			createEncounterSetup(
				'practice_spar',
				{},
				FULL_ROSTER,
				createStarterItemProgress(),
				undefined,
				grade
			).fighters.filter((fighter) => fighter.side === 'squad');
		expect(squad(5)).toEqual(squad(1));
	});

	it('leaves the authored encounter untouched', () => {
		opponents(5);
		expect(ENCOUNTERS.practice_spar.enemies[0].template).toMatchObject({
			maxHealth: 100,
			power: 9
		});
	});

	it('opens one more grade for each first win in order', () => {
		const wins: FirstWinId[] = ['first_day_spar'];
		expect(openPracticeGrades(wins)).toBe(1);
		for (const [grade, open] of [
			[1, 2],
			[2, 3],
			[3, 4],
			[4, 5],
			[5, 5]
		] as const) {
			wins.push(firstWinId('practice_spar', grade));
			expect(openPracticeGrades(wins)).toBe(open);
		}
		// A gap never opens the grades behind it.
		expect(openPracticeGrades([firstWinId('practice_spar', 3)])).toBe(1);
	});

	it('records grade 1 under the encounter itself, so an existing save already counts', () => {
		expect(firstWinId('practice_spar', 1)).toBe('practice_spar');
		expect(firstWinId('bandits_at_the_gate', 1)).toBe('bandits_at_the_gate');
	});
});
