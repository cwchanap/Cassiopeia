import { msg } from '$lib/i18n/message';
import { describe, expect, it } from 'vitest';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	boardFrame,
	ENCOUNTERS,
	FULL_ROSTER,
	cloneRoster,
	createBattle,
	createEncounterSetup,
	sectTrainingYardCellCentre,
	type DiscipleId,
	type PracticeGradeId,
	type RosterEntry
} from './battle';
import { cancelBattleSelection } from './battleSession';
import {
	DEPLOYMENT_SQUAD_LIMIT,
	cancelDeploymentSelection,
	createDeploymentSession,
	deploymentPrompt,
	stepDeploymentSession,
	toHudDeployment
} from './deployment';
import { createStarterItemProgress } from './items';
import type { BattleIntent, DeploymentSession } from './types';
import type { Cell } from './battle';

const HERO_CELL: Cell = { x: 1, z: 3 };
const STARTING_CELLS: Cell[] = [
	{ x: 1, z: 2 },
	{ x: 1, z: 3 },
	{ x: 1, z: 4 },
	{ x: 2, z: 2 },
	{ x: 2, z: 3 },
	{ x: 2, z: 4 }
];

function setup(): { session: DeploymentSession; roster: RosterEntry[] } {
	return {
		session: createDeploymentSession('practice_spar'),
		roster: cloneRoster(FULL_ROSTER)
	};
}

function step(
	session: DeploymentSession,
	roster: readonly RosterEntry[],
	...intents: BattleIntent[]
) {
	const result = stepDeploymentSession(session, intents, roster);
	// Mirror stepGame: apply the reducer's next fields while keeping the session identity.
	session.placements = result.session.placements;
	session.selectedDiscipleId = result.session.selectedDiscipleId;
	session.cursor = result.session.cursor;
	return result.signal;
}

function place(
	session: DeploymentSession,
	roster: readonly RosterEntry[],
	discipleId: DiscipleId,
	cell: Cell
) {
	return step(session, roster, { type: 'selectDisciple', discipleId }, { type: 'clickCell', cell });
}

/** Hero plus lu/mei/shi/lan, leaving tao as the one reserve at the cap. */
function deployFullSquad(session: DeploymentSession, roster: readonly RosterEntry[]): void {
	place(session, roster, 'lu', { x: 2, z: 2 });
	place(session, roster, 'mei', { x: 2, z: 3 });
	place(session, roster, 'shi', { x: 2, z: 4 });
	place(session, roster, 'lan', { x: 1, z: 2 });
}

describe('deployment session', () => {
	it('starts with the hero placed and the five companions in reserve', () => {
		const { session, roster } = setup();
		expect(session.encounterId).toBe('practice_spar');
		expect(session.placements).toEqual({ hero: HERO_CELL });
		expect(session.selectedDiscipleId).toBeNull();
		expect(session.cursor).toEqual(HERO_CELL);

		const hud = toHudDeployment(session, roster);
		expect(hud.count).toBe(1);
		expect(hud.maxCount).toBe(DEPLOYMENT_SQUAD_LIMIT);
		expect(hud.roster).toHaveLength(6);
		expect(hud.roster.filter((card) => card.placed).map((card) => card.discipleId)).toEqual([
			'hero'
		]);
		expect(hud.roster.find((card) => card.discipleId === 'hero')?.cell).toEqual(HERO_CELL);
		expect(hud.roster.filter((card) => !card.placed).map((card) => card.discipleId)).toEqual([
			'lu',
			'mei',
			'shi',
			'lan',
			'tao'
		]);
		expect(hud.roster.every((card) => card.canSelect)).toBe(true);
		expect(hud.roster.find((card) => card.discipleId === 'hero')?.canReserve).toBe(false);
		expect(hud.roster.find((card) => card.discipleId === 'lu')?.canReserve).toBe(false);
		expect(hud.startingCells).toEqual(STARTING_CELLS);
		expect(hud.enemies.map((enemy) => enemy.maxHealth)).toEqual([100, 75, 75, 75, 70]);
		expect(hud.enemies.map((enemy) => enemy.cell)).toEqual([
			{ x: 6, z: 3 },
			{ x: 5, z: 2 },
			{ x: 5, z: 3 },
			{ x: 5, z: 4 },
			{ x: 6, z: 4 }
		]);
		expect(hud.enemies.map((enemy) => enemy.archetype)).toEqual([
			'guardian',
			'aggressor',
			'aggressor',
			'aggressor',
			'marksman'
		]);
		expect(hud.enemies[0].position).toEqual(sectCentre({ x: 6, z: 3 }));
		expect(hud.prompt).toBe(deploymentPrompt(session));
		expect(hud.beginEnabled).toBe(true);
		expect(hud.cancelEnabled).toBe(false);
	});

	it('places four allies and leaves exactly one reserve at the five-fighter cap', () => {
		const { session, roster } = setup();
		deployFullSquad(session, roster);

		expect(session.placements).toEqual({
			hero: HERO_CELL,
			lu: { x: 2, z: 2 },
			mei: { x: 2, z: 3 },
			shi: { x: 2, z: 4 },
			lan: { x: 1, z: 2 }
		});
		const hud = toHudDeployment(session, roster);
		expect(hud.count).toBe(5);
		expect(hud.placements.map((entry) => entry.discipleId)).toEqual([
			'hero',
			'lu',
			'mei',
			'shi',
			'lan'
		]);
		expect(hud.roster.filter((card) => !card.placed).map((card) => card.discipleId)).toEqual([
			'tao'
		]);
		expect(hud.roster.find((card) => card.discipleId === 'tao')?.canSelect).toBe(false);

		// A sixth fighter is rejected and the committed squad does not change.
		expect(step(session, roster, { type: 'selectDisciple', discipleId: 'tao' })).toEqual({
			type: 'feedback',
			message: msg('The squad is full ({limit}); reserve an ally first', {
				limit: DEPLOYMENT_SQUAD_LIMIT
			})
		});
		expect(session.selectedDiscipleId).toBeNull();
		expect(toHudDeployment(session, roster).count).toBe(5);

		// A selection that predates the cap cannot smuggle in a sixth fighter either.
		session.selectedDiscipleId = 'tao';
		expect(step(session, roster, { type: 'clickCell', cell: { x: 1, z: 4 } })).toEqual({
			type: 'feedback',
			message: msg('The squad is full ({limit}); reserve an ally first', {
				limit: DEPLOYMENT_SQUAD_LIMIT
			})
		});
		expect(session.placements.tao).toBeUndefined();
	});

	it('moves the cursor without committing anything when a click has no selection', () => {
		const { session, roster } = setup();

		expect(step(session, roster, { type: 'clickCell', cell: { x: 2, z: 2 } })).toBeNull();
		expect(session.cursor).toEqual({ x: 2, z: 2 });
		expect(session.placements).toEqual({ hero: HERO_CELL });
	});

	it('reserving an unplaced ally is a no-op; reserving a selected ally clears the selection', () => {
		const { session, roster } = setup();
		expect(step(session, roster, { type: 'reserveDisciple', discipleId: 'tao' })).toBeNull();
		expect(session.placements).toEqual({ hero: HERO_CELL });

		place(session, roster, 'lu', { x: 2, z: 2 });
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });
		expect(session.selectedDiscipleId).toBe('lu');
		expect(step(session, roster, { type: 'reserveDisciple', discipleId: 'lu' })).toBeNull();
		expect(session.placements.lu).toBeUndefined();
		expect(session.selectedDiscipleId).toBeNull();
	});

	it('reserves and repositions at the cap; the hero always stays', () => {
		const { session, roster } = setup();
		deployFullSquad(session, roster);

		expect(step(session, roster, { type: 'reserveDisciple', discipleId: 'lan' })).toBeNull();
		expect(session.placements.lan).toBeUndefined();
		expect(toHudDeployment(session, roster).count).toBe(4);
		expect(
			toHudDeployment(session, roster).roster.find((c) => c.discipleId === 'tao')?.canSelect
		).toBe(true);

		place(session, roster, 'tao', { x: 1, z: 2 });
		expect(session.placements.tao).toEqual({ x: 1, z: 2 });
		expect(toHudDeployment(session, roster).count).toBe(5);

		// Repositioning is allowed with a full squad.
		step(
			session,
			roster,
			{ type: 'selectDisciple', discipleId: 'hero' },
			{ type: 'clickCell', cell: { x: 1, z: 4 } }
		);
		expect(session.placements.hero).toEqual({ x: 1, z: 4 });
		expect(toHudDeployment(session, roster).count).toBe(5);

		// The hero can never be reserved.
		expect(step(session, roster, { type: 'reserveDisciple', discipleId: 'hero' })).toEqual({
			type: 'feedback',
			message: 'The hero always leads the squad'
		});
		expect(session.placements.hero).toEqual({ x: 1, z: 4 });
		expect(toHudDeployment(session, roster).count).toBe(5);
	});

	it('rejects unrecruited and unknown disciples without changing the squad', () => {
		const { session, roster } = setup();
		const heroOnly = cloneRoster([roster[0]]);

		expect(step(session, heroOnly, { type: 'selectDisciple', discipleId: 'lu' })).toEqual({
			type: 'feedback',
			message: 'That disciple has not joined your squad'
		});
		expect(session.selectedDiscipleId).toBeNull();

		expect(
			step(session, roster, { type: 'selectDisciple', discipleId: 'nobody' as DiscipleId })
		).toEqual({ type: 'feedback', message: 'Unknown disciple' });
		expect(session.selectedDiscipleId).toBeNull();
		expect(session.placements).toEqual({ hero: HERO_CELL });
	});

	it('rejects fractional, off-board, non-starting and occupied cells', () => {
		const { session, roster } = setup();
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });

		// Malformed pointer coordinates leave the cursor and the committed squad untouched.
		step(
			session,
			roster,
			{ type: 'clickCell', cell: { x: 1.5, z: 2 } },
			{ type: 'clickCell', cell: { x: 9, z: 9 } },
			{ type: 'hoverCell', cell: { x: -1, z: 2 } }
		);
		expect(session.cursor).toEqual(HERO_CELL);
		expect(session.placements.lu).toBeUndefined();
		expect(session.selectedDiscipleId).toBe('lu');

		// Authored non-starting cells are rejected; the selection survives for another try.
		expect(step(session, roster, { type: 'clickCell', cell: { x: 4, z: 4 } })).toEqual({
			type: 'feedback',
			message: 'Choose a jade starting cell'
		});
		expect(session.selectedDiscipleId).toBe('lu');
		expect(session.placements.lu).toBeUndefined();

		place(session, roster, 'lu', { x: 2, z: 2 });
		expect(step(session, roster, { type: 'selectDisciple', discipleId: 'mei' })).toBeNull();
		expect(step(session, roster, { type: 'clickCell', cell: { x: 2, z: 2 } })).toEqual({
			type: 'feedback',
			message: 'That starting cell is taken'
		});
		expect(session.placements.mei).toBeUndefined();
		expect(session.selectedDiscipleId).toBe('mei');
	});

	it('moves the cursor on the authored board and clamps it at the edges', () => {
		const { session, roster } = setup();
		step(session, roster, { type: 'cursor', dx: -5, dz: -5 });
		expect(session.cursor).toEqual({ x: 0, z: 2 });
		// Each arrow edge is one grid step; repeated edges stop at the authored board edge.
		step(
			session,
			roster,
			...Array.from({ length: 10 }, (): BattleIntent => ({ type: 'cursor', dx: 1, dz: 1 }))
		);
		expect(session.cursor).toEqual({ x: 7, z: 7 });
	});

	it('clears the selection on Escape without losing the committed placement', () => {
		const { session, roster } = setup();
		place(session, roster, 'lu', { x: 2, z: 2 });
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });
		expect(session.selectedDiscipleId).toBe('lu');
		expect(session.cursor).toEqual({ x: 2, z: 2 });

		step(session, roster, { type: 'hoverCell', cell: { x: 1, z: 4 } });
		expect(session.selectedDiscipleId).toBe('lu');
		expect(cancelBattleSelection(session)).toBe(true);
		expect(session.selectedDiscipleId).toBeNull();
		expect(session.placements.lu).toEqual({ x: 2, z: 2 });
		expect(cancelBattleSelection(session)).toBe(false);
		expect(cancelDeploymentSelection(session)).toBe(false);
	});

	it('treats an explicit cancel exactly like Escape', () => {
		const { session, roster } = setup();
		place(session, roster, 'lu', { x: 2, z: 2 });
		expect(
			step(session, roster, { type: 'selectDisciple', discipleId: 'lu' }, { type: 'cancel' })
		).toBeNull();
		expect(session.selectedDiscipleId).toBeNull();
		expect(session.placements.lu).toEqual({ x: 2, z: 2 });

		// With nothing selected, explicit cancel requests the same pause Escape does.
		expect(step(session, roster, { type: 'cancel' })).toEqual({ type: 'pause' });
		expect(session.placements.lu).toEqual({ x: 2, z: 2 });

		// The pause stops at the cancel; later same-frame intents are left for the caller.
		const paused = stepDeploymentSession(
			session,
			[{ type: 'cancel' }, { type: 'selectDisciple', discipleId: 'mei' }],
			roster
		);
		expect(paused.signal).toEqual({ type: 'pause' });
		expect(paused.processed).toBe(1);
		expect(paused.session.selectedDiscipleId).toBeNull();
	});

	it('does not turn a stale confirm into Begin after explicit cancel clears a selection', () => {
		const { session, roster } = setup();
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });
		expect(session.selectedDiscipleId).toBe('lu');

		const result = stepDeploymentSession(
			session,
			[{ type: 'cancel' }, { type: 'confirm' }],
			roster
		);

		expect(result.signal).toBeNull();
		expect(result.session.selectedDiscipleId).toBeNull();
		expect(result.session.placements).toEqual({ hero: HERO_CELL });
	});

	it('lets a new same-frame selection consume a confirm after a cancel', () => {
		const { session, roster } = setup();
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });

		const result = stepDeploymentSession(
			session,
			[
				{ type: 'cancel' },
				{ type: 'selectDisciple', discipleId: 'mei' },
				{ type: 'hoverCell', cell: { x: 2, z: 2 } },
				{ type: 'confirm' }
			],
			roster
		);

		expect(result.signal).toBeNull();
		expect(result.session.selectedDiscipleId).toBeNull();
		expect(result.session.placements).toEqual({ hero: HERO_CELL, mei: { x: 2, z: 2 } });
	});

	it('ignores combat-only intents during deployment', () => {
		const { session, roster } = setup();
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' });
		const before = structuredClone(session);

		const combatOnly: BattleIntent[] = [
			{ type: 'moveMode' },
			{ type: 'selectMove', slot: 'basic' },
			{ type: 'guard' },
			{ type: 'gatherQi' },
			{ type: 'faceMode' },
			{ type: 'useQuickSlot', slot: 1 },
			{ type: 'retry' },
			{ type: 'pointerExit' }
		];
		expect(stepDeploymentSession(session, combatOnly, roster).signal).toBeNull();
		expect(session).toEqual(before);
	});

	it('returns the next fields without mutating the session it was given', () => {
		const { session, roster } = setup();
		const before = structuredClone(session);

		const result = stepDeploymentSession(
			session,
			[
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			],
			roster
		);

		expect(session).toEqual(before);
		expect(result.session).not.toBe(session);
		expect(result.session.placements.lu).toEqual({ x: 2, z: 2 });
		expect(result.signal).toBeNull();

		// An empty frame keeps the same object, so stepGame has nothing to apply.
		expect(stepDeploymentSession(session, [], roster).session).toBe(session);
	});

	it('begins from committed placements and discards an uncommitted selection', () => {
		const { session, roster } = setup();
		place(session, roster, 'lu', { x: 2, z: 2 });
		step(
			session,
			roster,
			{ type: 'selectDisciple', discipleId: 'mei' },
			{ type: 'hoverCell', cell: { x: 2, z: 3 } }
		);
		expect(session.selectedDiscipleId).toBe('mei');

		expect(step(session, roster, { type: 'beginBattle' })).toEqual({ type: 'begin' });
		expect(session.selectedDiscipleId).toBeNull();
		expect(session.placements).toEqual({ hero: HERO_CELL, lu: { x: 2, z: 2 } });
	});

	it('places on confirm while selecting and otherwise begins', () => {
		const { session, roster } = setup();
		step(
			session,
			roster,
			{ type: 'selectDisciple', discipleId: 'lu' },
			{ type: 'hoverCell', cell: { x: 2, z: 2 } }
		);
		expect(step(session, roster, { type: 'confirm' })).toBeNull();
		expect(session.placements.lu).toEqual({ x: 2, z: 2 });
		expect(session.selectedDiscipleId).toBeNull();
		expect(step(session, roster, { type: 'confirm' })).toEqual({ type: 'begin' });
	});

	it('keeps the selection when confirming a placed ally on its own cell', () => {
		const { session, roster } = setup();
		place(session, roster, 'lu', { x: 2, z: 2 });
		step(session, roster, { type: 'selectDisciple', discipleId: 'lu' }, { type: 'confirm' });
		expect(session.selectedDiscipleId).toBe('lu');
		expect(session.placements.lu).toEqual({ x: 2, z: 2 });

		step(session, roster, { type: 'clickCell', cell: { x: 1, z: 2 } });
		expect(session.placements.lu).toEqual({ x: 1, z: 2 });
		expect(session.selectedDiscipleId).toBeNull();
	});

	it('produces legal one- and five-fighter setups from committed placements', () => {
		const items = createStarterItemProgress();
		const solo = setup();
		const soloBattle = createBattle(
			createEncounterSetup('practice_spar', solo.session.placements, solo.roster, items)
		).state;
		expect(soloBattle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(1);
		expect(soloBattle.fighters.filter((fighter) => fighter.side === 'enemy')).toHaveLength(5);

		const full = setup();
		deployFullSquad(full.session, full.roster);
		const fullBattle = createBattle(
			createEncounterSetup('practice_spar', full.session.placements, full.roster, items)
		).state;
		expect(fullBattle.fighters.filter((fighter) => fighter.side === 'squad')).toHaveLength(5);
		expect(fullBattle.fighters.filter((fighter) => fighter.side === 'enemy')).toHaveLength(5);
	});

	it('keeps the authored solo encounter on direct combat with no deployment', () => {
		expect(ENCOUNTERS.first_day_spar.deploy).toBe(false);
		expect(ENCOUNTERS.practice_spar.deploy).toBe(true);
	});
});

function sectCentre(cell: Cell): { x: number; z: number } {
	// The practice board is the shared 8 x 8 courtyard; keep this expectation independent of the
	// helper under test so a transform regression still fails the enemy preview assertion.
	return {
		x: -6 + (cell.x + 0.5) * 1.5,
		z: -6 + (cell.z + 0.5) * 1.5
	};
}

describe('bandits deployment on the grove board', () => {
	it('positions enemies and the cursor inside the grove rectangle', () => {
		const session = createDeploymentSession('bandits_at_the_gate');
		const hud = toHudDeployment(session, cloneRoster(FULL_ROSTER));

		expect(hud.encounterId).toBe('bandits_at_the_gate');
		expect(hud.enemies).toHaveLength(7);
		const frame = boardFrame(BAMBOO_SHRINE_GROVE_BOARD);
		const west = frame.centre.x - frame.width / 2;
		const east = frame.centre.x + frame.width / 2;
		const north = frame.centre.z - frame.depth / 2;
		const south = frame.centre.z + frame.depth / 2;
		const inside = (position: { x: number; z: number }): boolean =>
			position.x >= west && position.x <= east && position.z >= north && position.z <= south;

		for (const enemy of hud.enemies) {
			const centre = sectTrainingYardCellCentre(enemy.cell, BAMBOO_SHRINE_GROVE_BOARD);
			expect(enemy.position.x).toBeCloseTo(centre.x, 10);
			expect(enemy.position.z).toBeCloseTo(centre.z, 10);
			expect(inside(enemy.position), enemy.id).toBe(true);
		}
		expect(hud.cursor).toEqual({ x: 4, z: 1 });
		const cursorCentre = sectTrainingYardCellCentre(hud.cursor, BAMBOO_SHRINE_GROVE_BOARD);
		expect(hud.cursorWorld.x).toBeCloseTo(cursorCentre.x, 10);
		expect(hud.cursorWorld.z).toBeCloseTo(cursorCentre.z, 10);
		expect(inside(hud.cursorWorld)).toBe(true);
	});
});

describe('deployment ui ticks', () => {
	it('ticks select for a new selection and stays silent on a repeated one', () => {
		const { session, roster } = setup();

		const first = stepDeploymentSession(
			session,
			[{ type: 'selectDisciple', discipleId: 'lu' }],
			roster
		);
		expect(first.notices).toEqual([{ type: 'uiSelect' }]);

		const repeat = stepDeploymentSession(
			{ ...first.session, selectedDiscipleId: 'lu' },
			[{ type: 'selectDisciple', discipleId: 'lu' }],
			roster
		);
		expect(repeat.notices).toEqual([]);
	});

	it('ticks select when reselecting a placed disciple re-centres the cursor', () => {
		const { session, roster } = setup();

		const placed = stepDeploymentSession(
			session,
			[
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			],
			roster
		);
		expect(placed.session.placements.lu).toEqual({ x: 2, z: 2 });

		// Selecting the placed fighter again is a real selection; the cursor then drifts away.
		const selected = stepDeploymentSession(
			placed.session,
			[{ type: 'selectDisciple', discipleId: 'lu' }],
			roster
		);
		expect(selected.session.selectedDiscipleId).toBe('lu');
		expect(selected.notices).toEqual([{ type: 'uiSelect' }]);

		const drifted = stepDeploymentSession(
			selected.session,
			[{ type: 'cursor', dx: 1, dz: 0 }],
			roster
		);
		expect(drifted.session.cursor).toEqual({ x: 3, z: 2 });
		expect(drifted.notices).toEqual([{ type: 'uiSelect' }]);

		// Re-clicking the already-selected card snaps the cursor back: deliberate, so it ticks.
		const reselected = stepDeploymentSession(
			drifted.session,
			[{ type: 'selectDisciple', discipleId: 'lu' }],
			roster
		);
		expect(reselected.session.cursor).toEqual({ x: 2, z: 2 });
		expect(reselected.notices).toEqual([{ type: 'uiSelect' }]);

		// A further press with no selection or cursor change stays silent.
		const again = stepDeploymentSession(
			reselected.session,
			[{ type: 'selectDisciple', discipleId: 'lu' }],
			roster
		);
		expect(again.notices).toEqual([]);
	});

	it('ticks select for deliberate cursor moves and clicks, never for hover', () => {
		const { session, roster } = setup();

		const cursors = stepDeploymentSession(
			session,
			[
				{ type: 'cursor', dx: 1, dz: 0 },
				{ type: 'cursor', dx: 1, dz: 0 },
				{ type: 'cursor', dx: 0, dz: 1 },
				{ type: 'cursor', dx: -9, dz: 0 },
				{ type: 'cursor', dx: -9, dz: 0 },
				{ type: 'cursor', dx: -9, dz: 0 },
				{ type: 'cursor', dx: -9, dz: 0 }
			],
			roster
		);
		// Six westward steps reach the boundary, then the seventh is a clamped no-op.
		expect(cursors.notices).toEqual([
			{ type: 'uiSelect' },
			{ type: 'uiSelect' },
			{ type: 'uiSelect' },
			{ type: 'uiSelect' },
			{ type: 'uiSelect' },
			{ type: 'uiSelect' }
		]);
		expect(cursors.session.cursor).toEqual({ x: 0, z: 4 });

		const click = stepDeploymentSession(
			cursors.session,
			[{ type: 'clickCell', cell: { x: 1, z: 2 } }],
			roster
		);
		expect(click.notices).toEqual([{ type: 'uiSelect' }]);

		const sameClick = stepDeploymentSession(
			click.session,
			[{ type: 'clickCell', cell: { x: 1, z: 2 } }],
			roster
		);
		expect(sameClick.notices).toEqual([]);

		const hover = stepDeploymentSession(
			click.session,
			[{ type: 'hoverCell', cell: { x: 2, z: 4 } }],
			roster
		);
		expect(hover.notices).toEqual([]);
		expect(hover.session.cursor).toEqual({ x: 2, z: 4 });
	});

	it('confirms a real placement and rejects and same-cell placements stay silent', () => {
		const { session, roster } = setup();

		const placed = stepDeploymentSession(
			session,
			[
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			],
			roster
		);
		expect(placed.notices).toEqual([{ type: 'uiSelect' }, { type: 'uiConfirm' }]);
		expect(placed.session.placements.lu).toEqual({ x: 2, z: 2 });

		// Re-selecting clears nothing; the same-cell click is a no-op and adds no confirm.
		const sameCell = stepDeploymentSession(
			placed.session,
			[
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			],
			roster
		);
		expect(sameCell.notices).toEqual([{ type: 'uiSelect' }]);
		expect(sameCell.session.selectedDiscipleId).toBe('lu');

		const invalid = stepDeploymentSession(
			placed.session,
			[
				{ type: 'selectDisciple', discipleId: 'mei' },
				{ type: 'clickCell', cell: { x: 4, z: 4 } }
			],
			roster
		);
		expect(invalid.signal).toEqual({ type: 'feedback', message: 'Choose a jade starting cell' });
		expect(invalid.notices).toEqual([{ type: 'uiSelect' }]);
	});

	it('confirms a real reserve and keeps unplaced and hero reserves silent', () => {
		const { session, roster } = setup();
		const placed = stepDeploymentSession(
			session,
			[
				{ type: 'selectDisciple', discipleId: 'lu' },
				{ type: 'clickCell', cell: { x: 2, z: 2 } }
			],
			roster
		);

		const reserved = stepDeploymentSession(
			placed.session,
			[{ type: 'reserveDisciple', discipleId: 'lu' }],
			roster
		);
		expect(reserved.notices).toEqual([{ type: 'uiConfirm' }]);
		expect(reserved.session.placements.lu).toBeUndefined();

		const again = stepDeploymentSession(
			reserved.session,
			[{ type: 'reserveDisciple', discipleId: 'lu' }],
			roster
		);
		expect(again.notices).toEqual([]);

		const hero = stepDeploymentSession(
			reserved.session,
			[{ type: 'reserveDisciple', discipleId: 'hero' }],
			roster
		);
		expect(hero.notices).toEqual([]);
		expect(hero.signal).toEqual({ type: 'feedback', message: 'The hero always leads the squad' });
	});

	it('ticks cancel only when it clears a selection, never for the pause fallthrough', () => {
		const { session, roster } = setup();

		const paused = stepDeploymentSession(session, [{ type: 'cancel' }], roster);
		expect(paused.signal).toEqual({ type: 'pause' });
		expect(paused.notices).toEqual([]);

		const selected = stepDeploymentSession(
			paused.session,
			[{ type: 'selectDisciple', discipleId: 'mei' }],
			roster
		);
		expect(selected.notices).toEqual([{ type: 'uiSelect' }]);

		const cancelled = stepDeploymentSession(selected.session, [{ type: 'cancel' }], roster);
		expect(cancelled.signal).toBeNull();
		expect(cancelled.notices).toEqual([{ type: 'uiCancel' }]);
	});

	it('confirms actual Begin and Return signals on their early returns', () => {
		const { session, roster } = setup();

		const begun = stepDeploymentSession(session, [{ type: 'beginBattle' }], roster);
		expect(begun.signal).toEqual({ type: 'begin' });
		expect(begun.notices).toEqual([{ type: 'uiConfirm' }]);
		expect(begun.processed).toBe(1);

		const begunByConfirm = stepDeploymentSession(session, [{ type: 'confirm' }], roster);
		expect(begunByConfirm.signal).toEqual({ type: 'begin' });
		expect(begunByConfirm.notices).toEqual([{ type: 'uiConfirm' }]);

		const returned = stepDeploymentSession(session, [{ type: 'return' }], roster);
		expect(returned.signal).toEqual({ type: 'return' });
		expect(returned.notices).toEqual([{ type: 'uiConfirm' }]);
	});

	it('keeps stale confirms silent after a cancel but ticks the cancel itself', () => {
		const { session, roster } = setup();

		const result = stepDeploymentSession(
			session,
			[{ type: 'selectDisciple', discipleId: 'lu' }, { type: 'cancel' }, { type: 'confirm' }],
			roster
		);

		expect(result.signal).toBeNull();
		expect(result.notices).toEqual([{ type: 'uiSelect' }, { type: 'uiCancel' }]);
	});
});

describe('practice grade', () => {
	function pick(session: DeploymentSession, by: -1 | 1, openGrades: PracticeGradeId) {
		return stepDeploymentSession(
			session,
			[{ type: 'stepGrade', by }],
			cloneRoster(FULL_ROSTER),
			openGrades
		);
	}

	it('steps between open grades and keeps the formation', () => {
		const { session, roster } = setup();
		place(session, roster, 'lu', { x: 2, z: 2 });

		const second = pick(session, 1, 3);
		expect(second.session).toMatchObject({ grade: 2, placements: session.placements });
		expect(second.notices).toEqual([{ type: 'uiSelect' }]);
		expect(pick(second.session, 1, 3).session.grade).toBe(3);
		expect(pick(second.session, -1, 3).session.grade).toBe(1);
	});

	it('picks the named grade, so a repeated click never goes further', () => {
		const { session, roster } = setup();
		const click = (grade: PracticeGradeId) => ({ type: 'pickGrade', grade }) as const;
		const picked = stepDeploymentSession(session, [click(2), click(2)], roster, 3);
		expect(picked.session.grade).toBe(2);
		expect(picked.notices).toEqual([{ type: 'uiSelect' }]);
		expect(stepDeploymentSession(session, [click(2), click(3)], roster, 5).session.grade).toBe(3);

		const locked = stepDeploymentSession(session, [click(4)], roster, 2);
		expect(locked.session.grade).toBe(1);
		expect(locked.signal).toEqual({
			type: 'feedback',
			message: msg('Win grade {grade} to open the next one', { grade: 2 })
		});
	});

	it('refuses a grade that is not open and says how to open it', () => {
		const { session } = setup();
		const locked = pick(session, 1, 1);
		expect(locked.session.grade).toBe(1);
		expect(locked.signal).toEqual({
			type: 'feedback',
			message: msg('Win grade {grade} to open the next one', { grade: 1 })
		});
		expect(locked.notices).toEqual([]);
	});

	it('stays silent at either end', () => {
		const easiest = pick(createDeploymentSession('practice_spar', 1), -1, 5);
		const hardest = pick(createDeploymentSession('practice_spar', 5), 1, 5);
		for (const [result, grade] of [
			[easiest, 1],
			[hardest, 5]
		] as const) {
			expect(result.session.grade).toBe(grade);
			expect(result.signal).toBeNull();
			expect(result.notices).toEqual([]);
		}
	});

	it('does nothing in an encounter without grades', () => {
		const result = pick(createDeploymentSession('bandits_at_the_gate'), 1, 5);
		expect(result.session.grade).toBe(1);
		expect(result.signal).toBeNull();
	});

	it('projects the card: dots, strength and both rewards of the picked grade', () => {
		const roster = cloneRoster(FULL_ROSTER);
		const hud = toHudDeployment(createDeploymentSession('practice_spar', 2), roster, [
			'practice_spar'
		]);
		expect(hud.practice).toEqual({
			grade: 2,
			dots: [
				{ grade: 1, status: 'won' },
				{ grade: 2, status: 'open' },
				{ grade: 3, status: 'locked' },
				{ grade: 4, status: 'locked' },
				{ grade: 5, status: 'locked' }
			],
			healthPercent: 120,
			power: 1,
			stage: { name: 'Adept', hanzi: '小成' },
			firstWin: 60,
			repeatWin: 15,
			firstWinClaimed: false
		});
		expect(hud.enemies.map((enemy) => enemy.maxHealth)).toEqual([120, 90, 90, 90, 84]);

		const won = toHudDeployment(createDeploymentSession('practice_spar', 1), roster, [
			'practice_spar'
		]);
		expect(won.practice?.firstWinClaimed).toBe(true);
		expect(won.enemies.map((enemy) => enemy.maxHealth)).toEqual([100, 75, 75, 75, 70]);
	});

	it('shows no card for the bandits', () => {
		const hud = toHudDeployment(
			createDeploymentSession('bandits_at_the_gate'),
			cloneRoster(FULL_ROSTER)
		);
		expect(hud.practice).toBeNull();
	});
});
