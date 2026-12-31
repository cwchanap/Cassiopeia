import { english } from '$lib/i18n/testing';
import { describe, expect, it } from 'vitest';
import {
	cloneRoster,
	createBattle,
	createEncounterSetup,
	EXTERNAL_ARTS,
	FULL_ROSTER,
	INTERNAL_ARTS,
	movementBudget,
	type EncounterPlacements,
	type MasteryLevel
} from './battle';
import { createMoveDiagram } from './moveDiagrams';
import { createInitialGameState, toHudSnapshot } from './state';
import type { HudArtsSheet, HudMasteryLevel } from './types';

const PRACTICE_CELLS: EncounterPlacements = {
	hero: { x: 1, z: 2 },
	lu: { x: 1, z: 3 },
	mei: { x: 1, z: 4 },
	shi: { x: 2, z: 2 },
	lan: { x: 2, z: 3 },
	tao: { x: 2, z: 4 }
};

function fullRosterState() {
	const state = createInitialGameState();
	state.roster = cloneRoster(FULL_ROSTER);
	state.overlay = 'arts';
	return state;
}

describe('hud arts snapshot', () => {
	it('projects only while the arts overlay owns focus', () => {
		const state = createInitialGameState();
		expect(toHudSnapshot(state).arts).toBeNull();

		state.overlay = 'bag';
		expect(toHudSnapshot(state).arts).toBeNull();

		state.overlay = 'arts';
		const arts = toHudSnapshot(state).arts!;
		expect(arts.roster.map((card) => card.discipleId)).toEqual(['hero']);
		expect(arts.library.external.map(({ artId, isNew }) => [artId, isNew])).toEqual([
			['sect_sword_form', false],
			['pine_wind_sword', true]
		]);
		expect(arts.library.internal.map((entry) => entry.artId)).toEqual(['sect_breathing']);
		expect(arts.roster[0]).toMatchObject({
			name: 'Initiate',
			externalArtName: 'Sect Sword Form',
			internalArtName: 'Sect Breathing Method',
			sheet: { maxHealth: 110, maxQi: 100, power: 12, agility: 20, qiRegen: 10 }
		});
		expect(arts.roster[0].internalSheets.map((preview) => preview.artId)).toEqual([
			'sect_breathing'
		]);
	});

	it('groups the known library by category in catalog order with practitioners and New flags', () => {
		const library = toHudSnapshot(fullRosterState()).arts!.library;

		expect(library.external.map((entry) => entry.artId)).toEqual([
			'sect_sword_form',
			'pine_wind_sword',
			'flowing_water_sabre',
			'breaking_sabre',
			'willow_darts',
			'flying_locust_stones',
			'monk_staff',
			'drifting_wind_staff',
			'cotton_palm',
			'vanguard_spear',
			'wandering_dragon_spear'
		]);
		expect(library.internal.map((entry) => entry.artId)).toEqual([
			'sect_breathing',
			'iron_body',
			'flowing_cloud_steps'
		]);

		const sword = library.external[0];
		expect(sword.isNew).toBe(false);
		expect(sword.description).toBeTruthy();
		expect(sword.weaponId).toBe('sword');
		expect(sword.user).toEqual({ discipleId: 'hero', name: 'Initiate' });

		const willow = library.external.find((entry) => entry.artId === 'willow_darts')!;
		expect(willow.isNew).toBe(true);
		expect(willow.weaponId).toBe('hidden_weapons');
		expect(willow.user).toEqual({ discipleId: 'mei', name: 'Junior Sister Mei' });
		expect(willow.moves.map((move) => move.moveId)).toEqual([
			EXTERNAL_ARTS.willow_darts.moves.basic,
			EXTERNAL_ARTS.willow_darts.moves.technique,
			EXTERNAL_ARTS.willow_darts.moves.finisher
		]);
		for (const move of willow.moves) {
			expect(move.description).toBeTruthy();
			expect(move.diagram).toEqual(createMoveDiagram(move.targeting));
		}
		expect(english(willow.moves[1].description)).toBe(
			'Single target, range 4; 12 base damage, actual varies with combat modifiers; ' +
				'20 qi; Guard applies'
		);

		const iron = library.internal[1];
		expect(iron.isNew).toBe(true);
		expect(iron.description).toBeTruthy();
		expect(iron.practitioners).toEqual([
			{ discipleId: 'lu', name: 'Senior Brother Lu' },
			{ discipleId: 'shi', name: 'Brother Shi' }
		]);
	});

	it('selects move cards by external art without changing any sheet', () => {
		const state = fullRosterState();
		state.learnedArtIds.push('stone_palm');
		const lanBefore = toHudSnapshot(state).arts!.roster[4];

		state.roster[4] = { ...state.roster[4], externalArtId: 'stone_palm' };
		const after = toHudSnapshot(state).arts!;
		const lanAfter = after.roster[4];

		expect(lanAfter.externalArtName).toBe('Stone Palm');
		expect(lanAfter.sheet).toEqual(lanBefore.sheet);
		expect(lanAfter.internalSheets).toEqual(lanBefore.internalSheets);

		const palm = after.library.external.find((entry) => entry.artId === 'stone_palm')!;
		expect(palm.moves.map((move) => move.moveId)).toEqual([
			EXTERNAL_ARTS.stone_palm.moves.basic,
			EXTERNAL_ARTS.stone_palm.moves.technique,
			EXTERNAL_ARTS.stone_palm.moves.finisher
		]);
	});

	it('matches the next battle sheet for every joined disciple and known internal art', () => {
		const state = fullRosterState();
		const cards = toHudSnapshot(state).arts!.roster;

		expect(cards.flatMap((card) => card.internalSheets)).toHaveLength(18);

		for (const card of cards) {
			expect(card.sheet).toEqual(
				card.internalSheets.find((preview) => preview.artId === card.internalArtId)!.sheet
			);

			for (const preview of card.internalSheets) {
				const roster = state.roster.map((entry) =>
					entry.discipleId === card.discipleId
						? { ...entry, internalArtId: preview.artId }
						: { ...entry }
				);
				const setup = createEncounterSetup('practice_spar', PRACTICE_CELLS, roster, state.items);
				const fighter = createBattle(setup).state.fighters.find(
					(candidate) => candidate.id === card.discipleId
				)!;
				const passive = INTERNAL_ARTS[preview.artId];
				const expected: HudArtsSheet = {
					maxHealth: fighter.maxHealth,
					maxQi: fighter.maxQi,
					power: fighter.power,
					agility: fighter.agility,
					movement: movementBudget(fighter),
					qiRegen: passive.qiRegen,
					gatherBonus: passive.gatherBonus,
					damageTakenPercent: passive.damageTakenPercent,
					moveBonus: passive.moveBonus
				};

				expect(preview.sheet, `${card.discipleId} ${preview.artId}`).toEqual(expected);
			}
		}
	});

	it('shows every art at its level and what each level gives', () => {
		const state = fullRosterState();
		state.artMastery = { sect_sword_form: 5, iron_body: 10 };
		const { external, internal } = toHudSnapshot(state).arts!.library;
		const read = ({ levels }: { levels: HudMasteryLevel[] }) =>
			levels.map(({ level, cost, status, gain, milestone }) =>
				[level, cost, status, english(gain), milestone?.name, english(milestone?.effect ?? '')]
					.filter((part) => part !== undefined && part !== '')
					.join(' | ')
			);

		const [sword, pine] = external;
		expect([sword.level, pine.level]).toEqual([5, 1]);
		expect(read(sword)).toEqual([
			'1 | 0 | reached | All three moves, as written in the manual | Novice',
			'2 | 10 | reached | Damage +3%',
			'3 | 15 | reached | Damage +3%',
			'4 | 20 | reached | Damage +4% | Adept | Every move deals 10% more damage',
			'5 | 25 | reached | Damage +2%',
			'6 | 30 | next | Damage +2%',
			'7 | 40 | locked | Damage +2% | Master | Piercing Thrust reaches a third cell',
			'8 | 50 | locked | Damage +2%',
			'9 | 60 | locked | Damage +2%',
			'10 | 80 | locked | Damage +2% | Perfected | Sword Cut reaches a second cell'
		]);
		expect(pine.levels.slice(0, 3).map(({ status }) => status)).toEqual([
			'reached',
			'next',
			'locked'
		]);

		const iron = internal.find((entry) => entry.artId === 'iron_body')!;
		expect(read(iron)).toEqual([
			'1 | 0 | reached | The breathing, as written in the manual | Novice',
			'2 | 10 | reached | Max qi +3',
			'3 | 15 | reached | Max qi +3',
			'4 | 20 | reached | Max qi +4, qi regen +2 | Adept | Max qi +10, qi regen +2',
			'5 | 25 | reached | Max qi +2',
			'6 | 30 | reached | Max qi +2',
			'7 | 40 | reached | Max qi +2 | Master | Take 70% of the damage, not 80%',
			'8 | 50 | reached | Max qi +2',
			'9 | 60 | reached | Max qi +2',
			'10 | 80 | reached | Max qi +2 | Perfected | Take 65% of the damage, not 70%'
		]);
	});

	it('draws the moves as the sect performs them, with the cells the next milestone adds', () => {
		const moveAt = (level: MasteryLevel, index: number) => {
			const state = fullRosterState();
			state.artMastery = { sect_sword_form: level };
			const { damageBonusPercent, targeting, description, diagram } =
				toHudSnapshot(state).arts!.library.external[0].moves[index];
			return {
				damageBonusPercent,
				targeting,
				description: english(description),
				added: diagram.marks.flat().filter((mark) => mark === 'added').length
			};
		};
		expect(moveAt(1, 1)).toMatchObject({ damageBonusPercent: 0, added: 0 });
		// From Adept on, the milestone ahead is Master, also at the levels in between.
		for (const [level, percent] of [
			[4, 10],
			[6, 14]
		] as const) {
			expect(moveAt(level, 1)).toMatchObject({
				damageBonusPercent: percent,
				added: 1,
				description: `Line of 2; 17 base damage +${percent}%, actual varies with combat modifiers; 25 qi; Guard applies`
			});
		}
		expect(moveAt(7, 1)).toMatchObject({ targeting: { shape: 'line', length: 3 }, added: 0 });
		// Then Perfected: Sword Cut reaches a second cell .
		expect(moveAt(6, 0).added).toBe(0);
		expect(moveAt(7, 0).added).toBe(1);
		expect(moveAt(10, 0)).toMatchObject({ targeting: { shape: 'single', range: 2 }, added: 0 });
	});

	it('carries the share of drained qi that Cotton Palm gives back', () => {
		const returnsAt = (level: MasteryLevel) => {
			const state = fullRosterState();
			state.artMastery = { cotton_palm: level };
			return toHudSnapshot(state)
				.arts!.library.external.find(({ artId }) => artId === 'cotton_palm')!
				.moves.map(({ qiReturnPercent }) => qiReturnPercent);
		};
		expect(returnsAt(6)).toEqual([0, 0, 0]);
		expect(returnsAt(7)).toEqual([0, 50, 50]);
		expect(returnsAt(10)).toEqual([0, 100, 100]);
	});

	it('says how much of the drained qi a Cotton Palm Master gets', () => {
		const state = fullRosterState();
		state.artMastery = { cotton_palm: 7 };
		const palm = toHudSnapshot(state).arts!.library.external.find(
			(entry) => entry.artId === 'cotton_palm'
		)!;
		expect(english(palm.moves[1].description)).toContain(
			'drains 20 qi from each target and gains 50% of it'
		);
	});

	it('shows the next battle of a disciple with a raised internal art', () => {
		const state = fullRosterState();
		state.artMastery = { iron_body: 7 };
		const lu = toHudSnapshot(state).arts!.roster[1];
		expect(lu.sheet).toMatchObject({ maxQi: 86, qiRegen: 10, damageTakenPercent: 70 });
	});

	it('reuses the arts projection until one of its persistent inputs changes', () => {
		const state = fullRosterState();
		const first = toHudSnapshot(state).arts!;
		expect(toHudSnapshot(state).arts).toBe(first);

		state.seenArtIds.push('monk_staff');
		const seen = toHudSnapshot(state).arts!;
		expect(seen).not.toBe(first);
		expect(seen.library.external.find((entry) => entry.artId === 'monk_staff')?.isNew).toBe(false);
		expect(toHudSnapshot(state).arts).toBe(seen);

		state.artMastery = { monk_staff: 2 };
		const raised = toHudSnapshot(state).arts!;
		expect(raised).not.toBe(seen);

		state.items.equipment.weapon = 'tempered_practice_sword';
		const equipped = toHudSnapshot(state).arts!;
		expect(equipped).not.toBe(raised);
		expect(equipped.roster[0].sheet.power).toBe(first.roster[0].sheet.power + 2);
	});

	it('freezes the reusable projection away from authoritative state', () => {
		const state = fullRosterState();
		const rosterBefore = structuredClone(state.roster);
		const itemsBefore = structuredClone(state.items);
		const arts = toHudSnapshot(state).arts!;

		expect(Object.isFrozen(arts)).toBe(true);
		expect(Object.isFrozen(arts.roster)).toBe(true);
		expect(Object.isFrozen(arts.roster[0].sheet)).toBe(true);
		expect(Object.isFrozen(arts.library.external)).toBe(true);
		expect(Object.isFrozen(arts.library.internal[0].practitioners)).toBe(true);
		expect(() => {
			arts.roster[0].name = 'Changed';
		}).toThrow(TypeError);
		expect(() => {
			arts.library.internal[0].practitioners.push({ discipleId: 'tao', name: 'Changed' });
		}).toThrow(TypeError);

		expect(state.roster).toEqual(rosterBefore);
		expect(state.items).toEqual(itemsBefore);
		expect(toHudSnapshot(state).arts).toBe(arts);
	});
});
