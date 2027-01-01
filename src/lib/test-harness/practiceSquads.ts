import {
	cloneRoster,
	FULL_ROSTER,
	getMoveTargets,
	getTurnOrder,
	planBattleTurn
} from '$lib/game/simulation/battle';
import type {
	ArtMastery,
	BattleAiProfile,
	BattleCommand,
	BattleState,
	DiscipleId,
	EncounterPlacements,
	OpenPoints,
	PracticeGradeId
} from '$lib/game/simulation/battle';
import { battleActorCanAct } from '$lib/game/simulation/battleSession';
import { createDeploymentSession } from '$lib/game/simulation/deployment';
import type { PracticeTacticStep } from '$lib/game/simulation/practiceTactic';
import { stepGame } from '$lib/game/simulation/state';
import type {
	BattleIntent,
	BattleSession,
	GameProgress,
	GameState,
	InputSnapshot
} from '$lib/game/simulation/types';

/** A squad as grown as a player who reaches a grade: formation, art levels and open points. */
export type PracticeSquad = {
	/** The cultivation all of its growth costs. */
	readonly cultivation: number;
	readonly placements: EncounterPlacements;
	readonly artMastery: ArtMastery;
	readonly openPoints: Readonly<Partial<Record<DiscipleId, OpenPoints>>>;
	readonly profiles: Readonly<Partial<Record<DiscipleId, BattleAiProfile>>>;
};

const points = (conception: number, governing: number, pericardium: number, kidney: number) => ({
	conception,
	governing,
	pericardium,
	kidney
});
const marksman = { archetype: 'marksman' } as const;

/**
 * One winning squad for each practice grade, in starter equipment: journey data like
 * `PRACTICE_TACTIC`, not combat AI. The story pays 230, and replaying the grade before pays the
 * rest.
 */
export const PRACTICE_SQUADS: Readonly<Record<PracticeGradeId, PracticeSquad>> = {
	1: {
		cultivation: 0,
		placements: {
			hero: { x: 2, z: 3 },
			mei: { x: 2, z: 2 },
			shi: { x: 2, z: 4 },
			lan: { x: 1, z: 3 },
			tao: { x: 1, z: 2 }
		},
		artMastery: {},
		openPoints: {},
		profiles: { mei: marksman, tao: marksman }
	},
	2: {
		cultivation: 300,
		placements: {
			hero: { x: 2, z: 2 },
			lu: { x: 2, z: 4 },
			mei: { x: 1, z: 3 },
			lan: { x: 1, z: 2 },
			tao: { x: 2, z: 3 }
		},
		artMastery: {
			sect_sword_form: 4,
			flowing_water_sabre: 4,
			willow_darts: 4,
			cotton_palm: 4,
			vanguard_spear: 4,
			sect_breathing: 4
		},
		openPoints: { hero: { conception: 1, governing: 1, pericardium: 1 } },
		profiles: { hero: marksman, mei: marksman, tao: marksman }
	},
	3: {
		cultivation: 600,
		placements: {
			hero: { x: 2, z: 3 },
			lu: { x: 1, z: 2 },
			mei: { x: 2, z: 4 },
			lan: { x: 1, z: 4 },
			tao: { x: 1, z: 3 }
		},
		artMastery: {
			sect_sword_form: 4,
			flowing_water_sabre: 4,
			willow_darts: 4,
			cotton_palm: 4,
			vanguard_spear: 4,
			sect_breathing: 4,
			iron_body: 4,
			flowing_cloud_steps: 4
		},
		openPoints: {
			hero: points(2, 2, 1, 1),
			lu: points(1, 1, 1, 1),
			mei: points(1, 1, 1, 1),
			lan: points(1, 1, 1, 1),
			tao: points(1, 1, 1, 1)
		},
		profiles: {
			hero: { archetype: 'guardian', post: { x: 2, z: 3 } },
			mei: marksman,
			tao: marksman
		}
	},
	4: {
		cultivation: 1000,
		placements: {
			hero: { x: 1, z: 4 },
			lu: { x: 2, z: 4 },
			shi: { x: 1, z: 2 },
			lan: { x: 2, z: 2 },
			tao: { x: 2, z: 3 }
		},
		artMastery: {
			sect_sword_form: 7,
			flowing_water_sabre: 7,
			monk_staff: 7,
			vanguard_spear: 7,
			cotton_palm: 4,
			sect_breathing: 4,
			iron_body: 4,
			flowing_cloud_steps: 4
		},
		openPoints: {
			hero: points(2, 2, 2, 1),
			lu: points(1, 1, 1, 1),
			shi: points(1, 1, 1, 1),
			lan: points(1, 1, 1, 1),
			tao: points(1, 1, 1, 1)
		},
		profiles: { hero: marksman, tao: marksman }
	},
	5: {
		cultivation: 1800,
		placements: {
			hero: { x: 2, z: 3 },
			lu: { x: 1, z: 4 },
			shi: { x: 1, z: 2 },
			lan: { x: 2, z: 4 },
			tao: { x: 2, z: 2 }
		},
		artMastery: {
			sect_sword_form: 7,
			flowing_water_sabre: 7,
			monk_staff: 7,
			cotton_palm: 7,
			vanguard_spear: 7,
			sect_breathing: 7,
			iron_body: 7,
			flowing_cloud_steps: 7
		},
		openPoints: {
			hero: points(3, 3, 2, 2),
			lu: points(2, 2, 2, 2),
			shi: points(2, 2, 2, 2),
			lan: points(2, 2, 2, 2),
			tao: points(2, 2, 2, 2)
		},
		profiles: { hero: { archetype: 'guardian', post: { x: 2, z: 3 } }, tao: marksman }
	}
};

const IDLE: InputSnapshot = {
	moveX: 0,
	moveZ: 0,
	dash: false,
	interact: false,
	pause: false,
	toggleInventory: false,
	toggleArts: false,
	battleIntents: [],
	reducedMotion: true
};

/** What a save holds when a player brings this grade's squad to it. */
export function practiceSquadProgress(
	grade: PracticeGradeId
): Pick<GameProgress, 'roster' | 'artMastery'> {
	const { artMastery, openPoints } = PRACTICE_SQUADS[grade];
	return {
		roster: cloneRoster(FULL_ROSTER).map((entry) => {
			const opened = openPoints[entry.discipleId];
			return opened ? { ...entry, openPoints: opened } : entry;
		}),
		artMastery
	};
}

/**
 * Deploys the grade's squad and fights the whole battle through the real controls, with the
 * engine's own planner choosing for the squad. The steps are the keys a player would press, so the
 * browser journey can replay them.
 */
export function playPracticeGrade(
	state: GameState,
	grade: PracticeGradeId
): { session: BattleSession; steps: PracticeTacticStep[] } {
	const { placements, profiles } = PRACTICE_SQUADS[grade];
	const steps: PracticeTacticStep[] = [];
	let sequence = 0;
	const press = (intents: BattleIntent[]) =>
		stepGame(
			state,
			{ ...IDLE, battleIntents: intents.map((intent) => ({ sequence: ++sequence, intent })) },
			1 / 60
		);

	state.mode = { kind: 'battle', session: createDeploymentSession('practice_spar', grade) };
	for (const { discipleId } of state.roster) {
		const cell = placements[discipleId];
		if (cell)
			press([
				{ type: 'selectDisciple', discipleId },
				{ type: 'clickCell', cell }
			]);
	}
	press([{ type: 'beginBattle' }]);

	for (let frame = 0; frame < 2000; frame += 1) {
		const session = state.mode.kind === 'battle' ? state.mode.session : null;
		if (session?.phase !== 'combat') throw new Error('The battle never began');
		if (session.result) return { session, steps };
		if (!battleActorCanAct(session)) {
			press([]);
			continue;
		}
		const { battle } = session;
		const actor = getTurnOrder(battle).activeId as DiscipleId;
		const intents = nextIntents(battle, actor, profiles[actor] ?? { archetype: 'aggressor' });
		steps.push({ round: battle.round, actor, intents });
		press(intents);
	}
	throw new Error('The battle never ended');
}

function nextIntents(
	battle: BattleState,
	actorId: DiscipleId,
	profile: BattleAiProfile
): BattleIntent[] {
	const [command] = planBattleTurn(battle, actorId, profile);
	// The controls end a turn only after an action.
	return command.type === 'endTurn' && !battle.hasActed
		? [{ type: 'guard' }]
		: commandIntents(battle, command);
}

function commandIntents(battle: BattleState, command: BattleCommand): BattleIntent[] {
	const actor = battle.fighters.find((fighter) => fighter.id === command.actorId)!;
	switch (command.type) {
		case 'move':
			return [{ type: 'moveMode' }, ...cursorPath(actor.cell, command.cell), { type: 'confirm' }];
		case 'useMove': {
			const slot = (['basic', 'technique', 'finisher'] as const).find(
				(candidate) => actor.moves[candidate].id === command.moveId
			)!;
			// Selecting a move puts the cursor on its first target.
			const start = getMoveTargets(battle, command.moveId)[0].aim;
			return [{ type: 'selectMove', slot }, ...cursorPath(start, command.aim), { type: 'confirm' }];
		}
		case 'endTurn': {
			const steps = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] } as const;
			const [dx, dz] = steps[command.facing];
			return [{ type: 'cursor', dx, dz }, { type: 'confirm' }];
		}
		case 'guard':
		case 'gatherQi':
			return [{ type: command.type }];
		case 'useItem':
			throw new Error('The planner never uses a pill');
	}
}

function cursorPath(from: { x: number; z: number }, to: { x: number; z: number }): BattleIntent[] {
	const along = (distance: number, dx: number, dz: number): BattleIntent[] =>
		Array.from({ length: Math.abs(distance) }, () => ({
			type: 'cursor',
			dx: dx * Math.sign(distance),
			dz: dz * Math.sign(distance)
		}));
	return [...along(to.x - from.x, 1, 0), ...along(to.z - from.z, 0, 1)];
}
