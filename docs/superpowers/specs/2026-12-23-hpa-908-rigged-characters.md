# HPA-908 — Rigged characters with real animations in the game (design)

Ticket: [HPA-908](https://linear.app/cwchanap/issue/HPA-908/rigged-characters-with-real-animations-in-the-game).
Implementation: [plan](../plans/2026-12-23-hpa-908-rigged-characters.md).
Baseline: `main` at bcd2b54 (HPA-903 cel shading merged).

**Blocked until HPA-907 lands.** That art ticket makes the Initiate model, the skeleton, the
animations and the separate jian. No code here can be accepted without those files. The section
"What HPA-907 must deliver" is the contract between the two tickets.

## Goal and scope

Today every body is a set of rigid parts swung by code, and most people are recoloured copies of
three bodies. After this ticket the renderer can show a rigged character that plays real clips,
and the Initiate is the first one.

In scope:

- The Initiate uses the new model in the village, in deployment and in battle.
- Idle, walk, dash, strike, guard, hit and defeated play as clips. The strike follows the
  fighter's external art: sword, palm, staff or darts.
- A weapon hangs from the hand point. For now that is always today's jian.
- One line of data plus one file gives any other character its own model. Characters without a
  line keep today's recoloured body.
- Cel shading, outlines, cast shadows and the hidden-player ink work on the animated body.

Non-goals: new models or clips, a weapon per art and removing the old bodies (HPA-899), cloth
physics, faces, sounds, level of detail, animation blending beyond a short crossfade, and any
change to rules, battle timing, saves or the HUD. No feature flag and no compatibility layer.

## Architecture

The simulation does not change. The renderer already receives everything it needs in `GameState`.

| Module in `src/lib/game/render/` | Responsibility                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `characterModels.ts` (new)       | The actor-to-file map, loading, one instance per actor, the weapon, and release               |
| `characterAnimator.ts` (new)     | Which clip plays now, for one character. Owns that character's mixer                          |
| `celLook.ts`, `inkSilhouette.ts` | Outline hulls and ink that follow a skinned body                                              |
| `wuxiaAssets.ts`                 | Unchanged behaviour. Its "collect and release GPU resources" code becomes a shared helper     |
| `createWuxiaScene.ts`            | Attaches loaded characters to the existing actor groups and passes each frame's facts to them |

### Character map

A map from actor to model file, in two tables. People are keyed by the closed ids that already
exist: `DiscipleId`, plus the villager ids of the four who never fight (Elder Shen, Auntie Qin, Old
Zhu, Peddler Wei). A wrong id such as `senior_brother_lu` for `lu` then fails the type check.
Opponent ids are plain strings in the simulation, so their table is checked by a unit test against
the authored encounters. An entry holds the file and an `unarmed` flag for those four villagers.
This ticket adds only `hero`.

The scene hands the loader a separate list of targets: today's battle `actors` plus the four
village-only groups. Those four stay out of `actors`, which also creates battle rings and hides
everyone who is not fighting.

Lu, Mei, Shi, Lan and Tao already share one actor between the village and battle, so one line
covers both.

### Loading

- Characters start loading **after the village pack settles**, whether it loaded or failed. The
  pack loader hides everything already inside an actor group, and the recoloured clones are copied
  from the old Player body, so loading in parallel would create a race. The cost is a short
  moment with the old body on screen.
- Each file loads once. Each actor gets its own copy with its own bones and mixer over shared
  geometry and textures (Three.js `SkeletonUtils.clone`), so two actors with one model animate
  independently.
- **Copy first, dress second.** The raw model is copied, given its jian, and only then gets cel
  materials, outlines, and ink or render order. `SkeletonUtils.clone` makes a new skeleton for every
  skinned mesh it meets, so copying a dressed model would give the body and its outline separate
  skeletons and double the bone uploads. Cel materials and outline directions are already cached
  per source, so dressing each copy costs nothing extra.
- Character and jian meshes cast and receive shadows. The loader must switch that on, because
  `GLTFLoader` leaves it off.
- A character is attached only when everything it needs has loaded: its own file, the animations,
  and the jian unless it is `unarmed`. If any of them fails, that actor keeps the body it has, a
  warning is logged, and nothing else is affected.
- The canvas gets `data-characters` (`loading`, `ready` or `fallback`) beside today's
  `data-assets`, so tests can wait for the swap.
- Leaving the page releases geometry, materials, textures, image bitmaps, skeletons and mixers once.
  That also holds when a load finishes after the page is gone, and when one required file loaded but
  another failed. Leaving before the village pack settles means character loading never starts.

### Choosing the clip

The battle presentation is much faster than a natural motion. One event lasts 0.14 s, a whole
move takes 0.14 s, and a strike or hit pose is reset to idle as soon as the command has played
out. A clip that simply followed the pose would be cut off after one to three tenths of a second.
So the animator separates two things:

- **Base clip**, looped or held, from the current state: `defeated` (plays once and holds), then
  `walk` in the village, then `guard`, then `idle`.
- **One-shot clip**, started when something begins and played to its end over the base, even if
  the pose has already gone back to idle:

| Starts when                                                 | Clip                   | Length on screen |
| ----------------------------------------------------------- | ---------------------- | ---------------- |
| Pose becomes `strike`                                       | the strike for the art | 0.45 s           |
| Pose becomes `hit`                                          | `hit`                  | 0.35 s           |
| A battle move starts, or the village dash cooldown jumps up | `dash`                 | 0.30 s           |

A newer one-shot replaces the running one, and `defeated` replaces everything. Clips are sped up
or slowed down to fit these lengths, and changes use a 0.1 s crossfade. The lengths live in one
table and are the only tuning knobs.

Decisions that follow from this:

1. **A battle move plays `dash`, not `walk`.** Crossing several cells in 0.14 s is a burst, and
   changing that timing is out of scope.
2. **The strike comes from the fighter's equipped external art**, which the battle state already
   holds. All three moves of an art share one motion, so the shown pose needs no move id.
3. **Rigged actors only get position and heading from the renderer.** The clips carry the rest.
   Height, tilt and scale are written back to neutral every frame, not just skipped, because a
   character can arrive while its old body is leaning. Old bodies keep today's lean and squash.
4. **Pausing freezes the animation.** The renderer still runs while paused, so it passes zero time.
5. **Reduced motion needs no special case.** Battle events already apply in a single frame there, so
   no battle move, strike or hit clip plays, as today. Any test that wants to see one must turn
   motion on.
6. **A change of battle session resets every animator** to its base clip: entering a battle, Begin,
   Retry and Return. Otherwise a swing would finish in the village. Opening a dialogue is not a
   reset.
7. **Only the hero walks, and only in the village.** Walking is read from the change in position, so
   the first frame after a reset never counts: actors jump between the board and the village there.
   Deployment always counts as standing still, or placing a disciple would look like walking.
8. **A rigged strike turns toward its target, not toward the tactical facing.** Facing only changes
   when a turn ends, so an east-facing fighter who attacks north would swing 90 degrees off. While
   an attack waits to play, the scene remembers the direction from the attacker's shown cell to the
   aimed cell. For a counter it is the direction to the shown cell of the fighter being countered.
   The body takes that heading when the strike starts and keeps it until the clip ends, is replaced
   or is reset, then returns to the current facing. The ring, the rules
   and the old bodies do not change.

### Cel look on a skinned body

- Outline hulls and ink are extra meshes that share the source geometry. For a skinned source they
  become skinned meshes bound to the same skeleton, so they follow every pose.
- The outline shader widens the hull along a precomputed rest-pose direction. That direction must
  be turned by the bones too, or lines get thick and thin as limbs rotate.
- Skinned bodies, their hulls and their ink all skip frustum culling. Their bounds are measured
  once and would go stale, for example when a body falls. At most a dozen fighters are on screen.
- A shader mistake does not throw in Three.js. It logs an error and the outline disappears, so the
  browser journeys must fail on console errors.

## What HPA-907 must deliver

Its ticket fixes the folder, format, size and list of motions, but not the names. This design
assumes the names below. If the merged files differ, only the constants in `characterModels.ts`
and `characterAnimator.ts` change.

- `static/models/wuxia/characters/initiate.glb`, `animations.glb` and `jian.glb`.
- Clips `idle`, `walk`, `dash`, `strike_sword`, `strike_staff`, `strike_palm`, `strike_dart`,
  `guard`, `hit` and `defeated`.
- A `Weapon_R` node under the right hand. The jian's grip sits at its own origin.
- Every joint has a name, and the names match between the model and the clips. They must stay unique
  after Three.js cleans them: it turns `Right Hand` into `Right_Hand` and adds a number to a repeat,
  separately in each file. A clash makes a clip move the wrong bone without any error.
- The model faces +Z, stands about 1.9 m tall and has its feet at ground level.
- Ordinary lit materials. An unlit export (`KHR_materials_unlit`) would skip the cel look silently.
- Clips play **in place**: the simulation moves the character, so no clip may end away from where it
  started, forwards or sideways. `defeated` is the exception, because a fall shifts the hips.
- `idle`, `walk` and `guard` loop cleanly. `dash`, strikes and `hit` end near the idle stance.
- A strike lands in the first third of its clip, because damage appears 0.14 s after it starts.

HPA-907 may store the clips inside each character file if sharing looks wrong on other bodies.
Read its recipe in `assets/wuxia/README.md` first and build **only** the variant it chose.

## Trade-offs

- **Sequential loading** is slower than parallel by one small download, and removes the race.
- **One-shots outlive the event that caused them**, so a strike can still be finishing when the
  next fighter starts. That overlap is better than a cut-off swing, and battle speed stays as is.
- **Every armed fighter holds a jian**, even a palm or dart fighter, until HPA-899. The Initiate
  can equip those arts, so this will be visible.
- **One mixer per character** updates only while that character is on screen.
