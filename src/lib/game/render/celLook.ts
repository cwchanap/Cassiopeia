import * as THREE from 'three';

/**
 * The whole cel look: two tones (lit = the authored colour, shadow = that colour times a cool sky
 * blue), thin ink outlines and the daylight that drives them. Tones, outline width and light
 * colours are decided here and nowhere else.
 */

/** Shadow tone multiplier (sRGB): a cool sky blue, never grey or black. */
const SHADOW_TINT = new THREE.Color(0xb0c2ee);
const SKY_COLOR = 0xbfe3f5;
const OUTLINE_COLOR = 0x2a2533;
/** Outline width in CSS pixels, the same at every view height. */
const OUTLINE_WIDTH = 1.25;

/** Where the sun stands from the camera focus: far enough out for the widest battle view. */
const SUN_OFFSET = new THREE.Vector3(-12, 36, 20);
/** The shadow camera's fixed axes, and the way back from world space to them. */
const SUN_AXES = new THREE.Matrix4().lookAt(
	SUN_OFFSET,
	new THREE.Vector3(),
	THREE.Object3D.DEFAULT_UP
);
const TO_SUN_AXES = SUN_AXES.clone().invert();
/** Half the shadow map's ground span per metre of view height; covers the screen when zoomed out. */
const SHADOW_SPAN = 1.45;

/** Marks outline hulls so ink and teardown leave them alone. */
export const IS_OUTLINE = 'celOutline';

/** GLB materials on flat, wispy, water or tiny surfaces: cel shaded but never outlined. */
const UNOUTLINED =
	/^(Ground_\w+|Jade_stream|Water_highlights|Garden_soil|Country_path_ochre|Rice_shoots(_dark)?|Distant_mist_stone|Bamboo_leaf_(green|light)|Jade_ornament|Muted_lip)$/;

/**
 * An extra mesh drawn from a source's geometry, to hang on it with an identity transform. A
 * skinned source needs a shell on the same skeleton, or the shell would stay in the rest pose.
 */
export function createShell(source: THREE.Mesh, material: THREE.Material): THREE.Mesh {
	if (!(source instanceof THREE.SkinnedMesh)) return new THREE.Mesh(source.geometry, material);
	const shell = new THREE.SkinnedMesh(source.geometry, material);
	shell.bindMode = source.bindMode;
	shell.bind(source.skeleton, source.bindMatrix);
	// Skinned bounds are measured once and go stale as the body moves, so it is never culled.
	shell.frustumCulled = false;
	return shell;
}

export type CelLook = {
	/** Daylight, sky and renderer output for a scene; returns the shadow-casting sun. */
	light(renderer: THREE.WebGLRenderer, scene: THREE.Scene): THREE.DirectionalLight;
	/** A two-tone surface material. The caller owns its disposal. */
	material(parameters: THREE.MeshToonMaterialParameters): THREE.MeshToonMaterial;
	/** Adds an outline hull to every solid mesh under `root`. */
	outline(root: THREE.Object3D): void;
	/** Gives a loaded model the look: swaps its lit materials for cel ones, then outlines it. */
	dress(root: THREE.Object3D): void;
	/** Host size in CSS pixels, which keeps the outline width constant. */
	setViewport(width: number, height: number): void;
	/** Releases the gradient, the outline material and every material made by `dress`. */
	dispose(): void;
};

export function createCelLook(): CelLook {
	// Two texels, nearest sampled: facing away from the sun is shadow, anything else is lit.
	const gradientMap = new THREE.DataTexture(new Uint8Array([0, 255]), 2, 1, THREE.RedFormat);
	gradientMap.needsUpdate = true;
	const viewport = { value: new THREE.Vector2(1, 1) };
	const outlineMaterial = createOutlineMaterial(viewport);
	const converted = new Map<THREE.Material, THREE.MeshToonMaterial>();

	function material(parameters: THREE.MeshToonMaterialParameters): THREE.MeshToonMaterial {
		return new THREE.MeshToonMaterial({ ...parameters, gradientMap });
	}

	function convert(source: THREE.Material): THREE.Material {
		if (!(source instanceof THREE.MeshStandardMaterial)) return source;
		let toon = converted.get(source);
		if (!toon) {
			toon = material({
				name: source.name,
				map: source.map,
				color: source.color,
				vertexColors: source.vertexColors,
				side: source.side,
				transparent: source.transparent,
				opacity: source.opacity,
				depthWrite: source.depthWrite,
				alphaTest: source.alphaTest,
				emissive: source.emissive,
				emissiveMap: source.emissiveMap,
				emissiveIntensity: source.emissiveIntensity,
				polygonOffset: source.polygonOffset,
				polygonOffsetFactor: source.polygonOffsetFactor,
				polygonOffsetUnits: source.polygonOffsetUnits
			});
			converted.set(source, toon);
		}
		return toon;
	}

	function outline(root: THREE.Object3D): void {
		const sources: THREE.Mesh[] = [];
		root.traverse((object) => {
			if (!(object instanceof THREE.Mesh) || object.userData[IS_OUTLINE]) return;
			if (object.children.some((child) => child.userData[IS_OUTLINE])) return;
			const materials: THREE.Material[] = [object.material].flat();
			if (materials.some((entry) => entry.transparent || UNOUTLINED.test(entry.name))) return;
			sources.push(object);
		});
		for (const source of sources) {
			addOutlineNormals(source.geometry);
			// An inverted hull: the same geometry, back faces only, widened by the vertex shader.
			const hull = createShell(source, outlineMaterial);
			hull.userData[IS_OUTLINE] = true;
			hull.renderOrder = source.renderOrder;
			source.add(hull);
		}
	}

	return {
		material,
		outline,
		light(renderer, scene) {
			renderer.outputColorSpace = THREE.SRGBColorSpace;
			// No filmic curve: what the textures author is what reaches the screen.
			renderer.toneMapping = THREE.NoToneMapping;
			renderer.shadowMap.enabled = true;
			renderer.shadowMap.type = THREE.PCFShadowMap;
			scene.background = new THREE.Color(SKY_COLOR);
			return addDaylight(scene);
		},
		dress(root) {
			root.traverse((object) => {
				if (!(object instanceof THREE.Mesh) || object.userData[IS_OUTLINE]) return;
				object.material = Array.isArray(object.material)
					? object.material.map(convert)
					: convert(object.material);
			});
			outline(root);
		},
		setViewport(width, height) {
			viewport.value.set(Math.max(width, 1), Math.max(height, 1));
		},
		dispose() {
			for (const toon of converted.values()) toon.dispose();
			converted.clear();
			outlineMaterial.dispose();
			gradientMap.dispose();
		}
	};
}

/**
 * Keeps the sun at its fixed angle over the camera's focus, with shadows across the whole view.
 * It moves in whole shadow-map texels: hard edges would crawl while walking if it followed exactly.
 */
export function aimSun(
	sun: THREE.DirectionalLight,
	{ target, viewHeight }: { target: { x: number; z: number }; viewHeight: number }
): void {
	const span = viewHeight * SHADOW_SPAN;
	const texel = (2 * span) / sun.shadow.mapSize.x;
	const focus = sun.target.position.set(target.x, 0, target.z).applyMatrix4(TO_SUN_AXES);
	focus.x = Math.round(focus.x / texel) * texel;
	focus.y = Math.round(focus.y / texel) * texel;
	focus.applyMatrix4(SUN_AXES);
	sun.position.copy(focus).add(SUN_OFFSET);
	const box = sun.shadow.camera;
	box.left = box.bottom = -span;
	box.right = box.top = span;
	box.updateProjectionMatrix();
}

/** A flat sky-blue fill and one sun that add up to exactly the albedo on lit surfaces. */
function addDaylight(scene: THREE.Scene): THREE.DirectionalLight {
	// The Lambert term divides irradiance by PI, so ambient + sun must come to white times PI.
	scene.add(new THREE.AmbientLight(SHADOW_TINT, Math.PI));
	const sun = new THREE.DirectionalLight(
		new THREE.Color(1 - SHADOW_TINT.r, 1 - SHADOW_TINT.g, 1 - SHADOW_TINT.b),
		Math.PI
	);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.camera.far = 90;
	sun.shadow.normalBias = 0.04;
	// One-texel edges: crisp cel shadows instead of a soft penumbra.
	sun.shadow.radius = 0;
	scene.add(sun, sun.target);
	return sun;
}

function createOutlineMaterial(viewport: { value: THREE.Vector2 }): THREE.MeshBasicMaterial {
	const material = new THREE.MeshBasicMaterial({
		color: OUTLINE_COLOR,
		side: THREE.BackSide,
		// A flat surface seen from behind is its own hull, so push the hull back to lose that tie.
		polygonOffset: true,
		polygonOffsetFactor: 4,
		polygonOffsetUnits: 4
	});
	material.name = 'cel-outline';
	material.onBeforeCompile = (shader) => {
		shader.uniforms.outlineViewport = viewport;
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>
attribute vec3 outlineNormal;
uniform vec2 outlineViewport;`
			)
			.replace(
				'#include <project_vertex>',
				`#include <project_vertex>
// The hull direction is authored at rest, so the bones must turn it with the surface it hugs.
vec3 widen = outlineNormal;
#ifdef USE_SKINNING
	widen = mat3( skinMatrix ) * widen;
#endif
// Widen along the projected normal, in screen pixels, so zoom does not change the line.
vec2 edge = ( projectionMatrix * vec4( normalMatrix * widen, 0.0 ) ).xy * outlineViewport;
if ( length( edge ) > 0.0 ) {
	gl_Position.xy += normalize( edge ) * ${(2 * OUTLINE_WIDTH).toFixed(2)} / outlineViewport * gl_Position.w;
}`
			);
	};
	return material;
}

/** Hull direction per vertex, averaged over coincident points so hard edges do not split the line. */
function addOutlineNormals(geometry: THREE.BufferGeometry): void {
	if (geometry.getAttribute('outlineNormal')) return;
	if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
	const position = geometry.getAttribute('position');
	const normal = geometry.getAttribute('normal');
	const sums = new Map<string, THREE.Vector3>();
	const point = new THREE.Vector3();
	const shared: THREE.Vector3[] = [];
	for (let index = 0; index < position.count; index += 1) {
		point.fromBufferAttribute(position, index).multiplyScalar(1e4).round();
		const key = `${point.x},${point.y},${point.z}`;
		let sum = sums.get(key);
		if (!sum) sums.set(key, (sum = new THREE.Vector3()));
		sum.add(point.fromBufferAttribute(normal, index));
		shared.push(sum);
	}
	const values = new Float32Array(position.count * 3);
	for (const [index, sum] of shared.entries()) {
		point
			.copy(sum)
			.normalize()
			.toArray(values, index * 3);
	}
	geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(values, 3));
}
