# Mountain Sect asset pack

Created with Blender 5.2 and the built-in image-generation tool, September 2026. The village
textures and plain colours were repainted for the cel-shaded anime look in December 2026.

- `material-atlas.png`: 2048×2048 color atlas of 4×4 equal swatches, embedded in the GLB. Built by
  `../../scripts/build_material_atlas.py` from `material-sheet-original.png`, `roof-tiles-original.png`
  and `paving-original.png`.
- `mountain-sect.blend`: editable Blender scene containing only this asset pack.
- `../../static/models/wuxia/mountain-sect.glb`: runtime bundle with `Player`, `Mentor`,
  `Rival`, and `Village` roots. No external textures or model services are needed at runtime.
- `../../scripts/build_wuxia_assets.py`: reproducible modelling, UV, and export recipe.
- `image-prompt.txt`: exact prompts for the three atlas originals, and the swatch order.
- `ground-grass.png`, `ground-earth.png`: seamless 1024×1024 ground tiles, built by the same script
  from `ground-grass-original.png` and `ground-earth-original.png`; prompts are in `ground-prompts.txt`.
- `hud-concept.png`: generated HUD reference using the rendered village screenshot.
- `../../static/images/wuxia/hud-atlas.png`: generated portrait, technique, and inventory art.
- `ink-portraits-original.png`, `ink-icons-original.png`, `rice-paper-original.png`: generated ink HUD source sheets and paper; prompts and runtime preparation are in `ink-hud-prompts.txt`.
- `../../static/images/wuxia/ink-portraits.png`: 4×2 portrait atlas. Cells 0–5: Initiate, Elder Shen, Senior Brother Lu, Auntie Qin, Old Zhu, Peddler Wei; 6: Bandit Chief; 7 is blank.
- `../../static/images/wuxia/ink-portraits-battle.png`: 4×2 battle portrait atlas. Cells 0–7: Junior Sister Mei, Brother Shi, Sister Lan, Brother Tao, Sparring Disciple, Senior Disciple, Dart Thrower, Gate Bandit.
- `../../static/images/wuxia/ink-icons-battle.png`: 4×2 martial art icon atlas. Cells 0–7: Stone Palm, Monk Staff, Willow Darts, Sect Breathing Method, Iron Body, Flowing Cloud Steps, Manual, Guard. Sect Sword Form reuses the sword in `hud-atlas.png`.
- `ink-portraits-battle-original.png`, `ink-portrait-bandit-chief-original.png`, `ink-icons-battle-original.png`, `ink-icon-monk-staff-original.png`: generated sources for the three files above (the staff replaces cell 1 of the icon sheet); prompts and cell order are in `battle-art-prompts.txt`, and `../../scripts/build_battle_art_atlases.py` rebuilds the runtime atlases (pasting the Monk Staff into cell 1 of `ink-icons-battle.png` and the Bandit Chief into cell 6 of `ink-portraits.png`).
- `../../static/images/wuxia/ink-icons.png`: 4×2 icon atlas. Cells 0–6: Qinggong, Strike, Qi burst, healing pill, qi pill, bag, training robe; 7 is blank. The existing HUD atlas combines Initiate and these seven icons in its original order.
- `../../static/images/wuxia/rice-paper.png`: seamless 1024×1024 rice-paper tile for scroll and dialogue panels.
  The HUD displays the eight cells with CSS; `hud-prompts.txt` preserves both exact prompts.
- `../../static/audio/battle/music-battle-loop.mp3`, `music-result-loop.mp3`: 60 s seamless battle and result music loops (ElevenLabs Music); prompts, loop points and loudness are in `battle-music-prompts.txt`.
- `../../static/audio/battle/*.mp3` (all but the `music-` files): 17 battle sound effects (ElevenLabs Sound Effects v3); prompts, lengths and loudness are in `battle-sfx-prompts.txt`.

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

The renderer shows textures and plain colours exactly as authored and adds its own shadow tone, so
paint them as bright as they should look on screen, with no baked light. Untextured colours (leaves,
hills, water, crops, tile ribs) are sRGB codes in `initialize()` of the build script.

Rebuild from the repository root with Blender installed (the first line needs Pillow and is only
needed after changing an original texture):

```sh
python3 scripts/build_material_atlas.py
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
not skinned characters with baked animation clips. On the ready path, Auntie Qin, Old Zhu,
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
