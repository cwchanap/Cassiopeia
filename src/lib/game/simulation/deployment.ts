import { msg, type Message } from '$lib/i18n/message';
import {
	DISCIPLES,
	ENCOUNTERS,
	EXTERNAL_ARTS,
	INTERNAL_ARTS,
	TERRAIN_BY_CHAR,
	cellWithin,
	firstWinId,
	gradedTemplate,
	hasGrades,
	openPracticeGrades,
	PRACTICE_GRADES,
	practiceGrade,
	practiceStage,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions
} from './battle';
import type {
	Cell,
	DiscipleId,
	EncounterId,
	FirstWinId,
	PracticeGradeId,
	RosterEntry
} from './battle';
import type {
	BattleIntent,
	BattlePresentationNotice,
	DeploymentSession,
	HudDeployment,
	HudDeploymentCard,
	HudPracticeGrade
} from './types';

/** Maximum deployed fighters, the hero included; one of six disciples stays in reserve. */
export const DEPLOYMENT_SQUAD_LIMIT = 5;

export type DeploymentSignal =
	| { type: 'feedback'; message: Message }
	| { type: 'begin' }
	| { type: 'pause' }
	| { type: 'return' }
	| null;

/** The next deployment fields; `stepGame` applies them so the session identity stays stable. */
export type DeploymentStepResult = {
	session: DeploymentSession;
	signal: DeploymentSignal;
	/** Ordered intents consumed, including the one that raised a lifecycle signal. */
	processed: number;
	/** Accepted UI ticks per consumed intent, in order; rejects and no-ops stay silent. */
	notices: BattlePresentationNotice[];
};

/** A fresh deployment: only the hero is placed, at the encounter's authored default cell. */
export function createDeploymentSession(
	encounterId: EncounterId,
	grade: PracticeGradeId = 1
): DeploymentSession {
	const heroCell = ENCOUNTERS[encounterId].defaultHeroCell;
	return {
		phase: 'deployment',
		encounterId,
		grade,
		placements: { hero: { ...heroCell } },
		selectedDiscipleId: null,
		cursor: { ...heroCell },
		queuedIntents: []
	};
}

/**
 * Pure deployment reducer: it owns every placement rule and never mutates its input. HUD input
 * is raw intents only. Combat intents are ignored; Begin/Return/Pause end the frame so no later
 * edge starts combat early. The caller applies the returned fields to the live session so its
 * identity stays stable until a phase transition.
 */
export function stepDeploymentSession(
	session: DeploymentSession,
	intents: readonly BattleIntent[],
	roster: readonly RosterEntry[],
	openGrades: PracticeGradeId = 1
): DeploymentStepResult {
	if (intents.length === 0) return { session, signal: null, processed: 0, notices: [] };
	const next = copyDeploymentSession(session);
	let feedback: Message | null = null;
	let dropStaleConfirms = false;
	const notices: BattlePresentationNotice[] = [];

	for (const [index, intent] of intents.entries()) {
		const processed = index + 1;
		switch (intent.type) {
			case 'return':
				notices.push({ type: 'uiConfirm' });
				return { session: next, signal: { type: 'return' }, processed, notices };
			case 'beginBattle':
				// Begin always starts from committed placements, discarding uncommitted selection.
				next.selectedDiscipleId = null;
				notices.push({ type: 'uiConfirm' });
				return { session: next, signal: { type: 'begin' }, processed, notices };
			case 'confirm': {
				// The scene's confirm places while selecting and otherwise enters the battle.
				const discipleId = next.selectedDiscipleId;
				if (!discipleId) {
					// A confirm already in flight when cancel cleared its selection was contextual
					// placement input, not a Begin request.
					if (dropStaleConfirms) break;
					notices.push({ type: 'uiConfirm' });
					return { session: next, signal: { type: 'begin' }, processed, notices };
				}
				const before = next.placements[discipleId];
				feedback = commitSelection(next) ?? feedback;
				// The confirm tick follows the actual placement; a same-cell confirm is a no-op.
				if (placementChanged(before, next.placements[discipleId])) {
					notices.push({ type: 'uiConfirm' });
				}
				break;
			}
			case 'cancel':
				// Same cancel-or-pause rule as Escape: clear a selection, otherwise pause.
				if (!cancelDeploymentSelection(next)) {
					return { session: next, signal: { type: 'pause' }, processed, notices };
				}
				notices.push({ type: 'uiCancel' });
				dropStaleConfirms = true;
				break;
			case 'selectDisciple': {
				const selectionBefore = next.selectedDiscipleId;
				const cursorBefore = { ...next.cursor };
				feedback = selectDisciple(next, intent.discipleId, roster) ?? feedback;
				// Reselecting a placed disciple deliberately re-centres the cursor, so compare the
				// cursor too; a reselect that changes nothing stays silent.
				if (selectionBefore !== next.selectedDiscipleId || !sameCell(cursorBefore, next.cursor)) {
					notices.push({ type: 'uiSelect' });
				}
				break;
			}
			case 'reserveDisciple': {
				const before = next.placements[intent.discipleId];
				feedback = reserveDisciple(next, intent.discipleId) ?? feedback;
				if (placementChanged(before, next.placements[intent.discipleId])) {
					notices.push({ type: 'uiConfirm' });
				}
				break;
			}
			case 'stepGrade':
			case 'pickGrade': {
				const before = next.grade;
				const target = intent.type === 'pickGrade' ? intent.grade : next.grade + intent.by;
				feedback = pickGrade(next, target, openGrades) ?? feedback;
				if (before !== next.grade) notices.push({ type: 'uiSelect' });
				break;
			}
			case 'cursor': {
				const before = { ...next.cursor };
				moveCursor(next, intent.dx, intent.dz);
				if (!sameCell(before, next.cursor)) notices.push({ type: 'uiSelect' });
				break;
			}
			case 'hoverCell':
				// Passive hover moves the cursor silently; only deliberate input ticks.
				if (isBoardCell(next, intent.cell)) next.cursor = { ...intent.cell };
				break;
			case 'clickCell': {
				if (!isBoardCell(next, intent.cell)) break;
				const cursorBefore = { ...next.cursor };
				const discipleId = next.selectedDiscipleId;
				const placementBefore = discipleId ? next.placements[discipleId] : undefined;
				next.cursor = { ...intent.cell };
				if (!discipleId) {
					if (!sameCell(cursorBefore, next.cursor)) notices.push({ type: 'uiSelect' });
					break;
				}
				feedback = commitSelection(next) ?? feedback;
				// A click with a selection is a placement attempt: only a real placement confirms;
				// a same-cell click stays silent even though the cursor re-centred on the fighter.
				if (placementChanged(placementBefore, next.placements[discipleId])) {
					notices.push({ type: 'uiConfirm' });
				}
				break;
			}
			default:
				// pointerExit and every combat-only intent is ignored during deployment.
				break;
		}
	}

	return {
		session: next,
		signal: feedback ? { type: 'feedback', message: feedback } : null,
		processed: intents.length,
		notices
	};
}

/**
 * The one cancel decision shared by Escape and explicit cancel: clear the uncommitted selection,
 * otherwise the caller requests pause.
 */
export function cancelDeploymentSelection(session: DeploymentSession): boolean {
	if (session.selectedDiscipleId === null) return false;
	session.selectedDiscipleId = null;
	return true;
}

function copyDeploymentSession(session: DeploymentSession): DeploymentSession {
	const placements: DeploymentSession['placements'] = {};
	for (const [discipleId, cell] of Object.entries(session.placements)) {
		if (cell) placements[discipleId as DiscipleId] = { ...cell };
	}
	return {
		phase: 'deployment',
		encounterId: session.encounterId,
		grade: session.grade,
		placements,
		selectedDiscipleId: session.selectedDiscipleId,
		cursor: { ...session.cursor },
		queuedIntents: [...session.queuedIntents]
	};
}

/** The deployment banner line for the current selection and the shared HUD prompt. */
export function deploymentPrompt(session: DeploymentSession): Message {
	const selected = session.selectedDiscipleId;
	if (!selected) return 'Select an ally · Enter begins the battle';
	const name = DISCIPLES[selected].name;
	return session.placements[selected]
		? msg('{name}: pick a new jade cell · Enter places · Esc cancels', { name })
		: msg('{name}: pick a jade cell · Enter deploys · Esc cancels', { name });
}

/** Plain deployment HUD data derived from the authored encounter, roster and placements. */
export function toHudDeployment(
	session: DeploymentSession,
	roster: readonly RosterEntry[],
	firstWins: readonly FirstWinId[] = []
): HudDeployment {
	const encounter = ENCOUNTERS[session.encounterId];
	const count = placementCount(session);
	return {
		encounterId: session.encounterId,
		name: encounter.name,
		objective: encounter.objective,
		roster: roster.map((entry) => deploymentCard(session, entry, count)),
		placements: roster.flatMap((entry) => {
			const cell = session.placements[entry.discipleId];
			return cell ? [{ discipleId: entry.discipleId, cell: { ...cell } }] : [];
		}),
		startingCells: encounter.startingCells.map((cell) => ({ ...cell })),
		enemies: encounter.enemies.map((enemy) => ({
			id: enemy.id,
			name: enemy.name,
			shortName: enemy.shortName,
			cell: { ...enemy.cell },
			position: sectTrainingYardCellCentre(enemy.cell, encounter.board),
			maxHealth: gradedTemplate(enemy.template, session.grade).maxHealth,
			archetype: enemy.profile.archetype,
			externalArtId: enemy.template.externalArtId,
			externalArtName: EXTERNAL_ARTS[enemy.template.externalArtId].name,
			internalArtId: enemy.template.internalArtId,
			internalArtName: INTERNAL_ARTS[enemy.template.internalArtId].name
		})),
		count,
		maxCount: DEPLOYMENT_SQUAD_LIMIT,
		selectedDiscipleId: session.selectedDiscipleId,
		cursor: { ...session.cursor },
		cursorWorld: sectTrainingYardCellCentre(session.cursor, encounter.board),
		prompt: deploymentPrompt(session),
		// Begin always starts from committed placements, even while a card is selected.
		beginEnabled: true,
		cancelEnabled: session.selectedDiscipleId !== null,
		practice: hasGrades(session.encounterId) ? hudPracticeGrade(session, firstWins) : null
	};
}

function hudPracticeGrade(
	{ encounterId, grade }: DeploymentSession,
	firstWins: readonly FirstWinId[]
): HudPracticeGrade {
	const { healthPercent, power, artLevel, firstWin, repeatWin } = practiceGrade(grade);
	const openGrades = openPracticeGrades(firstWins);
	const isWon = (id: PracticeGradeId) => firstWins.includes(firstWinId(encounterId, id));
	return {
		grade,
		dots: PRACTICE_GRADES.map(({ grade: id }) => ({
			grade: id,
			status: id > openGrades ? 'locked' : isWon(id) ? 'won' : 'open'
		})),
		healthPercent,
		power,
		stage: { level: artLevel, name: practiceStage(grade).name },
		firstWin,
		repeatWin,
		firstWinClaimed: isWon(grade)
	};
}

function deploymentCard(
	session: DeploymentSession,
	entry: RosterEntry,
	count: number
): HudDeploymentCard {
	const disciple = DISCIPLES[entry.discipleId];
	const cell = session.placements[entry.discipleId];
	const externalArt = EXTERNAL_ARTS[entry.externalArtId];
	const internalArt = INTERNAL_ARTS[entry.internalArtId];
	return {
		discipleId: entry.discipleId,
		name: disciple.name,
		shortName: disciple.shortName,
		externalArtId: externalArt.id,
		externalArtName: externalArt.name,
		internalArtId: internalArt.id,
		internalArtName: internalArt.name,
		placed: cell !== undefined,
		cell: cell ? { ...cell } : null,
		selected: session.selectedDiscipleId === entry.discipleId,
		canSelect: cell !== undefined || count < DEPLOYMENT_SQUAD_LIMIT,
		canReserve: cell !== undefined && entry.discipleId !== 'hero'
	};
}

function commitSelection(session: DeploymentSession): Message | null {
	const discipleId = session.selectedDiscipleId;
	if (!discipleId) return null;
	// Clicking a placed fighter's own cell is a no-op; the selection stays for a real move.
	const current = session.placements[discipleId];
	if (current && sameCell(current, session.cursor)) return null;

	const problem = placementProblem(session, discipleId, session.cursor);
	if (problem) return problem;

	session.placements = { ...session.placements, [discipleId]: { ...session.cursor } };
	session.selectedDiscipleId = null;
	return null;
}

/** The reducer's only placement rule; the engine still validates construction at Begin. */
function placementProblem(
	session: DeploymentSession,
	discipleId: DiscipleId,
	cell: Cell
): Message | null {
	if (!isBoardCell(session, cell)) return 'Choose a cell on the board';

	const encounter = ENCOUNTERS[session.encounterId];
	if (!encounter.startingCells.some((entry) => sameCell(entry, cell))) {
		return 'Choose a jade starting cell';
	}
	const terrain = TERRAIN_BY_CHAR[encounter.board.terrain[cell.z][cell.x]];
	if (terrain !== 'ground' && terrain !== 'bamboo') return 'That starting cell is blocked';
	for (const [id, placed] of Object.entries(session.placements)) {
		if (id !== discipleId && placed && sameCell(placed, cell)) return 'That starting cell is taken';
	}
	if (
		discipleId !== 'hero' &&
		!session.placements[discipleId] &&
		placementCount(session) >= DEPLOYMENT_SQUAD_LIMIT
	) {
		return squadFull();
	}
	return null;
}

function selectDisciple(
	session: DeploymentSession,
	discipleId: DiscipleId,
	roster: readonly RosterEntry[]
): Message | null {
	if (!DISCIPLES[discipleId]) return 'Unknown disciple';
	if (!roster.some((entry) => entry.discipleId === discipleId)) {
		return 'That disciple has not joined your squad';
	}
	const placed = session.placements[discipleId];
	if (!placed && placementCount(session) >= DEPLOYMENT_SQUAD_LIMIT) {
		return squadFull();
	}
	session.selectedDiscipleId = discipleId;
	if (placed) session.cursor = { ...placed };
	return null;
}

function reserveDisciple(session: DeploymentSession, discipleId: DiscipleId): Message | null {
	if (discipleId === 'hero') return 'The hero always leads the squad';
	if (!session.placements[discipleId]) return null;

	const placements = { ...session.placements };
	delete placements[discipleId];
	session.placements = placements;
	if (session.selectedDiscipleId === discipleId) session.selectedDiscipleId = null;
	return null;
}

/** Picks an open grade; a locked one says what opens it, and past either end nothing happens. */
function pickGrade(
	session: DeploymentSession,
	grade: number,
	openGrades: PracticeGradeId
): Message | null {
	if (!hasGrades(session.encounterId)) return null;
	const target = PRACTICE_GRADES[grade - 1]?.grade;
	if (!target) return null;
	if (target > openGrades) {
		return msg('Win grade {grade} to open the next one', { grade: openGrades });
	}
	session.grade = target;
	return null;
}

function squadFull(): Message {
	return msg('The squad is full ({limit}); reserve an ally first', {
		limit: DEPLOYMENT_SQUAD_LIMIT
	});
}

function placementCount(session: DeploymentSession): number {
	return Object.values(session.placements).filter((cell) => cell !== undefined).length;
}

function moveCursor(session: DeploymentSession, dx: number, dz: number): void {
	const { columns, rows } = boardDimensions(session);
	session.cursor = {
		x: clamp(session.cursor.x + Math.sign(dx), 0, columns - 1),
		z: clamp(session.cursor.z + Math.sign(dz), 0, rows - 1)
	};
}

function isBoardCell(session: DeploymentSession, cell: Cell): boolean {
	const { columns, rows } = boardDimensions(session);
	return cellWithin(columns, rows, cell);
}

function boardDimensions(session: DeploymentSession): { columns: number; rows: number } {
	return sectTrainingYardDimensions(ENCOUNTERS[session.encounterId].board.terrain);
}

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.max(minimum, Math.min(maximum, value));
}

function sameCell(a: Cell, b: Cell): boolean {
	return a.x === b.x && a.z === b.z;
}

/** True when the disciple's placement actually changed (placed, moved or removed). */
function placementChanged(before: Cell | undefined, after: Cell | undefined): boolean {
	if (!before || !after) return before !== after;
	return !sameCell(before, after);
}
