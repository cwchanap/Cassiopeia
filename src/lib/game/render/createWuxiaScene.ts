import * as THREE from 'three';
import { createInitialGameState } from '$lib/game/simulation/state';
import {
	BAMBOO_SHRINE_GROVE_BOARD,
	DISCIPLES,
	ENCOUNTERS,
	SECT_TRAINING_YARD_BOARD,
	SECT_TRAINING_YARD_CELL_SIZE,
	SECT_TRAINING_YARD_POST_CELLS,
	boardFrame,
	sectTrainingYardCellCentre,
	sectTrainingYardDimensions
} from '$lib/game/simulation/battle';
import { battleShownPosition } from '$lib/game/simulation/battleSession';
import { collectPointsRemaining } from '$lib/game/simulation/quest';
import {
	DASH_MARKERS,
	MEI_DART_POINTS,
	SHRINE_BELL,
	VILLAGERS,
	getVillager,
	type VillagerContent
} from '$lib/game/simulation/villageContent';
import type { BattleBoard, Cell, EncounterId, Facing } from '$lib/game/simulation/battle';
import type {
	BattlePose,
	BattleSession,
	DashEffect,
	DeploymentSession,
	GameState,
	Vec2
} from '$lib/game/simulation/types';
import {
	battlePhaseNeedsSeed,
	cameraFollowFactor,
	computeWuxiaCameraPose,
	followCameraPose,
	orthoFrustum,
	type BattleCameraInsets,
	type BattlePhase,
	type WuxiaCameraPose,
	type WuxiaViewport
} from './camera';
import { IS_OUTLINE, aimSun, createCelLook, type CelLook } from './celLook';
import {
	createCharacterAnimator,
	type CharacterAnimator,
	type CharacterFacts
} from './characterAnimator';
import { loadCharacters } from './characterModels';
import {
	IS_INK,
	PLAYER_RENDER_ORDER,
	addInkSilhouette,
	createInkMaterial,
	setMeshRenderOrder
} from './inkSilhouette';
import { loadWuxiaAssets } from './wuxiaAssets';
import { WORLD_BOUNDS } from '$lib/game/simulation/world';
import layout from '../world-layout.json';

export type WuxiaProjectionFrame = {
	pose: WuxiaCameraPose;
	viewport: WuxiaViewport;
};

export type WuxiaScene = {
	render(snapshot: GameState, deltaTime: number): WuxiaProjectionFrame | null;
	dispose(): void;
};

export type WuxiaSceneOptions = {
	/** HUD-owned clear-field insets; the renderer supplies its actual viewport and phase. */
	getBattleInsets?: (viewport: WuxiaViewport, phase: BattlePhase) => BattleCameraInsets;
};

type SceneResources = {
	geometries: THREE.BufferGeometry[];
	materials: THREE.Material[];
	cel: CelLook;
};

const playerColor = 0xf4eee4;
const rivalColor = 0x33413b;
const mentorColor = 0x6a796c;
const qinColor = 0x7a5560;
const zhuColor = 0x6e5f49;
const weiColor = 0x54617a;
type BoardOverlay = {
	group: THREE.Group;
	/** Highlight tiles in row-major board order; index with the board's own column count. */
	tiles: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
	columns: number;
};

type BattleOverlay = {
	group: THREE.Group;
	/** Grid, mist and highlight tiles per distinct encounter board, from its own dimensions. */
	boards: Map<BattleBoard, BoardOverlay>;
	tints: Record<'range' | 'aim' | 'affected' | 'hit', THREE.MeshBasicMaterial>;
	path: THREE.InstancedMesh;
	cursor: THREE.Mesh;
	/** Side/selection facing rings keyed by the same actor IDs as the actor map. */
	rings: Map<string, THREE.Group>;
	ringMaterials: Record<'squad' | 'enemy' | 'selected', THREE.MeshBasicMaterial>;
	/** Dashed jade starting cells, one static group per authored encounter. */
	jade: Map<EncounterId, THREE.Group>;
};

const FACING_HEADINGS: Record<Facing, number> = {
	N: Math.PI,
	E: Math.PI / 2,
	S: 0,
	W: -Math.PI / 2
};

/** Everything there is to say about a character who is only standing somewhere. */
const STANDING: CharacterFacts = { pose: 'idle' };

export function createWuxiaScene(host: HTMLElement, options: WuxiaSceneOptions = {}): WuxiaScene {
	const cel = createCelLook();
	const resources: SceneResources = { geometries: [], materials: [], cel };
	const renderer = new THREE.WebGLRenderer({
		antialias: true,
		alpha: false,
		preserveDrawingBuffer: true
	});
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.domElement.className = 'wuxia-canvas';
	host.appendChild(renderer.domElement);

	const scene = new THREE.Scene();

	// The frustum is reapplied every frame so battle view-height changes and resizes stay in sync.
	const camera = new THREE.OrthographicCamera();
	const cameraTarget = new THREE.Vector3();
	let cameraPose: WuxiaCameraPose | null = null;
	let renderedMode: GameState['mode']['kind'] | null = null;
	let renderedViewport: WuxiaViewport | null = null;
	let renderedBattlePhase: BattlePhase | null = null;

	const sunlight = cel.light(renderer, scene);
	const player = createDisciple(playerColor, resources);
	const inkMaterial = material(createInkMaterial(), resources);
	addInkSilhouette(player, inkMaterial);
	// Actors draw after ink so an occluded player's silhouette never paints over them.
	const rival = createVillagerActor(getVillager('senior_brother_lu'), rivalColor, resources);
	const elderShen = getVillager('elder_shen');
	const mentor = createVillagerActor(elderShen, mentorColor, resources);
	const auntieQin = getVillager('auntie_qin');
	const qin = createVillagerActor(auntieQin, qinColor, resources);
	const oldZhu = getVillager('old_zhu');
	const zhu = createVillagerActor(oldZhu, zhuColor, resources);
	const peddlerWei = getVillager('peddler_wei');
	const wei = createVillagerActor(peddlerWei, weiColor, resources);
	// One keyed actor per authored fighter ID: the hero uses the player, Lu the village rival on
	// either side, and every other disciple/enemy a tinted procedural actor built once here.
	const actors = new Map<string, THREE.Group>([
		['hero', player],
		['lu', rival]
	]);
	const actorTints = new Map<string, number>();
	for (const disciple of Object.values(DISCIPLES)) {
		if (actors.has(disciple.id)) continue;
		actors.set(disciple.id, createBattleActor(disciple.tint, resources));
		actorTints.set(disciple.id, disciple.tint);
	}
	for (const encounter of Object.values(ENCOUNTERS)) {
		for (const enemy of encounter.enemies) {
			if (actors.has(enemy.id)) continue;
			actors.set(enemy.id, createBattleActor(enemy.tint, resources));
			actorTints.set(enemy.id, enemy.tint);
		}
	}
	for (const [id, actor] of actors) actor.name = `actor-${id}`;
	const glbClones: THREE.Object3D[] = [];
	const effects = new Map<number, THREE.Mesh>();
	let disposed = false;

	const villageMaterials = createVillageMaterials(resources);
	const village = createVillageFallback(villageMaterials, resources);
	scene.add(village);
	for (const bamboo of createBamboo(resources)) {
		village.add(bamboo);
	}
	for (const post of createTrainingPosts(resources)) {
		scene.add(post);
	}
	scene.add(player);
	scene.add(rival);
	scene.add(mentor);
	scene.add(qin);
	scene.add(zhu);
	scene.add(wei);
	for (const [id, actor] of actors) {
		if (id !== 'hero' && id !== 'lu') scene.add(actor);
	}
	scene.add(createShrineBell(resources));
	const markerIdleMaterial = material(cel.material({ color: 0x8fa89b }), resources);
	const markerActiveMaterial = material(
		cel.material({ color: 0xf2dfad, emissive: 0xb9822e, emissiveIntensity: 0.8 }),
		resources
	);
	const dashMarkers = createDashMarkers(resources, markerIdleMaterial);
	for (const markerMesh of dashMarkers) {
		scene.add(markerMesh);
	}
	const battleOverlay = createBattleOverlay(resources, actors.keys());
	battleOverlay.group.visible = false;
	scene.add(battleOverlay.group);
	// Built once into the grove board's group, so it shows and hides with the active board.
	const groveOverlay = battleOverlay.boards.get(BAMBOO_SHRINE_GROVE_BOARD);
	if (groveOverlay) {
		groveOverlay.group.add(
			createGroveDressing(BAMBOO_SHRINE_GROVE_BOARD, villageMaterials, resources)
		);
	}
	const darts = createPracticeDarts(resources);
	for (const dart of darts) scene.add(dart);
	// The four villagers who never fight stay out of `actors`, which gets rings and battle hiding.
	const characterTargets = new Map([
		...actors,
		['elder_shen', mentor],
		['auntie_qin', qin],
		['old_zhu', zhu],
		['peddler_wei', wei]
	]);
	/** Animators of the actor groups that have their own model. */
	const rigs = new Map<THREE.Group, CharacterAnimator>();
	let disposeCharacters = () => {};
	let renderedSession: object | null = null;
	let animationTime = 0;
	renderer.domElement.dataset.assets = 'loading';
	renderer.domElement.dataset.characters = 'loading';
	const disposeAssets = loadWuxiaAssets(
		{ Player: player, Rival: rival, Mentor: mentor, Village: village },
		cel,
		(status) => {
			renderer.domElement.dataset.assets = status;
			// Newly attached GLB meshes need their own ink; already-inked procedural meshes are skipped.
			if (status === 'ready') {
				// Clones the un-inked Player model before the hero's own ink children exist.
				attachGlbClones();
				addInkSilhouette(player, inkMaterial);
				for (const actor of [rival, mentor, qin, zhu, wei]) {
					setMeshRenderOrder(actor, PLAYER_RENDER_ORDER);
				}
			}
			// Only now: the pack hides what an actor holds, and the clones copy the old bodies.
			startCharacters();
		}
	);

	function startCharacters(): void {
		if (disposed) return;
		disposeCharacters = loadCharacters(
			characterTargets,
			cel,
			(group, model, clips) => {
				if (group === player) addInkSilhouette(model, inkMaterial);
				else setMeshRenderOrder(model, PLAYER_RENDER_ORDER);
				rigs.set(group, createCharacterAnimator(model, clips));
			},
			(status) => {
				renderer.domElement.dataset.characters = status;
			}
		);
	}

	/** Old bodies are posed by code. A rigged one is only placed and turned; its clips do the rest. */
	function placeFighter(
		group: THREE.Group,
		position: Vec2,
		heading: number,
		facts: CharacterFacts,
		elapsed?: number
	): void {
		const rig = rigs.get(group);
		if (!rig) {
			applyFighter(group, position, heading, facts.pose, elapsed, facts.moving);
			return;
		}
		const strikeHeading = rig.update(facts, animationTime);
		group.position.set(position.x, 0, position.z);
		group.rotation.set(0, strikeHeading ?? heading, 0);
		group.scale.set(1, 1, 1);
	}

	function attachGlbClones(): void {
		const mentorModel = mentor.getObjectByName('Mentor');
		if (mentorModel) {
			for (const { group, color } of [
				{ group: qin, color: qinColor },
				{ group: zhu, color: zhuColor },
				{ group: wei, color: weiColor }
			]) {
				for (const child of group.children) child.visible = false;
				const clone = cloneVillagerModel(mentorModel, color, resources);
				group.add(clone);
				glbClones.push(clone);
				for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
					group.userData[joint] = clone.getObjectByName(`${mentorModel.name}_${joint}`);
				}
			}
		}

		const playerModel = player.getObjectByName('Player');
		if (!playerModel) return;
		for (const [id, actor] of actors) {
			if (id === 'hero' || id === 'lu') continue;
			const color = actorTints.get(id);
			if (color === undefined) continue;
			for (const child of actor.children) child.visible = false;
			const clone = cloneVillagerModel(playerModel, color, resources);
			setMeshRenderOrder(clone, PLAYER_RENDER_ORDER);
			actor.add(clone);
			glbClones.push(clone);
			for (const joint of ['Arm_L', 'Arm_R', 'Leg_L', 'Leg_R']) {
				actor.userData[joint] = clone.getObjectByName(`${playerModel.name}_${joint}`);
			}
		}
	}

	function render(snapshot: GameState, deltaTime: number): WuxiaProjectionFrame | null {
		if (disposed) return null;
		const viewport = resize();
		const battleSession = snapshot.mode.kind === 'battle' ? snapshot.mode.session : null;
		const inBattle = battleSession !== null;
		const phase: BattlePhase | null = battleSession?.phase ?? null;
		let activePosition: Vec2 | null = null;
		if (battleSession !== renderedSession) {
			for (const rig of rigs.values()) rig.reset();
			renderedSession = battleSession;
		}
		animationTime = snapshot.paused ? 0 : deltaTime;

		mentor.visible = !inBattle;
		qin.visible = !inBattle;
		zhu.visible = !inBattle;
		wei.visible = !inBattle;
		for (const markerMesh of dashMarkers) markerMesh.visible = !inBattle;
		for (const [id, actor] of actors) {
			if (id !== 'hero') actor.visible = false;
		}
		for (const ring of battleOverlay.rings.values()) ring.visible = false;
		for (const jade of battleOverlay.jade.values()) jade.visible = false;
		for (const boardOverlay of battleOverlay.boards.values()) {
			boardOverlay.group.visible = false;
			for (const tile of boardOverlay.tiles) tile.visible = false;
		}
		battleOverlay.path.visible = false;
		battleOverlay.cursor.visible = false;
		battleOverlay.group.visible = inBattle;
		if (battleSession) {
			const boardOverlay = battleOverlay.boards.get(ENCOUNTERS[battleSession.encounterId].board);
			if (boardOverlay) boardOverlay.group.visible = true;
		}
		// Only the next dart in order can be picked up, so only it is drawn.
		const remainingDarts = collectPointsRemaining(snapshot).slice(0, 1);
		for (const dart of darts) {
			const point = dart.userData.point as Vec2;
			dart.visible = remainingDarts.some((p) => p.x === point.x && p.z === point.z);
		}

		if (battleSession?.phase === 'deployment') {
			activePosition = renderDeployment(snapshot, battleSession);
		} else if (battleSession?.phase === 'combat') {
			activePosition = renderCombat(snapshot, battleSession);
		} else {
			renderVillage(snapshot);
		}
		syncMarkers(
			inBattle ? -1 : (snapshot.markerProgress?.current ?? -1),
			dashMarkers,
			markerActiveMaterial,
			markerIdleMaterial
		);

		const boardFrameData = battleSession
			? boardFrame(ENCOUNTERS[battleSession.encounterId].board)
			: null;
		const desiredPose = computeWuxiaCameraPose({
			mode: snapshot.mode.kind,
			playerPosition: snapshot.player.position,
			viewport,
			battle:
				inBattle && activePosition && boardFrameData
					? {
							centre: boardFrameData.centre,
							active: activePosition,
							width: boardFrameData.width,
							depth: boardFrameData.depth,
							insets: phase ? options.getBattleInsets?.(viewport, phase) : undefined
						}
					: null
		});
		// Entering or leaving battle changes the focus basis and view height. A phase switch swaps
		// the whole clear rectangle (deployment bands vs combat panels), and resizing changes it
		// too, so seed those frames instead of easing through an unsafe rectangle.
		const mode = snapshot.mode.kind;
		const battleTransition =
			(mode === 'battle') !== (renderedMode === 'battle') && renderedMode !== null;
		const viewportChanged =
			renderedViewport !== null &&
			(renderedViewport.width !== viewport.width || renderedViewport.height !== viewport.height);
		cameraPose =
			battleTransition ||
			battlePhaseNeedsSeed(renderedBattlePhase, phase) ||
			(mode === 'battle' && viewportChanged)
				? desiredPose
				: followCameraPose(cameraPose, desiredPose, cameraFollowFactor(deltaTime));
		renderedMode = mode;
		renderedViewport = viewport;
		renderedBattlePhase = phase;
		camera.position.set(cameraPose.position.x, cameraPose.position.y, cameraPose.position.z);
		cameraTarget.set(cameraPose.target.x, cameraPose.target.y, cameraPose.target.z);
		camera.lookAt(cameraTarget);

		const frustum = orthoFrustum(cameraPose, viewport);
		camera.left = frustum.left;
		camera.right = frustum.right;
		camera.top = frustum.top;
		camera.bottom = frustum.bottom;
		camera.near = frustum.near;
		camera.far = frustum.far;
		camera.updateProjectionMatrix();

		aimSun(sunlight, cameraPose);

		renderer.render(scene, camera);
		return { pose: cameraPose, viewport };
	}

	function renderVillage(snapshot: GameState): void {
		player.visible = true;
		rival.visible = true;
		const { position, heading, dashCooldown } = snapshot.player;
		placeFighter(
			player,
			position,
			heading,
			{ pose: 'idle', roaming: { position, dashCooldown } },
			snapshot.elapsed
		);
		const lu = getVillager('senior_brother_lu');
		placeFighter(rival, lu.position, lu.heading, STANDING);
		placeFighter(mentor, elderShen.position, elderShen.heading, STANDING);
		placeFighter(qin, auntieQin.position, auntieQin.heading, STANDING);
		placeFighter(zhu, oldZhu.position, oldZhu.heading, STANDING);
		placeFighter(wei, peddlerWei.position, peddlerWei.heading, STANDING);
		// Disciple villagers share their battle actor, exactly like Lu does.
		for (const villager of VILLAGERS) {
			if (!villager.discipleId) continue;
			const actor = actors.get(villager.discipleId);
			if (!actor) continue;
			actor.visible = true;
			placeFighter(actor, villager.position, villager.heading, STANDING);
		}
		syncEffects(snapshot.effects, effects, resources, scene);
	}

	function renderDeployment(snapshot: GameState, session: DeploymentSession): Vec2 {
		const board = ENCOUNTERS[session.encounterId].board;
		for (const [discipleId, cell] of Object.entries(session.placements)) {
			if (!cell) continue;
			const actor = actors.get(discipleId);
			if (!actor) continue;
			const position = sectTrainingYardCellCentre(cell, board);
			actor.visible = true;
			placeFighter(actor, position, FACING_HEADINGS.E, STANDING, snapshot.elapsed);
			showRing(
				discipleId,
				position,
				'E',
				true,
				session.selectedDiscipleId === discipleId
					? battleOverlay.ringMaterials.selected
					: battleOverlay.ringMaterials.squad
			);
		}
		for (const enemy of ENCOUNTERS[session.encounterId].enemies) {
			const actor = actors.get(enemy.id);
			if (!actor) continue;
			const position = sectTrainingYardCellCentre(enemy.cell, board);
			actor.visible = true;
			placeFighter(actor, position, FACING_HEADINGS[enemy.facing], STANDING, snapshot.elapsed);
			showRing(enemy.id, position, enemy.facing, true, battleOverlay.ringMaterials.enemy);
		}
		const jade = battleOverlay.jade.get(session.encounterId);
		if (jade) jade.visible = true;
		const cursorCell = sectTrainingYardCellCentre(session.cursor, board);
		battleOverlay.cursor.position.set(cursorCell.x, 0.07, cursorCell.z);
		battleOverlay.cursor.visible = true;
		syncEffects([], effects, resources, scene);
		return boardFrame(board).centre;
	}

	function renderCombat(snapshot: GameState, session: BattleSession): Vec2 {
		const board = ENCOUNTERS[session.encounterId].board;
		const movingActorId = session.pending[0]?.type === 'moved' ? session.pending[0].actorId : null;
		const shownActiveId = session.shown.activeId;
		let activePosition: Vec2 = boardFrame(board).centre;
		for (const fighter of session.battle.fighters) {
			const actor = actors.get(fighter.id);
			const shown = session.shown.fighters[fighter.id];
			if (!actor || !shown) continue;
			const position = battleShownPosition(session, fighter.id);
			if (fighter.id === shownActiveId) activePosition = position;
			actor.visible = true;
			placeFighter(
				actor,
				position,
				FACING_HEADINGS[shown.facing],
				{
					pose: shown.pose,
					art: fighter.externalArtId,
					health: shown.health,
					moving: movingActorId === fighter.id,
					aim: waitingAttackHeading(session, fighter.id)
				},
				snapshot.elapsed
			);
			const facing =
				fighter.side === 'squad' &&
				shownActiveId === fighter.id &&
				session.selection.mode === 'facing'
					? session.selection.facing
					: shown.facing;
			showRing(
				fighter.id,
				position,
				facing,
				shown.health > 0,
				fighter.side === 'squad'
					? battleOverlay.ringMaterials.squad
					: battleOverlay.ringMaterials.enemy
			);
		}
		updateCombatOverlay(battleOverlay, session);
		syncEffects([], effects, resources, scene);
		return activePosition;
	}

	function showRing(
		actorId: string,
		position: Vec2,
		facing: Facing,
		visible: boolean,
		ringMaterial: THREE.MeshBasicMaterial
	): void {
		const ring = battleOverlay.rings.get(actorId);
		if (!ring) return;
		ring.position.set(position.x, 0.055, position.z);
		ring.rotation.y = FACING_HEADINGS[facing];
		for (const child of ring.children) {
			if (child instanceof THREE.Mesh) child.material = ringMaterial;
		}
		ring.visible = visible;
	}

	function resize(): WuxiaViewport {
		const width = Math.max(host.clientWidth, 1);
		const height = Math.max(host.clientHeight, 1);
		const canvas = renderer.domElement;

		if (
			canvas.width !== Math.floor(width * renderer.getPixelRatio()) ||
			canvas.height !== Math.floor(height * renderer.getPixelRatio())
		) {
			renderer.setSize(width, height, false);
		}
		cel.setViewport(width, height);

		return { width, height };
	}

	function dispose(): void {
		if (disposed) return;
		disposed = true;
		for (const rig of rigs.values()) rig.dispose();
		rigs.clear();
		// Both loaders take their models out again, before the traversal below disposes the rest.
		disposeCharacters();
		for (const clone of glbClones) clone.removeFromParent();
		disposeAssets();
		battleOverlay.path.dispose();
		for (const mesh of effects.values()) {
			scene.remove(mesh);
			disposeObject(mesh, resources);
		}
		effects.clear();
		scene.traverse((object: THREE.Object3D) => {
			if (object instanceof THREE.Mesh) {
				disposeObject(object, resources);
			}
		});
		for (const geometry of resources.geometries) {
			geometry.dispose();
		}
		for (const material of resources.materials) {
			material.dispose();
		}
		cel.dispose();
		sunlight.shadow.map?.dispose();
		renderer.dispose();
		renderer.forceContextLoss();
		renderer.domElement.remove();
	}

	render(createInitialGameState(), 1 / 60);

	return { render, dispose };
}

function createCourtyard(resources: SceneResources): THREE.Group {
	const group = new THREE.Group();
	const land = new THREE.Mesh(
		geometry(
			new THREE.PlaneGeometry(
				WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX + 40,
				WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ + 40
			),
			resources
		),
		material(resources.cel.material({ color: 0x71885c }), resources)
	);
	land.rotation.x = -Math.PI / 2;
	land.position.set(
		(WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2,
		-0.12,
		(WORLD_BOUNDS.minZ + WORLD_BOUNDS.maxZ) / 2
	);
	land.receiveShadow = true;
	group.add(land);
	const stone = material(resources.cel.material({ color: 0x7f8c80 }), resources);
	const ground = new THREE.Mesh(geometry(new THREE.BoxGeometry(15, 0.25, 15), resources), stone);
	ground.position.y = -0.15;
	ground.receiveShadow = true;
	group.add(ground);

	return group;
}

function createBattleOverlay(resources: SceneResources, actorIds: Iterable<string>): BattleOverlay {
	const group = new THREE.Group();
	const cell = SECT_TRAINING_YARD_CELL_SIZE;
	const tint = (name: string, color: number, opacity: number) => {
		// The tint needs depth writes to composite over the courtyard.
		const value = material(
			new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: true }),
			resources
		);
		value.name = `battle-${name}`;
		return value;
	};
	const tints = {
		range: tint('range', 0x73b79a, 0.6),
		aim: tint('aim', 0xe6c371, 0.6),
		affected: tint('affected', 0xdd9863, 0.55),
		hit: tint('hit', 0xc34d3d, 0.75)
	};
	// One highlight set per distinct encounter board; the two yard encounters share theirs.
	const distinctBoards: BattleBoard[] = [];
	for (const encounter of Object.values(ENCOUNTERS)) {
		if (!distinctBoards.includes(encounter.board)) distinctBoards.push(encounter.board);
	}
	const boards = new Map(
		distinctBoards.map((board) => [board, createBoardOverlay(board, tints.range, group, resources)])
	);

	const gold = material(new THREE.MeshBasicMaterial({ color: 0xe9c46a }), resources);
	const cursorGeometry = geometry(
		new THREE.RingGeometry(
			cell * 0.39 * Math.SQRT2,
			cell * 0.46 * Math.SQRT2,
			4,
			1,
			Math.PI / 4
		).rotateX(-Math.PI / 2),
		resources
	);
	const cursor = new THREE.Mesh(cursorGeometry, gold);
	cursor.name = 'battle-cursor';
	group.add(cursor);

	const pathWidth = 0.13;
	// One short dash per leg reads as a dotted gold route while keeping the engine's path order.
	const pathGeometry = geometry(
		new THREE.PlaneGeometry(pathWidth, cell * 0.38).rotateX(-Math.PI / 2),
		resources
	);
	const pathCapacity = Math.max(
		...distinctBoards.map((board) => {
			const { columns, rows } = sectTrainingYardDimensions(board.terrain);
			return columns * rows - 1;
		})
	);
	const path = new THREE.InstancedMesh(pathGeometry, gold, pathCapacity);
	path.name = 'battle-path';
	path.visible = false;
	path.frustumCulled = false;
	group.add(path);

	const ringGeometry = geometry(
		new THREE.TorusGeometry(cell * 0.3, 0.035, 8, 48).rotateX(Math.PI / 2),
		resources
	);
	const marker = geometry(new THREE.BufferGeometry(), resources);
	marker.setAttribute(
		'position',
		new THREE.Float32BufferAttribute(
			[-cell * 0.15, 0, cell * 0.39, 0, 0, cell * 0.6, cell * 0.15, 0, cell * 0.39],
			3
		)
	);
	// Three shared ring materials: squad jade, enemy crimson and the gold deployment selection.
	// Lu renders with whichever material his current side (or placement) requires.
	const ringMaterial = (name: string, color: number) => {
		const value = material(new THREE.MeshBasicMaterial({ color }), resources);
		value.name = `battle-ring-${name}`;
		return value;
	};
	const ringMaterials = {
		squad: ringMaterial('squad', 0x74b79a),
		enemy: ringMaterial('enemy', 0xb94a38),
		selected: ringMaterial('selected', 0xe9c46a)
	};
	const rings = new Map<string, THREE.Group>();
	for (const id of actorIds) {
		const ring = new THREE.Group();
		ring.name = `battle-${id}-ring`;
		ring.add(
			new THREE.Mesh(ringGeometry, ringMaterials.squad),
			new THREE.Mesh(marker, ringMaterials.squad)
		);
		ring.visible = false;
		group.add(ring);
		rings.set(id, ring);
	}

	return {
		group,
		boards,
		tints,
		path,
		cursor,
		rings,
		ringMaterials,
		jade: createDeploymentTiles(group, resources)
	};
}

/** Grid, edge mist and highlight tiles for one board, hidden until that board is active. */
function createBoardOverlay(
	board: BattleBoard,
	rangeTint: THREE.MeshBasicMaterial,
	parent: THREE.Group,
	resources: SceneResources
): BoardOverlay {
	const boardGroup = new THREE.Group();
	parent.add(boardGroup);
	const cell = SECT_TRAINING_YARD_CELL_SIZE;
	const { columns, rows } = sectTrainingYardDimensions(board.terrain);
	boardGroup.name = `battle-board-${columns}x${rows}`;
	const width = columns * cell;
	const depth = rows * cell;
	boardGroup.add(createBattleEdgeMist(board, resources));

	const linePositions: number[] = [];
	for (let column = 0; column <= columns; column += 1) {
		const x = board.origin.x + column * cell;
		linePositions.push(x, 0.035, board.origin.z, x, 0.035, board.origin.z + depth);
	}
	for (let row = 0; row <= rows; row += 1) {
		const z = board.origin.z + row * cell;
		linePositions.push(board.origin.x, 0.035, z, board.origin.x + width, 0.035, z);
	}
	const lineGeometry = geometry(new THREE.BufferGeometry(), resources);
	lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
	const grid = new THREE.LineSegments(
		lineGeometry,
		material(
			new THREE.LineBasicMaterial({ color: 0x2f3d37, transparent: true, opacity: 0.55 }),
			resources
		)
	);
	boardGroup.add(grid);

	const tileGeometry = geometry(new THREE.PlaneGeometry(cell * 0.88, cell * 0.88), resources);
	const tiles: BoardOverlay['tiles'] = [];
	for (let z = 0; z < rows; z += 1) {
		for (let x = 0; x < columns; x += 1) {
			const tile = new THREE.Mesh(tileGeometry, rangeTint);
			const centre = sectTrainingYardCellCentre({ x, z }, board);
			tile.rotation.x = -Math.PI / 2;
			tile.position.set(centre.x, 0.033, centre.z);
			tile.visible = false;
			tiles.push(tile);
			boardGroup.add(tile);
		}
	}
	boardGroup.visible = false;
	return { group: boardGroup, tiles, columns };
}

/**
 * Dashed jade outlines around every authored starting cell, one static group per encounter.
 * A translucent jade fill backs each outline so a legal cell still reads against the courtyard
 * grid; the outline alone is a one-pixel cue at capture sizes.
 */
function createDeploymentTiles(
	group: THREE.Group,
	resources: SceneResources
): Map<EncounterId, THREE.Group> {
	const jade = new Map<EncounterId, THREE.Group>();
	const dashMaterial = material(
		new THREE.LineDashedMaterial({
			color: 0xb8f0d5,
			dashSize: 0.3,
			gapSize: 0.12,
			transparent: true,
			opacity: 1
		}),
		resources
	);
	dashMaterial.name = 'battle-deployment-jade-outline';
	const fillMaterial = material(
		new THREE.MeshBasicMaterial({
			color: 0x8fd6b4,
			transparent: true,
			opacity: 0.2,
			depthWrite: false,
			side: THREE.DoubleSide
		}),
		resources
	);
	fillMaterial.name = 'battle-deployment-jade-fill';
	const cell = SECT_TRAINING_YARD_CELL_SIZE;
	const half = cell * 0.42;
	const corners: Array<[number, number]> = [
		[-half, -half],
		[half, -half],
		[half, half],
		[-half, half]
	];
	for (const encounter of Object.values(ENCOUNTERS)) {
		const positions: number[] = [];
		const fillPositions: number[] = [];
		const fillIndices: number[] = [];
		for (const [index, start] of encounter.startingCells.entries()) {
			const centre = sectTrainingYardCellCentre(start, encounter.board);
			for (let corner = 0; corner < corners.length; corner += 1) {
				const [fromX, fromZ] = corners[corner];
				const [toX, toZ] = corners[(corner + 1) % corners.length];
				positions.push(
					centre.x + fromX,
					0.036,
					centre.z + fromZ,
					centre.x + toX,
					0.036,
					centre.z + toZ
				);
			}
			const base = index * 4;
			fillPositions.push(
				centre.x - half,
				0.034,
				centre.z - half,
				centre.x + half,
				0.034,
				centre.z - half,
				centre.x + half,
				0.034,
				centre.z + half,
				centre.x - half,
				0.034,
				centre.z + half
			);
			fillIndices.push(base, base + 2, base + 1, base, base + 3, base + 2);
		}
		const lineGeometry = geometry(new THREE.BufferGeometry(), resources);
		lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		const lines = new THREE.LineSegments(lineGeometry, dashMaterial);
		lines.name = `battle-deployment-cells-outline-${encounter.id}`;
		lines.computeLineDistances();

		const fillGeometry = geometry(new THREE.BufferGeometry(), resources);
		fillGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fillPositions, 3));
		fillGeometry.setIndex(fillIndices);
		const fill = new THREE.Mesh(fillGeometry, fillMaterial);
		fill.name = `battle-deployment-cells-fill-${encounter.id}`;

		const jadeGroup = new THREE.Group();
		jadeGroup.name = `battle-deployment-cells-${encounter.id}`;
		jadeGroup.add(fill, lines);
		jadeGroup.visible = false;
		group.add(jadeGroup);
		jade.set(encounter.id, jadeGroup);
	}
	return jade;
}

/**
 * Thicket, stream and bridge dressing for the grove board: one bamboo clump per `B` cell, one
 * water plane per `~` cell and one plank on the `=` crossing, all reusing the village materials.
 */
function createGroveDressing(
	board: BattleBoard,
	materials: VillageMaterials,
	resources: SceneResources
): THREE.Group {
	const group = new THREE.Group();
	group.name = 'battle-grove-dressing';
	const cell = SECT_TRAINING_YARD_CELL_SIZE;
	const bamboo = bambooMaterials(resources);
	const waterGeometry = geometry(
		new THREE.PlaneGeometry(cell, cell).rotateX(-Math.PI / 2),
		resources
	);
	const plankGeometry = geometry(new THREE.BoxGeometry(cell * 0.9, 0.016, cell), resources);
	for (const [z, row] of board.terrain.entries()) {
		for (const [x, char] of [...row].entries()) {
			const centre = sectTrainingYardCellCentre({ x, z }, board);
			if (char === 'B') {
				const clump = createBambooClump(bamboo.stalk, bamboo.leaf, resources);
				clump.name = 'grove-bamboo';
				clump.position.set(centre.x, 0, centre.z);
				group.add(clump);
			} else if (char === '~') {
				const water = new THREE.Mesh(waterGeometry, materials.water);
				water.name = 'grove-water';
				// Must clear the GLB ground layers (meadow -0.065, earth -0.018, stone -0.006,
				// scripts/build_wuxia_assets.py) yet stay under the plank, tiles and grid lines.
				water.position.set(centre.x, 0.012, centre.z);
				group.add(water);
			} else if (char === '=') {
				const plank = new THREE.Mesh(plankGeometry, materials.wood);
				plank.name = 'grove-plank';
				// Bottom (0.014) stays above the water (0.012); top (0.03) stays below the highlight
				// tiles (0.033) and grid lines (0.035) so the crossing keeps its battle cues.
				plank.position.set(centre.x, 0.022, centre.z);
				group.add(plank);
			}
		}
	}
	return group;
}

function createBattleActor(color: number, resources: SceneResources): THREE.Group {
	const actor = createDisciple(color, resources);
	actor.visible = false;
	setMeshRenderOrder(actor, PLAYER_RENDER_ORDER);
	return actor;
}

function createBattleEdgeMist(board: BattleBoard, resources: SceneResources): THREE.Mesh {
	const { centre, width, depth } = boardFrame(board);
	const positions: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	for (const [padding, alpha] of [
		[0, 0],
		[1.5, 0.28],
		[3.8, 0]
	]) {
		const x = width / 2 + padding;
		const z = depth / 2 + padding;
		for (const [dx, dz] of [
			[-x, -z],
			[x, -z],
			[x, z],
			[-x, z]
		]) {
			positions.push(centre.x + dx, 0.15, centre.z + dz);
			colors.push(1, 1, 1, alpha);
		}
	}
	// Join three nested outlines; the centre of the board is open.
	for (const inner of [0, 4]) {
		for (let side = 0; side < 4; side++) {
			const a = inner + side;
			const b = inner + ((side + 1) % 4);
			indices.push(a, b, a + 4, b, b + 4, a + 4);
		}
	}
	const shape = geometry(new THREE.BufferGeometry(), resources);
	shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
	shape.setIndex(indices);
	const mist = new THREE.Mesh(
		shape,
		material(
			new THREE.MeshBasicMaterial({
				color: 0xdce8e0,
				vertexColors: true,
				transparent: true,
				depthWrite: false
			}),
			resources
		)
	);
	mist.name = 'battle-edge-mist';
	return mist;
}

function updateCombatOverlay(overlay: BattleOverlay, session: BattleSession): void {
	const { selection, shown } = session;
	const canSelect = session.overlay.active;
	const board = ENCOUNTERS[session.encounterId].board;
	const boardOverlay = overlay.boards.get(board);
	if (!boardOverlay) return;
	for (const tile of boardOverlay.tiles) tile.visible = false;
	const tintCell = (cell: Cell, tint: keyof BattleOverlay['tints']) => {
		const tile = boardOverlay.tiles[cell.z * boardOverlay.columns + cell.x];
		tile.material = overlay.tints[tint];
		tile.visible = true;
	};
	const reachableCells = session.overlay.reachable;
	for (const entry of reachableCells) tintCell(entry.cell, 'range');

	if (canSelect && selection.mode === 'aim' && selection.moveId) {
		const targets = session.overlay.targets;
		const selected = targets.find(
			({ aim }) => aim.x === selection.aim?.x && aim.z === selection.aim?.z
		);
		for (const target of targets) tintCell(target.aim, 'aim');
		if (selected) {
			for (const cell of selected.cells) tintCell(cell, 'affected');
			for (const id of selected.targetIds) tintCell(shown.fighters[id].cell, 'hit');
		}
	}
	const route =
		selection.mode === 'move' || selection.mode === 'idle'
			? reachableCells.find(
					(entry) => entry.cell.x === selection.cursor.x && entry.cell.z === selection.cursor.z
				)?.path
			: undefined;
	overlay.path.visible = !!route && route.length > 1;
	if (route && overlay.path.visible) {
		const transform = new THREE.Matrix4();
		overlay.path.count = route.length - 1;
		for (let index = 0; index < overlay.path.count; index++) {
			const from = sectTrainingYardCellCentre(route[index], board);
			const to = sectTrainingYardCellCentre(route[index + 1], board);
			transform.makeRotationY(Math.atan2(to.x - from.x, to.z - from.z));
			transform.setPosition((from.x + to.x) / 2, 0.068, (from.z + to.z) / 2);
			overlay.path.setMatrixAt(index, transform);
		}
		overlay.path.instanceMatrix.needsUpdate = true;
	}

	const cursorCell = sectTrainingYardCellCentre(selection.cursor, board);
	overlay.cursor.position.set(cursorCell.x, 0.07, cursorCell.z);
	overlay.cursor.visible = canSelect;
}

type VillageMaterials = {
	wood: THREE.MeshToonMaterial;
	water: THREE.MeshToonMaterial;
};

/** The shared village surfaces: the river's water and the bridge/wall timber. */
function createVillageMaterials(resources: SceneResources): VillageMaterials {
	return {
		wood: material(resources.cel.material({ color: 0x53462d }), resources),
		water: material(resources.cel.material({ color: 0x568d81 }), resources)
	};
}

function createVillageFallback(
	materials: VillageMaterials,
	resources: SceneResources
): THREE.Group {
	const group = new THREE.Group();
	group.add(createCourtyard(resources));
	const plaster = material(resources.cel.material({ color: 0xd4c8a6 }), resources);
	for (const building of layout.buildings) {
		const house = new THREE.Mesh(
			geometry(new THREE.BoxGeometry(building.width, 2.7, building.depth), resources),
			plaster
		);
		house.position.set(building.x, 1.35, building.z);
		house.rotation.y = (building.turn * Math.PI) / 2;
		resources.cel.outline(house);
		group.add(house);
	}
	for (const wall of layout.walls) {
		const height = wall.width < 1 ? 2.8 : 1;
		const mesh = new THREE.Mesh(
			geometry(new THREE.BoxGeometry(wall.width, height, wall.depth), resources),
			materials.wood
		);
		mesh.position.set(wall.x, height / 2, wall.z);
		resources.cel.outline(mesh);
		group.add(mesh);
	}
	for (const tree of layout.trees) {
		const trunk = new THREE.Mesh(
			geometry(new THREE.CylinderGeometry(0.18, 0.2, 2.5, 8), resources),
			materials.wood
		);
		trunk.position.set(tree.x, 1.25, tree.z);
		resources.cel.outline(trunk);
		group.add(trunk);
	}
	for (const prop of layout.props) {
		const mesh = new THREE.Mesh(
			geometry(new THREE.BoxGeometry(prop.width, prop.height, prop.depth), resources),
			materials.wood
		);
		mesh.position.set(prop.x, prop.height / 2, prop.z);
		resources.cel.outline(mesh);
		group.add(mesh);
	}
	const river = new THREE.Mesh(
		geometry(
			new THREE.PlaneGeometry(
				layout.river.maxX - layout.river.minX,
				layout.river.maxZ - layout.river.minZ
			),
			resources
		),
		materials.water
	);
	river.rotation.x = -Math.PI / 2;
	river.position.set(
		(layout.river.minX + layout.river.maxX) / 2,
		-0.02,
		(layout.river.minZ + layout.river.maxZ) / 2
	);
	group.add(river);
	for (const bridge of layout.bridges) {
		const deck = new THREE.Mesh(
			geometry(new THREE.BoxGeometry(4.5, 0.06, bridge.width), resources),
			materials.wood
		);
		deck.position.set(river.position.x, 0.01, bridge.z);
		group.add(deck);
	}
	return group;
}

function bambooMaterials(resources: SceneResources): {
	stalk: THREE.MeshToonMaterial;
	leaf: THREE.MeshToonMaterial;
} {
	return {
		stalk: material(resources.cel.material({ color: 0x426950 }), resources),
		leaf: material(resources.cel.material({ color: 0x719b77 }), resources)
	};
}

/** One bamboo clump: four leaning stalks, each crowned with a leaf cone. */
function createBambooClump(
	stalkMat: THREE.MeshToonMaterial,
	leafMat: THREE.MeshToonMaterial,
	resources: SceneResources
): THREE.Group {
	const group = new THREE.Group();
	for (let i = 0; i < 4; i += 1) {
		const stalk = new THREE.Mesh(
			geometry(new THREE.CylinderGeometry(0.04, 0.06, 2.8 + i * 0.25, 8), resources),
			stalkMat
		);
		stalk.position.set((i - 1.5) * 0.18, 1.35 + i * 0.12, (i % 2) * 0.2);
		stalk.rotation.z = (i - 1.5) * 0.08;
		group.add(stalk);

		const leaves = new THREE.Mesh(
			geometry(new THREE.ConeGeometry(0.42, 0.9, 7), resources),
			leafMat
		);
		leaves.position.set(stalk.position.x, stalk.position.y + 1.2, stalk.position.z);
		group.add(leaves);
	}
	resources.cel.outline(group);
	return group;
}

function createBamboo(resources: SceneResources): THREE.Group[] {
	const { stalk, leaf } = bambooMaterials(resources);
	const groups: THREE.Group[] = [];

	// The southwest grove sits at its tile's west edge so a fighter centred on the T cell stands
	// clear of the stalks; the fallback northwest grove also nudges west off the hero capsule.
	// The southeast grove stays out at the pad edge so its foliage shades no cell centre.
	for (const [x, z] of [
		[-6.4, -4],
		[-6.2, 4.9],
		[5.8, -4.8],
		[7, 4.9]
	] as Array<[number, number]>) {
		const group = createBambooClump(stalk, leaf, resources);
		group.position.set(x, 0, z);
		groups.push(group);
	}

	return groups;
}

// The shared yard transform places each training post at the centre of its terrain post cell.
function createTrainingPosts(resources: SceneResources): THREE.Mesh[] {
	const postMat = material(resources.cel.material({ color: 0x5f5242 }), resources);
	return SECT_TRAINING_YARD_POST_CELLS.map((cell) => {
		const centre = sectTrainingYardCellCentre(cell, SECT_TRAINING_YARD_BOARD);
		const post = new THREE.Mesh(
			geometry(new THREE.CylinderGeometry(0.11, 0.14, 1.25, 12), resources),
			postMat
		);
		post.position.set(centre.x, 0.63, centre.z);
		post.castShadow = true;
		resources.cel.outline(post);
		return post;
	});
}

function createDisciple(color: number, resources: SceneResources): THREE.Group {
	const group = new THREE.Group();
	const robe = material(resources.cel.material({ color }), resources);
	const trim = material(resources.cel.material({ color: 0x202925 }), resources);
	const skin = material(resources.cel.material({ color: 0xd8b993 }), resources);

	const body = new THREE.Mesh(
		geometry(new THREE.CapsuleGeometry(0.36, 0.88, 5, 12), resources),
		robe
	);
	body.position.y = 0.88;
	body.castShadow = true;
	group.add(body);

	const head = new THREE.Mesh(geometry(new THREE.SphereGeometry(0.22, 16, 12), resources), skin);
	head.position.y = 1.67;
	group.add(head);

	const sash = new THREE.Mesh(geometry(new THREE.BoxGeometry(0.75, 0.09, 0.08), resources), trim);
	sash.position.set(0, 0.92, 0.32);
	group.add(sash);

	const blade = new THREE.Mesh(geometry(new THREE.BoxGeometry(0.05, 0.04, 0.9), resources), trim);
	blade.position.set(0.42, 1.04, 0.2);
	blade.rotation.y = -0.45;
	group.add(blade);

	resources.cel.outline(group);
	return group;
}

export function createVillagerActor(
	villager: VillagerContent,
	color: number,
	resources: SceneResources
): THREE.Group {
	const group = createDisciple(color, resources);
	group.position.set(villager.position.x, 0, villager.position.z);
	group.rotation.y = villager.heading;
	setMeshRenderOrder(group, PLAYER_RENDER_ORDER);
	return group;
}

export function cloneVillagerModel(
	source: THREE.Object3D,
	color: number,
	resources: SceneResources
): THREE.Object3D {
	const clone = source.clone();
	const tinted = new Map<THREE.Material, THREE.Material>();
	const swap = (entry: THREE.Material): THREE.Material => {
		if (entry.name !== 'Handpainted_Wuxia_Atlas') return entry;
		let copy = tinted.get(entry);
		if (!copy) {
			copy = entry.clone();
			if (copy instanceof THREE.MeshToonMaterial) copy.color.setHex(color);
			material(copy, resources);
			tinted.set(entry, copy);
		}
		return copy;
	};
	clone.traverse((object) => {
		if (!(object instanceof THREE.Mesh)) return;
		object.material = Array.isArray(object.material)
			? object.material.map(swap)
			: swap(object.material);
	});
	return clone;
}

const FIGHTER_POSES: Record<
	BattlePose,
	{
		y: number;
		pitch: number;
		roll: number;
		yawOffset: number;
		widthScale: number;
		heightScale: number;
		depthScale: number;
	}
> = {
	idle: { y: 0, pitch: 0, roll: 0, yawOffset: 0, widthScale: 0, heightScale: 0, depthScale: 0 },
	strike: {
		y: 0,
		pitch: 0.1,
		roll: 0,
		yawOffset: 0.12,
		widthScale: 0,
		heightScale: 0,
		depthScale: 0.06
	},
	guard: {
		y: 0,
		pitch: -0.04,
		roll: 0,
		yawOffset: 0,
		widthScale: 0.03,
		heightScale: -0.02,
		depthScale: 0
	},
	hit: {
		y: 0,
		pitch: -0.12,
		roll: 0.16,
		yawOffset: 0,
		widthScale: 0.02,
		heightScale: -0.04,
		depthScale: 0.02
	},
	defeated: {
		y: 0.05,
		pitch: -1.35,
		roll: 0.2,
		yawOffset: 0,
		widthScale: 0,
		heightScale: 0,
		depthScale: 0
	}
};

function applyFighter(
	group: THREE.Group,
	position: Vec2,
	heading: number,
	pose: BattlePose,
	elapsed = 0,
	moving?: boolean
): void {
	const poseData = FIGHTER_POSES[pose];
	const moved =
		moving ?? Math.hypot(group.position.x - position.x, group.position.z - position.z) > 0.001;
	const stride = moved ? Math.sin(elapsed * 13) * 0.42 : 0;
	const swing = pose === 'strike' ? 0.9 : 0;
	for (const [joint, angle] of [
		['Arm_L', -stride],
		['Arm_R', stride + swing],
		['Leg_L', stride],
		['Leg_R', -stride]
	] as const) {
		const limb = group.userData[joint] as THREE.Object3D | undefined;
		if (limb) limb.rotation.x = angle;
	}
	group.position.set(position.x, poseData.y, position.z);
	group.rotation.set(poseData.pitch, heading + poseData.yawOffset, poseData.roll);
	group.scale.set(1 + poseData.widthScale, 1 + poseData.heightScale, 1 + poseData.depthScale);
}

/**
 * World heading from a fighter to the target of its attack or counter that still waits to play.
 * Tactical facing only changes when a turn ends, so the swing is aimed by this instead.
 */
function waitingAttackHeading(session: BattleSession, actorId: string): number | undefined {
	const event = session.pending[0];
	if (event?.type !== 'attacked' && event?.type !== 'countered') return undefined;
	if (event.actorId !== actorId) return undefined;
	const { fighters } = session.shown;
	const from = fighters[actorId].cell;
	const to = event.type === 'attacked' ? event.aim : fighters[event.targetId].cell;
	// An attack on the fighter's own cell has no direction, so it keeps the current facing.
	if (to.x === from.x && to.z === from.z) return undefined;
	// Board cells share the world's axes, so the cell offset is the world direction.
	return Math.atan2(to.x - from.x, to.z - from.z);
}

export function createShrineBell(resources: SceneResources): THREE.Group {
	const group = new THREE.Group();
	group.position.set(SHRINE_BELL.position.x, 0, SHRINE_BELL.position.z);

	const wood = material(resources.cel.material({ color: 0x4c3b28 }), resources);
	const bronze = material(
		resources.cel.material({ color: 0xa0722f, emissive: 0x2b1c08, emissiveIntensity: 0.4 }),
		resources
	);

	const postA = new THREE.Mesh(
		geometry(new THREE.CylinderGeometry(0.06, 0.08, 1.9, 10), resources),
		wood
	);
	postA.position.set(-0.55, 0.95, 0);
	group.add(postA);
	const postB = postA.clone();
	postB.position.x = 0.55;
	group.add(postB);

	const beam = new THREE.Mesh(geometry(new THREE.BoxGeometry(1.4, 0.12, 0.12), resources), wood);
	beam.position.set(0, 1.9, 0);
	group.add(beam);

	const bell = new THREE.Mesh(
		geometry(new THREE.CylinderGeometry(0.16, 0.3, 0.55, 12), resources),
		bronze
	);
	bell.position.set(0, 1.55, 0);
	group.add(bell);

	const clapper = new THREE.Mesh(
		geometry(new THREE.SphereGeometry(0.06, 10, 8), resources),
		bronze
	);
	clapper.position.set(0, 1.22, 0);
	group.add(clapper);

	resources.cel.outline(group);
	return group;
}

export function createDashMarkers(
	resources: SceneResources,
	idleMaterial: THREE.Material
): THREE.Mesh[] {
	const ringGeometry = geometry(new THREE.TorusGeometry(0.5, 0.05, 8, 48), resources);
	return DASH_MARKERS.map((marker) => {
		const mesh = new THREE.Mesh(ringGeometry, idleMaterial);
		mesh.rotation.x = Math.PI / 2;
		mesh.position.set(marker.x, 0.08, marker.z);
		return mesh;
	});
}

export function syncMarkers(
	activeIndex: number,
	markers: THREE.Mesh[],
	activeMaterial: THREE.Material,
	idleMaterial: THREE.Material
): void {
	for (const [index, marker] of markers.entries()) {
		marker.material = index === activeIndex ? activeMaterial : idleMaterial;
	}
}

/** One small thrown dart per authored Mei pickup; the render loop drives visibility. */
function createPracticeDarts(resources: SceneResources): THREE.Mesh[] {
	// Sized to read as darts on the river bank from the fixed isometric camera at capture sizes.
	const dartGeometry = geometry(new THREE.ConeGeometry(0.08, 0.85, 6), resources);
	const dartMaterial = material(resources.cel.material({ color: 0xb98a3e }), resources);
	return MEI_DART_POINTS.map((point, index) => {
		const dart = new THREE.Mesh(dartGeometry, dartMaterial);
		dart.name = 'quest-dart';
		dart.userData.point = { ...point };
		// Tip sinks into the bank: half-length tilted by 0.3 rad from vertical sits the nose at ground.
		dart.position.set(point.x, 0.4, point.z);
		dart.rotation.set(Math.PI - 0.3, index * 1.1, 0);
		dart.visible = false;
		resources.cel.outline(dart);
		return dart;
	});
}

export function syncEffects(
	effects: DashEffect[],
	meshes: Map<number, THREE.Mesh>,
	resources: SceneResources,
	scene: THREE.Scene
): void {
	const activeIds = new Set(effects.map((effect) => effect.id));
	for (const [id, mesh] of meshes) {
		if (!activeIds.has(id)) {
			scene.remove(mesh);
			disposeObject(mesh, resources);
			meshes.delete(id);
		}
	}

	for (const effect of effects) {
		let mesh = meshes.get(effect.id);
		if (!mesh) {
			mesh = createEffectMesh();
			meshes.set(effect.id, mesh);
			scene.add(mesh);
		}
		const scale = 1 + effect.age * 2;
		mesh.scale.setScalar(scale);
		mesh.position.set(effect.position.x, 0.16 + effect.age * 0.28, effect.position.z);
		const meshMaterial = mesh.material;
		if (meshMaterial instanceof THREE.Material) {
			meshMaterial.opacity = Math.max(0, 1 - effect.age / 0.65);
		}
	}
}

function createEffectMesh(): THREE.Mesh {
	// Per-effect resources stay out of the scene registry so expiry can dispose them immediately.
	const effectMaterial = new THREE.MeshBasicMaterial({
		color: 0xdff7d9,
		transparent: true,
		opacity: 0.85,
		depthWrite: false
	});
	return new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 8), effectMaterial);
}

function geometry<T extends THREE.BufferGeometry>(value: T, resources: SceneResources): T {
	resources.geometries.push(value);
	return value;
}

function material<T extends THREE.Material>(value: T, resources: SceneResources): T {
	resources.materials.push(value);
	return value;
}

function disposeObject(mesh: THREE.Mesh, resources: SceneResources): void {
	// Ink and outline hulls share their source geometry, and their materials are owned elsewhere.
	if (mesh.userData[IS_INK] || mesh.userData[IS_OUTLINE]) return;

	if (!resources.geometries.includes(mesh.geometry)) {
		mesh.geometry.dispose();
	}

	const materialValue = mesh.material;
	if (Array.isArray(materialValue)) {
		for (const item of materialValue) {
			if (!resources.materials.includes(item)) {
				item.dispose();
			}
		}
	} else if (!resources.materials.includes(materialValue)) {
		materialValue.dispose();
	}
}
