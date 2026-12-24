import * as THREE from 'three';

/**
 * Everything a loaded model holds on the GPU. Collect it from the model as loaded: what is copied
 * from it or dressed over it later is owned elsewhere.
 */
export function collectGpuResources(root: THREE.Object3D): {
	textures: ReadonlySet<THREE.Texture>;
	release: () => void;
} {
	const geometries = new Set<THREE.BufferGeometry>();
	const materials = new Set<THREE.Material>();
	const textures = new Set<THREE.Texture>();
	const skeletons = new Set<THREE.Skeleton>();
	root.traverse((object) => {
		if (!(object instanceof THREE.Mesh)) return;
		geometries.add(object.geometry);
		if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
		for (const material of [object.material].flat()) {
			materials.add(material);
			for (const value of Object.values(material)) {
				if (value instanceof THREE.Texture) textures.add(value);
			}
		}
	});
	return {
		textures,
		release() {
			for (const geometry of geometries) geometry.dispose();
			for (const material of materials) material.dispose();
			for (const skeleton of skeletons) skeleton.dispose();
			const bitmaps = new Set<ImageBitmap>();
			for (const texture of textures) {
				texture.dispose();
				if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) {
					bitmaps.add(texture.image);
				}
			}
			for (const bitmap of bitmaps) bitmap.close();
		}
	};
}
