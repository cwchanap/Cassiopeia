"""Turn rigged Tripo exports into the runtime characters, shared clips and jian.

See the character section of assets/wuxia/README.md.
"""

import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path

import bpy
import bmesh  # only importable once bpy is
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'assets/wuxia/characters'
OUT = ROOT / 'static/models/wuxia/characters'
FPS = 30

# One entry per character; its export is assets/wuxia/characters/<name>/tripo.glb.
# yaw turns the export to face +Z in glTF (Tripo rigs face +X).
# underskirt: mesh pieces lying wholly between these heights (metres on a REFERENCE-sized body)
# are the underskirt of a long robe. They take the robe's weights, and texels that stray from their
# one colour are repainted (Tripo projects the robe onto them), as are the boot tops they hide,
# and each open boot gets a shin up into the underskirt.
CHARACTERS = {
    'initiate': {'yaw': -90, 'height': 1.9, 'underskirt': (.2, .85)},
}
# This character's rig pose is the shared rest pose, and its export carries the shared clips. Every
# rig is built at its height and then scaled on the Armature node, so that the clips' hip motion
# (metres) scales with the body.
REFERENCE = 'initiate'

# Seconds in the source action. Loops crossfade into their own run-up; one-shots ease from and
# back to the first idle frame over `ease` seconds. upright and calm are how much of the idle
# spine and arms are mixed back in; drift keeps that share of the hip travel instead of holding the
# clip in place; lift raises the hips (metres, at the bottom of a fall) so the body does not sink;
# drop is (clip second, metres) keys that push the hips down where the source leaves the body in
# the air.
CLIPS = {
    'idle': {'source': 'idle', 'start': .4, 'end': 3.833, 'loop': True},
    # The hero moves at 4.2 m/s: Tripo's 1.3 m/s walk would have to scurry, so this is its run,
    # with the arms held in so that the jian does not fly about.
    'walk': {'source': 'run', 'start': .4, 'end': 1.033, 'loop': True, 'upright': .25,
             'calm': .65},
    'dash': {'source': 'run', 'start': .4, 'end': 1.067, 'ease': (.13, .2)},
    'strike_sword': {'source': 'slash', 'start': 1.733, 'end': 2.933, 'ease': (.2, .45),
                     'upright': .5},
    'strike_staff': {'source': 'A martial artist', 'start': .733, 'end': 1.933, 'ease': (.17, .4)},
    'strike_palm': {'source': 'box_01', 'start': .3, 'end': 1.3, 'ease': (.17, .4)},
    'strike_dart': {'source': 'A person stands', 'start': .833, 'end': 1.8, 'ease': (.17, .4)},
    'guard': {'source': 'A kung fu fighter stands in place in a defensive guard',
              'start': .233, 'end': 1.833, 'loop': True},
    'hit': {'source': 'hit_to_body_01', 'start': .1, 'end': 1.0, 'ease': (.1, .35)},
    'defeated': {'source': 'fall', 'start': .833, 'end': 2.6, 'ease': (.27, 0), 'drift': .4,
                 'lift': .08,
                 # A compromise: the Initiate's body floats 19 cm here, a bulky one only 6 cm.
                 'drop': ((.933, 0), (1.033, .1), (1.167, .09), (1.267, 0))},
}
LOOP_BLEND = 6  # frames
# The shins that carry the boots up into the robe, tuned on the Initiate's run.
SHIN_REACH = .45  # how far up from the boot's rim towards the knee
SHIN_TAPER = .5  # width at the top, against the rim's
SHIN_HIP = .15  # the top's share of the hip, or a forward leg pokes through the front of the robe
SPINE = ('Waist', 'Spine01', 'Spine02')
ARMS = tuple(f'{side}_{bone}' for side in 'LR'
             for bone in ('Clavicle', 'Upperarm', 'Forearm', 'Hand'))
# The upper arms are held this far out in every clip, so wide sleeves clear the sash and robe.
ARM_CLEARANCE = math.radians(8)
# Weapon_R's rest rotation: the blade points past the knuckles and 30 degrees down. In the clips
# that keeps it outside the robe at rest and swings it forward on a sword strike.
GRIP = (Quaternion((0, 0, 1), math.radians(-90))
        @ Quaternion((1, 0, 0), math.radians(30)))

# Segments turned to the reference direction, so every body shares one rest pose.
LIMBS = {f'{side}_{bone}': f'{side}_{child}' for side in 'LR' for bone, child in (
    ('Upperarm', 'Forearm'), ('Forearm', 'Hand'), ('Hand', 'Mid1'),
    ('Thigh', 'Calf'), ('Calf', 'Foot'))}


def load(name, source=None):
    """A clean scene holding one Tripo export: its armature and its skinned mesh."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(source or SOURCES / name / 'tripo.glb'))
    armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    mesh = next(o for o in bpy.data.objects
                if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers))
    for stray in [o for o in bpy.data.objects if o not in (armature, mesh)]:
        bpy.data.objects.remove(stray)
    assert armature.matrix_world.is_identity and mesh.matrix_world.is_identity
    return armature, mesh


def hierarchy(armature):
    """(name, parent name) pairs, parents first."""
    def walk(bone):
        yield bone.name, bone.parent.name if bone.parent else None
        for child in bone.children:
            yield from walk(child)
    return [pair for bone in armature.data.bones if not bone.parent for pair in walk(bone)]


def joint_positions(armature):
    return {bone.name: bone.head_local.copy() for bone in armature.data.bones}


def align(joints, positions, reference):
    """Per-joint turn and new position that put the limbs in the reference pose."""
    turns, moved = {}, {}
    for name, parent in joints:
        turn = turns[parent] if parent else Quaternion()
        moved[name] = (moved[parent] + turn @ (positions[name] - positions[parent])
                       if parent else positions[name].copy())
        if name in LIMBS:
            child = LIMBS[name]
            current = turn @ (positions[child] - positions[name])
            turn = current.rotation_difference(reference[child] - reference[name]) @ turn
        elif name.endswith('_Foot'):
            turn = Quaternion()  # soles stay as modelled
        turns[name] = turn
    return turns, moved


def free_sleeves(mesh, positions):
    """Makes the sleeve follow the forearm.

    Tripo also weighs sleeve cloth to the hand and upper arm: the hand drags it, and its two
    layers, weighted differently, pass through each other. Past the elbow, forearm cloth drops
    its upper-arm share, and its hand share too where it is too far out to be a hand.
    """
    groups = mesh.vertex_groups
    heights = [vertex.co.z for vertex in mesh.data.vertices]
    hand_radius = .055 * (max(heights) - min(heights))
    for side in 'LR':
        upper = [g for g in groups if g.name.startswith(f'{side}_Upperarm')]
        hand = [g for g in groups if g.name.startswith(tuple(
            f'{side}_{part}' for part in ('Hand', 'Thumb', 'Index', 'Mid', 'Ring', 'Pinky')))]
        forearm = groups[f'{side}_Forearm']
        elbow = positions[f'{side}_Forearm']
        axis = positions[f'{side}_Hand'] - elbow
        for vertex in mesh.data.vertices:
            weights = {g.group: g.weight for g in vertex.groups}
            along = (vertex.co - elbow).dot(axis) / axis.length_squared
            if along < .25 or weights.get(forearm.index, 0) < .2:
                continue
            cloth = (vertex.co - elbow - axis * along).length > hand_radius
            dropped = [g for g in upper + (hand if cloth else []) if g.index in weights]
            moved = sum(weights[g.index] for g in dropped)
            for group in dropped:
                group.remove([vertex.index])
            if moved:
                forearm.add([vertex.index], moved, 'ADD')


def follow_robe(mesh, underskirt):
    """Gives the underskirt the weights of the robe around it.

    Tripo weighs it wholly to the legs but the robe in front only mostly, so in a stride it punches
    through. Each vertex averages its nearest robe vertices: copying only the nearest one leaves
    dark triangles and hem spikes.
    """
    data = mesh.data
    robe = max(pieces(data), key=len)  # the biggest piece
    places = {tuple(round(c, 4) for c in data.vertices[i].co): i  # UV seams split vertices
              for triangle in robe for i in triangle.vertices}
    tree = KDTree(len(places))
    for i in places.values():
        tree.insert(data.vertices[i].co, i)
    tree.balance()
    for i in {i for piece in underskirt for vertices, _ in piece for i in vertices}:
        shares = Counter()
        for _, near, _ in tree.find_n(data.vertices[i].co, 4):
            weights = data.vertices[near].groups
            total = sum(g.weight for g in weights)
            for g in weights:
                shares[g.group] += g.weight / total / 4
        for group in [g.group for g in data.vertices[i].groups]:
            mesh.vertex_groups[group].remove([i])
        for group, share in shares.items():
            mesh.vertex_groups[group].add([i], share, 'REPLACE')


def rebuild(armature, mesh, config, reference, underskirt):
    """Re-pose, turn, scale and ground the mesh, then give it a rig with unrotated joints."""
    joints = hierarchy(armature)
    positions = joint_positions(armature)
    # The reference pose must face as this export does: config['yaw'] is only applied below.
    facing = Matrix.Rotation(math.radians(CHARACTERS[REFERENCE]['yaw'] - config['yaw']), 3, 'Z')
    turns, moved = align(joints, positions,
                         {name: facing @ point for name, point in reference.items()})
    free_sleeves(mesh, positions)
    if underskirt:
        follow_robe(mesh, underskirt)
    data = mesh.data
    groups = [group.name for group in mesh.vertex_groups]
    normals = [normal.vector.copy() for normal in data.corner_normals]
    points, blends = [], []
    for vertex in data.vertices:
        weights = [(groups[g.group], g.weight) for g in vertex.groups if g.weight > 0]
        total = sum(weight for _, weight in weights)
        point, blend = Vector(), Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
        for bone, weight in weights:
            share = weight / total
            point += share * (moved[bone] + turns[bone] @ (vertex.co - positions[bone]))
            matrix = turns[bone].to_matrix()
            for row in range(3):
                blend[row] += share * matrix[row]
        points.append(point)
        blends.append(blend)

    low = min(p.z for p in points)
    height = CHARACTERS[REFERENCE]['height']
    scale = height / (max(p.z for p in points) - low)
    turn = Matrix.Rotation(math.radians(config['yaw']), 3, 'Z')
    origin = Vector((moved['Hip'].x, moved['Hip'].y, low))

    def place(point):
        return turn @ (point - origin) * scale

    for vertex, point in zip(data.vertices, points):
        vertex.co = place(point)
    data.update()
    data.normals_split_custom_set([
        (turn @ (blends[loop.vertex_index] @ normal)).normalized()
        for loop, normal in zip(data.loops, normals)])

    rest = {name: place(moved[name]) for name, _ in joints}
    rest['BoneRoot'] = Vector()  # its translation carries the clips' hip motion for any body
    # The grip sits inside the closed right fist, under the knuckles.
    palm = rest['R_Hand'].lerp(rest['R_Mid1'], .95) + Vector((.028, 0, 0))
    rest['Weapon_R'] = palm
    joints.append(('Weapon_R', 'R_Hand'))

    old = armature.data
    old_name = armature.name
    bpy.data.objects.remove(armature)
    bpy.data.armatures.remove(old)
    rig = bpy.data.objects.new(old_name, bpy.data.armatures.new(old_name))
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, parent in joints:
        bone = rig.data.edit_bones.new(name)
        # A bone pointing up with no roll exports as an unrotated glTF joint; only the
        # weapon point is turned.
        bone.head = rest[name]
        bone.tail = rest[name] + Vector((0, 0, .05))
        bone.roll = 0
        if name == 'Weapon_R':
            upright = bone.matrix.to_quaternion()
            bone.matrix = Matrix.LocRotScale(rest[name], GRIP @ upright, None)
        if parent:
            bone.parent = rig.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.data.bones['Weapon_R'].use_deform = False
    mesh.parent = rig
    for modifier in mesh.modifiers:
        if modifier.type == 'ARMATURE':
            modifier.object = rig
    rig.scale = [config['height'] / height] * 3
    return rig, joints, rest, turn, scale


def matte(mesh, name):
    material = mesh.data.materials[0]
    material.name = name
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Metallic'].default_value = 0
    shader.inputs['Roughness'].default_value = 1
    mesh.name = mesh.data.name = name + '_Body'


def pieces(data):
    """Connected mesh pieces, ignoring the splits the exporter makes at UV seams."""
    parent = {}

    def find(key):
        while parent.setdefault(key, key) != key:
            parent[key] = key = parent[parent[key]]
        return key

    keys = [tuple(round(c, 4) for c in vertex.co) for vertex in data.vertices]
    for triangle in data.loop_triangles:
        first, *others = (find(keys[i]) for i in triangle.vertices)
        for other in others:
            parent[find(other)] = find(first)
    found = {}
    for triangle in data.loop_triangles:
        found.setdefault(find(keys[triangle.vertices[0]]), []).append(triangle)
    return found.values()


def underskirt_parts(data, band):
    """The underskirt, and the boot tops under it, as lists of (vertices, loops) triangles.

    The underskirt is every mesh piece wholly inside the height band. A boot reaches into the band
    from below: it gives the part above the underskirt's hem and the part just under it.
    """
    data.calc_loop_triangles()
    z = [vertex.co.z for vertex in data.vertices]
    floor = min(z)
    metres = CHARACTERS[REFERENCE]['height'] / (max(z) - floor)

    def span(triangles):
        heights = [(z[i] - floor) * metres for t in triangles for i in t.vertices]
        return min(heights), max(heights)

    def keep(triangles):  # plain indices, which outlive the changes to the mesh
        return [(tuple(t.vertices), tuple(t.loops)) for t in triangles]

    underskirt, boots = [], []
    for piece in pieces(data):
        low, high = span(piece)
        if band[0] <= high <= band[1]:
            (underskirt if low >= band[0] else boots).append(piece)
    assert underskirt, 'no mesh piece lies inside the underskirt band'
    hem = min(span(piece)[0] for piece in underskirt)
    tops = [(keep(t for t in boot if span([t])[1] > hem),
             keep(t for t in boot if hem - .1 <= span([t])[0] and span([t])[1] <= hem))
            for boot in boots]
    return [keep(piece) for piece in underskirt], tops


def repaint(mesh, underskirt, tops):
    """Fills the stray texels of each underskirt piece with its main colour, and paints each boot
    top, hidden at rest and left pale by Tripo, the colour of the boot below it."""
    data = mesh.data
    shader = data.materials[0].node_tree.nodes.get('Principled BSDF')
    image = shader.inputs['Base Color'].links[0].from_node.image
    width, height = image.size
    pixels = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    uvs = data.uv_layers.active.data

    def texels(triangles):
        cover = np.zeros((height, width), bool)
        for _, loops in triangles:
            a, b, c = (np.array(uvs[i].uv) * (width, height) for i in loops)
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-6:
                continue
            low = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 2, 0)
            high = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 2,
                              (width, height))
            x, y = np.meshgrid(np.arange(low[0], high[0]) + .5, np.arange(low[1], high[1]) + .5)
            inside = np.ones(x.shape, bool)
            for p, q in ((a, b), (b, c), (c, a)):
                edge = q - p
                distance = ((x - p[0]) * edge[1] - (y - p[1]) * edge[0]) / np.linalg.norm(edge)
                inside &= distance * np.sign(area) <= 1.5  # pad past the island edge
            cover[low[1]:high[1], low[0]:high[0]] |= inside
        return cover

    painted = 0
    for piece in underskirt:
        cover = texels(piece)
        main = np.median(pixels[cover][:, :3], axis=0)
        stray = cover & (np.linalg.norm(pixels[:, :, :3] - main, axis=2) > .13)
        pixels[stray, :3] = main
        painted += int(stray.sum())
    for top, shaft in tops:
        cover, below = texels(top), texels(shaft)
        if below.any():  # the median of nothing is NaN: leave such a top as it is
            pixels[cover, :3] = np.median(pixels[below][:, :3], axis=0)
            painted += int(cover.sum())
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    print('repainted texels', painted)


def add_shins(mesh, tops, rest):
    """Carries each open boot up into the underskirt as a short, capped shin on the calf. There are
    no legs, so a kicked-back boot would otherwise leave the cloth and show a flat cut top."""
    data = mesh.data
    places = [tuple(round(c, 4) for c in vertex.co) for vertex in data.vertices]  # UV seams split
    shared = Counter(frozenset((places[a], places[b]))
                     for face in data.polygons for a, b in face.edge_keys)
    bm = bmesh.new()
    bm.from_mesh(data)
    weights, uvs = bm.verts.layers.deform.active, bm.loops.layers.uv.active

    for top, _ in tops:
        rim = [(a, b) for corners, _ in top for a, b in zip(corners, corners[1:] + corners[:1])
               if shared[frozenset((places[a], places[b]))] == 1]
        if not rim:  # a closed boot
            continue
        ring = {places[a]: a for edge in rim for a in edge}
        centre = sum((data.vertices[i].co for i in ring.values()), Vector()) / len(ring)
        side = min('LR', key=lambda s: (rest[f'{s}_Calf'] - centre).xy.length)
        axis = centre.lerp(rest[f'{side}_Calf'], SHIN_REACH)
        calf, hip = (mesh.vertex_groups[n].index for n in (f'{side}_Calf', 'Hip'))

        # one texel of the biggest boot-top triangle, painted the colour of the boot
        corners = max(([Vector(data.uv_layers.active.data[i].uv) for i in loops]
                       for _, loops in top),
                      key=lambda c: abs((c[1] - c[0]).cross(c[2] - c[0])))
        texel = sum(corners, Vector((0, 0))) / 3

        lower, upper = {}, {}
        for place, i in ring.items():
            point = data.vertices[i].co
            lower[place] = bm.verts.new(point)
            upper[place] = bm.verts.new(axis + (point - centre) * SHIN_TAPER)
            for group in data.vertices[i].groups:
                lower[place][weights][group.group] = group.weight
        cap = bm.verts.new(axis)
        for vertex in (*upper.values(), cap):
            vertex[weights][calf], vertex[weights][hip] = 1 - SHIN_HIP, SHIN_HIP
        for a, b in rim:
            a, b = places[a], places[b]
            for corners in ((lower[b], lower[a], upper[a], upper[b]), (upper[b], upper[a], cap)):
                face = bm.faces.new(corners)
                face.smooth = True
                for loop in face.loops:
                    loop[uvs].uv = texel

    bm.to_mesh(data)
    bm.free()


def fist(rest):
    """Right-hand finger rotations that close the open rest hand round a grip."""
    along = rest['R_Mid1'] - rest['R_Hand']
    palm = along.cross(rest['R_Index1'] - rest['R_Pinky1']).normalized()
    if palm.x < 0:  # the right palm faces the body
        palm.negate()
    curls = {}
    for finger, angles in (('Index', (60, 80, 50)), ('Mid', (65, 80, 50)),
                           ('Ring', (65, 80, 50)), ('Pinky', (65, 80, 50)),
                           ('Thumb', (20, 30, 30))):
        along = rest[f'R_{finger}2'] - rest[f'R_{finger}1']
        axis = along.cross(palm).normalized()
        for index, angle in enumerate(angles, 1):
            curls[f'R_{finger}{index}'] = Quaternion(axis, math.radians(angle))
    return curls


def sample_actions(armature):
    """World-space rotation of every joint from its rest, and the hip offset, per clip frame."""
    armature.animation_data_create()
    for track in list(armature.animation_data.nla_tracks):
        armature.animation_data.nla_tracks.remove(track)
    rest = {bone.name: bone.matrix_local.to_quaternion() for bone in armature.data.bones}
    hip = armature.data.bones['Hip'].head_local.copy()
    samples = {}
    for clip, config in CLIPS.items():
        action = next(a for a in bpy.data.actions if a.name.startswith(config['source']))
        for pose in armature.pose.bones:
            pose.matrix_basis = Matrix()
        armature.animation_data.action = action
        armature.animation_data.action_slot = action.slots[0]
        count = round((config['end'] - config['start']) * FPS)
        first = round(config['start'] * FPS)
        frames = {}
        # Loops also need the run-up before their start, to crossfade into.
        for index in range(-LOOP_BLEND if config.get('loop') else 0, count + 1):
            bpy.context.scene.frame_set(first + index)
            frames[index] = (
                {p.name: p.matrix.to_quaternion() @ rest[p.name].inverted()
                 for p in armature.pose.bones},
                armature.pose.bones['Hip'].matrix.translation - hip)
        samples[clip] = (count, frames)
    return samples


def smooth(x):
    x = min(max(x, 0), 1)
    return x * x * (3 - 2 * x)


def blend(a, b, weight):
    rotations = {name: a[0][name].slerp(b[0][name], weight) for name in a[0]}
    return rotations, a[1].lerp(b[1], weight)


def keep_blade_up(rotations, offset, joints, rest):
    """Turns the right wrist where a pose would bury the jian in the floor (the end of a fall)."""
    world, at = {}, {}
    for name, parent in joints:
        world[name] = world.get(parent, Quaternion()) @ rotations.get(name, Quaternion())
        at[name] = at[parent] + world[parent] @ (rest[name] - rest[parent]) if parent else offset
    blade = world['R_Hand'] @ GRIP @ Vector((0, -1, 0))
    lowest = min(1, (.03 - at['Weapon_R'].z) / .96)  # the tip is .96 m from the grip
    pitch = max(-1, min(1, blade.z))  # rounding can put a unit vector's z just past 1
    if pitch < lowest:
        axis = blade.cross(Vector((0, 0, 1))).normalized()
        if not axis.length:  # straight down has no side to turn about: swing forward
            axis = Vector((-1, 0, 0))
        swing = Quaternion(axis, math.asin(lowest) - math.asin(pitch))
        rotations['R_Hand'] = world['R_Forearm'].inverted() @ swing @ world['R_Hand']


def build_clips(samples, joints, rest, turn, scale):
    """Canonical joint-local rotations and hip offsets (metres) for every clip."""
    parents = dict(joints)
    turned = turn.to_quaternion()
    grip = fist(rest)
    clips = {}
    for clip, config in CLIPS.items():
        count, frames = samples[clip]
        drift = config.get('drift')
        start, end = frames[0][1], frames[count][1]
        local = {}
        for index, (world, offset) in frames.items():
            rotations = {}
            for name, parent in parents.items():
                if name in ('BoneRoot', 'Weapon_R'):
                    continue
                delta = world[name]
                if parent != 'BoneRoot':
                    delta = world[parent].inverted() @ delta
                rotations[name] = turned @ delta @ turned.inverted()
            rotations.update(grip)
            for side, sign in (('L', -1), ('R', 1)):
                name = f'{side}_Upperarm'
                rotations[name] = Quaternion((0, sign, 0), ARM_CLEARANCE) @ rotations[name]
            if drift is None:  # in place: take out the start offset and the net travel
                travel = offset - start.lerp(end, index / count)
            else:
                travel = (offset - start) * drift
            moved = turn @ Vector((travel.x, travel.y, offset.z)) * scale
            moved.z += config.get('lift', 0) * min(1, max(0, -moved.z) / .7)
            if 'drop' in config:
                moved.z -= np.interp(index / FPS, *zip(*config['drop']))
            local[index] = (rotations, moved)

        result = []
        for index in range(count + 1):
            frame = local[index]
            if config.get('loop') and index > count - LOOP_BLEND:
                weight = smooth((index - count + LOOP_BLEND) / LOOP_BLEND)
                frame = blend(frame, local[index - count], weight)
            elif 'ease' in config:
                ease_in, ease_out = config['ease']
                weight = smooth(index / FPS / ease_in) if ease_in else 1
                if ease_out:
                    weight = min(weight, smooth((count - index) / FPS / ease_out))
                frame = blend(clips['idle'][0], frame, weight)
            frame = (dict(frame[0]), frame[1])  # edited below; a loop reuses local[0] at its end
            for key, names in (('upright', SPINE), ('calm', ARMS)):
                if key in config:
                    for name in names:
                        frame[0][name] = frame[0][name].slerp(
                            clips['idle'][0][0][name], config[key])
            keep_blade_up(*frame, joints, rest)
            result.append(frame)
        clips[clip] = result
    return clips


def animated_joints(clips):
    """Joints that turn in any clip; every clip keys all of them so crossfades stay clean."""
    return [name for name in clips['idle'][0][0]
            if any(frame[0][name].angle > .005 and abs(frame[0][name].angle - math.tau) > .005
                   for frames in clips.values() for frame in frames)]


def continuous(value, previous):
    """The same rotation, signed to sit next to the previous key."""
    value = value.copy()
    if previous and value.dot(previous) < 0:
        value.negate()
    return value


def add_actions(rig, clips):
    """Keys the clips onto the rig so the saved .blend plays what the game plays."""
    rest = rig.data.bones['Hip'].matrix_local.to_quaternion()  # the same for every bone
    names = animated_joints(clips)
    rig.animation_data_create()
    for clip, frames in clips.items():
        action = bpy.data.actions.new(clip)
        action.use_fake_user = True
        rig.animation_data.action = action
        previous = {}
        for index, (rotations, offset) in enumerate(frames):
            for name in names:
                pose = rig.pose.bones[name]
                previous[name] = continuous(
                    rest.inverted() @ rotations[name] @ rest, previous.get(name))
                pose.rotation_quaternion = previous[name]
                pose.keyframe_insert('rotation_quaternion', frame=index)
            root = rig.pose.bones['BoneRoot']
            root.location = rest.inverted() @ offset
            root.keyframe_insert('location', frame=index)
    rig.animation_data.action = None
    for pose in rig.pose.bones:
        pose.matrix_basis = Matrix()


def gltf_vector(v):
    """Blender (Z up, -Y forward) to glTF (Y up, +Z forward)."""
    return (v.x, v.z, -v.y)


def write_animations(path, joints, rest, clips):
    """A skeleton and its clips only: rotations per joint and the BoneRoot offset.

    Written by hand so no translation or scale track can carry one body's proportions.
    """
    index = {name: i + 1 for i, (name, _) in enumerate(joints)}
    nodes = [{'name': 'Armature', 'children': []}]
    for name, parent in joints:
        offset = rest[name] - rest[parent] if parent else rest[name]
        nodes.append({'name': name, 'translation': list(gltf_vector(offset))})
        if name == 'Weapon_R':
            nodes[-1]['rotation'] = [*gltf_vector(GRIP), GRIP.w]
        nodes[index[parent] if parent else 0].setdefault('children', []).append(index[name])

    binary, views, accessors = bytearray(), [], []

    def accessor(values, kind, bounds=False):
        flat = [x for value in values for x in (value if kind != 'SCALAR' else (value,))]
        views.append({'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(flat) * 4})
        binary.extend(struct.pack(f'<{len(flat)}f', *flat))
        entry = {'bufferView': len(views) - 1, 'componentType': 5126,
                 'count': len(values), 'type': kind}
        if bounds:
            entry['min'], entry['max'] = [min(flat)], [max(flat)]
        accessors.append(entry)
        return len(accessors) - 1

    animations = []
    names = animated_joints(clips)
    for clip, frames in clips.items():
        times = accessor([i / FPS for i in range(len(frames))], 'SCALAR', bounds=True)
        samplers, channels = [], []

        def track(node, target, values, kind):
            samplers.append({'input': times, 'output': accessor(values, kind)})
            channels.append({'sampler': len(samplers) - 1,
                             'target': {'node': node, 'path': target}})

        for name in names:
            values, previous = [], None
            for rotations, _ in frames:
                value = previous = continuous(rotations[name], previous)
                values.append((value.x, value.z, -value.y, value.w))
            track(index[name], 'rotation', values, 'VEC4')
        track(index['BoneRoot'], 'translation',
              [gltf_vector(offset) for _, offset in frames], 'VEC3')
        animations.append({'name': clip, 'channels': channels, 'samplers': samplers})

    document = {
        'asset': {'version': '2.0', 'generator': 'build_wuxia_characters.py'},
        'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes, 'animations': animations,
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(binary)}],
    }
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(
        struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(binary))
        + struct.pack('<I4s', len(text), b'JSON') + text
        + struct.pack('<I4s', len(binary), b'BIN\0') + bytes(binary))


def export_glb(path, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_yup=True, export_animations=False, export_def_bones=False,
                              export_image_format='JPEG', export_image_quality=90)


def build_jian(path):
    """Today's jian from build_wuxia_assets.py, grip at the origin and blade along +Z."""
    bpy.ops.wm.read_factory_settings(use_empty=True)

    def flat(name, srgb):
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        material.use_backface_culling = True
        shader = material.node_tree.nodes.get('Principled BSDF')
        linear = [((c / 255 + .055) / 1.055) ** 2.4 for c in srgb]
        shader.inputs['Base Color'].default_value = (*linear, 1)
        shader.inputs['Metallic'].default_value = 0
        shader.inputs['Roughness'].default_value = 1
        return material

    # Averages of the material-atlas.png cells the procedural sword uses (11, 3, 2), and the
    # sRGB form of its steel.
    grip = flat('Jian_grip', (50, 51, 52))
    brass = flat('Jian_fittings', (165, 130, 70))
    tassel = flat('Jian_tassel', (112, 42, 40))
    tassel.use_backface_culling = False
    steel = flat('Jian_steel', (198, 219, 219))
    verts, faces, materials = [], [], []

    def add(material, points, polygons):
        base = len(verts)
        verts.extend((x, -z, y) for x, y, z in points)  # glTF to Blender
        for polygon in polygons:
            faces.append([base + i for i in polygon])
            materials.append(material)

    def box(material, centre, size):
        points = [tuple(c + s * d / 2 for c, s, d in zip(centre, signs, size))
                  for signs in ((x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1))]
        add(material, points, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1),
                               (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    box(0, (0, 0, 0), (.045, .045, .20))
    box(1, (0, 0, .11), (.22, .035, .055))
    add(3, [(-.034, 0, .14), (.034, 0, .14), (.027, 0, .83), (0, 0, .96), (-.027, 0, .83),
            (0, .019, .17), (0, .019, .82), (0, -.019, .17), (0, -.019, .82)],
        [(0, 1, 5), (1, 2, 6, 5), (2, 3, 6), (3, 4, 6), (4, 0, 5, 6),
         (1, 0, 7), (2, 1, 7, 8), (3, 2, 8), (4, 3, 8), (0, 4, 8, 7)])
    # Half today's length: a rigid 30 cm tassel sticks out like a rod once the grip is turned.
    ribbon = [(0, 0, -.115), (.01, -.075, -.13), (.02, -.15, -.14)]
    add(2, [(x + side * .0175, y, z) for x, y, z in ribbon for side in (-1, 1)],
        [(0, 1, 3, 2), (2, 3, 5, 4)])

    data = bpy.data.meshes.new('Jian')
    data.from_pydata(verts, [], faces)
    for material in (grip, brass, tassel, steel):
        data.materials.append(material)
    for polygon, material in zip(data.polygons, materials):
        polygon.material_index = material
    jian = bpy.data.objects.new('Jian', data)
    bpy.context.scene.collection.objects.link(jian)
    # The hand-listed faces above are not consistently wound.
    bpy.context.view_layer.objects.active = jian
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    export_glb(path, [jian])


def build_character(name, config, reference, source=None, out=OUT, blend_file=None):
    """Writes <out>/<name>.glb; for the REFERENCE character, also returns the shared clips."""
    armature, mesh = load(name, source)
    samples = sample_actions(armature) if name == REFERENCE else None
    if samples:
        armature.animation_data_clear()
        for pose in armature.pose.bones:
            pose.matrix_basis = Matrix()
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    underskirt, boot_tops = (underskirt_parts(mesh.data, config['underskirt'])
                             if 'underskirt' in config else ([], []))
    rig, joints, rest, turn, scale = rebuild(armature, mesh, config, reference, underskirt)
    matte(mesh, name.title().replace('-', ''))
    if underskirt:
        repaint(mesh, underskirt, boot_tops)
        add_shins(mesh, boot_tops, rest)
    export_glb(Path(out) / f'{name}.glb', [rig, mesh])
    clips = None
    if samples:
        clips = build_clips(samples, joints, rest, turn, scale)
        add_actions(rig, clips)
    if blend_file:
        bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_file), compress=True)
    return joints, rest, clips


def main():
    """Builds every character, or only the ones named after `--`."""
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(CHARACTERS)
    reference = joint_positions(load(REFERENCE)[0])
    for name in names:
        joints, rest, clips = build_character(name, CHARACTERS[name], reference,
                                              blend_file=SOURCES / name / f'{name}.blend')
        if clips:
            write_animations(OUT / 'animations.glb', joints, rest, clips)
    build_jian(OUT / 'jian.glb')
    for path in sorted(OUT.glob('*.glb')):
        print(path.relative_to(ROOT), path.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
