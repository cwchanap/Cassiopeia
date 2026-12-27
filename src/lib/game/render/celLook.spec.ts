import * as THREE from 'three';
import { describe, expect, test, vi } from 'vitest';
import { computeWuxiaCameraPose, unprojectToGround } from './camera';
import { IS_OUTLINE, aimSun, createCelLook } from './celLook';

function outlinesOf(mesh: THREE.Object3D): THREE.Mesh[] {
	return mesh.children.filter((child): child is THREE.Mesh => child.userData[IS_OUTLINE] === true);
}

function box(parameters: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh {
	return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(parameters));
}

function outlineMaterialOf(mesh: THREE.Object3D): THREE.MeshBasicMaterial {
	return outlinesOf(mesh)[0].material as THREE.MeshBasicMaterial;
}

describe('daylight', () => {
	function lit() {
		const cel = createCelLook();
		const renderer = { shadowMap: {} } as unknown as THREE.WebGLRenderer;
		const scene = new THREE.Scene();
		const sun = cel.light(renderer, scene);
		const ambient = scene.children.find((child) => child instanceof THREE.AmbientLight)!;
		return { renderer, scene, sun, ambient };
	}

	test('adds up to exactly the albedo on lit surfaces and a cool blue in shadow', () => {
		const { sun, ambient } = lit();

		for (const channel of ['r', 'g', 'b'] as const) {
			// The Lambert term divides by PI.
			const total = ambient.color[channel] * ambient.intensity + sun.color[channel] * sun.intensity;
			expect(total / Math.PI).toBeCloseTo(1);
		}
		expect(ambient.color.b).toBeGreaterThan(ambient.color.g);
		expect(ambient.color.g).toBeGreaterThan(ambient.color.r);
		expect(ambient.color.r).toBeGreaterThan(0.2);
	});

	test('shows authored colours without a filmic curve and casts crisp shadows', () => {
		const { renderer, scene, sun } = lit();

		expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
		expect(renderer.outputColorSpace).toBe(THREE.SRGBColorSpace);
		expect(renderer.shadowMap.enabled).toBe(true);
		expect(sun.castShadow).toBe(true);
		expect(sun.shadow.radius).toBe(0);
		expect(scene.children).toContain(sun.target);
		expect(scene.background).toBeInstanceOf(THREE.Color);
	});

	test('keeps one sun angle and shadows every screen corner at village and battle zoom', () => {
		const { sun } = lit();

		for (const viewport of [
			{ width: 1600, height: 900 },
			{ width: 2100, height: 900 }
		]) {
			const village = computeWuxiaCameraPose({
				mode: 'explore',
				playerPosition: { x: -47, z: -11 },
				viewport
			});
			for (const pose of [village, { ...village, viewHeight: 31 }]) {
				aimSun(sun, pose);
				sun.updateMatrixWorld();
				sun.target.updateMatrixWorld();
				sun.shadow.updateMatrices(sun);

				const offset = sun.position.clone().sub(sun.target.position);
				expect(offset.distanceTo(new THREE.Vector3(-12, 36, 20))).toBeLessThan(1e-9);
				for (const x of [0, viewport.width]) {
					for (const y of [0, viewport.height]) {
						const ground = unprojectToGround({ x, y }, pose, viewport)!;
						const shadow = new THREE.Vector3(ground.x, 0, ground.z).project(sun.shadow.camera);
						for (const axis of shadow.toArray()) expect(Math.abs(axis)).toBeLessThan(1);
					}
				}
			}
		}
	});

	test('moves in whole shadow texels, so edges stay still while the camera follows', () => {
		const { sun } = lit();
		const corner = new THREE.Vector3(3.21, 2.4, -1.37);
		const texelAt = (x: number, z: number) => {
			aimSun(sun, { target: { x, z }, viewHeight: 14 });
			sun.updateMatrixWorld();
			sun.target.updateMatrixWorld();
			sun.shadow.updateMatrices(sun);
			const ndc = corner.clone().project(sun.shadow.camera);
			return [ndc.x, ndc.y].map((axis) => (axis * sun.shadow.mapSize.x) / 2);
		};

		const start = texelAt(0, 0);
		for (const [x, z] of [
			[0.007, 0.004],
			[0.35, -0.61],
			[-2.713, 1.09]
		]) {
			for (const [axis, texel] of texelAt(x, z).entries()) {
				const moved = texel - start[axis];
				expect(Math.abs(moved - Math.round(moved))).toBeLessThan(1e-3);
			}
		}
	});
});

describe('cel materials', () => {
	test('share one binary two-texel gradient', () => {
		const cel = createCelLook();

		const first = cel.material({ color: 0xff0000 });
		const second = cel.material({ color: 0x00ff00 });

		const gradient = first.gradientMap as THREE.DataTexture;
		expect(second.gradientMap).toBe(gradient);
		expect(Array.from(gradient.image.data as Uint8Array)).toEqual([0, 255]);
		expect(gradient.magFilter).toBe(THREE.NearestFilter);
		expect(gradient.minFilter).toBe(THREE.NearestFilter);
	});

	test('convert a loaded material once, keeping what the model authored', () => {
		const cel = createCelLook();
		const map = new THREE.Texture();
		const source = new THREE.MeshStandardMaterial({
			name: 'Ground_Stone',
			map,
			color: 0x336699,
			vertexColors: true,
			side: THREE.DoubleSide,
			transparent: true,
			opacity: 0.7,
			depthWrite: false,
			alphaTest: 0.2,
			emissive: 0x102030,
			emissiveIntensity: 0.6,
			polygonOffset: true,
			polygonOffsetFactor: 2,
			polygonOffsetUnits: 3
		});
		const root = new THREE.Group();
		const first = new THREE.Mesh(new THREE.BoxGeometry(), source);
		const second = new THREE.Mesh(new THREE.BoxGeometry(), source);
		root.add(first, second);

		cel.dress(root);

		const toon = first.material as unknown as THREE.MeshToonMaterial;
		expect(toon).toBeInstanceOf(THREE.MeshToonMaterial);
		expect(second.material).toBe(toon);
		expect(toon.gradientMap).not.toBeNull();
		expect(toon.map).toBe(map);
		expect(toon.color.getHex()).toBe(0x336699);
		expect(toon.emissive.getHex()).toBe(0x102030);
		for (const key of [
			'name',
			'vertexColors',
			'side',
			'transparent',
			'opacity',
			'depthWrite',
			'alphaTest',
			'emissiveIntensity',
			'polygonOffset',
			'polygonOffsetFactor',
			'polygonOffsetUnits'
		] as const) {
			expect(toon[key], key).toBe(source[key]);
		}
	});
});

describe('outlines', () => {
	test('hang one back-face hull sharing the geometry on every solid mesh', () => {
		const cel = createCelLook();
		const mesh = box({ name: 'Handpainted_Wuxia_Atlas' });
		mesh.castShadow = true;

		cel.outline(mesh);
		cel.outline(mesh);

		const hulls = outlinesOf(mesh);
		expect(hulls).toHaveLength(1);
		expect(hulls[0].geometry).toBe(mesh.geometry);
		expect(hulls[0].castShadow).toBe(false);
		expect(outlineMaterialOf(mesh).side).toBe(THREE.BackSide);
		expect(outlinesOf(hulls[0])).toHaveLength(0);
	});

	test('skip flat, wispy, watery and translucent surfaces', () => {
		const cel = createCelLook();
		const skipped = [
			'Ground_Earth',
			'Ground_Meadow',
			'Ground_Stone',
			'Ground_Details',
			'Jade_stream',
			'Water_highlights',
			'Garden_soil',
			'Country_path_ochre',
			'Rice_shoots',
			'Rice_shoots_dark',
			'Distant_mist_stone',
			'Bamboo_leaf_green',
			'Bamboo_leaf_light',
			'Jade_ornament',
			'Muted_lip'
		].map((name) => box({ name }));
		skipped.push(box({ name: 'Veil', transparent: true }));
		const root = new THREE.Group();
		const meadow = box({ name: 'Meadow_0' });
		root.add(...skipped, meadow);

		cel.outline(root);

		for (const mesh of skipped) expect(outlinesOf(mesh)).toHaveLength(0);
		expect(outlinesOf(meadow)).toHaveLength(1);
	});

	test('widen along normals averaged across hard edges, so box corners stay closed', () => {
		const cel = createCelLook();
		const mesh = box();

		cel.outline(mesh);

		const directions = mesh.geometry.getAttribute('outlineNormal');
		const positions = mesh.geometry.getAttribute('position');
		for (let index = 0; index < positions.count; index += 1) {
			for (const axis of [0, 1, 2]) {
				expect(directions.getComponent(index, axis)).toBeCloseTo(
					Math.sign(positions.getComponent(index, axis)) / Math.sqrt(3)
				);
			}
		}
	});

	test('patch the basic vertex shader to a pixel width of the host', () => {
		const cel = createCelLook();
		const mesh = box();
		cel.outline(mesh);
		const shader = {
			uniforms: {} as Record<string, THREE.IUniform>,
			vertexShader: THREE.ShaderLib.basic.vertexShader,
			fragmentShader: THREE.ShaderLib.basic.fragmentShader
		};

		outlineMaterialOf(mesh).onBeforeCompile(
			shader as unknown as THREE.WebGLProgramParametersWithUniforms,
			{} as THREE.WebGLRenderer
		);
		cel.setViewport(1280, 720);

		expect(shader.vertexShader).toContain('attribute vec3 outlineNormal;');
		expect(shader.vertexShader).toContain('normalMatrix * widen');
		// A skinned hull's widening direction is turned by the bones, after the skinning chunks.
		expect(shader.vertexShader).toMatch(
			/#ifdef USE_SKINNING\s+widen = mat3\( skinMatrix \) \* widen;\s+#endif/
		);
		expect(shader.uniforms.outlineViewport.value).toEqual(new THREE.Vector2(1280, 720));

		// The shader divides by the viewport, so a collapsed host must not reach it as zero.
		cel.setViewport(1280, 0);
		expect(shader.uniforms.outlineViewport.value).toEqual(new THREE.Vector2(1280, 1));
	});

	test('give geometry without normals its own before widening', () => {
		const mesh = box();
		mesh.geometry.deleteAttribute('normal');

		createCelLook().outline(mesh);

		expect(mesh.geometry.getAttribute('normal')).toBeDefined();
		expect(outlinesOf(mesh)).toHaveLength(1);
	});
});

describe('disposal', () => {
	test('releases the gradient, the outline and every converted material exactly once', () => {
		const cel = createCelLook();
		const root = new THREE.Group();
		const source = new THREE.MeshStandardMaterial();
		const first = new THREE.Mesh(new THREE.BoxGeometry(), source);
		const second = new THREE.Mesh(new THREE.BoxGeometry(), source);
		root.add(first, second);
		cel.dress(root);
		const toon = first.material as unknown as THREE.MeshToonMaterial;
		const releases = [toon, toon.gradientMap!, outlineMaterialOf(first)].map((resource) =>
			vi.spyOn(resource, 'dispose')
		);

		cel.dispose();

		for (const release of releases) expect(release).toHaveBeenCalledOnce();
	});
});
