import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { ExternalArtId } from '$lib/game/simulation/battle';
import { PLAYER_SPEED } from '$lib/game/simulation/world';
import { createCharacterAnimator, type CharacterFacts } from './characterAnimator';

/** The delivered clips' lengths in seconds. */
const DURATIONS = {
	idle: 3.43,
	walk: 0.63,
	dash: 0.67,
	strike_sword: 1.2,
	strike_staff: 1.2,
	strike_palm: 1,
	strike_dart: 0.97,
	guard: 1.6,
	hit: 0.9,
	defeated: 1.77
};
type Name = keyof typeof DURATIONS;
const NAMES = Object.keys(DURATIONS) as Name[];
const STEP = 0.01;

/** One bone whose x names the playing clip and whose y is how far through it the clip is. */
function rig(afterFrame: () => void = () => {}) {
	const model = new THREE.Group();
	const bone = new THREE.Object3D();
	bone.name = 'Hip';
	model.add(bone);
	const clips = NAMES.map((name, index) => {
		const duration = DURATIONS[name];
		const keys = [index + 1, 0, 0, index + 1, 1, 0];
		return new THREE.AnimationClip(name, duration, [
			new THREE.VectorKeyframeTrack('Hip.position', [0, duration], keys)
		]);
	});
	const animator = createCharacterAnimator(model, clips);
	const x = { value: 0 };
	/** Holds the facts for some seconds and returns the last heading. */
	const hold = (facts: CharacterFacts, seconds: number) => {
		let heading: number | null = null;
		for (let step = 0; step < Math.round(seconds / STEP); step += 1) {
			heading = animator.update(facts, STEP);
			afterFrame();
		}
		return heading;
	};
	/** The village hero, running at full speed or standing where the last run ended. */
	const roam = (
		seconds: number,
		speed: number,
		pose: CharacterFacts['pose'],
		dashCooldown: number
	) => {
		for (let step = 0; step < Math.round(seconds / STEP); step += 1) {
			x.value += speed * STEP;
			animator.update({ pose, roaming: { position: { x: x.value, z: 0 }, dashCooldown } }, STEP);
			afterFrame();
		}
	};
	return {
		animator,
		hold,
		walk(seconds: number, pose: CharacterFacts['pose'] = 'idle', dashCooldown = 0) {
			roam(seconds, PLAYER_SPEED, pose, dashCooldown);
		},
		stand(seconds: number) {
			roam(seconds, 0, 'idle', 0);
		},
		playing: () => NAMES[Math.round(bone.position.x) - 1],
		progress: () => bone.position.y,
		bone
	};
}

const idle: CharacterFacts = { pose: 'idle', art: 'sect_sword_form', health: 20 };
const strike: CharacterFacts = { ...idle, pose: 'strike' };
const hit: CharacterFacts = { ...idle, pose: 'hit', health: 15 };
const standing = (dashCooldown = 0): CharacterFacts => ({
	pose: 'idle',
	roaming: { position: { x: 0, z: 0 }, dashCooldown }
});

describe('clips', () => {
	it.each(NAMES)('refuses clips without %s up front', (missing) => {
		const clips = NAMES.filter((name) => name !== missing).map(
			(name) => new THREE.AnimationClip(name, 1, [])
		);

		expect(() => createCharacterAnimator(new THREE.Group(), clips)).toThrow(missing);
	});
});

describe('base clip', () => {
	it('idles, guards and walks, in the order defeated, walk, guard, idle', () => {
		const character = rig();
		character.hold(idle, 0.2);
		expect(character.playing()).toBe('idle');
		character.hold({ ...idle, pose: 'guard' }, 0.2);
		expect(character.playing()).toBe('guard');
		character.walk(0.3, 'guard');
		expect(character.playing()).toBe('walk');
		character.walk(0.3, 'defeated');
		expect(character.playing()).toBe('defeated');
	});

	it('runs the walk clip at the hero’s speed against the 4.7 m/s it was made for', () => {
		const character = rig();
		character.walk(0.3);
		const before = character.progress();

		character.walk(0.2);

		expect(character.progress() - before).toBeCloseTo(
			(0.2 * (PLAYER_SPEED / 4.7)) / DURATIONS.walk,
			2
		);
	});

	it('holds the last frame of defeated', () => {
		const character = rig();
		character.hold(idle, 0.1);

		character.hold({ ...idle, pose: 'defeated' }, 5);

		expect(character.playing()).toBe('defeated');
		expect(character.progress()).toBeCloseTo(1);
	});
});

describe('one-shot clips', () => {
	const strikes: [ExternalArtId, Name][] = [
		['sect_sword_form', 'strike_sword'],
		['breaking_sabre', 'strike_sword'],
		['stone_palm', 'strike_palm'],
		['monk_staff', 'strike_staff'],
		['wandering_dragon_spear', 'strike_staff'],
		['willow_darts', 'strike_dart']
	];
	const rows: [string, CharacterFacts, CharacterFacts, Name, number][] = [
		...strikes.map(([art, clip]): [string, CharacterFacts, CharacterFacts, Name, number] => [
			`a ${art} strike pose`,
			{ ...idle, art },
			{ ...strike, art },
			clip,
			0.45
		]),
		['a hit pose', idle, hit, 'hit', 0.35],
		['a battle move', idle, { ...idle, moving: true }, 'dash', 0.3],
		['a village dash', standing(0), standing(1.2), 'dash', 0.3]
	];

	it.each(rows)(
		'%s plays its clip to the end, fitted to its length',
		(_, from, to, clip, length) => {
			const character = rig();
			character.hold(from, 0.2);

			character.hold(to, 0.15);
			expect(character.playing()).toBe(clip);
			expect(character.progress()).toBeCloseTo(0.15 / length, 2);

			character.hold(to, length - 0.15);
			expect(character.playing()).toBe(clip);
			expect(character.progress()).toBeCloseTo(1, 2);

			character.hold(to, 0.15);
			expect(character.playing()).toBe('idle');
		}
	);

	it('crossfades instead of cutting', () => {
		const character = rig();
		character.hold(idle, 0.2);
		const from = character.bone.position.x;

		character.hold(hit, 0.05);

		const to = NAMES.indexOf('hit') + 1;
		expect(character.bone.position.x).toBeGreaterThan(from);
		expect(character.bone.position.x).toBeLessThan(to);
	});

	it('finishes a strike after the pose has returned to idle', () => {
		const character = rig();
		character.hold(idle, 0.2);
		character.hold(strike, 0.14);

		character.hold(idle, 0.25);

		expect(character.playing()).toBe('strike_sword');
		expect(character.progress()).toBeCloseTo(0.39 / 0.45, 1);
		character.hold(idle, 0.2);
		expect(character.playing()).toBe('idle');
	});

	it.each([
		['the pose came back', [idle, hit]],
		['health dropped under the same pose', [{ ...hit, health: 10 }]]
	])('restarts the hit clip on a second hit: %s', (_, after) => {
		const character = rig();
		character.hold(idle, 0.2);
		character.hold(hit, 0.2);

		for (const facts of after) character.hold(facts, 0.05);

		expect(character.playing()).toBe('hit');
		expect(character.progress()).toBeCloseTo(0.05 / 0.35, 1);
	});

	it('is replaced by a newer one, and by defeated', () => {
		const character = rig();
		character.hold(idle, 0.2);
		character.hold(strike, 0.2);
		character.hold(hit, 0.15);
		expect(character.playing()).toBe('hit');

		character.hold({ ...idle, pose: 'defeated' }, 0.15);
		expect(character.playing()).toBe('defeated');
	});
});

describe('blending', () => {
	it.each([1, 2, 3])('carries a run through a stop of %i frames without a jump', (frames) => {
		let previous: THREE.Vector3 | null = null;
		let largest = 0;
		const character = rig(() => {
			const { x, y } = character.bone.position;
			if (previous) largest = Math.max(largest, Math.abs(x - previous.x), Math.abs(y - previous.y));
			previous = character.bone.position.clone();
		});
		character.walk(0.3);
		previous = character.bone.position.clone();
		largest = 0;

		character.stand(frames * STEP);
		character.walk(0.1);

		// A tenth of the way from one clip to the other each frame, and no restart of the run.
		expect(largest).toBeLessThan(0.11);
	});

	it('keeps the total weight at one through quick changes', () => {
		const clipAction = vi.spyOn(THREE.AnimationMixer.prototype, 'clipAction');
		const character = rig(() => {
			const actions = new Set(
				clipAction.mock.results.map((result) => result.value as THREE.AnimationAction)
			);
			let total = 0;
			for (const action of actions) {
				if (action.isScheduled()) total += action.getEffectiveWeight();
			}
			expect(total).toBeCloseTo(1);
		});

		character.stand(0.2);
		character.walk(0.03);
		// A dash just after starting to run.
		character.walk(0.03, 'idle', 1.2);
		// A second hit while the first still plays, and another while it fades out.
		for (const facts of [hit, idle, hit, strike, idle, hit]) character.hold(facts, 0.02);
		for (const pose of ['defeated', 'guard', 'defeated', 'idle'] as const) {
			character.hold({ ...idle, pose }, 0.02);
		}
		character.hold(idle, 0.5);

		expect(character.playing()).toBe('idle');
		clipAction.mockRestore();
	});

	it('starts a one-shot over when it comes back while still fading out', () => {
		const character = rig();
		character.hold(idle, 0.2);
		character.hold(hit, 0.3);
		character.hold(strike, 0.02);

		character.hold(idle, 0.01);
		character.hold(hit, 0.2);

		expect(character.playing()).toBe('hit');
		expect(character.progress()).toBeCloseTo(0.2 / 0.35, 1);
	});
});

describe('strike heading', () => {
	const north = Math.PI;
	const waiting: CharacterFacts = { ...idle, aim: north };

	it('holds the aim seen while the attack waited, from the first strike frame to the end', () => {
		const character = rig();
		expect(character.hold(waiting, 0.14)).toBeNull();

		expect(character.animator.update(strike, STEP)).toBe(north);
		expect(character.hold(idle, 0.44)).toBe(north);

		expect(character.hold(idle, 0.02)).toBeNull();
	});

	it('is dropped by a hit, a defeat or a reset, and never reused', () => {
		for (const cut of [hit, { ...idle, pose: 'defeated' } as CharacterFacts, null]) {
			const character = rig();
			character.hold(waiting, 0.14);
			character.hold(strike, 0.1);

			if (cut) expect(character.animator.update(cut, STEP)).toBeNull();
			else character.animator.reset();

			expect(character.hold(idle, 0.02)).toBeNull();
			expect(character.hold(strike, 0.1)).toBeNull();
		}
	});
});

describe('time and memory', () => {
	it('changes nothing in zero time', () => {
		const character = rig();
		character.hold({ ...idle, aim: 1 }, 0.14);
		character.hold(strike, 0.1);
		const before = character.bone.position.clone();

		expect(character.animator.update(hit, 0)).toBe(1);

		expect(character.bone.position.equals(before)).toBe(true);
		character.hold(strike, 0.1);
		expect(character.playing()).toBe('strike_sword');
	});

	it('shows the base clip at once on a fresh character, even in zero time', () => {
		const character = rig();

		character.animator.update({ ...idle, pose: 'guard' }, 0);

		expect(character.playing()).toBe('guard');
		expect(character.bone.position.x).toBe(NAMES.indexOf('guard') + 1);
	});

	it('goes straight back to the base clip on reset, and the first frame after never walks', () => {
		const character = rig();
		character.walk(0.2);
		character.hold(idle, 0.2);
		character.hold(strike, 0.1);

		character.animator.reset();
		character.animator.update(
			{ pose: 'idle', roaming: { position: { x: 40, z: 0 }, dashCooldown: 1 } },
			STEP
		);

		expect(character.playing()).toBe('idle');
		expect(character.bone.position.x).toBe(NAMES.indexOf('idle') + 1);
	});
});
