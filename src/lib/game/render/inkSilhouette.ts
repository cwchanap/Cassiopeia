import * as THREE from 'three';
import { IS_OUTLINE, createShell } from './celLook';

/** Opaque world geometry uses the default order; ink sits between it and the actors. */
export const INK_RENDER_ORDER = 1;
export const PLAYER_RENDER_ORDER = 2;

/** Marks ink children so repeat traversals and teardown leave them alone. */
export const IS_INK = 'inkSilhouette';

/** Applies one order to every mesh, since Three.js does not inherit it from parent groups. */
export function setMeshRenderOrder(root: THREE.Object3D, renderOrder: number): void {
	root.traverse((object) => {
		if (object instanceof THREE.Mesh && !object.userData[IS_INK]) {
			object.renderOrder = renderOrder;
		}
	});
}

export function createInkMaterial(): THREE.MeshBasicMaterial {
	return new THREE.MeshBasicMaterial({
		color: 0x1a1f1c,
		depthFunc: THREE.GreaterDepth,
		depthWrite: false,
		side: THREE.DoubleSide
	});
}

/**
 * Attach one ink child to every player mesh. The child shares geometry and an identity transform
 * (and a skinned source's skeleton), so it follows the source's animation and visibility. Draws
 * only where world geometry is nearer.
 */
export function addInkSilhouette(root: THREE.Object3D, inkMaterial: THREE.Material): void {
	const sources: THREE.Mesh[] = [];
	root.traverse((object) => {
		if (!(object instanceof THREE.Mesh)) return;
		if (object.userData[IS_INK] || object.userData[IS_OUTLINE]) return;
		if (object.children.some((child) => child.userData[IS_INK])) return;
		sources.push(object);
	});

	for (const source of sources) {
		const ink = createShell(source, inkMaterial);
		ink.userData[IS_INK] = true;
		ink.renderOrder = INK_RENDER_ORDER;
		ink.castShadow = false;
		// The outline hull too: drawn before ink, its depth would let ink paint over the player.
		setMeshRenderOrder(source, PLAYER_RENDER_ORDER);
		source.add(ink);
	}
}
