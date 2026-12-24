import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { base } from '$app/paths';
import type { DiscipleId } from '$lib/game/simulation/battle';
import type { VillagerId } from '$lib/game/simulation/types';
import type { CelLook } from './celLook';
import { collectGpuResources } from './gpuResources';

export type CharacterModel = {
	/** File name, without `.glb`, under `static/models/wuxia/characters/`. */
	file: string;
	/** Holds no jian. For the people who never fight. */
	unarmed?: boolean;
};

/** Villagers who never fight. The others share their disciple's actor, so `DiscipleId` names them. */
export type BystanderId = Extract<
	VillagerId,
	'elder_shen' | 'auntie_qin' | 'old_zhu' | 'peddler_wei'
>;

/** Who has a model of their own: one line and one file. Anyone else keeps the old body. */
export const PEOPLE: Partial<Record<DiscipleId | BystanderId, CharacterModel>> = {
	hero: { file: 'initiate' }
};
/** Opponent ids are plain strings in the simulation; the spec checks them against the encounters. */
export const OPPONENTS: Partial<Record<string, CharacterModel>> = {};

/**
 * Loads a model for every target that has one and puts it in the target's group in place of the
 * old body. Reports `fallback` if any of them had to keep the old body. Returns the release.
 */
export function loadCharacters(
	targets: ReadonlyMap<string, THREE.Group>,
	cel: CelLook,
	onCharacter: (group: THREE.Group, model: THREE.Object3D, clips: THREE.AnimationClip[]) => void,
	onStatus: (status: 'ready' | 'fallback') => void
): () => void {
	let disposed = false;
	const loader = new GLTFLoader();
	const files = new Map<string, Promise<GLTF>>();
	const releases: (() => void)[] = [];
	const instances: THREE.Object3D[] = [];
	const skeletons = new Set<THREE.Skeleton>();
	const models: Partial<Record<string, CharacterModel>> = { ...OPPONENTS, ...PEOPLE };

	function load(name: string): Promise<GLTF> {
		let file = files.get(name);
		if (!file) {
			file = loader.loadAsync(`${base}/models/wuxia/characters/${name}.glb`).then((gltf) => {
				gltf.scene.traverse((object) => {
					if (!(object instanceof THREE.Mesh)) return;
					object.castShadow = object.receiveShadow = true;
					// Skinned bounds are measured once and go stale, for example when a body falls.
					if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false;
				});
				const { release } = collectGpuResources(gltf.scene);
				if (disposed) release();
				else releases.push(release);
				return gltf;
			});
			files.set(name, file);
		}
		return file;
	}

	/** Resolves false when the actor has to keep the old body. */
	async function replaceBody(
		id: string,
		group: THREE.Group,
		{ file, unarmed }: CharacterModel
	): Promise<boolean> {
		try {
			const [character, animations, jian] = await Promise.all([
				load(file),
				load('animations'),
				unarmed ? null : load('jian')
			]);
			if (disposed) return false;
			// Copy the raw model, arm the copy and only then dress it: copying a dressed model would
			// give its outline hulls skeletons of their own.
			const model = clone(character.scene);
			model.traverse((object) => {
				if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
			});
			if (jian) model.getObjectByName('Weapon_R')!.add(jian.scene.clone());
			cel.dress(model);
			onCharacter(group, model, animations.animations);
			// Last, so that a failure above leaves the old body as it was.
			for (const child of group.children) child.visible = false;
			group.add(model);
			instances.push(model);
			return true;
		} catch (error) {
			if (!disposed) console.warn(`The ${id} model could not load; keeping the old body.`, error);
			return false;
		}
	}

	void Promise.all(
		[...targets].flatMap(([id, group]) => {
			const character = models[id];
			return character ? [replaceBody(id, group, character)] : [];
		})
	).then((replaced) => {
		if (!disposed) onStatus(replaced.every(Boolean) ? 'ready' : 'fallback');
	});

	return () => {
		if (disposed) return;
		disposed = true;
		for (const model of instances) model.removeFromParent();
		for (const skeleton of skeletons) skeleton.dispose();
		for (const release of releases) release();
	};
}
