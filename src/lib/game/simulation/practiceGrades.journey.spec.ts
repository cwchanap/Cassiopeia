import { describe, expect, it } from 'vitest';
import { MASTERY_LEVELS, PRACTICE_GRADES, firstWinId, spentCultivation } from './battle';
import {
	PRACTICE_SQUADS,
	playPracticeGrade,
	practiceSquadProgress
} from '$lib/test-harness/practiceSquads';
import { createInitialGameState } from './state';

describe('practice grade journeys', () => {
	it.each(PRACTICE_GRADES)(
		'wins grade $grade with the growth a player brings to it',
		({ grade, firstWin }) => {
			const state = createInitialGameState(practiceSquadProgress(grade));

			const { session } = playPracticeGrade(state, grade);

			const fielded = session.battle.fighters.filter(({ side }) => side === 'squad');
			expect(fielded.map(({ id }) => id).sort()).toEqual(
				Object.keys(PRACTICE_SQUADS[grade].placements).sort()
			);
			expect(session.result).toMatchObject({ outcome: 'victory', cultivation: firstWin });
			expect(state.firstWinsClaimed).toEqual([firstWinId('practice_spar', grade)]);
		}
	);

	it('prices each squad honestly and grows it with the grade', () => {
		const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
		const squads = Object.values(PRACTICE_SQUADS);
		const spent = squads.map(({ artMastery, openPoints }) =>
			sum([
				...Object.values(artMastery).map((level) =>
					sum(MASTERY_LEVELS.slice(0, level).map(({ cost }) => cost))
				),
				...Object.values(openPoints).map(spentCultivation)
			])
		);
		expect(spent).toEqual(squads.map(({ cultivation }) => cultivation));
		expect(spent).toEqual([...spent].sort((a, b) => a - b));
	});
});
