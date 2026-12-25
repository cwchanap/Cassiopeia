import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ENCOUNTERS } from '$lib/game/simulation/battle';
import { IS_OUTLINE, createCelLook } from './celLook';
import { createCharacterAnimator } from './characterAnimator';
import { OPPONENTS, PEOPLE, loadCharacters } from './characterModels';

vi.mock('$app/paths', () => ({ base: '' }));

class FakeBitmap {
	close = vi.fn();
}

/** A stand-in for the three kinds of file: one skinned body, the shared clips and the jian. */
function createFiles() {
	const geometry = new THREE.BoxGeometry();
	const count = geometry.getAttribute('position').count;
	geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
	geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
	const bitmap = new FakeBitmap();
	const texture = new THREE.Texture(bitmap as unknown as ImageBitmap);
	const material = new THREE.MeshStandardMaterial({ map: texture });
	const body = new THREE.SkinnedMesh(geometry, material);
	const bones = ['BoneRoot', 'R_Hand', 'Weapon_R'].map((name) => {
		const bone = new THREE.Bone();
		bone.name = name;
		return bone;
	});
	bones[0].add(bones[1]);
	bones[1].add(bones[2]);
	const initiate = new THREE.Group();
	initiate.add(body, bones[0]);
	body.bind(new THREE.Skeleton(bones));

	const blade = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
	blade.name = 'Jian';
	const jian = new THREE.Group();
	jian.add(blade);

	const clips = [new THREE.AnimationClip('idle', 1, [])];
	return {
		geometry,
		material,
		texture,
		bitmap,
		body,
		blade,
		clips,
		files: {
			initiate: { scene: initiate, animations: [] },
			animations: { scene: new THREE.Group(), animations: clips },
			jian: { scene: jian, animations: [] }
		}
	};
}

type FileName = keyof ReturnType<typeof createFiles>['files'];

/** Serves the stand-ins, failing the named ones, and holds every load until `serve` is called. */
function mockLoader(files: ReturnType<typeof createFiles>['files'], missing: string[] = []) {
	const pending: (() => void)[] = [];
	const loadAsync = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(
		(url) =>
			new Promise((resolve, reject) => {
				const name = url.split('/').at(-1)!.replace('.glb', '') as FileName;
				pending.push(() =>
					missing.includes(name) ? reject(new Error('404')) : resolve(files[name] as GLTF)
				);
			})
	);
	return { loadAsync, serve: () => pending.splice(0).forEach((settle) => settle()) };
}

/** An actor group holding its old body. */
function actor(): THREE.Group {
	const group = new THREE.Group();
	group.add(new THREE.Group());
	return group;
}

function skinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
	return root.getObjectsByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh[];
}

async function load(
	targets: Record<string, THREE.Group>,
	serve: () => void,
	onCharacter = vi.fn()
) {
	const status = vi.fn();
	const cel = createCelLook();
	const dispose = loadCharacters(new Map(Object.entries(targets)), cel, onCharacter, status);
	serve();
	await vi.waitFor(() => expect(status).toHaveBeenCalledOnce());
	return { dispose, status, onCharacter, cel };
}

const people = { ...PEOPLE };

beforeEach(() => vi.stubGlobal('ImageBitmap', FakeBitmap));

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	for (const id of Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]) delete PEOPLE[id];
	Object.assign(PEOPLE, people);
});

describe('the character map', () => {
	it('names only authored opponents', () => {
		const authored = Object.values(ENCOUNTERS).flatMap((encounter) =>
			encounter.enemies.map((enemy) => enemy.id)
		);

		expect(Object.keys(OPPONENTS).filter((id) => !authored.includes(id))).toEqual([]);
	});

	it('gives the Initiate a model', () => {
		expect(PEOPLE.hero).toEqual({ file: 'initiate' });
	});
});

describe('loadCharacters', () => {
	it('copies one file for two actors, each with its own bones over shared geometry', async () => {
		PEOPLE.lu = { file: 'initiate' };
		const fixture = createFiles();
		const { loadAsync, serve } = mockLoader(fixture.files);
		const targets = { hero: actor(), lu: actor(), mei: actor() };

		const { status, onCharacter, dispose } = await load(targets, serve);

		expect(status).toHaveBeenCalledWith('ready');
		expect(loadAsync.mock.calls.map(([url]) => url).sort()).toEqual([
			'/models/wuxia/characters/animations.glb',
			'/models/wuxia/characters/initiate.glb',
			'/models/wuxia/characters/jian.glb'
		]);
		const bodies = [targets.hero, targets.lu].map((group) => {
			const [oldBody, model] = group.children;
			expect(oldBody.visible).toBe(false);
			expect(model.visible).toBe(true);
			expect(onCharacter).toHaveBeenCalledWith(group, model, fixture.clips);
			const [body, ...others] = skinnedMeshes(model).filter((mesh) => !mesh.userData[IS_OUTLINE]);
			expect(others).toHaveLength(0);
			expect(body.geometry).toBe(fixture.geometry);
			expect(body.material).toBeInstanceOf(THREE.MeshToonMaterial);
			expect(body.castShadow && body.receiveShadow).toBe(true);
			expect(body.frustumCulled).toBe(false);
			// Dressed after copying, so the hull moves with this copy's bones.
			const [hull] = body.children as THREE.SkinnedMesh[];
			expect(hull.userData[IS_OUTLINE]).toBe(true);
			expect(hull.skeleton).toBe(body.skeleton);
			expect(body.skeleton.bones[2]).toBe(model.getObjectByName('Weapon_R'));
			const blade = model.getObjectByName('Weapon_R')!.getObjectByName('Jian') as THREE.Mesh;
			expect(blade.geometry).toBe(fixture.blade.geometry);
			expect(blade.castShadow && blade.receiveShadow).toBe(true);
			return body;
		});
		expect(bodies[0].skeleton).not.toBe(bodies[1].skeleton);
		expect(bodies[0].skeleton.bones[0]).not.toBe(bodies[1].skeleton.bones[0]);
		// The template is never dressed or armed, and an actor without a line keeps its body.
		expect(fixture.body.children).toHaveLength(0);
		expect(fixture.files.initiate.scene.getObjectByName('Jian')).toBeUndefined();
		expect(targets.mei.children).toHaveLength(1);
		expect(targets.mei.children[0].visible).toBe(true);
		dispose();
	});

	it('leaves an unarmed character empty handed, without needing the jian', async () => {
		delete PEOPLE.hero;
		PEOPLE.auntie_qin = { file: 'initiate', unarmed: true };
		const fixture = createFiles();
		const { loadAsync, serve } = mockLoader(fixture.files, ['jian']);
		const targets = { auntie_qin: actor() };

		const { status, dispose } = await load(targets, serve);

		expect(status).toHaveBeenCalledWith('ready');
		expect(loadAsync).toHaveBeenCalledTimes(2);
		const model = targets.auntie_qin.children[1];
		expect(model.getObjectByName('Weapon_R')!.children).toHaveLength(0);
		dispose();
	});

	it.each(['initiate', 'animations', 'jian'])(
		'keeps the old body without %s and still releases what did load',
		async (missing) => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const fixture = createFiles();
			const releases = {
				initiate: [fixture.geometry, fixture.material, fixture.texture].map((resource) =>
					vi.spyOn(resource, 'dispose')
				),
				jian: [fixture.blade.geometry, fixture.blade.material as THREE.Material].map((resource) =>
					vi.spyOn(resource, 'dispose')
				)
			};
			const { serve } = mockLoader(fixture.files, [missing]);
			const targets = { hero: actor() };

			const { status, onCharacter, dispose } = await load(targets, serve);

			expect(status).toHaveBeenCalledWith('fallback');
			expect(onCharacter).not.toHaveBeenCalled();
			expect(targets.hero.children).toHaveLength(1);
			expect(targets.hero.children[0].visible).toBe(true);
			expect(warn).toHaveBeenCalledOnce();
			dispose();
			dispose();
			for (const [file, spies] of Object.entries(releases)) {
				for (const release of spies) {
					expect(release).toHaveBeenCalledTimes(file === missing ? 0 : 1);
				}
			}
		}
	);

	it.each([
		['the model has no Weapon_R', true],
		['the shared clips are incomplete', false]
	])('keeps the old body, and still releases the copy, when %s', async (_, noHandPoint) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const release = vi.spyOn(THREE.Skeleton.prototype, 'dispose');
		const fixture = createFiles();
		if (noHandPoint) fixture.files.initiate.scene.getObjectByName('Weapon_R')!.name = 'Palm';
		const { serve } = mockLoader(fixture.files);
		const targets = { hero: actor() };
		// The stand-in file holds only `idle`, which the real animator has to refuse up front.
		const onCharacter = vi.fn((_group, model, clips) => {
			createCharacterAnimator(model, clips);
		});

		const { status, dispose } = await load(targets, serve, onCharacter);

		expect(status).toHaveBeenCalledWith('fallback');
		expect(targets.hero.children).toHaveLength(1);
		expect(targets.hero.children[0].visible).toBe(true);
		expect(warn).toHaveBeenCalledOnce();
		dispose();
		expect(release).toHaveBeenCalledOnce();
		expect(release.mock.contexts[0]).not.toBe(fixture.body.skeleton);
	});

	it.each([false, true])(
		'releases every resource once, including a late load: %s',
		async (late) => {
			const fixture = createFiles();
			const releases = [
				fixture.geometry,
				fixture.material,
				fixture.texture,
				fixture.blade.geometry,
				fixture.blade.material as THREE.Material
			].map((resource) => vi.spyOn(resource, 'dispose'));
			const { serve } = mockLoader(fixture.files);
			const targets = { hero: actor() };
			const status = vi.fn();
			const onCharacter = vi.fn();
			const dispose = loadCharacters(
				new Map(Object.entries(targets)),
				createCelLook(),
				onCharacter,
				status
			);
			if (late) dispose();
			serve();
			let instanceRelease: ReturnType<typeof vi.spyOn> | null = null;
			if (late) {
				await vi.waitFor(() => expect(releases[0]).toHaveBeenCalled());
			} else {
				await vi.waitFor(() => expect(status).toHaveBeenCalledWith('ready'));
				instanceRelease = vi.spyOn(skinnedMeshes(targets.hero)[0].skeleton, 'dispose');
			}

			dispose();
			dispose();

			for (const release of releases) expect(release).toHaveBeenCalledOnce();
			expect(fixture.bitmap.close).toHaveBeenCalledOnce();
			// Nothing of the loader's stays in the group, so the scene cannot release it a second time.
			expect(targets.hero.children).toHaveLength(1);
			if (instanceRelease) expect(instanceRelease).toHaveBeenCalledOnce();
			if (late) {
				expect(status).not.toHaveBeenCalled();
				expect(onCharacter).not.toHaveBeenCalled();
				// A load that lands after disposal is never dressed.
				expect(fixture.body.children).toHaveLength(0);
				expect(fixture.body.material).toBe(fixture.material);
			}
		}
	);
});
