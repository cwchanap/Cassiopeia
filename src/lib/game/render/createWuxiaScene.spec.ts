import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { createInitialGameState } from '$lib/game/simulation/state';
import type { DashEffect } from '$lib/game/simulation/types';
import {
	createBattle,
	createEncounterSetup,
	DEFAULT_HERO_ROSTER,
	getMoveTargets,
	getReachableCells,
	sectTrainingYardCellAt,
	sectTrainingYardCellCentre
} from '$lib/game/simulation/battle';
import {
	createBattleSession,
	refreshBattleOverlay,
	selectBattle,
	stepBattleSession
} from '$lib/game/simulation/battleSession';
import {
	DASH_MARKERS,
	getVillager,
	SHRINE_BELL,
	VILLAGERS
} from '$lib/game/simulation/villageContent';
import { IS_INK, PLAYER_RENDER_ORDER } from './inkSilhouette';
import { battleCameraFocus, computeWuxiaCameraPose, projectWorldToScreen } from './camera';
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

describe('syncEffects', () => {
	test('disposes an expired effect geometry and material immediately', () => {
		const scene = new THREE.Scene();
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};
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
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};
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
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};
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
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};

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
	const atlas = new THREE.MeshStandardMaterial({ name: 'Handpainted_Wuxia_Atlas', map: texture });
	const skin = new THREE.MeshStandardMaterial({ name: 'Warm_skin' });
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

describe('villager actors', () => {
	test('builds stationary procedural actors at every authored post, including off-screen Zhu and Wei', () => {
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};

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
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};
		const { model, geometry, texture, atlas, skin } = createFakeMentorModel();

		const clone = cloneVillagerModel(model, 0x112233, resources);
		const meshes = meshesOf(clone);
		expect(meshes).toHaveLength(2);

		const atlasMesh = meshes.find(
			(mesh) => (mesh.material as THREE.Material).name === 'Handpainted_Wuxia_Atlas'
		)!;
		const tinted = atlasMesh.material as THREE.MeshStandardMaterial;
		expect(tinted).not.toBe(atlas);
		expect(tinted.color.getHex()).toBe(0x112233);
		expect(tinted.map).toBe(texture);
		expect(atlasMesh.geometry).toBe(geometry);
		expect(meshes.find((mesh) => mesh.material === skin)).toBeDefined();
		expect(resources.materials).toEqual([tinted]);

		const second = cloneVillagerModel(model, 0x445566, resources);
		const secondTinted = meshesOf(second).find(
			(mesh) => (mesh.material as THREE.Material).name === 'Handpainted_Wuxia_Atlas'
		)!.material as THREE.MeshStandardMaterial;
		expect(secondTinted).not.toBe(tinted);
		expect(secondTinted.color.getHex()).toBe(0x445566);
		expect(secondTinted.map).toBe(texture);
		expect(resources.materials).toHaveLength(2);
	});

	test('keeps the procedural villager untouched when the pack never arrives', () => {
		const resources = {
			geometries: [] as THREE.BufferGeometry[],
			materials: [] as THREE.Material[]
		};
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

	beforeEach(() => {
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		loaderMock.loadWuxiaAssets.mockReset();
		rendererMocks.instances.length = 0;
	});

	afterEach(() => {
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
			(targets: AssetTargets, onStatus: (status: 'ready' | 'fallback') => void): (() => void) => {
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

		for (const villager of VILLAGERS) {
			const actor = actorAt(scene, villager.position);
			expect(actor).toBeDefined();
			for (const mesh of meshesOf(actor!)) {
				if (mesh.visible) expect(mesh.renderOrder).toBe(PLAYER_RENDER_ORDER);
			}
		}
		const bell = actorAt(scene, SHRINE_BELL.position);
		expect(bell?.children.length).toBeGreaterThan(0);

		const tints: THREE.MeshStandardMaterial[] = [];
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
						tints.push(entry as THREE.MeshStandardMaterial);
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
		expect(renderer.disposed).toBe(true);
		expect(renderer.contextLost).toBe(true);
		expect(renderer.domElement.removed).toBe(true);
	});

	test('keeps every procedural actor visible and ordered when the load reports fallback', () => {
		loaderMock.loadWuxiaAssets.mockImplementation(
			(_targets: AssetTargets, onStatus: (status: 'ready' | 'fallback') => void) => {
				onStatus('fallback');
				return () => {};
			}
		);

		const { handle, renderer, scene } = createScene();
		expect(renderer.domElement.dataset.assets).toBe('fallback');

		for (const villager of VILLAGERS) {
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
		const follow = battleCameraFocus({ x: 0, z: 0 }, sectTrainingYardCellCentre({ x: 1, z: 3 }));
		const expected = computeWuxiaCameraPose({
			mode: 'battle',
			playerPosition: state.player.position,
			viewport,
			battle: {
				centre: { x: 0, z: 0 },
				active: sectTrainingYardCellCentre({ x: 1, z: 3 }),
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
					active: sectTrainingYardCellCentre({ x: 1, z: 3 }),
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
				const centre = sectTrainingYardCellCentre({ x, z });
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
		const battleCell = sectTrainingYardCellCentre({ x: 5, z: 3 });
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
				(object.material as THREE.Material).transparent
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
			const cell = sectTrainingYardCellAt({ x: tile.position.x, z: tile.position.z });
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
			const from = sectTrainingYardCellCentre(expected[index]);
			const to = sectTrainingYardCellCentre(expected[index + 1]);
			path.getMatrixAt(index, matrix);
			const middle = new THREE.Vector3().setFromMatrixPosition(matrix);
			expect(middle.x).toBeCloseTo((from.x + to.x) / 2);
			expect(middle.z).toBeCloseTo((from.z + to.z) / 2);
		}
		session.result = { outcome: 'victory', reward: null, questAdvanced: false, rounds: 3 };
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
		const hero = actorAt(scene, sectTrainingYardCellCentre({ x: 1, z: 3 }))!;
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
		const hero = actorAt(scene, sectTrainingYardCellCentre({ x: 1, z: 3 }))!;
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
		const hero = actorAt(scene, sectTrainingYardCellCentre({ x: 1, z: 3 }))!;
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
		const hero = actorAt(scene, sectTrainingYardCellCentre({ x: 1, z: 3 }))!;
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
				const cell = sectTrainingYardCellAt(object.position);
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
});
