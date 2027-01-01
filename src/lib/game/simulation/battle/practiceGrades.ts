import { deepFreeze } from './content';
import { levelDefinition } from './mastery';
import type { EncounterId } from './squadContent';
import type { FighterTemplate, MasteryLevel, MasteryLevelDefinition } from './types';

export type PracticeGradeId = 1 | 2 | 3 | 4 | 5;

/** How much stronger the practice opponents are, and what beating them pays. */
export type PracticeGrade = {
	readonly grade: PracticeGradeId;
	readonly healthPercent: number;
	/** Added to every opponent's power. */
	readonly power: number;
	/** The level every opponent's two arts are used at: a milestone, because the card names it. */
	readonly artLevel: Extract<MasteryLevel, 1 | 4 | 7 | 10>;
	/** Cultivation for the first win at this grade and for every win after it. */
	readonly firstWin: number;
	readonly repeatWin: number;
};

/** The one place that holds the numbers of the five grades; grade 1 is the authored encounter. */
export const PRACTICE_GRADES: readonly PracticeGrade[] = deepFreeze<PracticeGrade[]>([
	{ grade: 1, healthPercent: 100, power: 0, artLevel: 1, firstWin: 30, repeatWin: 5 },
	{ grade: 2, healthPercent: 120, power: 1, artLevel: 4, firstWin: 60, repeatWin: 15 },
	{ grade: 3, healthPercent: 140, power: 1, artLevel: 7, firstWin: 90, repeatWin: 25 },
	{ grade: 4, healthPercent: 170, power: 2, artLevel: 7, firstWin: 120, repeatWin: 40 },
	{ grade: 5, healthPercent: 200, power: 2, artLevel: 10, firstWin: 160, repeatWin: 60 }
]);

/** What a first win is recorded under: the encounter, or a practice grade above the first. */
export type FirstWinId = EncounterId | `practice_spar_${Exclude<PracticeGradeId, 1>}`;

export function practiceGrade(grade: PracticeGradeId): PracticeGrade {
	return PRACTICE_GRADES[grade - 1];
}

/** The named stage of the opponents' arts at this grade. */
export function practiceStage(
	grade: PracticeGradeId
): NonNullable<MasteryLevelDefinition['milestone']> {
	return levelDefinition(practiceGrade(grade).artLevel).milestone!;
}

/** Only Squad Practice has grades; every other encounter is always at grade 1. */
export function hasGrades(encounterId: EncounterId): boolean {
	return encounterId === 'practice_spar';
}

export function firstWinId(encounterId: EncounterId, grade: PracticeGradeId): FirstWinId {
	return hasGrades(encounterId) && grade > 1
		? (`practice_spar_${grade}` as FirstWinId)
		: encounterId;
}

/** The highest open grade: a grade opens once every grade before it is won. */
export function openPracticeGrades(firstWins: readonly FirstWinId[]): PracticeGradeId {
	const unbeaten = PRACTICE_GRADES.find(
		({ grade }) => !firstWins.includes(firstWinId('practice_spar', grade))
	);
	return (unbeaten ?? PRACTICE_GRADES[PRACTICE_GRADES.length - 1]).grade;
}

/** An authored opponent as this grade fields them. */
export function gradedTemplate(template: FighterTemplate, grade: PracticeGradeId): FighterTemplate {
	if (grade === 1) return template;
	const { healthPercent, power, artLevel } = practiceGrade(grade);
	return {
		...template,
		maxHealth: Math.round((template.maxHealth * healthPercent) / 100),
		power: template.power + power,
		mastery: { [template.externalArtId]: artLevel, [template.internalArtId]: artLevel }
	};
}
