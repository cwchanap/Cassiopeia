import { msg } from '$lib/i18n/message';
import { describe, expect, it } from 'vitest';
import { cloneRoster, ENCOUNTERS, EXTERNAL_ARTS, FULL_ROSTER, joinDisciple } from './battle';
import { equipArt, inspectArt, isNewArt, knownArts, readManual } from './arts';
import { grantItem } from './items';
import { createInitialGameState } from './state';
import type { ArtId, ItemId } from './types';

describe('arts progression', () => {
	it('starts the fresh hero with no learned arts and both sword arts known', () => {
		const state = createInitialGameState();
		const known = knownArts(state.roster, state.learnedArtIds);

		expect(state.learnedArtIds).toEqual([]);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		expect([...known]).toEqual(['sect_sword_form', 'pine_wind_sword', 'sect_breathing']);
		expect(isNewArt('sect_sword_form', known, state.seenArtIds)).toBe(false);
		expect(isNewArt('sect_breathing', known, state.seenArtIds)).toBe(false);
	});

	it('adds a joining disciple starting arts as New without changing learned or seen', () => {
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);

		const known = knownArts(state.roster, state.learnedArtIds);

		expect([...known]).toEqual([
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
			'wandering_dragon_spear',
			'sect_breathing',
			'iron_body',
			'flowing_cloud_steps'
		]);
		expect(isNewArt('iron_body', known, state.seenArtIds)).toBe(true);
		expect(isNewArt('willow_darts', known, state.seenArtIds)).toBe(true);
		expect(isNewArt('sect_sword_form', known, state.seenArtIds)).toBe(false);
		expect(state.learnedArtIds).toEqual([]);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
	});

	it.each([
		['lu', ['flowing_water_sabre', 'breaking_sabre']],
		['mei', ['willow_darts', 'flying_locust_stones']],
		['shi', ['monk_staff', 'drifting_wind_staff']],
		['lan', ['cotton_palm']],
		['tao', ['vanguard_spear', 'wandering_dragon_spear']]
	] as const)('knows %s external arts as New the moment they join', (discipleId, arts) => {
		const state = createInitialGameState();
		const before = knownArts(state.roster, state.learnedArtIds);
		state.roster = joinDisciple(state.roster, discipleId);
		const known = knownArts(state.roster, state.learnedArtIds);

		const added = [...known].filter((artId) => !before.has(artId) && artId in EXTERNAL_ARTS);
		expect(added).toEqual(arts);
		for (const artId of added) {
			expect(isNewArt(artId, known, state.seenArtIds), artId).toBe(true);
		}
	});

	it('badges the hero second art as New in a new game until it is inspected', () => {
		const state = createInitialGameState();
		const known = knownArts(state.roster, state.learnedArtIds);
		expect(isNewArt('pine_wind_sword', known, state.seenArtIds)).toBe(true);
		expect(state.roster[0].externalArtId).toBe('sect_sword_form');

		expect(inspectArt(state, 'pine_wind_sword').accepted).toBe(true);

		expect(isNewArt('pine_wind_sword', known, state.seenArtIds)).toBe(false);
		expect(state.learnedArtIds).toEqual([]);
	});

	it('does not know enemy arts or unjoined disciples starting arts', () => {
		const state = createInitialGameState();
		const known = knownArts(state.roster, state.learnedArtIds);

		// Three practice enemies field Stone Palm; no disciple starts with it.
		expect(ENCOUNTERS.practice_spar.enemies.map((enemy) => enemy.template.externalArtId)).toContain(
			'stone_palm'
		);
		expect(known.has('stone_palm')).toBe(false);
		expect(known.has('willow_darts')).toBe(false);
		expect(known.has('flying_locust_stones')).toBe(false);
		expect(known.has('breaking_sabre')).toBe(false);
		expect(known.has('monk_staff')).toBe(false);
		expect(known.has('iron_body')).toBe(false);
		expect(known.has('flowing_cloud_steps')).toBe(false);
	});

	it('keeps a shared art once in stable catalog order and dedupes learned IDs', () => {
		const known = [
			...knownArts(cloneRoster(FULL_ROSTER), ['iron_body', 'iron_body', 'elder_fist' as ArtId])
		];

		expect(known.filter((artId) => artId === 'sect_sword_form')).toHaveLength(1);
		expect(known).toEqual([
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
			'wandering_dragon_spear',
			'sect_breathing',
			'iron_body',
			'flowing_cloud_steps'
		]);

		const learnedOnly = [
			...knownArts(createInitialGameState().roster, ['willow_darts', 'iron_body'])
		];
		expect(learnedOnly).toEqual([
			'sect_sword_form',
			'pine_wind_sword',
			'willow_darts',
			'sect_breathing',
			'iron_body'
		]);
	});

	it('keeps starting and learned arts known without any equipped user', () => {
		const state = createInitialGameState();
		state.learnedArtIds = ['stone_palm', 'iron_body'];
		state.roster = [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'iron_body' },
			{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'iron_body' }
		];

		const known = knownArts(state.roster, state.learnedArtIds);

		// Starting arts stay known though Lan's slots both field learned arts.
		expect(known.has('cotton_palm')).toBe(true);
		expect(known.has('flowing_cloud_steps')).toBe(true);
		expect(known.has('sect_breathing')).toBe(true);
		expect(known.has('stone_palm')).toBe(true);
		expect(known.has('iron_body')).toBe(true);
	});

	it('rejects unknown, absent, nonmanual and already-known reads without changing progress', () => {
		const state = createInitialGameState();

		expect(readManual(state, 'manual_missing' as ItemId).accepted).toBe(false);
		expect(readManual(state, 'manual_stone_palm').accepted).toBe(false);
		expect(readManual(state, 'training_sword').accepted).toBe(false);
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.learnedArtIds).toEqual([]);

		grantItem(state.items, 'manual_stone_palm', 1);
		state.learnedArtIds.push('stone_palm');
		expect(readManual(state, 'manual_stone_palm').accepted).toBe(false);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.learnedArtIds).toEqual(['stone_palm']);
	});

	it('consumes exactly one copy per read and keeps the extra on a duplicate', () => {
		const state = createInitialGameState();
		grantItem(state.items, 'manual_stone_palm', 2);

		expect(readManual(state, 'manual_stone_palm').accepted).toBe(true);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.learnedArtIds).toEqual(['stone_palm']);

		expect(readManual(state, 'manual_stone_palm').accepted).toBe(false);
		expect(state.items.inventory.manual_stone_palm).toBe(1);
		expect(state.learnedArtIds).toEqual(['stone_palm']);
	});

	it('learns the art without equipping it and deletes the last copy', () => {
		const state = createInitialGameState();
		grantItem(state.items, 'manual_stone_palm', 1);
		const rosterBefore = structuredClone(state.roster);

		expect(readManual(state, 'manual_stone_palm').accepted).toBe(true);

		expect(state.learnedArtIds).toEqual(['stone_palm']);
		expect(state.items.inventory.manual_stone_palm).toBeUndefined();
		expect(state.roster).toEqual(rosterBefore);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		const known = knownArts(state.roster, state.learnedArtIds);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(true);
	});

	it('equips into exactly the matching slot and preserves the other', () => {
		const state = createInitialGameState();
		state.learnedArtIds.push('stone_palm');
		state.roster = joinDisciple(state.roster, 'lan');

		expect(equipArt(state, 'lan', 'stone_palm').accepted).toBe(true);
		expect(state.roster).toEqual([
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'flowing_cloud_steps' }
		]);

		state.roster = cloneRoster(FULL_ROSTER);
		expect(equipArt(state, 'hero', 'iron_body').accepted).toBe(true);
		expect(state.roster[0]).toEqual({
			discipleId: 'hero',
			externalArtId: 'sect_sword_form',
			internalArtId: 'iron_body'
		});
	});

	it('rejects unknown arts, unlearned arts and unjoined disciples without changing the roster', () => {
		const state = createInitialGameState();
		const before = structuredClone(state.roster);

		expect(equipArt(state, 'hero', 'shadow_fist' as ArtId).accepted).toBe(false);
		expect(equipArt(state, 'hero', 'stone_palm').accepted).toBe(false);
		expect(equipArt(state, 'lu', 'sect_sword_form')).toEqual({
			accepted: false,
			message: msg('{name} has not joined the sect', { name: 'Senior Brother Lu' })
		});
		expect(state.roster).toEqual(before);
	});

	it('rejects equipping a same-art no-op when the art is not in the derived library', () => {
		const state = createInitialGameState();
		// Save v4 rejects this inconsistent roster; the command contract still requires knowledge.
		state.roster = [
			{ discipleId: 'hero', externalArtId: 'sect_sword_form', internalArtId: 'sect_breathing' },
			{ discipleId: 'lan', externalArtId: 'stone_palm', internalArtId: 'flowing_cloud_steps' }
		];
		const before = structuredClone(state.roster);

		expect(equipArt(state, 'lan', 'stone_palm').accepted).toBe(false);
		expect(state.roster).toEqual(before);
	});

	it('treats equipping the current art as a harmless no-op', () => {
		const state = createInitialGameState();
		const entry = state.roster[0];

		expect(equipArt(state, 'hero', 'sect_sword_form').accepted).toBe(true);
		expect(state.roster[0]).toBe(entry);
	});

	it('marks a known art seen once and rejects unknown or unlearned inspections', () => {
		const state = createInitialGameState();
		state.learnedArtIds.push('stone_palm');
		const known = knownArts(state.roster, state.learnedArtIds);

		expect(inspectArt(state, 'shadow_fist' as ArtId).accepted).toBe(false);
		expect(inspectArt(state, 'iron_body').accepted).toBe(false);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing']);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(true);

		expect(inspectArt(state, 'stone_palm').accepted).toBe(true);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
		expect(isNewArt('stone_palm', known, state.seenArtIds)).toBe(false);

		expect(inspectArt(state, 'stone_palm').accepted).toBe(true);
		expect(state.seenArtIds).toEqual(['sect_sword_form', 'sect_breathing', 'stone_palm']);
	});
});
