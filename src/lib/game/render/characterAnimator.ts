import * as THREE from 'three';
import type { ExternalArtId } from '$lib/game/simulation/battle';
import type { BattlePose, Vec2 } from '$lib/game/simulation/types';
import { PLAYER_SPEED } from '$lib/game/simulation/world';

/** Screen seconds of each one-shot; clips are sped up or slowed down to fit. */
const LENGTHS = { strike: 0.45, hit: 0.35, dash: 0.3 };
const FADE = 0.1;
/** `walk` is a run that covers 4.7 m/s at normal speed. */
const WALK_RATE = PLAYER_SPEED / 4.7;

const STRIKES = {
	sect_sword_form: 'strike_sword',
	pine_wind_sword: 'strike_sword',
	flowing_water_sabre: 'strike_sword',
	breaking_sabre: 'strike_sword',
	willow_darts: 'strike_dart',
	flying_locust_stones: 'strike_dart',
	monk_staff: 'strike_staff',
	drifting_wind_staff: 'strike_staff',
	stone_palm: 'strike_palm',
	cotton_palm: 'strike_palm',
	vanguard_spear: 'strike_staff',
	wandering_dragon_spear: 'strike_staff'
} as const satisfies Record<ExternalArtId, string>;

const CLIPS = [
	'idle',
	'walk',
	'guard',
	'defeated',
	'dash',
	'hit',
	...Object.values(STRIKES)
] as const;
type ClipName = (typeof CLIPS)[number];

/** What the scene knows about one character in one frame. */
export type CharacterFacts = {
	pose: BattlePose;
	/** Combat: the equipped external art, which picks the strike. */
	art?: ExternalArtId;
	/** Combat: a drop while the pose is still `hit` is another hit. */
	health?: number;
	/** Combat: this character's battle move is playing. */
	moving?: boolean;
	/** Combat: heading to the target of this character's attack that waits to play. */
	aim?: number;
	/** The village hero only: walking and dashing are read from how these change. */
	roaming?: { position: Vec2; dashCooldown: number };
};

export type CharacterAnimator = {
	/** Advances the clips; zero time changes nothing. Returns the heading a strike holds. */
	update(facts: CharacterFacts, deltaTime: number): number | null;
	/** Forgets everything that happened, for a new battle session. */
	reset(): void;
	dispose(): void;
};

/**
 * Chooses the clip for one character. A looped or held base clip follows the current state, and a
 * one-shot starts when something begins and plays to its end over it, because battle poses are
 * gone long before a swing is. Throws without the full set of clips, so that the loader keeps the
 * old body instead of the game stopping on the first missing one.
 */
export function createCharacterAnimator(
	model: THREE.Object3D,
	clips: THREE.AnimationClip[]
): CharacterAnimator {
	for (const name of CLIPS) {
		if (!THREE.AnimationClip.findByName(clips, name)) throw new Error(`No ${name} clip.`);
	}
	const mixer = new THREE.AnimationMixer(model);
	let current: THREE.AnimationAction | null = null;
	/** The previous frame's facts, kept as passed: the caller never changes them afterwards. */
	let last: CharacterFacts | null = null;
	/** Every action still on screen, with its weight when the current one started. */
	const weights = new Map<THREE.AnimationAction, number>();
	/** Progress of the blend into the current action, up to 1. */
	let blend = 0;
	/** Seconds left of the running one-shot. */
	let remaining = 0;
	let aim: number | null = null;
	let heading: number | null = null;

	/** A `seconds` length makes a one-shot of the clip. */
	function play(name: ClipName, seconds?: number): void {
		const clip = THREE.AnimationClip.findByName(clips, name)!;
		const next = mixer.clipAction(clip);
		const once = seconds !== undefined || name === 'defeated';
		const live = weights.has(next);
		if (!live) next.weight = current ? 0 : 1;
		// A looped clip that is still fading out carries on instead of starting over.
		if (!live || once) next.reset();
		next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
		next.clampWhenFinished = once;
		next.timeScale = seconds ? clip.duration / seconds : name === 'walk' ? WALK_RATE : 1;
		next.play();
		// Blend from what is on screen now, which may be the middle of another blend.
		for (const action of [...weights.keys(), next]) weights.set(action, action.weight);
		blend = 0;
		current = next;
	}

	return {
		update(facts, deltaTime) {
			if (deltaTime <= 0 && current) return heading;
			const before = last;
			const { roaming } = facts;
			last = facts;
			aim = facts.aim ?? aim;

			const defeated = facts.pose === 'defeated';
			if (defeated) remaining = 0;
			const started = before && !defeated ? startedOneShot(before, facts) : null;
			if (started) {
				remaining = LENGTHS[started];
				heading = started === 'strike' ? aim : null;
				if (started === 'strike') aim = null;
				play(started === 'strike' ? STRIKES[facts.art!] : started, LENGTHS[started]);
			} else if (remaining <= 1e-6) {
				heading = null;
				const walking =
					roaming !== undefined &&
					before?.roaming !== undefined &&
					Math.hypot(
						roaming.position.x - before.roaming.position.x,
						roaming.position.z - before.roaming.position.z
					) > 0.001;
				const base = defeated
					? 'defeated'
					: walking
						? 'walk'
						: facts.pose === 'guard'
							? 'guard'
							: 'idle';
				if (current?.getClip().name !== base) play(base);
			}
			remaining -= deltaTime;
			blend = Math.min(blend + deltaTime / FADE, 1);
			for (const [action, from] of weights) {
				action.weight = THREE.MathUtils.lerp(from, action === current ? 1 : 0, blend);
				if (action.weight > 0) continue;
				action.stop();
				weights.delete(action);
			}
			mixer.update(deltaTime);
			return heading;
		},
		reset() {
			mixer.stopAllAction();
			weights.clear();
			current = last = aim = heading = null;
			remaining = 0;
		},
		dispose() {
			mixer.stopAllAction();
			mixer.uncacheRoot(model);
		}
	};
}

/** The one-shot that begins between two frames, if any. */
function startedOneShot(before: CharacterFacts, now: CharacterFacts): keyof typeof LENGTHS | null {
	if (now.pose === 'strike' && before.pose !== 'strike' && now.art) return 'strike';
	const hurtAgain = (now.health ?? 0) < (before.health ?? 0);
	if (now.pose === 'hit' && (before.pose !== 'hit' || hurtAgain)) return 'hit';
	if (now.moving && !before.moving) return 'dash';
	if (now.roaming && before.roaming && now.roaming.dashCooldown > before.roaming.dashCooldown) {
		return 'dash';
	}
	return null;
}
