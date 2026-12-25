import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { createInitialGameState } from '$lib/game/simulation/state';
import type {
	BattleIntent,
	BattleSession,
	DashEffect,
	GameState
} from '$lib/game/simulation/types';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	BAMBOO_SHRINE_GROVE_TERRAIN,
	boardFrame,
	cloneRoster,
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	FULL_ROSTER,
	ENCOUNTERS,
	getMoveTargets,
	getReachableCells,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions,
	SECT_TRAINING_YARD_BOARD,
	type ReachableCell
} from '$lib/game/simulation/battle';
import {
	createBattleSession,
	refreshBattleOverlay,
	selectBattle,
	stepBattleSession
} from '$lib/game/simulation/battleSession';
import { createDeploymentSession } from '$lib/game/simulation/deployment';
import { PRACTICE_DEPLOYMENT } from '$lib/game/simulation/practiceTactic';
import {
	DASH_MARKERS,
	getVillager,
	MEI_DART_POINTS,
	QUEST_STEPS,
	SHRINE_BELL
} from '$lib/game/simulation/villageContent';
import { IS_OUTLINE, createCelLook, type CelLook } from './celLook';
import { PEOPLE } from './characterModels';
import { IS_INK, PLAYER_RENDER_ORDER } from './inkSilhouette';
import {
	BATTLE_HEAD_ANCHOR_HEIGHT,
	battleCameraFocus,
	cameraFollowFactor,
	computeWuxiaCameraPose,
	followCameraPose,
	projectWorldToScreen,
	type WuxiaViewport
} from './camera';
import type { AssetTargets } from './wuxiaAssets';
import {
	cloneVillagerModel,
	createDashMarkers,
	createShrineBell,
	createVillagerActor,
	createWuxiaScene,
	syncEffects,
	syncMarkers
} from './createWuxiaScene';

// A non-HUD inset fixture: the scene test only proves the injected callback is used.
const TEST_BATTLE_INSETS = {
	left: 0,
	top: 150,
	right: 300,
	bottom: 220,
	headroom: 60,
	markerMargin: 12
};

// A legal five-fighter bandits deployment; Sister Lan stays in reserve.
const BANDITS_PLACEMENTS = {
	hero: { x: 4, z: 1 },
	lu: { x: 3, z: 1 },
	mei: { x: 5, z: 1 },
	shi: { x: 6, z: 1 },
	tao: { x: 4, z: 2 }
};

const rendererMocks = vi.hoisted(() => {
	class FakeCanvas {
		width = 0;
		height = 0;
		clientWidth = 0;
		clientHeight = 0;
		className = '';
		dataset: Record<string, string> = {};
		removed = false;
		remove() {
			this.removed = true;
		}
	}
	class FakeWebGLRenderer {
		domElement = new FakeCanvas();
		shadowMap = { enabled: false, type: 0 };
		outputColorSpace = '';
		toneMapping = 0;
		toneMappingExposure = 1;
		renderCalls: Array<{ scene: object; camera: object }> = [];
		disposed = false;
		contextLost = false;
		private pixelRatio = 1;
		setPixelRatio(value: number) {
			this.pixelRatio = value;
		}
		getPixelRatio() {
			return this.pixelRatio;
		}
		setSize(width: number, height: number) {
			this.domElement.width = Math.floor(width * this.pixelRatio);
			this.domElement.height = Math.floor(height * this.pixelRatio);
			this.domElement.clientWidth = width;
			this.domElement.clientHeight = height;
		}
		render(scene: object, camera: object) {
			this.renderCalls.push({ scene, camera });
		}
		dispose() {
			this.disposed = true;
		}
		forceContextLoss() {
			this.contextLost = true;
		}
	}
	const instances: FakeWebGLRenderer[] = [];
	class RegisteredFakeWebGLRenderer extends FakeWebGLRenderer {
		constructor() {
			super();
			instances.push(this);
		}
	}
	return { FakeWebGLRenderer: RegisteredFakeWebGLRenderer, instances };
});

vi.mock('three', async (importOriginal) => {
	const actual = await importOriginal<typeof import('three')>();
	return { ...actual, WebGLRenderer: rendererMocks.FakeWebGLRenderer };
});

const loaderMock = vi.hoisted(() => ({ loadWuxiaAssets: vi.fn() }));
vi.mock('./wuxiaAssets', () => loaderMock);

function testResources() {
	return {
		geometries: [] as THREE.BufferGeometry[],
		materials: [] as THREE.Material[],
		cel: createCelLook()
	};
}

describe('syncEffects', () => {
	test('disposes an expired effect geometry and material immediately', () => {
		const scene = new THREE.Scene();
		const resources = testResources();
		const meshes = new Map<number, THREE.Mesh>();
		const effect: DashEffect = {
			id: 7,
			position: { x: 1, z: 2 },
			age: 0
		};

		syncEffects([effect], meshes, resources, scene);
		const mesh = meshes.get(effect.id);

		expect(mesh).toBeDefined();
		if (!mesh) throw new Error('Expected an effect mesh');
		expect(scene.children).toContain(mesh);
		expect(resources.geometries).toHaveLength(0);
		expect(resources.materials).toHaveLength(0);

		let geometryDisposed = false;
		let materialDisposed = false;
		mesh.geometry.addEventListener('dispose', () => {
			geometryDisposed = true;
		});
		(mesh.material as THREE.Material).addEventListener('dispose', () => {
			materialDisposed = true;
		});

		syncEffects([], meshes, resources, scene);

		expect(meshes.size).toBe(0);
		expect(scene.children).not.toContain(mesh);
		expect(geometryDisposed).toBe(true);
		expect(materialDisposed).toBe(true);
	});
});

describe('dash markers', () => {
	test('creates one registered mesh at each content marker position', () => {
		const resources = testResources();
		const idle = new THREE.MeshStandardMaterial();

		const markers = createDashMarkers(resources, idle);

		expect(markers).toHaveLength(DASH_MARKERS.length);
		for (const [index, marker] of markers.entries()) {
			expect(marker.position.x).toBeCloseTo(DASH_MARKERS[index].x);
			expect(marker.position.z).toBeCloseTo(DASH_MARKERS[index].z);
			expect(marker.material).toBe(idle);
		}
		expect(resources.geometries).toHaveLength(1);
	});

	test('highlights only the next marker while the step is active', () => {
		const resources = testResources();
		const idle = new THREE.MeshStandardMaterial();
		const active = new THREE.MeshStandardMaterial();
		const markers = createDashMarkers(resources, idle);

		syncMarkers(1, markers, active, idle);
		expect(markers[0].material).toBe(idle);
		expect(markers[1].material).toBe(active);
		expect(markers[2].material).toBe(idle);

		syncMarkers(-1, markers, active, idle);
		expect(markers.every((marker) => marker.material === idle)).toBe(true);

		syncMarkers(DASH_MARKERS.length, markers, active, idle);
		expect(markers.every((marker) => marker.material === idle)).toBe(true);
	});
});

describe('shrine bell', () => {
	test('builds a registered primitive frame at the authored frontage position', () => {
		const resources = testResources();

		const bell = createShrineBell(resources);

		expect(bell.position.x).toBeCloseTo(SHRINE_BELL.position.x);
		expect(bell.position.z).toBeCloseTo(SHRINE_BELL.position.z);
		expect(bell.children.length).toBeGreaterThan(0);
		expect(resources.geometries.length).toBeGreaterThan(0);
		expect(resources.materials.length).toBeGreaterThan(0);
	});
});

function createFakeMentorModel() {
	const geometry = new THREE.BoxGeometry();
	const texture = new THREE.Texture();
	const atlas = new THREE.MeshToonMaterial({ name: 'Handpainted_Wuxia_Atlas', map: texture });
	const skin = new THREE.MeshToonMaterial({ name: 'Warm_skin' });
	const model = new THREE.Group();
	model.name = 'Mentor';
	model.add(new THREE.Mesh(geometry, atlas));
	model.add(new THREE.Mesh(geometry, skin));
	return { model, geometry, texture, atlas, skin };
}

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
	const meshes: THREE.Mesh[] = [];
	root.traverse((object) => {
		if (object instanceof THREE.Mesh) meshes.push(object);
	});
	return meshes;
}

function ringMaterialName(ring: THREE.Object3D): string {
	return (((ring.children[0] as THREE.Mesh).material as THREE.Material).name ?? '') as string;
}

// The five static GLB villager meshes; the four disciple villagers use procedural battle
// actors placed during render(), so villager loops follow the dressed cast, not all content.
const DRESSED_VILLAGER_IDS = [
	'elder_shen',
	'senior_brother_lu',
	'auntie_qin',
	'old_zhu',
	'peddler_wei'
] as const;

describe('villager actors', () => {
	test('builds stationary procedural actors at every authored post, including off-screen Zhu and Wei', () => {
		const resources = testResources();

		for (const id of ['auntie_qin', 'old_zhu', 'peddler_wei'] as const) {
			const villager = getVillager(id);
			const actor = createVillagerActor(villager, 0x123456, resources);

			expect(actor.position.x).toBeCloseTo(villager.position.x);
			expect(actor.position.z).toBeCloseTo(villager.position.z);
			expect(actor.rotation.y).toBeCloseTo(villager.heading);
			const meshes = meshesOf(actor);
			expect(meshes.length).toBeGreaterThan(0);
			for (const mesh of meshes) {
				expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
				expect(mesh.visible).toBe(true);
			}
		}
		expect(resources.geometries.length).toBeGreaterThan(0);
		expect(resources.materials.length).toBeGreaterThan(0);
	});

	test('clones the mentor model with a per-villager tinted atlas material and shared geometry', () => {
		const resources = testResources();
		const { model, geometry, texture, atlas, skin } = createFakeMentorModel();

		const clone = cloneVillagerModel(model, 0x112233, resources);
		const meshes = meshesOf(clone);
		expect(meshes).toHaveLength(2);

		const atlasMesh = meshes.find(
			(mesh) => (mesh.material as THREE.Material).name === 'Handpainted_Wuxia_Atlas'
		)!;
		const tinted = atlasMesh.material as THREE.MeshToonMaterial;
		expect(tinted).not.toBe(atlas);
		expect(tinted.color.getHex()).toBe(0x112233);
		expect(tinted.map).toBe(texture);
		expect(atlasMesh.geometry).toBe(geometry);
		expect(meshes.find((mesh) => mesh.material === skin)).toBeDefined();
		expect(resources.materials).toEqual([tinted]);

		const second = cloneVillagerModel(model, 0x445566, resources);
		const secondTinted = meshesOf(second).find(
			(mesh) => (mesh.material as THREE.Material).name === 'Handpainted_Wuxia_Atlas'
		)!.material as THREE.MeshToonMaterial;
		expect(secondTinted).not.toBe(tinted);
		expect(secondTinted.color.getHex()).toBe(0x445566);
		expect(secondTinted.map).toBe(texture);
		expect(resources.materials).toHaveLength(2);
	});

	test('keeps the procedural villager untouched when the pack never arrives', () => {
		const resources = testResources();
		const actor = createVillagerActor(getVillager('old_zhu'), 0x6e5f49, resources);

		for (const mesh of meshesOf(actor)) {
			expect(mesh.visible).toBe(true);
			expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
		}
	});
});

function actorAt(scene: THREE.Scene, position: { x: number; z: number }): THREE.Group | undefined {
	return scene.children.find(
		(child): child is THREE.Group =>
			child instanceof THREE.Group &&
			Math.abs(child.position.x - position.x) < 1e-6 &&
			Math.abs(child.position.z - position.z) < 1e-6
	);
}

describe('scene lifecycle', () => {
	const host = { clientWidth: 960, clientHeight: 640, appendChild: vi.fn() };

	function createScene() {
		const handle = createWuxiaScene(host as unknown as HTMLElement);
		const renderer = rendererMocks.instances.at(-1)!;
		const scene = renderer.renderCalls.at(-1)!.scene as THREE.Scene;
		return { handle, renderer, scene };
	}

	function practiceCombatSession(state = createInitialGameState()) {
		const battle = createBattle(
			createEncounterSetup('practice_spar', PRACTICE_DEPLOYMENT, FULL_ROSTER, state.items)
		).state;
		return createBattleSession(battle, 'practice_spar');
	}

	// A ready asset pack that attaches one shared-geometry model per loader target on demand.
	function mockAssetPack() {
		const sharedGeometry = new THREE.BoxGeometry();
		const sharedTexture = new THREE.Texture();
		const atlas = new THREE.MeshStandardMaterial({
			name: 'Handpainted_Wuxia_Atlas',
			map: sharedTexture
		});
		const accent = new THREE.MeshStandardMaterial({ name: 'Leather_Accent' });
		let ready: (() => void) | null = null;
		loaderMock.loadWuxiaAssets.mockImplementation(
			(targets: AssetTargets, cel: CelLook, onStatus: (status: 'ready' | 'fallback') => void) => {
				const attached: THREE.Object3D[] = [];
				for (const [name, target] of Object.entries(targets)) {
					for (const child of target.children) child.visible = false;
					const model = new THREE.Group();
					model.name = name;
					model.add(new THREE.Mesh(sharedGeometry, atlas));
					model.add(new THREE.Mesh(sharedGeometry, accent));
					for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
						const node = new THREE.Object3D();
						node.name = `${name}_${joint}`;
						model.add(node);
					}
					cel.dress(model);
					target.add(model);
					attached.push(model);
				}
				ready = () => onStatus('ready');
				return () => {
					for (const model of attached) model.removeFromParent();
					sharedGeometry.dispose();
					atlas.dispose();
					accent.dispose();
					sharedTexture.dispose();
				};
			}
		);
		return { ready: () => ready?.(), sharedGeometry, sharedTexture, atlas, accent };
	}

	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		loaderMock.loadWuxiaAssets.mockReset();
		rendererMocks.instances.length = 0;
		// Character files stay in flight unless a test serves them.
		vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockReturnValue(new Promise(() => {}));
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	test('requests the unchanged loader roots for every actor target', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle } = createScene();

		expect(loaderMock.loadWuxiaAssets).toHaveBeenCalledOnce();
		const targets = loaderMock.loadWuxiaAssets.mock.calls[0][0] as AssetTargets;
		expect(Object.keys(targets).sort()).toEqual(['Mentor', 'Player', 'Rival', 'Village']);

		handle.dispose();
	});

	test('attaches tinted Mentor clones to every extra villager on ready and disposes each resource exactly once', () => {
		const sharedGeometry = new THREE.BoxGeometry();
		const sharedTexture = new THREE.Texture();
		const atlas = new THREE.MeshStandardMaterial({
			name: 'Handpainted_Wuxia_Atlas',
			map: sharedTexture
		});
		const accent = new THREE.MeshStandardMaterial({ name: 'Leather_Accent' });
		loaderMock.loadWuxiaAssets.mockImplementation(
			(
				targets: AssetTargets,
				cel: CelLook,
				onStatus: (status: 'ready' | 'fallback') => void
			): (() => void) => {
				const attached: THREE.Object3D[] = [];
				for (const [name, target] of Object.entries(targets)) {
					for (const child of target.children) child.visible = false;
					const model = new THREE.Group();
					model.name = name;
					model.add(new THREE.Mesh(sharedGeometry, atlas));
					model.add(new THREE.Mesh(sharedGeometry, accent));
					if (name === 'Mentor') {
						for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
							const node = new THREE.Object3D();
							node.name = `Mentor_${joint}`;
							model.add(node);
						}
					}
					cel.dress(model);
					target.add(model);
					attached.push(model);
				}
				onStatus('ready');
				let released = false;
				return () => {
					if (released) return;
					released = true;
					for (const model of attached) model.removeFromParent();
					sharedGeometry.dispose();
					atlas.dispose();
					accent.dispose();
					sharedTexture.dispose();
				};
			}
		);

		const { handle, renderer, scene } = createScene();
		expect(renderer.domElement.dataset.assets).toBe('ready');

		for (const id of DRESSED_VILLAGER_IDS) {
			const villager = getVillager(id);
			const actor = actorAt(scene, villager.position);
			expect(actor).toBeDefined();
			for (const mesh of meshesOf(actor!)) {
				if (mesh.visible) expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
			}
		}
		const bell = actorAt(scene, SHRINE_BELL.position);
		expect(bell?.children.length).toBeGreaterThan(0);

		const tints: THREE.MeshToonMaterial[] = [];
		for (const id of ['auntie_qin', 'old_zhu', 'peddler_wei'] as const) {
			const actor = actorAt(scene, getVillager(id).position)!;
			const clone = actor.getObjectByName('Mentor');
			expect(clone).toBeDefined();
			for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
				expect(actor.userData[joint]).toBe(clone!.getObjectByName(`Mentor_${joint}`));
			}
			for (const mesh of meshesOf(clone!)) {
				expect(mesh.visible).toBe(true);
				for (const entry of [mesh.material].flat()) {
					if (entry.name === 'Handpainted_Wuxia_Atlas') {
						expect(entry).not.toBe(atlas);
						expect(mesh.geometry).toBe(sharedGeometry);
						tints.push(entry as THREE.MeshToonMaterial);
					}
				}
			}
			const procedural = actor.children.filter((child) => child !== clone);
			expect(procedural.length).toBeGreaterThan(0);
			expect(procedural.every((child) => !child.visible)).toBe(true);
		}
		for (const tint of tints) expect(tint.color.getHex()).not.toBe(atlas.color.getHex());
		expect(new Set(tints.map((tint) => tint.color.getHex())).size).toBe(tints.length);

		const inkOrders: number[] = [];
		scene.traverse((object) => {
			if (object instanceof THREE.Mesh && object.userData[IS_INK])
				inkOrders.push(object.renderOrder);
		});
		expect(inkOrders.length).toBeGreaterThan(0);
		for (const order of inkOrders) expect(order).toBeLessThan(PLAYER_RENDER_ORDER);

		// Hero outlines draw after the ink, or their depth would let it paint over the player.
		const heroHulls = meshesOf(scene.getObjectByName('actor-hero')!).filter(
			(mesh) => mesh.userData[IS_OUTLINE]
		);
		expect(heroHulls.length).toBeGreaterThan(0);
		for (const hull of heroHulls) {
			expect(hull.renderOrder).toBe(PLAYER_RENDER_ORDER);
			expect(hull.children).toHaveLength(0);
		}
		const gradient = tints[0].gradientMap!;
		const releaseGradient = vi.spyOn(gradient, 'dispose');
		const releaseOutline = vi.spyOn(heroHulls[0].material as THREE.Material, 'dispose');

		const releaseGeometry = vi.spyOn(sharedGeometry, 'dispose');
		const releaseAtlas = vi.spyOn(atlas, 'dispose');
		const releaseAccent = vi.spyOn(accent, 'dispose');
		const releaseTexture = vi.spyOn(sharedTexture, 'dispose');
		const releaseTints = tints.map((tint) => vi.spyOn(tint, 'dispose'));

		handle.dispose();

		expect(releaseGeometry).toHaveBeenCalledTimes(1);
		expect(releaseAtlas).toHaveBeenCalledTimes(1);
		expect(releaseAccent).toHaveBeenCalledTimes(1);
		expect(releaseTexture).toHaveBeenCalledTimes(1);
		for (const releaseTint of releaseTints) expect(releaseTint).toHaveBeenCalledTimes(1);
		expect(releaseGradient).toHaveBeenCalledTimes(1);
		expect(releaseOutline).toHaveBeenCalledTimes(1);
		expect(renderer.disposed).toBe(true);
		expect(renderer.contextLost).toBe(true);
		expect(renderer.domElement.removed).toBe(true);
	});

	test('keeps every procedural actor visible and ordered when the load reports fallback', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(
			(_targets: AssetTargets, _cel: CelLook, onStatus: (status: 'ready' | 'fallback') => void) => {
				onStatus('fallback');
				return () => {};
			}
		);

		const { handle, renderer, scene } = createScene();
		expect(renderer.domElement.dataset.assets).toBe('fallback');

		for (const villager of DRESSED_VILLAGER_IDS.map((id) => getVillager(id))) {
			const actor = actorAt(scene, villager.position);
			expect(actor).toBeDefined();
			const meshes = meshesOf(actor!);
			expect(meshes.length).toBeGreaterThan(0);
			for (const mesh of meshes) {
				expect(mesh.visible).toBe(true);
				expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
				for (const entry of [mesh.material].flat()) {
					expect(entry.name).not.toBe('Handpainted_Wuxia_Atlas');
				}
			}
			expect(actor!.getObjectByName('Mentor')).toBeUndefined();
		}
		const bell = actorAt(scene, SHRINE_BELL.position);
		expect(bell?.children.length).toBeGreaterThan(0);

		handle.dispose();
		expect(renderer.disposed).toBe(true);
		expect(renderer.domElement.removed).toBe(true);
	});

	test('cel shades the whole procedural scene, leaving only overlays unlit', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();

		const gradients = new Set<THREE.Texture>();
		for (const mesh of meshesOf(scene)) {
			const entry = mesh.material as THREE.Material;
			if (entry instanceof THREE.MeshToonMaterial) gradients.add(entry.gradientMap!);
			else expect(entry, mesh.name).toBeInstanceOf(THREE.MeshBasicMaterial);
		}
		expect(gradients.size).toBe(1);

		handle.dispose();
	});

	test('returns the smoothed projection frame and null once disposed', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle } = createScene();
		const state = createInitialGameState();

		const frame = handle.render(state, 1 / 60);
		expect(frame).not.toBeNull();
		expect(frame!.viewport).toEqual({ width: 960, height: 640 });
		expect(frame!.pose.target.x).toBeCloseTo(state.player.position.x);
		expect(frame!.pose.target.z).toBeCloseTo(state.player.position.z);

		handle.dispose();
		expect(handle.render(state, 1 / 60)).toBeNull();
	});

	test('reports follow lag and live host size in the returned frame', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle } = createScene();
		const state = createInitialGameState();

		handle.render(state, 1 / 60);
		state.player.position = { x: 4, z: 0 };
		const frame = handle.render(state, 1 / 60);

		expect(frame).not.toBeNull();
		expect(frame!.pose.target.x).toBeGreaterThan(0);
		expect(frame!.pose.target.x).toBeLessThan(4);
		expect(frame!.pose.position.x).toBeGreaterThan(frame!.pose.target.x);

		host.clientWidth = 640;
		host.clientHeight = 480;
		const resized = handle.render(state, 1 / 60);
		expect(resized!.viewport).toEqual({ width: 640, height: 480 });
		host.clientWidth = 960;
		host.clientHeight = 640;

		handle.dispose();
	});

	test('seeds the bounded battle pose with injected clear-field insets on the first battle frame', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const viewport = { width: 960, height: 640 };
		const getBattleInsets = () => TEST_BATTLE_INSETS;
		const handle = createWuxiaScene(host as unknown as HTMLElement, { getBattleInsets });
		const state = createInitialGameState();

		// A normal Lu approach: the village camera has had time to settle away from the board.
		state.player.position = { x: 2.1, z: 1 };
		let villageFrame = handle.render(state, 1 / 60);
		for (let index = 0; index < 60; index += 1) villageFrame = handle.render(state, 1 / 60);
		expect(villageFrame!.pose.viewHeight).toBe(14);

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		const battleFrame = handle.render(state, 1 / 60);
		const follow = battleCameraFocus(
			{ x: 0, z: 0 },
			sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD)
		);
		const expected = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: state.player.position,
			viewport,
			battle: {
				centre: { x: 0, z: 0 },
				active: sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD),
				width: 12,
				depth: 12,
				insets: TEST_BATTLE_INSETS
			}
		});

		expect(battleFrame).not.toBeNull();
		expect(battleFrame!.pose.viewHeight).toBeCloseTo(expected.viewHeight, 10);
		expect(battleFrame!.pose.target.x).toBeCloseTo(expected.target.x, 10);
		expect(battleFrame!.pose.target.z).toBeCloseTo(expected.target.z, 10);
		expect(Math.hypot(follow.x, follow.z)).toBeCloseTo(0.8);

		handle.dispose();
	});

	test('seeds a safe battle pose on a battle viewport change instead of easing through the HUD', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const getBattleInsets = () => TEST_BATTLE_INSETS;
		const handle = createWuxiaScene(host as unknown as HTMLElement, { getBattleInsets });
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};

		const first = handle.render(state, 1 / 60)!;
		try {
			host.clientWidth = 1180;
			host.clientHeight = 720;
			const resized = handle.render(state, 1 / 60)!;
			const viewport = { width: 1180, height: 720 };
			const expected = computeWuxiaCameraPose({
				mode: 'battle',
				playerPosition: state.player.position,
				viewport,
				battle: {
					centre: { x: 0, z: 0 },
					active: sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD),
					width: 12,
					depth: 12,
					insets: TEST_BATTLE_INSETS
				}
			});

			expect(resized.viewport).toEqual(viewport);
			expect(resized.pose.viewHeight).toBeCloseTo(expected.viewHeight, 10);
			expect(resized.pose.target.x).toBeCloseTo(expected.target.x, 10);
			expect(resized.pose.target.z).toBeCloseTo(expected.target.z, 10);
			expect(resized.pose.viewHeight).not.toBeCloseTo(first.pose.viewHeight, 6);
		} finally {
			host.clientWidth = 960;
			host.clientHeight = 640;
			handle.dispose();
		}
	});

	test('fits every battle board cell inside a narrow portrait frame', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		host.clientWidth = 390;
		host.clientHeight = 640;
		const { handle } = createScene();
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};

		const frame = handle.render(state, 1 / 60);

		expect(frame).not.toBeNull();
		expect(frame!.pose.viewHeight).toBeGreaterThan(22);
		for (let x = 0; x < 8; x += 1) {
			for (let z = 0; z < 8; z += 1) {
				const centre = sectTrainingYardCellCentre({ x, z }, SECT_TRAINING_YARD_BOARD);
				const screen = projectWorldToScreen(
					{ x: centre.x, y: 0, z: centre.z },
					frame!.pose,
					frame!.viewport
				);
				expect(screen.inView).toBe(true);
				expect(screen.x).toBeGreaterThanOrEqual(0);
				expect(screen.x).toBeLessThanOrEqual(frame!.viewport.width);
			}
		}

		host.clientWidth = 960;
		host.clientHeight = 640;
		handle.dispose();
	});

	test('shows grove highlight tiles at their own cell centres without aliasing', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);
		const session = createBattleSession(
			createBattle(
				createEncounterSetup(
					'bandits_at_the_gate',
					{
						hero: { x: 4, z: 1 },
						lu: { x: 3, z: 1 },
						mei: { x: 5, z: 1 },
						shi: { x: 6, z: 1 },
						tao: { x: 4, z: 2 }
					},
					state.roster,
					state.items
				)
			).state,
			'bandits_at_the_gate'
		);
		state.mode = { kind: 'battle', session };

		const visibleGroveTiles = (): Map<string, THREE.Mesh> => {
			const tiles = new Map<string, THREE.Mesh>();
			scene.traverse((object) => {
				if (
					object instanceof THREE.Mesh &&
					object.geometry.type === 'PlaneGeometry' &&
					(object.material as THREE.Material).transparent &&
					object.visible &&
					object.parent?.visible
				) {
					const cell = sectTrainingYardCellAt(
						{ x: object.position.x, z: object.position.z },
						BAMBOO_SHRINE_GROVE_BOARD
					);
					if (cell) tiles.set(`${cell.x},${cell.z}`, object);
				}
			});
			return tiles;
		};
		const tint = (cells: ReachableCell['cell'][]): void => {
			session.overlay = {
				active: true,
				reachable: cells.map((cell) => ({ cell: { ...cell }, cost: 1, path: [{ ...cell }] })),
				targets: []
			};
			handle.render(state, 1 / 60);
		};

		// With an eight-column stride these two grove cells would share one tile.
		tint([{ x: 9, z: 5 }]);
		let tiles = visibleGroveTiles();
		expect([...tiles.keys()]).toEqual(['9,5']);

		tint([{ x: 1, z: 6 }]);
		tiles = visibleGroveTiles();
		expect([...tiles.keys()]).toEqual(['1,6']);

		tint([
			{ x: 9, z: 5 },
			{ x: 1, z: 6 }
		]);
		tiles = visibleGroveTiles();
		expect([...tiles.keys()].sort()).toEqual(['1,6', '9,5']);
		const nine = tiles.get('9,5')!;
		const one = tiles.get('1,6')!;
		expect(nine).not.toBe(one);
		const nineCentre = sectTrainingYardCellCentre({ x: 9, z: 5 }, BAMBOO_SHRINE_GROVE_BOARD);
		const oneCentre = sectTrainingYardCellCentre({ x: 1, z: 6 }, BAMBOO_SHRINE_GROVE_BOARD);
		expect(nine.position.x).toBeCloseTo(nineCentre.x, 10);
		expect(nine.position.z).toBeCloseTo(nineCentre.z, 10);
		expect(one.position.x).toBeCloseTo(oneCentre.x, 10);
		expect(one.position.z).toBeCloseTo(oneCentre.z, 10);

		handle.dispose();
	});

	test('moves the battle camera centre with the active board', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle } = createScene();
		const viewport = { width: 960, height: 640 };
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);
		state.mode = {
			kind: 'battle',
			session: createDeploymentSession('bandits_at_the_gate')
		};

		const groveFrame = boardFrame(BAMBOO_SHRINE_GROVE_BOARD);
		const deployment = handle.render(state, 1 / 60)!;
		const deploymentExpected = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: state.player.position,
			viewport,
			battle: {
				centre: groveFrame.centre,
				active: groveFrame.centre,
				width: groveFrame.width,
				depth: groveFrame.depth
			}
		});
		expect(deployment.pose.target.x).toBeCloseTo(deploymentExpected.target.x, 6);
		expect(deployment.pose.target.z).toBeCloseTo(deploymentExpected.target.z, 6);

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		const yardCentre = boardFrame(SECT_TRAINING_YARD_BOARD).centre;
		const spar = handle.render(state, 1 / 60)!;
		const sparExpected = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: state.player.position,
			viewport,
			battle: {
				centre: yardCentre,
				active: sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD),
				width: 12,
				depth: 12
			}
		});
		expect(spar.pose.target.x).toBeCloseTo(sparExpected.target.x, 6);
		expect(spar.pose.target.z).toBeCloseTo(sparExpected.target.z, 6);
		expect(spar.pose.viewHeight).toBeCloseTo(sparExpected.viewHeight, 6);

		// The boards sit far apart: the camera centre really moves between them.
		expect(
			Math.hypot(
				deployment.pose.target.x - spar.pose.target.x,
				deployment.pose.target.z - spar.pose.target.z
			)
		).toBeGreaterThan(10);

		handle.dispose();
	});

	test('moves Lu onto the battle board and returns him to his authored post', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();

		const state = createInitialGameState();
		state.quest = { stepIndex: 4, stepProgress: 0 };
		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};

		handle.render(state, 1 / 60);
		const battleCell = sectTrainingYardCellCentre({ x: 5, z: 3 }, SECT_TRAINING_YARD_BOARD);
		const duelist = actorAt(scene, battleCell);
		expect(duelist).toBeDefined();
		expect(duelist!.visible).toBe(true);
		for (const other of [getVillager('elder_shen'), getVillager('auntie_qin')]) {
			const actor = actorAt(scene, other.position);
			expect(actor?.visible).toBe(false);
		}

		state.mode = { kind: 'explore' };
		handle.render(state, 1 / 60);

		const lu = getVillager('senior_brother_lu');
		expect(actorAt(scene, battleCell)).toBeUndefined();
		const post = actorAt(scene, lu.position);
		expect(post).toBe(duelist);
		expect(post!.rotation.y).toBeCloseTo(lu.heading);
		const meshes = meshesOf(post!);
		expect(meshes.length).toBeGreaterThan(0);
		for (const mesh of meshes) {
			expect(mesh.visible).toBe(true);
			mesh.traverseAncestors((ancestor) => expect(ancestor.visible).toBe(true));
		}

		handle.dispose();
	});

	test('tints exactly the reachable cells with a compositing range material', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();

		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);

		const reachable = new Set(
			getReachableCells(session.battle).map((entry) => `${entry.cell.x},${entry.cell.z}`)
		);
		expect(reachable.size).toBeGreaterThan(0);
		const tiles: THREE.Mesh[] = [];
		scene.traverse((object) => {
			if (
				object instanceof THREE.Mesh &&
				object.geometry.type === 'PlaneGeometry' &&
				(object.material as THREE.Material).transparent &&
				sectTrainingYardCellAt(
					{ x: object.position.x, z: object.position.z },
					SECT_TRAINING_YARD_BOARD
				)
			) {
				tiles.push(object);
			}
		});
		expect(tiles).toHaveLength(64);
		// The range tint must composite over the courtyard: a non-writing translucent
		// material renders nothing in the live frame (verified against screenshots).
		const range = tiles[0].material as THREE.MeshBasicMaterial;
		for (const tile of tiles) {
			expect(tile.material).toBe(range);
		}
		expect(range.transparent).toBe(true);
		expect(range.depthWrite).toBe(true);
		expect(range.opacity).toBeGreaterThanOrEqual(0.5);
		for (const tile of tiles) {
			const cell = sectTrainingYardCellAt(
				{ x: tile.position.x, z: tile.position.z },
				SECT_TRAINING_YARD_BOARD
			);
			expect(cell).not.toBeNull();
			expect(tile.visible).toBe(reachable.has(`${cell!.x},${cell!.z}`));
		}

		handle.dispose();
	});

	test('shows the engine path for the selected reachable cell and clears it on cancel', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		session.selection = selectBattle(session.selection, session.battle, {
			type: 'hoverCell',
			cell: { x: 4, z: 3 }
		}).selection;
		expect(session.selection.mode).toBe('idle');
		const expected = getReachableCells(session.battle).find(
			(entry) => entry.cell.x === 4 && entry.cell.z === 3
		)!.path;
		handle.render(state, 1 / 60);

		const path = scene.getObjectByName('battle-path') as THREE.InstancedMesh;
		expect(path.visible).toBe(true);
		expect(path.count).toBe(expected.length - 1);
		// The route keeps one instance per leg but draws a short dash, not a continuous ribbon.
		const dash = (path.geometry as THREE.PlaneGeometry).parameters.height;
		expect(dash).toBeGreaterThan(0);
		expect(dash).toBeLessThan(1);
		const matrix = new THREE.Matrix4();
		for (let index = 0; index < path.count; index++) {
			const from = sectTrainingYardCellCentre(expected[index], SECT_TRAINING_YARD_BOARD);
			const to = sectTrainingYardCellCentre(expected[index + 1], SECT_TRAINING_YARD_BOARD);
			path.getMatrixAt(index, matrix);
			const middle = new THREE.Vector3().setFromMatrixPosition(matrix);
			expect(middle.x).toBeCloseTo((from.x + to.x) / 2);
			expect(middle.z).toBeCloseTo((from.z + to.z) / 2);
		}
		session.result = { outcome: 'victory', rewards: [], questAdvanced: false, rounds: 3 };
		refreshBattleOverlay(session);
		handle.render(state, 1 / 60);
		expect(path.visible).toBe(false);
		session.result = null;
		session.selection = { ...session.selection, cursor: { x: 1, z: 3 } };
		refreshBattleOverlay(session);
		handle.render(state, 1 / 60);
		expect(path.visible).toBe(false);
		handle.dispose();
	});

	test('moves the fighter and ring along each leg of the played path', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 0);
		const hero = actorAt(
			scene,
			sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD)
		)!;
		const ring = scene.getObjectByName('battle-hero-ring')!;

		stepBattleSession(
			session,
			[{ type: 'moveMode' }, { type: 'clickCell', cell: { x: 3, z: 2 } }],
			0.05,
			false,
			state.items.quickSlots
		);
		stepBattleSession(session, [], 0.02, false, state.items.quickSlots);
		handle.render(state, 0.02);

		// At half playback the hero is halfway along the second leg, after the turn north.
		expect(session.shown.fighters.hero.cell).toEqual({ x: 1, z: 3 });
		expect(hero.position.x).toBeCloseTo(-3);
		expect(hero.position.z).toBeCloseTo(-2.25);
		expect(ring.position.x).toBeCloseTo(hero.position.x);
		expect(ring.position.z).toBeCloseTo(hero.position.z);
		handle.dispose();
	});

	test('animates battle walking limbs from elapsed presentation time', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 0);
		const hero = actorAt(
			scene,
			sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD)
		)!;
		const leg = new THREE.Object3D();
		hero.userData.Leg_L = leg;

		stepBattleSession(
			session,
			[{ type: 'moveMode' }, { type: 'clickCell', cell: { x: 3, z: 2 } }],
			0.05,
			false,
			state.items.quickSlots
		);
		state.elapsed += 0.05;
		stepBattleSession(session, [], 0.02, false, state.items.quickSlots);
		state.elapsed += 0.02;
		handle.render(state, 0.02);

		const first = leg.rotation.x;
		expect(first).toBeCloseTo(Math.sin(state.elapsed * 13) * 0.42, 10);
		expect(Math.abs(first)).toBeGreaterThan(0.1);

		stepBattleSession(session, [], 0.02, false, state.items.quickSlots);
		state.elapsed += 0.02;
		handle.render(state, 0.02);

		expect(leg.rotation.x).toBeCloseTo(Math.sin(state.elapsed * 13) * 0.42, 10);
		expect(leg.rotation.x).not.toBeCloseTo(first);
		handle.dispose();
	});

	test('preserves the walking pose while movement playback is paused', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 0);
		const hero = actorAt(
			scene,
			sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD)
		)!;
		const leg = new THREE.Object3D();
		hero.userData.Leg_L = leg;

		stepBattleSession(
			session,
			[{ type: 'moveMode' }, { type: 'clickCell', cell: { x: 3, z: 2 } }],
			0.05,
			false,
			state.items.quickSlots
		);
		state.elapsed += 0.05;
		stepBattleSession(session, [], 0.02, false, state.items.quickSlots);
		state.elapsed += 0.02;
		handle.render(state, 0.02);
		const stride = leg.rotation.x;
		expect(Math.abs(stride)).toBeGreaterThan(0.1);

		state.paused = true;
		handle.render(state, 0.02);

		expect(leg.rotation.x).toBeCloseTo(stride, 10);
		handle.dispose();
	});

	test('resets the walking pose when movement playback completes', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 0);
		const hero = actorAt(
			scene,
			sectTrainingYardCellCentre({ x: 1, z: 3 }, SECT_TRAINING_YARD_BOARD)
		)!;
		const leg = new THREE.Object3D();
		hero.userData.Leg_L = leg;

		stepBattleSession(
			session,
			[{ type: 'moveMode' }, { type: 'clickCell', cell: { x: 3, z: 2 } }],
			0.05,
			false,
			state.items.quickSlots
		);
		while (session.pending.length > 0) {
			stepBattleSession(session, [], 0.05, false, state.items.quickSlots);
			state.elapsed += 0.05;
		}
		handle.render(state, 0.05);

		expect(leg.rotation.x).toBe(0);
		handle.dispose();
	});

	test('shows only legal aims, then the selected pattern and hit cell, and clears them during playback', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const battle = createBattle(
			createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items)
		).state;
		battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 4, z: 3 };
		const session = createBattleSession(battle, 'first_day_spar');
		state.mode = { kind: 'battle', session };
		const selected = selectBattle(session.selection, battle, {
			type: 'selectMove',
			slot: 'finisher'
		});
		session.selection = { ...selected.selection, aim: null };
		refreshBattleOverlay(session);
		const targets = getMoveTargets(battle, 'cloud_sweep');
		const cellKey = (cell: { x: number; z: number }) => `${cell.x},${cell.z}`;
		const cellsTinted = (materialName: string) => {
			const cells: string[] = [];
			scene.traverseVisible((object) => {
				if (!(object instanceof THREE.Mesh) || object.material.name !== materialName) return;
				const cell = sectTrainingYardCellAt(object.position, SECT_TRAINING_YARD_BOARD);
				if (cell) cells.push(cellKey(cell));
			});
			return cells.sort();
		};

		handle.render(state, 1 / 60);
		expect(targets).toHaveLength(1);
		expect(cellsTinted('battle-aim')).toEqual(['5,3']);

		session.selection = selected.selection;
		refreshBattleOverlay(session);
		handle.render(state, 1 / 60);
		expect(cellsTinted('battle-hit')).toEqual(['5,3']);
		const affected = targets[0].cells
			.map(cellKey)
			.filter((key) => key !== '5,3')
			.sort();
		expect(affected.length).toBeGreaterThan(0);
		expect(cellsTinted('battle-affected')).toEqual(affected);

		stepBattleSession(session, [{ type: 'confirm' }], 1 / 60, false, state.items.quickSlots);
		expect(session.pending.length).toBeGreaterThan(0);
		handle.render(state, 1 / 60);
		expect(cellsTinted('battle-aim')).toEqual([]);
		expect(cellsTinted('battle-hit')).toEqual([]);
		expect(cellsTinted('battle-affected')).toEqual([]);
		handle.dispose();
	});

	test('turns the hero’s facing marker as a direction is chosen, before the turn ends', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createBattleSession(
			createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'first_day_spar'
		);
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);
		const ring = scene.getObjectByName('battle-hero-ring')!;
		expect(ring.rotation.y).toBeCloseTo(Math.PI / 2);

		stepBattleSession(session, [{ type: 'guard' }], 1 / 60, true, state.items.quickSlots);
		stepBattleSession(
			session,
			[{ type: 'clickCell', cell: { x: 1, z: 2 } }],
			1 / 60,
			true,
			state.items.quickSlots
		);
		handle.render(state, 1 / 60);
		expect(ring.rotation.y).toBeCloseTo(Math.PI);
		expect(session.shown.fighters.hero.facing).toBe('E');
		handle.dispose();
	});

	test('keeps the battle mist outside the playable cells and hides it in the village', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		handle.render(state, 1 / 60);
		const mist = scene.getObjectByName('battle-edge-mist') as THREE.Mesh;
		const positions = mist.geometry.getAttribute('position');
		for (let vertex = 0; vertex < positions.count; vertex++) {
			expect(
				Math.max(Math.abs(positions.getX(vertex)), Math.abs(positions.getZ(vertex)))
			).toBeGreaterThanOrEqual(6);
		}
		let mistVisible = false;
		scene.traverseVisible((object) => {
			if (object === mist) mistVisible = true;
		});
		expect(mistVisible).toBe(true);
		state.mode = { kind: 'explore' };
		handle.render(state, 1 / 60);
		mistVisible = false;
		scene.traverseVisible((object) => {
			if (object === mist) mistVisible = true;
		});
		expect(mistVisible).toBe(false);
		handle.dispose();
	});

	test('renders all ten practice fighters at their shown cells with side rings', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = practiceCombatSession(state);
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);

		const squad = session.battle.fighters.filter((fighter) => fighter.side === 'squad');
		const enemies = session.battle.fighters.filter((fighter) => fighter.side === 'enemy');
		expect(squad).toHaveLength(5);
		expect(enemies).toHaveLength(5);

		for (const fighter of session.battle.fighters) {
			const actor = scene.getObjectByName(`actor-${fighter.id}`);
			expect(actor, fighter.id).toBeDefined();
			expect(actor!.visible).toBe(true);
			const centre = sectTrainingYardCellCentre(fighter.cell, SECT_TRAINING_YARD_BOARD);
			expect(actor!.position.x).toBeCloseTo(centre.x);
			expect(actor!.position.z).toBeCloseTo(centre.z);

			const ring = scene.getObjectByName(`battle-${fighter.id}-ring`);
			expect(ring, fighter.id).toBeDefined();
			expect(ring!.visible).toBe(true);
			expect(ring!.position.x).toBeCloseTo(centre.x);
			expect(ring!.position.z).toBeCloseTo(centre.z);
			expect(ringMaterialName(ring!)).toBe(
				fighter.side === 'squad' ? 'battle-ring-squad' : 'battle-ring-enemy'
			);
		}

		expect(scene.getObjectByName('actor-lan')!.visible).toBe(false);
		expect(scene.getObjectByName('battle-lan-ring')!.visible).toBe(false);
		expect(scene.getObjectByName('battle-deployment-cells-practice_spar')!.visible).toBe(false);
		handle.dispose();
	});

	test('shows dashed jade starting cells, side rings and the gold selection in deployment', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createDeploymentSession('practice_spar');
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);

		const encounter = ENCOUNTERS.practice_spar;
		const jade = scene.getObjectByName('battle-deployment-cells-practice_spar') as THREE.Group;
		expect(jade).toBeDefined();
		expect(jade.visible).toBe(true);
		const outline = scene.getObjectByName(
			'battle-deployment-cells-outline-practice_spar'
		) as THREE.LineSegments;
		const positions = outline.geometry.getAttribute('position');
		expect(positions.count).toBe(encounter.startingCells.length * 8);
		const half = 1.5 * 0.42;
		for (let index = 0; index < positions.count; index += 1) {
			const x = positions.getX(index);
			const z = positions.getZ(index);
			const nearest = Math.min(
				...encounter.startingCells.map((cell) => {
					const centre = sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD);
					return Math.hypot(x - centre.x, z - centre.z);
				})
			);
			expect(nearest).toBeGreaterThan(0);
			expect(nearest).toBeLessThanOrEqual(Math.hypot(half, half) + 1e-6);
		}

		// The outline is near-opaque jade and a translucent jade fill backs every starting cell,
		// so a legal cell reads against the courtyard grid at capture sizes.
		const dash = outline.material as THREE.LineDashedMaterial;
		expect(dash.opacity).toBeGreaterThanOrEqual(0.95);
		expect(dash.color.g).toBeGreaterThan(dash.color.r);
		expect(dash.color.g).toBeGreaterThan(dash.color.b);
		const fill = scene.getObjectByName('battle-deployment-cells-fill-practice_spar') as THREE.Mesh;
		const fillMaterial = fill.material as THREE.MeshBasicMaterial;
		expect(fillMaterial.name).toBe('battle-deployment-jade-fill');
		expect(fillMaterial.transparent).toBe(true);
		expect(fillMaterial.opacity).toBeGreaterThanOrEqual(0.15);
		const fillPositions = fill.geometry.getAttribute('position');
		expect(fillPositions.count).toBe(encounter.startingCells.length * 4);
		expect(fill.geometry.getIndex()!.count).toBe(encounter.startingCells.length * 6);
		for (let index = 0; index < fillPositions.count; index += 1) {
			// The fill sits above the courtyard floor and below the dashed outline.
			expect(fillPositions.getY(index)).toBeGreaterThan(0.033);
			expect(fillPositions.getY(index)).toBeLessThan(0.036);
		}

		const heroRing = scene.getObjectByName('battle-hero-ring')!;
		expect(heroRing.visible).toBe(true);
		expect(ringMaterialName(heroRing)).toBe('battle-ring-squad');
		const cursor = scene.getObjectByName('battle-cursor')!;
		expect(cursor.visible).toBe(true);
		const cursorCell = sectTrainingYardCellCentre(session.cursor, SECT_TRAINING_YARD_BOARD);
		expect(cursor.position.x).toBeCloseTo(cursorCell.x);
		expect(cursor.position.z).toBeCloseTo(cursorCell.z);

		for (const enemy of encounter.enemies) {
			expect(scene.getObjectByName(`actor-${enemy.id}`)!.visible).toBe(true);
			expect(ringMaterialName(scene.getObjectByName(`battle-${enemy.id}-ring`)!)).toBe(
				'battle-ring-enemy'
			);
		}
		for (const id of ['lu', 'mei', 'shi', 'lan', 'tao']) {
			expect(scene.getObjectByName(`actor-${id}`)!.visible).toBe(false);
		}

		session.selectedDiscipleId = 'hero';
		handle.render(state, 1 / 60);
		expect(ringMaterialName(scene.getObjectByName('battle-hero-ring')!)).toBe(
			'battle-ring-selected'
		);

		state.mode = { kind: 'battle', session: practiceCombatSession(state) };
		handle.render(state, 1 / 60);
		expect(jade.visible).toBe(false);
		expect(ringMaterialName(scene.getObjectByName('battle-hero-ring')!)).toBe('battle-ring-squad');
		handle.dispose();
	});

	test('clears combat highlight tiles when a battle switches back to deployment', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.mode = { kind: 'battle', session: practiceCombatSession(state) };
		handle.render(state, 1 / 60);

		const yard = scene.getObjectByName('battle-board-8x8')!;
		const tiles = yard.children.filter(
			(child): child is THREE.Mesh =>
				child instanceof THREE.Mesh && child.geometry.type === 'PlaneGeometry'
		);
		expect(tiles).toHaveLength(64);
		expect(tiles.some((tile) => tile.visible)).toBe(true);

		state.mode = { kind: 'battle', session: createDeploymentSession('practice_spar') };
		handle.render(state, 1 / 60);

		expect(yard.visible).toBe(true);
		expect(tiles.every((tile) => !tile.visible)).toBe(true);
		handle.dispose();
	});

	test('keeps Lu hidden in reserve, recolors his ring by side, and restores his post on Return', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = createDeploymentSession('practice_spar');
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);

		const lu = scene.getObjectByName('actor-lu')!;
		expect(lu.visible).toBe(false);
		expect(scene.getObjectByName('battle-lu-ring')!.visible).toBe(false);

		session.placements.lu = { x: 2, z: 2 };
		handle.render(state, 1 / 60);
		expect(lu.visible).toBe(true);
		const placed = sectTrainingYardCellCentre({ x: 2, z: 2 }, SECT_TRAINING_YARD_BOARD);
		expect(lu.position.x).toBeCloseTo(placed.x);
		expect(lu.position.z).toBeCloseTo(placed.z);
		expect(ringMaterialName(scene.getObjectByName('battle-lu-ring')!)).toBe('battle-ring-squad');

		session.selectedDiscipleId = 'lu';
		handle.render(state, 1 / 60);
		expect(ringMaterialName(scene.getObjectByName('battle-lu-ring')!)).toBe('battle-ring-selected');

		state.mode = { kind: 'battle', session: practiceCombatSession(state) };
		handle.render(state, 1 / 60);
		expect(lu.visible).toBe(true);
		expect(ringMaterialName(scene.getObjectByName('battle-lu-ring')!)).toBe('battle-ring-squad');

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		handle.render(state, 1 / 60);
		const enemyLu = sectTrainingYardCellCentre({ x: 5, z: 3 }, SECT_TRAINING_YARD_BOARD);
		expect(lu.position.x).toBeCloseTo(enemyLu.x);
		expect(ringMaterialName(scene.getObjectByName('battle-lu-ring')!)).toBe('battle-ring-enemy');

		state.mode = { kind: 'explore' };
		handle.render(state, 1 / 60);
		const post = getVillager('senior_brother_lu');
		expect(lu.visible).toBe(true);
		expect(lu.position.x).toBeCloseTo(post.position.x);
		expect(lu.position.z).toBeCloseTo(post.position.z);
		expect(lu.rotation.y).toBeCloseTo(post.heading);
		handle.dispose();
	});

	test('seeds the combat pose immediately on Begin instead of easing from deployment', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const deploymentInsets = {
			left: 0,
			top: 96,
			right: 0,
			bottom: 160,
			headroom: 48,
			markerMargin: 10
		};
		const combatInsets = {
			left: 0,
			top: 150,
			right: 300,
			bottom: 220,
			headroom: 60,
			markerMargin: 12
		};
		const getBattleInsets = vi.fn((_viewport: WuxiaViewport, phase: 'deployment' | 'combat') =>
			phase === 'deployment' ? deploymentInsets : combatInsets
		);
		const handle = createWuxiaScene(host as unknown as HTMLElement, { getBattleInsets });
		const state = createInitialGameState();
		state.mode = { kind: 'battle', session: createDeploymentSession('practice_spar') };
		let deploymentFrame = handle.render(state, 1 / 60)!;
		for (let index = 0; index < 90; index += 1) {
			deploymentFrame = handle.render(state, 1 / 60)!;
		}
		expect(getBattleInsets).toHaveBeenCalledWith({ width: 960, height: 640 }, 'deployment');

		const session = createBattleSession(
			createBattle(createEncounterSetup('practice_spar', {}, DEFAULT_HERO_ROSTER, state.items))
				.state,
			'practice_spar'
		);
		state.mode = { kind: 'battle', session };
		const beginFrame = handle.render(state, 1 / 60)!;
		const active = session.shown.activeId
			? sectTrainingYardCellCentre(
					session.shown.fighters[session.shown.activeId].cell,
					SECT_TRAINING_YARD_BOARD
				)
			: { x: 0, z: 0 };
		const expected = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: state.player.position,
			viewport: { width: 960, height: 640 },
			battle: {
				centre: { x: 0, z: 0 },
				active,
				width: 12,
				depth: 12,
				insets: combatInsets
			}
		});

		expect(getBattleInsets).toHaveBeenCalledWith({ width: 960, height: 640 }, 'combat');
		expect(beginFrame.pose.viewHeight).toBeCloseTo(expected.viewHeight, 10);
		expect(beginFrame.pose.target.x).toBeCloseTo(expected.target.x, 10);
		expect(beginFrame.pose.target.z).toBeCloseTo(expected.target.z, 10);
		// One eased step from the settled deployment pose would not land on the combat pose.
		const eased = followCameraPose(deploymentFrame.pose, expected, cameraFollowFactor(1 / 60));
		expect(eased.viewHeight).not.toBeCloseTo(beginFrame.pose.viewHeight, 6);
		handle.dispose();
	});

	test('projects every living fighter head inside the rendered viewport', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const viewports: WuxiaViewport[] = [
			{ width: 960, height: 640 },
			{ width: 1180, height: 720 },
			{ width: 1600, height: 900 }
		];
		for (const viewport of viewports) {
			host.clientWidth = viewport.width;
			host.clientHeight = viewport.height;
			const { handle, scene } = createScene();
			const state = createInitialGameState();
			const session = practiceCombatSession(state);
			state.mode = { kind: 'battle', session };
			const frame = handle.render(state, 1 / 60)!;

			for (const fighter of session.battle.fighters) {
				const shown = session.shown.fighters[fighter.id];
				const centre = sectTrainingYardCellCentre(shown.cell, SECT_TRAINING_YARD_BOARD);
				const head = projectWorldToScreen(
					{ ...centre, y: BATTLE_HEAD_ANCHOR_HEIGHT },
					frame.pose,
					frame.viewport
				);
				expect(head.inView, fighter.id).toBe(true);
				expect(head.x).toBeGreaterThanOrEqual(0);
				expect(head.x).toBeLessThanOrEqual(viewport.width);
				expect(head.y).toBeGreaterThanOrEqual(0);
				expect(head.y).toBeLessThanOrEqual(viewport.height);
				const actor = scene.getObjectByName(`actor-${fighter.id}`)!;
				expect(actor.position.x).toBeCloseTo(centre.x);
				expect(actor.position.z).toBeCloseTo(centre.z);
			}
			handle.dispose();
		}
		host.clientWidth = 960;
		host.clientHeight = 640;
	});

	test('attaches ink-free shared Player clones when assets arrive after battle entry', () => {
		const pack = mockAssetPack();
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.mode = { kind: 'battle', session: practiceCombatSession(state) };
		handle.render(state, 1 / 60);
		// The battle is already framed before the pack reports ready.
		pack.ready();
		handle.render(state, 1 / 60);

		const tinted = new Set<THREE.Material>();
		for (const id of [
			'mei',
			'shi',
			'lan',
			'tao',
			'practice_senior',
			'practice_palm_1',
			'practice_palm_2',
			'practice_palm_3',
			'practice_darts'
		]) {
			const actor = scene.getObjectByName(`actor-${id}`)!;
			const clone = actor.getObjectByName('Player');
			expect(clone, id).toBeDefined();
			const procedural = actor.children.filter((child) => child !== clone);
			expect(procedural.length).toBeGreaterThan(0);
			expect(procedural.every((child) => !child.visible)).toBe(true);
			for (const mesh of meshesOf(clone!)) {
				expect(mesh.visible).toBe(true);
				expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
				expect(mesh.userData[IS_INK]).toBeUndefined();
				expect(mesh.geometry).toBe(pack.sharedGeometry);
				const meshMaterial = mesh.material as THREE.Material;
				if (meshMaterial.name === 'Handpainted_Wuxia_Atlas') {
					expect(meshMaterial).not.toBe(pack.atlas);
					tinted.add(meshMaterial);
				}
			}
			for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
				expect(actor.userData[joint]).toBe(clone!.getObjectByName(`Player_${joint}`));
			}
		}
		expect(tinted.size).toBe(9);
		// The hero keeps its own single Player model, inked; Lu has no Player clone.
		expect(scene.getObjectByName('actor-lu')!.getObjectByName('Player')).toBeUndefined();
		const heroMeshes = meshesOf(scene.getObjectByName('actor-hero')!);
		expect(heroMeshes.some((mesh) => mesh.userData[IS_INK])).toBe(true);
		for (const mesh of heroMeshes) {
			if (!mesh.userData[IS_INK]) expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
		}

		const releaseGeometry = vi.spyOn(pack.sharedGeometry, 'dispose');
		const releaseAtlas = vi.spyOn(pack.atlas, 'dispose');
		const releaseAccent = vi.spyOn(pack.accent, 'dispose');
		const releaseTexture = vi.spyOn(pack.sharedTexture, 'dispose');
		const releaseTints = [...tinted].map((tint) => vi.spyOn(tint, 'dispose'));
		handle.dispose();
		expect(releaseGeometry).toHaveBeenCalledTimes(1);
		expect(releaseAtlas).toHaveBeenCalledTimes(1);
		expect(releaseAccent).toHaveBeenCalledTimes(1);
		expect(releaseTexture).toHaveBeenCalledTimes(1);
		for (const release of releaseTints) expect(release).toHaveBeenCalledTimes(1);
	});

	test('keeps battle actors procedural when the asset pack falls back after entry', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(
			(_targets: AssetTargets, _cel: CelLook, onStatus: (status: 'ready' | 'fallback') => void) => {
				onStatus('fallback');
				return () => {};
			}
		);
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const session = practiceCombatSession(state);
		state.mode = { kind: 'battle', session };
		handle.render(state, 1 / 60);

		for (const fighter of session.battle.fighters) {
			const actor = scene.getObjectByName(`actor-${fighter.id}`)!;
			expect(actor.visible).toBe(true);
			expect(actor.getObjectByName('Player')).toBeUndefined();
			for (const mesh of meshesOf(actor)) {
				// Only the hero's ink children may sit below the actor render order.
				if (mesh.userData[IS_INK]) continue;
				expect(mesh.visible).toBe(true);
				expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
				for (const entry of [mesh.material].flat()) {
					expect(entry.name).not.toBe('Handpainted_Wuxia_Atlas');
				}
			}
		}
		handle.dispose();
	});

	test('restores the village between repeated battles and disposes shared assets once', () => {
		const pack = mockAssetPack();
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		const enterBattle = () => {
			state.mode = { kind: 'battle', session: practiceCombatSession(state) };
			handle.render(state, 1 / 60);
		};
		const leaveBattle = () => {
			state.mode = { kind: 'explore' };
			handle.render(state, 1 / 60);
		};

		enterBattle();
		pack.ready();
		expect(rendererMocks.instances.at(-1)!.domElement.dataset.assets).toBe('ready');
		leaveBattle();
		enterBattle();
		leaveBattle();
		enterBattle();

		const mei = scene.getObjectByName('actor-mei')!;
		expect(mei.children.filter((child) => child.name === 'Player')).toHaveLength(1);
		const tint = meshesOf(mei.getObjectByName('Player')!).find(
			(mesh) => (mesh.material as THREE.Material).name === 'Handpainted_Wuxia_Atlas'
		)!.material as THREE.Material;
		const releaseTint = vi.spyOn(tint, 'dispose');
		const releaseGeometry = vi.spyOn(pack.sharedGeometry, 'dispose');
		const releaseAtlas = vi.spyOn(pack.atlas, 'dispose');

		handle.dispose();
		handle.dispose();
		expect(releaseTint).toHaveBeenCalledTimes(1);
		expect(releaseGeometry).toHaveBeenCalledTimes(1);
		expect(releaseAtlas).toHaveBeenCalledTimes(1);
	});

	test('shows the grove board group only during bandits deployment and combat', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);

		const grove = scene.getObjectByName('battle-board-10x8')!;
		const yard = scene.getObjectByName('battle-board-8x8')!;
		expect(grove.visible).toBe(false);
		expect(yard.visible).toBe(false);

		const placements = BANDITS_PLACEMENTS;
		state.mode = { kind: 'battle', session: createDeploymentSession('bandits_at_the_gate') };
		handle.render(state, 1 / 60);
		expect(grove.visible).toBe(true);
		expect(yard.visible).toBe(false);

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(
					createEncounterSetup('bandits_at_the_gate', placements, state.roster, state.items)
				).state,
				'bandits_at_the_gate'
			)
		};
		handle.render(state, 1 / 60);
		expect(grove.visible).toBe(true);
		expect(yard.visible).toBe(false);

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items))
					.state,
				'first_day_spar'
			)
		};
		handle.render(state, 1 / 60);
		expect(yard.visible).toBe(true);
		expect(grove.visible).toBe(false);

		handle.dispose();
	});

	test('dresses the grove board once per authored B, ~ and = cell', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const terrainCount = (char: string) =>
			[...BAMBOO_SHRINE_GROVE_TERRAIN.join('')].filter((entry) => entry === char).length;

		const dressing = scene.getObjectByName('battle-grove-dressing')!;
		const byName = (name: string) => dressing.children.filter((child) => child.name === name);
		expect(byName('grove-bamboo')).toHaveLength(terrainCount('B'));
		expect(byName('grove-water')).toHaveLength(terrainCount('~'));
		expect(byName('grove-plank')).toHaveLength(terrainCount('='));
		expect(byName('grove-bamboo')[0].children.length).toBeGreaterThan(0);

		const charFor = { 'grove-bamboo': 'B', 'grove-water': '~', 'grove-plank': '=' };
		for (const [name, char] of Object.entries(charFor)) {
			for (const child of byName(name)) {
				const cell = sectTrainingYardCellAt(
					{ x: child.position.x, z: child.position.z },
					BAMBOO_SHRINE_GROVE_BOARD
				);
				expect(cell, `${name} off-board at ${child.position.x},${child.position.z}`).not.toBeNull();
				expect(BAMBOO_SHRINE_GROVE_TERRAIN[cell!.z][cell!.x]).toBe(char);
			}
		}

		// The dressing hides with its board group while the village is shown.
		let dressingVisible = false;
		scene.traverseVisible((object) => {
			if (object === dressing) dressingVisible = true;
		});
		expect(dressingVisible).toBe(false);

		handle.dispose();
	});

	test('keeps the stream above the ground and below the plank, tiles and grid lines', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();

		// The full stacking order: ground-top < water < plank bottom < plank top < tiles < grid.
		// Heights are read off the built objects so either regression fails; ground-top is the
		// highest GLB ground layer (stone -0.006, scripts/build_wuxia_assets.py) the stream must
		// clear — on the real build the water plane hid under every ground layer and read as walkable.
		const groundTop = -0.006;
		const waterY = scene.getObjectByName('grove-water')!.position.y;
		const plank = scene.getObjectByName('grove-plank') as THREE.Mesh;
		const halfThickness = (plank.geometry as THREE.BoxGeometry).parameters.height / 2;
		const plankBottom = plank.position.y - halfThickness;
		const plankTop = plank.position.y + halfThickness;
		const board = scene.getObjectByName('battle-board-10x8')!;
		const grid = board.children.find(
			(child) => child.type === 'LineSegments'
		) as THREE.LineSegments;
		// Select cues by kind, not elevation, so an empty selection fails the size checks below
		// instead of the height comparison passing through Math.min(...[]).
		const tiles = board.children.filter(
			(child): child is THREE.Mesh =>
				child instanceof THREE.Mesh && child.geometry.type === 'PlaneGeometry'
		);
		const { columns, rows } = sectTrainingYardDimensions(BAMBOO_SHRINE_GROVE_BOARD.terrain);
		expect(tiles).toHaveLength(columns * rows);
		expect(grid.geometry.getAttribute('position').count).toBe((columns + 1) * 2 + (rows + 1) * 2);
		const tileY = Math.min(...tiles.map((tile) => tile.position.y));
		const gridY = grid.geometry.getAttribute('position').getY(0);
		expect(groundTop).toBeLessThan(waterY);
		expect(waterY).toBeLessThan(plankBottom);
		expect(plankBottom).toBeLessThan(plankTop);
		expect(plankTop).toBeLessThan(tileY);
		expect(tileY).toBeLessThan(gridY);

		handle.dispose();
	});

	test('shows the four disciple actors at their posts and repositions them in battle', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		state.roster = cloneRoster(FULL_ROSTER);
		handle.render(state, 1 / 60);

		const disciples = ['junior_sister_mei', 'brother_shi', 'sister_lan', 'brother_tao'] as const;
		const expectAtPost = () => {
			for (const id of disciples) {
				const villager = getVillager(id);
				const actor = scene.getObjectByName(`actor-${villager.discipleId}`)!;
				expect(actor.visible, villager.discipleId).toBe(true);
				expect(actor.position.x).toBeCloseTo(villager.position.x);
				expect(actor.position.z).toBeCloseTo(villager.position.z);
				expect(actor.rotation.y).toBeCloseTo(villager.heading);
			}
		};
		expectAtPost();

		state.mode = {
			kind: 'battle',
			session: createBattleSession(
				createBattle(
					createEncounterSetup('bandits_at_the_gate', BANDITS_PLACEMENTS, state.roster, state.items)
				).state,
				'bandits_at_the_gate'
			)
		};
		handle.render(state, 1 / 60);
		for (const id of ['mei', 'shi', 'tao'] as const) {
			const actor = scene.getObjectByName(`actor-${id}`)!;
			expect(actor.visible, id).toBe(true);
			const centre = sectTrainingYardCellCentre(BANDITS_PLACEMENTS[id], BAMBOO_SHRINE_GROVE_BOARD);
			expect(actor.position.x).toBeCloseTo(centre.x);
			expect(actor.position.z).toBeCloseTo(centre.z);
		}
		// Undeployed squad members follow the reserve pattern and stay hidden.
		expect(scene.getObjectByName('actor-lan')!.visible).toBe(false);

		state.mode = { kind: 'explore' };
		handle.render(state, 1 / 60);
		expectAtPost();

		handle.dispose();
	});

	test('shows only the next practice dart and advances as Mei picks them up', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(() => () => {});
		const { handle, scene } = createScene();
		const state = createInitialGameState();
		handle.render(state, 1 / 60);

		const darts = scene.children.filter((child) => child.name === 'quest-dart');
		expect(darts).toHaveLength(MEI_DART_POINTS.length);
		const dartAt = (point: { x: number; z: number }) =>
			darts.find(
				(dart) =>
					Math.abs(dart.position.x - point.x) < 1e-6 && Math.abs(dart.position.z - point.z) < 1e-6
			)!;
		const allVisible = (visible: boolean) => {
			for (const dart of darts) expect(dart.visible).toBe(visible);
		};

		// The recruitment lines are locked while the first day runs.
		allVisible(false);

		state.quest = { stepIndex: QUEST_STEPS.length, stepProgress: 0 };
		// Mei's line still sits on its opening talk step, before the collect step.
		handle.render(state, 1 / 60);
		allVisible(false);

		state.questLines.mei_darts = { stepIndex: 1, stepProgress: 0 };
		handle.render(state, 1 / 60);
		expect(dartAt(MEI_DART_POINTS[0]).visible).toBe(true);
		expect(dartAt(MEI_DART_POINTS[1]).visible).toBe(false);
		expect(dartAt(MEI_DART_POINTS[2]).visible).toBe(false);

		state.questLines.mei_darts = { stepIndex: 1, stepProgress: 1 };
		handle.render(state, 1 / 60);
		expect(dartAt(MEI_DART_POINTS[0]).visible).toBe(false);
		expect(dartAt(MEI_DART_POINTS[1]).visible).toBe(true);
		expect(dartAt(MEI_DART_POINTS[2]).visible).toBe(false);

		state.questLines.mei_darts = { stepIndex: 1, stepProgress: 2 };
		handle.render(state, 1 / 60);
		expect(dartAt(MEI_DART_POINTS[0]).visible).toBe(false);
		expect(dartAt(MEI_DART_POINTS[1]).visible).toBe(false);
		expect(dartAt(MEI_DART_POINTS[2]).visible).toBe(true);

		state.questLines.mei_darts = { stepIndex: 2, stepProgress: 0 };
		handle.render(state, 1 / 60);
		allVisible(false);

		handle.dispose();
	});

	describe('rigged characters', () => {
		const CLIPS = [
			'idle',
			'walk',
			'dash',
			'strike_sword',
			'strike_staff',
			'strike_palm',
			'strike_dart',
			'guard',
			'hit',
			'defeated'
		];
		const EAST = Math.PI / 2;
		const NORTH = Math.PI;
		const CLOUD_SWEEP: BattleIntent[] = [
			{ type: 'selectMove', slot: 'finisher' },
			{ type: 'confirm' }
		];
		const people = { ...PEOPLE };

		afterEach(() => {
			for (const id of Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]) delete PEOPLE[id];
			Object.assign(PEOPLE, people);
		});

		/** Stand-ins for the character files. Each clip holds the hip at its own x. */
		function serveCharacters(missing: string[] = []) {
			const geometry = new THREE.BoxGeometry();
			const count = geometry.getAttribute('position').count;
			geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
			geometry.setAttribute(
				'skinWeight',
				new THREE.BufferAttribute(new Float32Array(count * 4), 4)
			);
			const armature = new THREE.Group();
			armature.name = 'Armature';
			armature.scale.setScalar(0.9);
			const hip = new THREE.Bone();
			hip.name = 'Hip';
			const weapon = new THREE.Bone();
			weapon.name = 'Weapon_R';
			hip.add(weapon);
			const body = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
			armature.add(body, hip);
			const rig = new THREE.Group();
			rig.name = 'Rig';
			rig.add(armature);
			rig.updateMatrixWorld(true);
			body.bind(new THREE.Skeleton([hip, weapon]));
			const jian = new THREE.Group();
			jian.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
			const clips = CLIPS.map(
				(name, index) =>
					new THREE.AnimationClip(name, 1, [
						new THREE.VectorKeyframeTrack(
							'Hip.position',
							[0, 1],
							[index + 1, 0, 0, index + 1, 0, 0]
						)
					])
			);
			const files = {
				initiate: { scene: rig, animations: [] },
				animations: { scene: new THREE.Group(), animations: clips },
				jian: { scene: jian, animations: [] }
			};
			let arrive!: () => void;
			const arrived = new Promise<void>((resolve) => (arrive = resolve));
			const loadAsync = vi
				.spyOn(GLTFLoader.prototype, 'loadAsync')
				.mockImplementation(async (url) => {
					await arrived;
					const name = url.split('/').at(-1)!.replace('.glb', '') as keyof typeof files;
					if (missing.includes(name)) throw new Error('404');
					return files[name] as unknown as GLTF;
				});
			return { loadAsync, arrive, geometry };
		}

		function dataset() {
			return rendererMocks.instances.at(-1)!.domElement.dataset;
		}

		async function settled() {
			await vi.waitFor(() => expect(dataset().characters).not.toBe('loading'));
		}

		/** A scene whose pack is ready and whose characters have arrived. */
		async function riggedScene() {
			const assets = mockAssetPack();
			const characters = serveCharacters();
			const created = createScene();
			assets.ready();
			characters.arrive();
			await settled();
			const hero = created.scene.getObjectByName('actor-hero') as THREE.Group;
			return { ...created, characters, hero };
		}

		const playing = (actor: THREE.Object3D) =>
			CLIPS[Math.round(actor.getObjectByName('Hip')!.position.x) - 1];

		/** The first-day spar with the hero one cell south of Lu, still facing east. */
		function sparFrom(state: GameState, luGuards = false): BattleSession {
			const battle = createBattle(
				createEncounterSetup('first_day_spar', {}, DEFAULT_HERO_ROSTER, state.items)
			).state;
			battle.fighters.find((fighter) => fighter.id === 'hero')!.cell = { x: 5, z: 4 };
			battle.fighters.find((fighter) => fighter.id === 'lu')!.guarding = luGuards;
			const session = createBattleSession(battle, 'first_day_spar');
			state.mode = { kind: 'battle', session };
			return session;
		}

		/** Live frames: the simulation, then the renderer. */
		function play(
			handle: ReturnType<typeof createScene>['handle'],
			state: GameState,
			session: BattleSession,
			frames: number,
			intents: BattleIntent[] = []
		) {
			for (let frame = 0; frame < frames; frame += 1) {
				stepBattleSession(session, intents, 0.02, false, state.items.quickSlots);
				handle.render(state, 0.02);
				intents = [];
			}
		}

		function playUntil(
			handle: ReturnType<typeof createScene>['handle'],
			state: GameState,
			session: BattleSession,
			done: () => boolean
		) {
			for (let frame = 0; frame < 100 && !done(); frame += 1) play(handle, state, session, 1);
			expect(done()).toBe(true);
		}

		/** Sweeps north and stops on the first frame of the strike. */
		async function midSwing() {
			const rigged = await riggedScene();
			const state = createInitialGameState();
			const session = sparFrom(state);
			rigged.handle.render(state, 0.02);
			play(rigged.handle, state, session, 1, CLOUD_SWEEP);
			playUntil(rigged.handle, state, session, () => session.shown.fighters.hero.pose === 'strike');
			play(rigged.handle, state, session, 7);
			expect(playing(rigged.hero)).toBe('strike_sword');
			expect(rigged.hero.rotation.y).toBeCloseTo(NORTH);
			return { ...rigged, state, session };
		}

		test.each([
			['ready', true],
			['ready', false],
			['fallback', true],
			['fallback', false]
		] as const)(
			'loads characters once the village pack is %s, swapping only on success: %s',
			async (pack, succeeds) => {
				vi.spyOn(console, 'warn').mockImplementation(() => {});
				const assets = mockAssetPack();
				let settlePack = assets.ready;
				if (pack === 'fallback') {
					loaderMock.loadWuxiaAssets.mockImplementation(
						(_targets: AssetTargets, _cel: CelLook, onStatus: (status: 'fallback') => void) => {
							settlePack = () => onStatus('fallback');
							return () => {};
						}
					);
				}
				const characters = serveCharacters(succeeds ? [] : ['animations']);
				const { handle, scene } = createScene();
				const hero = scene.getObjectByName('actor-hero')!;
				expect(dataset().characters).toBe('loading');
				expect(characters.loadAsync).not.toHaveBeenCalled();

				settlePack();
				expect(characters.loadAsync).toHaveBeenCalled();
				characters.arrive();
				await settled();
				handle.render(createInitialGameState(), 1 / 60);

				expect(dataset().assets).toBe(pack);
				expect(dataset().characters).toBe(succeeds ? 'ready' : 'fallback');
				const rig = hero.getObjectByName('Rig');
				// What the pack left on show: its own hero, or the procedural body when it failed.
				const oldBody =
					pack === 'ready'
						? [hero.getObjectByName('Player')!]
						: hero.children.filter((child) => child !== rig);
				expect(oldBody.length).toBeGreaterThan(0);
				expect(oldBody.map((child) => child.visible)).toEqual(oldBody.map(() => !succeeds));
				expect(rig !== undefined).toBe(succeeds);
				if (rig) {
					const inked = meshesOf(rig).filter((mesh) => mesh.userData[IS_INK]);
					// Body and jian, the body's ink skinned with it.
					expect(inked).toHaveLength(2);
					expect(inked.filter((mesh) => mesh instanceof THREE.SkinnedMesh)).toHaveLength(1);
					for (const mesh of meshesOf(rig)) {
						if (!mesh.userData[IS_INK]) expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
					}
					expect(playing(hero)).toBe('idle');
				}
				handle.dispose();
			}
		);

		test('starts no character load after dispose and leaves nothing behind', () => {
			const assets = mockAssetPack();
			const characters = serveCharacters();
			const { handle, scene } = createScene();
			const hero = scene.getObjectByName('actor-hero')!;

			handle.dispose();
			assets.ready();

			expect(characters.loadAsync).not.toHaveBeenCalled();
			expect(hero.getObjectByName('Rig')).toBeUndefined();
		});

		test('releases the character files once on dispose', async () => {
			const { handle, hero, characters } = await riggedScene();
			const release = vi.spyOn(characters.geometry, 'dispose');

			handle.dispose();
			handle.dispose();

			expect(release).toHaveBeenCalledOnce();
			expect(hero.getObjectByName('Rig')).toBeUndefined();
		});

		test('changes nobody else, and gives the villagers no battle ring', async () => {
			PEOPLE.auntie_qin = { file: 'initiate', unarmed: true };
			const { handle, scene } = await riggedScene();
			const state = createInitialGameState();
			handle.render(state, 1 / 60);

			const qin = actorAt(scene, getVillager('auntie_qin').position)!;
			expect(qin.getObjectByName('Rig')).toBeDefined();
			expect(playing(qin)).toBe('idle');
			// Drawn after the ink, like the old body, so a hidden hero never inks over her.
			for (const mesh of meshesOf(qin.getObjectByName('Rig')!)) {
				expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
			}
			for (const id of ['lu', 'mei', 'shi', 'lan', 'tao']) {
				expect(scene.getObjectByName(`actor-${id}`)!.getObjectByName('Rig')).toBeUndefined();
			}
			expect(
				actorAt(scene, getVillager('old_zhu').position)!.getObjectByName('Mentor')!.visible
			).toBe(true);

			state.mode = { kind: 'battle', session: practiceCombatSession(state) };
			handle.render(state, 1 / 60);

			expect(qin.visible).toBe(false);
			for (const id of ['elder_shen', 'auntie_qin', 'old_zhu', 'peddler_wei']) {
				expect(scene.getObjectByName(`battle-${id}-ring`)).toBeUndefined();
			}
			handle.dispose();
		});

		test('walks and dashes the hero in the village, but not on the first frame back', async () => {
			const { handle, hero } = await riggedScene();
			const state = createInitialGameState();
			const step = (seconds: number, move = true) => {
				for (let time = 0; time < seconds; time += 0.02) {
					if (move) state.player.position = { x: state.player.position.x + 0.084, z: 0 };
					handle.render(state, 0.02);
				}
			};

			step(0.3);
			expect(playing(hero)).toBe('walk');
			step(0.3, false);
			expect(playing(hero)).toBe('idle');
			state.player.dashCooldown = 1.2;
			step(0.2, false);
			expect(playing(hero)).toBe('dash');

			state.mode = { kind: 'battle', session: practiceCombatSession(state) };
			handle.render(state, 0.02);
			state.mode = { kind: 'explore' };
			state.player.dashCooldown = 0;
			step(0.02);
			expect(playing(hero)).toBe('idle');
			handle.dispose();
		});

		test('freezes the animation while paused', async () => {
			const { handle, hero, state, session } = await midSwing();
			const pose = () => [hero.getObjectByName('Hip')!.position.x, hero.rotation.y];
			const before = pose();

			state.paused = true;
			play(handle, state, session, 1);
			handle.render(state, 2);

			expect(pose()).toEqual(before);
			handle.dispose();
		});

		test('turns a strike to its target until the clip ends, while the ring stays', async () => {
			const { handle, scene, hero } = await riggedScene();
			const state = createInitialGameState();
			const session = sparFrom(state);
			handle.render(state, 0.02);
			const ring = scene.getObjectByName('battle-hero-ring')!;
			play(handle, state, session, 1, CLOUD_SWEEP);
			while (session.shown.fighters.hero.pose !== 'strike') {
				expect(hero.rotation.y).toBeCloseTo(EAST);
				play(handle, state, session, 1);
			}

			let framesAfterDrain = 0;
			// The first strike frame and the 0.45 s of the clip.
			for (let frame = 0; frame < 23; frame += 1) {
				expect(hero.rotation.y, `frame ${frame}`).toBeCloseTo(NORTH);
				expect(ring.rotation.y).toBeCloseTo(EAST);
				if (session.pending.length === 0) framesAfterDrain += 1;
				play(handle, state, session, 1);
			}
			expect(framesAfterDrain).toBeGreaterThan(0);
			play(handle, state, session, 1);
			expect(hero.rotation.y).toBeCloseTo(EAST);
			expect(ring.rotation.y).toBeCloseTo(EAST);
			expect([hero.position.y, hero.rotation.x, hero.rotation.z]).toEqual([0, 0, 0]);
			expect(hero.scale.toArray()).toEqual([1, 1, 1]);
			handle.dispose();
		});

		test('keeps the current facing for an attack aimed at its own cell', async () => {
			const { handle, hero } = await riggedScene();
			const state = createInitialGameState();
			const session = sparFrom(state);
			handle.render(state, 0.02);
			play(handle, state, session, 1, CLOUD_SWEEP);
			const [attack] = session.pending;
			if (attack.type !== 'attacked') throw new Error('the sweep should wait to play');
			attack.aim = { ...session.shown.fighters.hero.cell };
			// The frame above already saw the real aim, and leaving the battle forgets it.
			handle.render({ ...state, mode: { kind: 'explore' } }, 0.02);

			playUntil(handle, state, session, () => session.shown.fighters.hero.pose === 'strike');
			expect(hero.rotation.y).toBeCloseTo(EAST);
			play(handle, state, session, 7);
			expect(playing(hero)).toBe('strike_sword');
			expect(hero.rotation.y).toBeCloseTo(EAST);
			handle.dispose();
		});

		test('turns a counter to the attacker, and a hit cuts the swing it interrupts', async () => {
			PEOPLE.lu = { file: 'initiate' };
			const { handle, scene, hero } = await riggedScene();
			const state = createInitialGameState();
			const session = sparFrom(state, true);
			// Another art than the hero's, so each fighter's own picks the strike.
			session.battle.fighters.find((fighter) => fighter.id === 'lu')!.externalArtId = 'stone_palm';
			handle.render(state, 0.02);
			const lu = scene.getObjectByName('actor-lu')!;
			const luRing = scene.getObjectByName('battle-lu-ring')!;
			play(handle, state, session, 1, CLOUD_SWEEP);

			playUntil(handle, state, session, () => session.shown.fighters.lu.pose === 'strike');
			expect(lu.rotation.y).toBeCloseTo(0);
			expect(luRing.rotation.y).toBeCloseTo(-EAST);
			expect(hero.rotation.y).toBeCloseTo(NORTH);

			playUntil(handle, state, session, () => session.shown.fighters.hero.pose === 'hit');
			expect(hero.rotation.y).toBeCloseTo(EAST);
			play(handle, state, session, 7);
			// One model, two actors, two clips in the same frame.
			expect(playing(hero)).toBe('hit');
			expect(playing(lu)).toBe('strike_palm');
			expect(lu.rotation.y).toBeCloseTo(0);
			handle.dispose();
		});

		test.each(['return', 'retry'] as const)('drops a swing cut short by %s', async (leave) => {
			const { handle, hero, state } = await midSwing();

			if (leave === 'return') state.mode = { kind: 'explore' };
			else sparFrom(state);
			handle.render(state, 0.02);

			expect(playing(hero)).toBe('idle');
			expect(hero.rotation.y).toBeCloseTo(leave === 'return' ? state.player.heading : EAST);
			handle.dispose();
		});

		test('stands still while deployment moves a fighter', async () => {
			const { handle, hero } = await riggedScene();
			const state = createInitialGameState();
			const session = createDeploymentSession('practice_spar');
			state.mode = { kind: 'battle', session };
			handle.render(state, 0.02);
			const before = hero.position.clone();

			session.placements.hero = { x: 2, z: 2 };
			for (let frame = 0; frame < 10; frame += 1) handle.render(state, 0.02);

			expect(hero.position.equals(before)).toBe(false);
			expect(playing(hero)).toBe('idle');
			handle.dispose();
		});

		test('stands a character upright when it arrives while the old body leans', async () => {
			const assets = mockAssetPack();
			const characters = serveCharacters();
			const { handle, scene } = createScene();
			assets.ready();
			const state = createInitialGameState();
			const session = sparFrom(state);
			session.shown.fighters.hero.pose = 'hit';
			handle.render(state, 0.02);
			const hero = scene.getObjectByName('actor-hero')!;
			expect(hero.rotation.z).not.toBe(0);

			characters.arrive();
			await settled();
			handle.render(state, 0.02);

			expect([hero.position.y, hero.rotation.x, hero.rotation.z]).toEqual([0, 0, 0]);
			expect(hero.scale.toArray()).toEqual([1, 1, 1]);
			expect(hero.getObjectByName('Armature')!.scale.x).toBe(0.9);
			handle.dispose();
		});
	});
});
