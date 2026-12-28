import { msg } from '$lib/i18n/message';
import { describe, expect, it } from 'vitest';
import {
	canUseArt,
	cloneRoster,
	DISCIPLES,
	ENCOUNTERS,
	EXTERNAL_ARTS,
	FULL_ROSTER,
	INTERNAL_ARTS,
	joinDisciple,
	parseRoster,
	type DiscipleId,
	type ExternalArtId
} from './battle';
import { equipArt } from './arts';
import { createInitialGameState, toHudSnapshot } from './state';
import { VILLAGERS } from './villageContent';

function fullSect() {
	const state = createInitialGameState();
	state.roster = cloneRoster(FULL_ROSTER);
	state.learnedArtIds = ['stone_palm'];
	return state;
}

const discipleIds = Object.keys(DISCIPLES) as DiscipleId[];
const externalArtIds = Object.keys(EXTERNAL_ARTS) as ExternalArtId[];

describe('weapon disciplines', () => {
	it('gives every disciple their own weapon and a starting art that fits it', () => {
		expect(
			Object.values(DISCIPLES).map(({ id, weaponId, template }) => [
				id,
				weaponId,
				template.externalArtId
			])
		).toEqual([
			['hero', 'sword', 'sect_sword_form'],
			['lu', 'sabre', 'flowing_water_sabre'],
			['mei', 'hidden_weapons', 'willow_darts'],
			['shi', 'staff', 'monk_staff'],
			['lan', 'palm', 'cotton_palm'],
			['tao', 'spear', 'vanguard_spear']
		]);
		for (const disciple of Object.values(DISCIPLES)) {
			expect(canUseArt(disciple.id, disciple.template.externalArtId), disciple.id).toBe(true);
		}
	});

	it('gives five disciples a second art of their own weapon, never equipped for them', () => {
		expect(Object.values(DISCIPLES).map(({ id, secondArtId }) => [id, secondArtId])).toEqual([
			['hero', 'pine_wind_sword'],
			['lu', 'breaking_sabre'],
			['mei', 'flying_locust_stones'],
			['shi', 'drifting_wind_staff'],
			['lan', undefined],
			['tao', 'wandering_dragon_spear']
		]);
		const secondArtIds = Object.values(DISCIPLES).flatMap(({ id, secondArtId }) => {
			if (!secondArtId) return [];
			expect(canUseArt(id, secondArtId), id).toBe(true);
			return [secondArtId];
		});

		const fielded = [
			...FULL_ROSTER,
			...discipleIds.flatMap((id) => joinDisciple([], id)),
			...Object.values(ENCOUNTERS).flatMap(({ enemies }) => enemies.map((enemy) => enemy.template))
		].map((entry) => entry.externalArtId);
		expect(fielded.filter((artId) => secondArtIds.includes(artId))).toEqual([]);
	});

	it('equips an external art only on the disciple who uses its weapon', () => {
		for (const discipleId of discipleIds) {
			for (const artId of externalArtIds) {
				const state = fullSect();
				const fits = DISCIPLES[discipleId].weaponId === EXTERNAL_ARTS[artId].weaponId;
				const before = structuredClone(state.roster);

				expect(equipArt(state, discipleId, artId).accepted, `${discipleId} ${artId}`).toBe(fits);
				if (!fits) expect(state.roster).toEqual(before);
			}
		}
		expect(equipArt(fullSect(), 'hero', 'stone_palm')).toEqual({
			accepted: false,
			message: msg('Only {name} can use {art}', { name: 'Sister Lan', art: 'Stone Palm' })
		});
	});

	it('keeps every internal art open to everyone', () => {
		for (const discipleId of discipleIds) {
			for (const internalArtId of ['sect_breathing', 'iron_body', 'flowing_cloud_steps'] as const) {
				expect(INTERNAL_ARTS[internalArtId]).toBeDefined();
				expect(equipArt(fullSect(), discipleId, internalArtId).accepted).toBe(true);
			}
		}
	});

	it('rejects a roster that puts an art on the wrong disciple', () => {
		const roster = cloneRoster(FULL_ROSTER);
		expect(parseRoster(roster)).toEqual(roster);
		expect(
			parseRoster(
				roster.map((entry) =>
					entry.discipleId === 'lu' ? { ...entry, externalArtId: 'sect_sword_form' } : entry
				)
			)
		).toBeNull();
	});

	it('fields Lu, Shi and Tao with their own starting art in their spars', () => {
		const spars = [
			['first_day_spar', 'lu'],
			['shi_spar', 'shi'],
			['tao_pair_spar', 'tao']
		] as const;
		for (const [encounterId, id] of spars) {
			expect(
				ENCOUNTERS[encounterId].enemies.find((enemy) => enemy.id === id)?.template.externalArtId
			).toBe(DISCIPLES[id].template.externalArtId);
		}
	});

	it('projects each weapon and names who an art is for, joined or not', () => {
		const state = createInitialGameState();
		state.learnedArtIds = ['stone_palm'];
		state.overlay = 'arts';
		const arts = toHudSnapshot(state).arts!;

		expect(arts.roster[0].weaponId).toBe('sword');
		expect(
			arts.library.external.map(({ artId, weaponId, user }) => [artId, weaponId, user])
		).toEqual([
			['sect_sword_form', 'sword', { discipleId: 'hero', name: 'Initiate' }],
			['pine_wind_sword', 'sword', { discipleId: 'hero', name: 'Initiate' }],
			['stone_palm', 'palm', { discipleId: 'lan', name: 'Sister Lan' }]
		]);
	});

	it('has every disciple in the village talk only about arts they can use', () => {
		const foreignArts = VILLAGERS.flatMap(({ discipleId, ambientLines }) =>
			discipleId
				? externalArtIds
						.filter((artId) => !canUseArt(discipleId, artId))
						.map((artId) => EXTERNAL_ARTS[artId].name)
						.filter((name) => ambientLines.some((line) => line.includes(name)))
						.map((name) => `${discipleId}: ${name}`)
				: []
		);

		expect(foreignArts).toEqual([]);
	});
});
