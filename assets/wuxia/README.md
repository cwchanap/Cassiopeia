# Mountain Sect asset pack

Created with Blender 5.2 and the built-in image-generation tool, September 2026.

- `material-atlas.png`: original generated color atlas, embedded in the GLB.
- `mountain-sect.blend`: editable Blender scene containing only this asset pack.
- `../../static/models/wuxia/mountain-sect.glb`: runtime bundle with `Player`, `Mentor`,
  `Rival`, and `Village` roots. No external textures or model services are needed at runtime.
- `../../scripts/build_wuxia_assets.py`: reproducible modelling, UV, and export recipe.
- `image-prompt.txt`: exact prompt used with the built-in image-generation tool.
- `ground-grass.png`, `ground-earth.png`: original generated ground textures; the exact
  built-in image-generation prompts are in `ground-prompts.txt`.
- `hud-concept.png`: generated HUD reference using the rendered village screenshot.
- `../../static/images/wuxia/hud-atlas.png`: 4×2 combined HUD atlas (cell 0: Initiate portrait; cells 1–7: village icons 0–6 in order).
- `hud-anime/portraits/*.png`, `hud-anime/icons/*.png`: 30 anime cel-shaded 1024×1024 originals (15 bust portraits and 15 icons, DVC-tracked) used to build all five runtime HUD atlases (`ink-portraits.png`, `ink-portraits-battle.png`, `ink-icons.png`, `ink-icons-battle.png`, `hud-atlas.png`). Exact prompts and cell order live in `anime-hud-prompts.txt`; `../../scripts/build_battle_art_atlases.py` rebuilds all five sheets (2048×1024 except for the 2048×2560 battle icon sheet).
- `ink-portraits-original.png`, `ink-icons-original.png`, `rice-paper-original.png`: prior ink HUD source sheets (`ink-hud-prompts.txt`) and the active rice-paper tile source.
- `../../static/images/wuxia/ink-portraits.png`: 4×2 portrait atlas. Cells 0–5: Initiate, Elder Shen, Senior Brother Lu, Auntie Qin, Old Zhu, Peddler Wei; 6: Bandit Chief; 7 is blank.
- `../../static/images/wuxia/ink-portraits-battle.png`: 4×2 battle portrait atlas. Cells 0–7: Junior Sister Mei, Brother Shi, Sister Lan (unarmed), Brother Tao (spear), Sparring Disciple, Senior Disciple, Dart Thrower, Gate Bandit (`bandit-blade` sheet).
- `../../static/images/wuxia/ink-icons-battle.png`: 4×5 battle icon atlas. Cells 0–7: Stone Palm, Monk Staff, Willow Darts, Sect Breathing Method, Iron Body, Flowing Cloud Steps, Manual, Guard. Cells 8–11 hold the sealed points and 12–16 the combination strikes. Cells 17–19 are blank. Sect Sword Form reuses the sword in `hud-atlas.png`.
- `ink-portraits-battle-original.png`, `ink-portrait-bandit-chief-original.png`, `ink-icons-battle-original.png`, `ink-icon-monk-staff-original.png`: prior HPA-1312 ink-wash battle sources kept for history (`battle-art-prompts.txt`); superseded by `hud-anime/` and `anime-hud-prompts.txt`.
- `ink-icons-seals-and-strikes-original.png` supplies the nine ink icons in cells 8–16. See `battle-art-prompts.txt` for the prompts and cell order and `ink-icons-seals-and-strikes-preview.jpg` for the dark HUD at 26 px, 60 px and 122 px.
- `arts-icons/sheet-<n>.png`: six 3×3 Codex sheets with the icons of nine arts and 33 moves. `arts-icons-prompts.txt` holds the exact prompts, the cell order and the source tile of each cell.
- `../../static/images/wuxia/ink-icons-arts.png`: 4×11 atlas of 256 px cells built from those sheets. Cells 0–8 are arts, 9–41 moves, 42–43 blank.
- `../../static/images/wuxia/ink-icons.png`: 4×2 icon atlas. Cells 0–6: Qinggong, Strike, Qi burst, healing pill, qi pill, bag, training robe; 7 is blank.
- `../../static/images/wuxia/rice-paper.png`: seamless 1024×1024 rice-paper tile for scroll and dialogue panels.
  The HUD displays the eight cells with CSS; `hud-prompts.txt` preserves both exact prompts.
- `../../static/audio/battle/music-battle-loop.mp3`, `music-result-loop.mp3`: 60 s seamless battle and result music loops (ElevenLabs Music); prompts, loop points and loudness are in `battle-music-prompts.txt`.
- `../../static/audio/battle/*.mp3` (excluding `music-` files) contains 19 battle sound effects. ElevenLabs Sound Effects v3 generated the original 17. OpenAI Sound generated the layers for `seal-point.mp3` and `combined-strike.mp3`. See `battle-sfx-prompts.txt` for prompts, lengths and loudness.
- `characters/`: anime design sheets for the 16 characters, the input for their 3D models; see
  `characters/README.md` and [Character models](#character-models).

The ivory disciple, jade-robed elder, and burgundy rival have separate arm/leg pivots,
layered robes, hair, facial features, and accessories. The disciples carry jian swords.
The 106 x 124 m map contains twenty-two buildings, four market stalls, a sect gate, village streets,
country lanes, rice paddies, tea gardens, a persimmon orchard, and a stream with four bridges.
Whispering Bamboo Shrine extends the western hamlet with a dense grove and bell shrine.
Cloudrest Monastery adds a northern court, three-tier hall, pines, and prayer banners.
Jadebank Market adds a southeastern waterfront, cloth awnings, boardwalk, inn, and moored sampans.
Hills and karst peaks sit beyond the expanded playable bounds.
Village geometry is joined by material within 12 m districts so the renderer can cull distant areas.
The `Ground` subtree adds continuous textured meadow, connected paths with vertex-alpha edges,
worn earth around buildings and fields, small verge plants, fallen leaves, and riverbank stones.
Ground remains level so the collision layout and exploration controls stay aligned.
The GLB embeds all three images using JPEG compression; the original PNGs remain editable here.

Rebuild from the repository root with Blender installed:

```sh
blender --background --factory-startup --python scripts/build_wuxia_assets.py
```

On macOS the executable can be `/Applications/Blender.app/Contents/MacOS/Blender`.
For ground-only iteration on the saved source, use:

```sh
blender --background --factory-startup --python scripts/build_wuxia_assets.py -- --ground-only
```

This retains the existing characters and village meshes and replaces only the ground subtree.
The recipe uses Blender's current Mix node so vertex alpha survives GLB export; the asset test
checks the actual exported transparent, opaque, and intermediate alpha values.

The recipe exports metres, Y up, +Z facing forward. Keep all four runtime root transforms
at the origin; the simulation places characters and the village contains its authored layout.
The source scene overlaps the three characters at the origin; hide the other character roots
while editing an individual model.

`src/lib/game/render/wuxiaAssets.ts` loads the bundle once per scene, keeps the procedural
fallback if loading fails, and releases shared geometries, materials, textures, and image
bitmaps on teardown, including loads that finish after disposal. The renderer poses the
limbs from movement and existing combat state. These are articulated low-poly meshes,
not skinned characters with baked animation clips; an actor with a model of its own (see
[Character models](#character-models)) shows that instead. On the ready path, Auntie Qin, Old Zhu,
and Peddler Wei hide their procedural models and attach clones of the `Mentor` group instead:
each clone shares the GLB geometry and textures, swaps only the `Handpainted_Wuxia_Atlas`
material for a per-villager tinted copy, and registers that copy in the scene resource
registry so it is disposed deterministically on unmount while the source atlas is not.
Every villager renders at the player's render order so an occluded player's ink silhouette
never paints over an NPC. `src/lib/game/world-layout.json` is shared
by Blender and the simulation: building footprints, trees, garden walls, lanterns, banner poles,
water, and map bounds constrain walking and dashes. Four bridge openings allow crossing the stream. The first-day
quest leads the disciple from the courtyard to Elder Shen, the ordered gate markers, Auntie
Qin, the shrine bell, and Senior Brother Lu's spar, then opens free roam. The camera and sunlight follow exploration.
The exported Village root embeds its layout for the asset test to detect stale exports.

The scene uses one fixed 2.5D isometric view: a single orthographic camera at 45° azimuth and
35° pitch, with roughly 14 m of vertical coverage in exploration and 11 m in the duel. The camera
follows the focus and view height without rotating; there is no zoom, drag-to-look, or camera
rotation control. `src/lib/game/render/camera.ts` is the pure contract: `computeWuxiaCameraPose`
builds the pose, `orthoFrustum` supplies the shared projection frustum, `projectWorldToScreen`
converts world points to host CSS pixels against that frustum, and `screenDirectionToWorld` maps
screen input to world movement. The renderer reapplies the frustum every frame. WASD and arrow
keys are screen-aligned. Opaque world geometry renders before ink silhouettes and then the player,
so an obscured player shows a flat ink silhouette while visible limbs and a sword crossing the
torso remain un-inked. The GLB-ready and procedural fallback paths both attach ink after loading
or keep the procedural ink when loading fails.

Explore with WASD or the arrow keys (both screen-aligned): north through the gate for the
village street, east across the bridge for rice fields, or south/west along the lanes for tea
gardens and the orchard. Interiors and further quests are outside this map expansion. The enlarged
self-contained pack has a 20 MiB budget.
For the new regions, follow the western lane past the hamlet to the bamboo shrine where Old Zhu
tends the bell, take the eastern bypass around the ancestral hall to the monastery, or follow
the west riverbank south and cross the final bridge to Jadebank Market where Peddler Wei works
the boardwalk. The far northern bridge loops back to the rice farms.

The runtime HUD (`src/lib/hud/`) consumes these atlases directly. Every portrait and icon cell
names its sheet in `src/lib/hud/labels.ts` (`BATTLE_PORTRAITS`, `ART_ICON`, `MOVE_ART`, `ITEM_ART`),
and `hud.css` maps the `data-atlas` attribute to the battle sheets. `ink-portraits.png` cells
0–5 map Initiate, Elder Shen, Senior Brother Lu, Auntie Qin, Old Zhu and Peddler Wei to the
dialogue scroll portrait and vitals portrait, while `../../static/images/wuxia/hud-atlas.png`
combines cell 0 (Initiate) with the seven `ink-icons.png` cells in order — cells 1–7 are
Qinggong, Strike, Qi burst, healing pill, qi pill, bag and training robe — and supplies the
`itemArt`/`TechniqueBar` indices in `src/routes/+page.svelte`;
`rice-paper.png` tiles every `paper-panel`. Hanzi HUD text (vital
labels, region titles in `src/lib/hud/labels.ts`) renders with the subset
`../../static/fonts/wuxia/MaShanZheng-hanzi.woff2`; `hanzi-glyphs.txt` is the required glyph
inventory checked by `src/lib/hud/fonts.spec.ts`, and `scripts/build_wuxia_fonts.py`
regenerates the subset and `hanzi-subset-coverage.txt`/`hanzi-subset.sha256` from the OFL
sources.

Check the bundle contract and loader lifecycle with:

```sh
bun x vitest run src/lib/game/render/wuxiaAssets.spec.ts
```

HUD component/pure tests and the end-to-end visual pass run with:

```sh
bun x vitest run src/lib/hud
bun x playwright test src/routes/wuxia-mvp.e2e.ts
```

## Character models

One rigged model per character, one clip file that every character shares, and the jian:

- `characters/<name>/tripo.glb`: the rigged Tripo Studio export, decompressed (DVC).
- `characters/initiate/initiate.blend`: the built scene, for looking at (DVC). It is output only:
  the build overwrites it without reading it (and writes different bytes every time), so changes
  belong in the script or the export.
- `../../static/models/wuxia/characters/<name>.glb`, `animations.glb`, `jian.glb`: runtime files
  (DVC).
- `../../scripts/build_wuxia_characters.py`: builds all of the above from the exports.

The game loads them (`src/lib/game/render/characterModels.ts`) and plays the clips
(`characterAnimator.ts`). So far only the Initiate has a model; everyone else keeps the old body.

To add the next character, build `<name>.glb` as below, `dvc add` it, and add one line to `PEOPLE`
or `OPPONENTS` in `characterModels.ts`: `<id>: { file: '<name>' }`, with `unarmed: true` for someone
who never fights.

The loader relies on this:

- Metres, 1.7 to 2.1 m tall (the Initiate is 1.9), feet at the origin, facing +Z. No mesh
  compression or quantization. A body that is not 1.9 m has a uniform scale on its root `Armature`
  node, which the clips' hip motion and the weapon inherit; keep it.
- One mesh, about 10,000 triangles, one JPEG of at most 1024 px, matte (metallic 0, roughness 1,
  no `KHR_materials_unlit`), under 1 MB per file.
- A `Weapon_R` node under the `R_Hand` bone. Parent the weapon to it with an identity transform;
  the jian's grip is at its own origin and its blade runs along +Z.
- Clips: `idle`, `walk`, `dash`, `strike_sword`, `strike_staff`, `strike_palm`, `strike_dart`,
  `guard`, `hit`, `defeated`. All but `defeated` stay on the spot and end near the idle stance;
  `idle`, `walk` and `guard` loop. Strikes land in the first third (the game plays strikes in
  0.45 s, `hit` in 0.35 s and `dash` in 0.30 s).
- `walk` is a run: at speed 1 the planted foot covers about 4.7 m/s on a 1.9 m body, so the hero's
  4.2 m/s plays it at about 0.9. It is Tripo's `run` preset (0.40 to 1.03 s) with the spine and
  arms held partly to the idle pose, so that the jian stays low. Tripo's `walk` preset covers only
  1.3 m/s and scurried at 3.2 times its speed.
- The right hand closes into a fist in the clips (they key the finger joints; the mesh has an open
  hand), so an unarmed character holds an empty fist too.
- A skinned body's outline hull and hidden-player ink are `SkinnedMesh` shells on the same
  skeleton (`createShell` in `celLook.ts`), so they follow the clips.

### 1. Tripo Studio

1. `multiview_to_model` from the sheet's front, left, back and right views: family `smart_mesh`,
   model `Nexus-v2.0-20260801`, texture on, PBR off, delight on, quad off, symmetry off,
   `face_limit` 10000.
2. Rig: biped, default `tripo` spec.
3. Initiate only (it carries the shared clips): retarget the presets `idle`, `run`, `slash`,
   `box_01`, `hit_to_body_01` and `fall`. Make four more motions with `text_to_motion`, 2 s each,
   and retarget them too. The prompts, in full (the action names keep the first 63 characters):
   - `strike_staff`: "A martial artist stands in place gripping a long wooden staff with both
     hands, swings it down diagonally from above the right shoulder in one fast strike, then returns
     to a relaxed standing pose."
   - `guard`: "A kung fu fighter stands in place in a defensive guard stance, feet apart and knees
     slightly bent, both open hands raised in front of the chest and face, holding the stance while
     breathing gently."
   - `strike_dart`: "A person stands in place and immediately throws a small dart forward with a
     quick flick of the right hand, then returns to a relaxed standing pose."
   - Not used, because `box_01` reads better as `strike_palm`: "A kung fu fighter stands in place
     and immediately thrusts the right open palm straight forward in a sharp palm strike at chest
     height, then returns to a relaxed standing pose."
4. Export: GLB, texture size 1024, animations baked in.

Tripo's connector does not report the credits used; check the billing page in Tripo Studio.

### 2. Decompress

Tripo exports use meshopt compression, which Blender cannot read:

```sh
bunx @gltf-transform/cli@4 dequantize export.glb assets/wuxia/characters/<name>/tripo.glb
```

### 3. Build

Add one entry to `CHARACTERS` in the script (`yaw`, `height`, and `underskirt` for a long robe
over an underskirt), then build everything, or name the characters to build:

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/build_wuxia_characters.py
blender --background --factory-startup --python-exit-code 1 --python scripts/build_wuxia_characters.py -- <name>
```

The script does the cleanup:

- keeps the skeleton and the skinned mesh (Tripo adds a stray icosphere);
- turns the character to face +Z, scales it to 1.9 m, stands it over the origin and then scales
  the `Armature` node to `height`;
- re-poses it into the Initiate's rest pose with every joint unrotated, so one set of clips fits
  every body;
- moves wide-sleeve cloth from the upper arm and hand to the forearm, which otherwise shows as
  dark patches when the elbow bends;
- curls the right hand into a fist and adds `BoneRoot` (at the origin) and `Weapon_R`;
- makes the material matte and stores the texture as JPEG (quality 90);
- for `underskirt: (low, high)`, takes the mesh pieces lying wholly between those heights (metres
  on a 1.9 m body) as the underskirt and
  - gives them the weights of the robe around them (Tripo weighs them to the legs alone, so they
    punch through the robe in a stride);
  - repaints their stray texels (Tripo projects the Initiate's ivory robe onto the blue cloth);
  - paints the boot tops they hide the colour of the boots (Tripo leaves them pale);
  - gives each open boot a short capped shin, mostly on the calf, that reaches up into the
    underskirt: there are no legs, so a kicked-back boot would otherwise show its flat cut top;
- from the Initiate, cuts, loops, eases and centres the clips, holds the upper arms 8 degrees out,
  turns the wrist where the jian would go through the floor, and writes `animations.glb`;
- rebuilds `jian.glb` from the shapes of the procedural jian, and saves the `.blend`.

Clip timing and corrections live in `CLIPS` in the script, in seconds. `defeated` is a compromise
between bodies: its hips are pushed 10 cm down where the fall floats, which still leaves the
Initiate floating by up to 9 cm for a quarter of a second. The 1.9 m Bandit Chief test body sinks
6 cm into the floor for one frame and rests about 4 cm sunk.

`animations.glb` holds only rotations and the `BoneRoot` offset (the hip motion), so no body takes
on another's bone lengths. Because the clips are shared, the other 15 characters need only the
model and rig from Tripo. This was tested in Three.js on a Bandit Chief body with the Initiate's
clips. Test in Three.js, not by moving actions between armatures in Blender: Blender applies them
relative to each rest pose, Three.js sets local rotations directly.

### 4. Checks

```sh
node scripts/check-assets.mjs preflight
bun x vitest run src/lib/game/render/characterAssets.spec.ts
```

The spec covers every character file it finds: budget, size, materials, joint names, `Weapon_R`
and the clip contract. It cannot see tearing, so look at each clip from a few angles with the jian
attached, especially sleeves, hems and ribbons against the legs.

## Village and battle props

The full Blender build above also exports `static/models/wuxia/battle-props.glb`.
The smaller pack uses the same atlas and metres as the village. Load its named
roots individually. They overlap at the origin in the source file.

| Roots                                                       | Placement                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `Jian`, `Sabre`, `BanditBlade`, `Spear`, `Staff`, `Darts`   | Attach at identity under `Weapon_R`. The grip is at the origin and the tip points along local +Z.                                          |
| `ShrineBell`, `TrainingPost`, `PracticeDart`, `BambooClump` | Stand on the ground at the object's position. The pickup is already tilted into the bank.                                                  |
| `GrovePlank`                                                | Place at the cell centre at ground level. Its boards run north–south, between 0.014 and 0.030 m above ground, clear of the water and grid. |

The game still loads the existing jian and procedural battle objects until CASSIO-5.
The `--ground-only` build leaves the props file untouched.
