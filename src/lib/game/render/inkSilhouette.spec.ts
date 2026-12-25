import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { IS_OUTLINE, createCelLook } from './celLook';
import {
	INK_RENDER_ORDER,
	IS_INK,
	PLAYER_RENDER_ORDER,
	addInkSilhouette,
	createInkMaterial,
	setMeshRenderOrder
} from './inkSilhouette';

/** A player-shaped graph with nested joint groups, like the loaded GLB. */
function nestedPlayer(): { root: THREE.Group; sources: THREE.Mesh[] } {
	const root = new THREE.Group();
	const torso = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
	const joint = new THREE.Group();
	joint.position.set(0.4, 1.1, 0);
	const hair = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial());
	const sword = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
	joint.add(hair, sword);
	root.add(torso, joint);
	return { root, sources: [torso, hair, sword] };
}

function inkChildren(mesh: THREE.Mesh): THREE.Mesh[] {
	return mesh.children.filter((child): child is THREE.Mesh => child.userData[IS_INK] === true);
}

describe('addInkSilhouette', () => {
	test('adds one shared-geometry ink child with an identity local transform per source mesh', () => {
		const { root, sources } = nestedPlayer();
		const inkMaterial = createInkMaterial();

		addInkSilhouette(root, inkMaterial);

		for (const source of sources) {
			const inks = inkChildren(source);
			expect(inks).toHaveLength(1);
			expect(inks[0].parent).toBe(source);
			expect(inks[0].geometry).toBe(source.geometry);
			expect(inks[0].material).toBe(inkMaterial);
			inks[0].updateMatrix();
			expect(inks[0].matrix.equals(new THREE.Matrix4())).toBe(true);
		}
	});

	test('is a no-op when called again', () => {
		const { root, sources } = nestedPlayer();
		const inkMaterial = createInkMaterial();

		addInkSilhouette(root, inkMaterial);
		addInkSilhouette(root, inkMaterial);

		for (const source of sources) expect(inkChildren(source)).toHaveLength(1);
	});

	test('never inks an outline hull and lifts it above the ink with its source', () => {
		const { root, sources } = nestedPlayer();
		createCelLook().outline(root);

		addInkSilhouette(root, createInkMaterial());

		for (const source of sources) {
			const hull = source.children.find((child) => child.userData[IS_OUTLINE]) as THREE.Mesh;
			expect(hull.renderOrder).toBe(PLAYER_RENDER_ORDER);
			expect(hull.children).toHaveLength(0);
			expect(inkChildren(source)).toHaveLength(1);
		}
	});

	test('leaves joint groups and other containers unmarked', () => {
		const { root } = nestedPlayer();
		const joint = root.children.find((child) => child instanceof THREE.Group);

		addInkSilhouette(root, createInkMaterial());

		expect(root.renderOrder).toBe(0);
		expect(joint?.renderOrder).toBe(0);
	});

	test('ink children inherit source visibility', () => {
		const { root, sources } = nestedPlayer();
		addInkSilhouette(root, createInkMaterial());
		sources[1].visible = false;

		const visible = new Set<THREE.Object3D>();
		root.traverseVisible((object) => visible.add(object));

		expect(visible.has(sources[1])).toBe(false);
		expect(visible.has(inkChildren(sources[1])[0])).toBe(false);
		expect(visible.has(sources[0])).toBe(true);
		expect(visible.has(inkChildren(sources[0])[0])).toBe(true);
	});

	test('draws ink before the real player meshes', () => {
		const { root, sources } = nestedPlayer();

		addInkSilhouette(root, createInkMaterial());

		expect(INK_RENDER_ORDER).toBeLessThan(PLAYER_RENDER_ORDER);
		for (const source of sources) {
			const ink = inkChildren(source)[0];
			expect(source.renderOrder).toBe(PLAYER_RENDER_ORDER);
			expect(ink.renderOrder).toBe(INK_RENDER_ORDER);
			expect(ink.castShadow).toBe(false);
		}
	});
});

describe('setMeshRenderOrder', () => {
	test('applies the order to every mesh, including nested GLB meshes', () => {
		const { root, sources } = nestedPlayer();

		setMeshRenderOrder(root, PLAYER_RENDER_ORDER);

		expect(root.renderOrder).toBe(0);
		for (const source of sources) expect(source.renderOrder).toBe(PLAYER_RENDER_ORDER);
	});

	test('leaves ink children at their own order', () => {
		const { root, sources } = nestedPlayer();
		addInkSilhouette(root, createInkMaterial());

		setMeshRenderOrder(root, PLAYER_RENDER_ORDER);

		for (const source of sources) expect(inkChildren(source)[0].renderOrder).toBe(INK_RENDER_ORDER);
	});
});

/** A two-bone arm: the lower half follows the shoulder, the upper half the elbow. */
function skinnedArm() {
	const geometry = new THREE.BoxGeometry(0.2, 2, 0.2, 1, 2, 1).translate(0, 1, 0);
	const position = geometry.getAttribute('position');
	const bones = new Uint16Array(position.count * 4);
	const weights = new Float32Array(position.count * 4);
	for (let vertex = 0; vertex < position.count; vertex += 1) {
		bones[vertex * 4] = position.getY(vertex) > 1 ? 1 : 0;
		weights[vertex * 4] = 1;
	}
	geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
	geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
	const shoulder = new THREE.Bone();
	const elbow = new THREE.Bone();
	elbow.position.y = 1;
	shoulder.add(elbow);
	const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
	// Off the origin, so the bind matrix matters.
	mesh.position.x = 0.5;
	const root = new THREE.Group();
	root.add(mesh, shoulder);
	root.updateMatrixWorld(true);
	mesh.bind(new THREE.Skeleton([shoulder, elbow]));
	const top = Array.from({ length: position.count }, (_, vertex) => vertex).find(
		(vertex) => position.getY(vertex) === 2
	)!;
	return { root, mesh, elbow, top };
}

describe('a skinned source', () => {
	test.each([THREE.AttachedBindMode, THREE.DetachedBindMode])(
		'gets one unculled hull and ink that bend with its own skeleton (%s)',
		(bindMode) => {
			const { root, mesh, elbow, top } = skinnedArm();
			mesh.bindMode = bindMode;
			// Away from where it was bound, which is where the two modes differ.
			mesh.position.x += 1;
			const cel = createCelLook();
			const inkMaterial = createInkMaterial();

			cel.outline(root);
			cel.outline(root);
			addInkSilhouette(root, inkMaterial);
			addInkSilhouette(root, inkMaterial);

			expect(mesh.children).toHaveLength(2);
			const shells = mesh.children as THREE.SkinnedMesh[];
			expect(shells.map((shell) => shell.userData[IS_OUTLINE] ?? shell.userData[IS_INK])).toEqual([
				true,
				true
			]);
			const vertexAt = (target: THREE.SkinnedMesh) =>
				target.getVertexPosition(top, new THREE.Vector3()).applyMatrix4(target.matrixWorld);
			root.updateMatrixWorld(true);
			const rest = vertexAt(mesh);
			elbow.rotation.z = Math.PI / 2;
			root.updateMatrixWorld(true);
			mesh.skeleton.update();

			expect(vertexAt(mesh).distanceTo(rest)).toBeGreaterThan(0.5);
			for (const shell of shells) {
				expect(shell).toBeInstanceOf(THREE.SkinnedMesh);
				expect(shell.skeleton).toBe(mesh.skeleton);
				expect(shell.bindMatrix.equals(mesh.bindMatrix)).toBe(true);
				expect(shell.frustumCulled).toBe(false);
				expect(vertexAt(shell).distanceTo(vertexAt(mesh))).toBeLessThan(1e-6);
			}
		}
	);
});

describe('createInkMaterial', () => {
	test('is opaque unlit ink drawn only where the world is nearer', () => {
		const ink = createInkMaterial();

		expect(ink).toBeInstanceOf(THREE.MeshBasicMaterial);
		expect(ink.depthFunc).toBe(THREE.GreaterDepth);
		expect(ink.depthWrite).toBe(false);
		expect(ink.depthTest).toBe(true);
		expect(ink.transparent).toBe(false);
		expect(ink.side).toBe(THREE.DoubleSide);
	});
});
