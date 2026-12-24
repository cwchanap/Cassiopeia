import { readFileSync, readdirSync } from 'node:fs';
import { PropertyBinding } from 'three';
import { expect, it } from 'vitest';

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

const DIR = 'static/models/wuxia/characters';
const CHARACTERS = readdirSync(DIR)
	.filter((file) => file.endsWith('.glb') && !['animations.glb', 'jian.glb'].includes(file))
	.map((file) => file.slice(0, -4));

type Node = { name: string; children?: number[]; translation?: number[]; rotation?: number[] };
type Channel = { sampler: number; target: { node: number; path: string } };
type Clip = { name: string; channels: Channel[]; samplers: { output: number }[] };

function load(name: string) {
	const file = readFileSync(`${DIR}/${name}.glb`);
	const jsonLength = file.readUInt32LE(12);
	const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
	return { file, gltf, bin: file.subarray(28 + jsonLength) };
}

const parentOf = (nodes: Node[], name: string) =>
	nodes.find((node) => node.children?.some((child) => nodes[child].name === name))?.name;

it('includes the Initiate', () => {
	expect(CHARACTERS).toContain('initiate');
});

it.each(['animations', 'jian', ...CHARACTERS])('keeps %s.glb matte, plain and small', (name) => {
	const { file, gltf } = load(name);
	expect(gltf.extensionsUsed).toBeUndefined();
	expect(gltf.buffers[0].uri).toBeUndefined();
	expect(file.byteLength).toBeLessThan(1024 * 1024);
	for (const material of gltf.materials ?? []) {
		expect(material.pbrMetallicRoughness.metallicFactor).toBe(0);
		expect(material.pbrMetallicRoughness.roughnessFactor ?? 1).toBe(1);
	}
});

it.each(CHARACTERS)('builds %s to budget: about 1.9 m on its feet, facing +Z', (name) => {
	const { gltf, bin } = load(name);
	const [primitive, ...others] = gltf.meshes.flatMap(
		(mesh: { primitives: object[] }) => mesh.primitives
	);
	expect(others).toHaveLength(0);
	expect(gltf.accessors[primitive.indices].count / 3).toBeLessThan(11_000);
	const bounds = gltf.accessors[primitive.attributes.POSITION];
	expect(bounds.min[1]).toBeCloseTo(0, 3);
	expect(bounds.max[1]).toBeGreaterThan(1.69); // heights of 1.7 to 2.1 m
	expect(bounds.max[1]).toBeLessThan(2.11);
	const nodes: Node[] = gltf.nodes;
	expect(nodes.find((node) => node.name === 'R_ToeBase')!.translation![2]).toBeGreaterThan(0.05);
	// Joints rest unrotated (quaternion w = 1), all but the weapon point, which the build turns.
	for (const joint of gltf.skins[0].joints as number[]) {
		const { name: jointName, rotation } = nodes[joint];
		if (jointName !== 'Weapon_R') expect(rotation?.[3] ?? 1, jointName).toBeCloseTo(1, 6);
	}

	expect(gltf.images).toHaveLength(1);
	const view = gltf.bufferViews[gltf.images[0].bufferView];
	const start = view.byteOffset ?? 0;
	const jpeg = bin.subarray(start, start + view.byteLength);
	// Walk the marker segments after start-of-image to the baseline or progressive start-of-frame.
	let frame = 2;
	while (![0xc0, 0xc2].includes(jpeg[frame + 1])) frame += 2 + jpeg.readUInt16BE(frame + 2);
	expect(jpeg[frame]).toBe(0xff);
	expect(jpeg.readUInt16BE(frame + 5)).toBeLessThanOrEqual(1024);
	expect(jpeg.readUInt16BE(frame + 7)).toBeLessThanOrEqual(1024);
});

it.each(CHARACTERS)('binds the shared clips to %s and plays them in place', (name) => {
	const model = load(name).gltf;
	const { gltf, bin } = load('animations');
	const nodes: Node[] = gltf.nodes;
	const joints: string[] = model.skins[0].joints.map((i: number) => model.nodes[i].name);
	const sanitized = model.nodes.map((node: Node) => PropertyBinding.sanitizeNodeName(node.name));
	expect(new Set(sanitized).size).toBe(sanitized.length);
	expect(nodes.map((node) => node.name).sort()).toEqual([...joints, 'Armature'].sort());
	for (const rig of [model.nodes, nodes]) expect(parentOf(rig, 'Weapon_R')).toBe('R_Hand');
	expect(gltf.animations.map((clip: Clip) => clip.name)).toEqual(CLIPS);

	const values = (index: number) => {
		const accessor = gltf.accessors[index];
		const view = gltf.bufferViews[accessor.bufferView];
		const width = { VEC3: 3, VEC4: 4 }[accessor.type as 'VEC3' | 'VEC4'];
		return Array.from({ length: accessor.count }, (_, key) =>
			Array.from({ length: width }, (_, i) =>
				bin.readFloatLE((view.byteOffset ?? 0) + (key * width + i) * 4)
			)
		);
	};
	for (const clip of gltf.animations as Clip[]) {
		expect(clip.channels.map((channel) => channel.target.path)).toContain('rotation');
		for (const { sampler, target } of clip.channels) {
			const joint = nodes[target.node].name;
			expect(joints).toContain(joint);
			const keys = values(clip.samplers[sampler].output);
			const [first, last] = [keys[0], keys.at(-1)!];
			if (target.path === 'translation') {
				// Only the hip offset moves, and only a fall may leave the spot.
				expect(joint).toBe('BoneRoot');
				if (clip.name !== 'defeated') {
					expect(last[0]).toBeCloseTo(first[0], 4);
					expect(last[2]).toBeCloseTo(first[2], 4);
				}
			} else {
				expect(target.path).toBe('rotation');
				if (['idle', 'walk', 'guard'].includes(clip.name)) {
					first.forEach((value, i) => expect(last[i]).toBeCloseTo(value, 4));
				}
			}
		}
	}
});
