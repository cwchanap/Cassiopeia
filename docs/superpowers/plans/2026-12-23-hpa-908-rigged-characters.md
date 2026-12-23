# HPA-908 — Rigged characters with real animations in the game (implementation plan)

Design: [specification](../specs/2026-12-23-hpa-908-rigged-characters.md).
Ticket: [HPA-908](https://linear.app/cwchanap/issue/HPA-908/rigged-characters-with-real-animations-in-the-game).
One draft PR for the whole ticket.

Ground rules:

- **Do not start before HPA-907 is merged.** Then run `dvc pull` as described in `CLAUDE.md`.
- No simulation, save, timing or HUD changes. A diff under `simulation/` means something went wrong.
- Every commit leaves `bun run check`, `bun run lint` and the unit tests green.

## Tasks

### 1. Confirm the art contract

- [ ] Compare the merged files with "What HPA-907 must deliver" in the spec, and read the recipe
      for the shared-or-embedded animation choice. Correct the spec where names differ.
- [ ] Add an asset test beside `wuxiaAssets.spec.ts`: every clip exists, the hand point exists,
      every bone a clip moves exists in the Initiate, no clip travels sideways, and the file stays
      near its 1 MB budget. Later characters join this test through the map.

### 2. Cel look and ink on skinned bodies

- [ ] Make outline hulls and ink skinned when their source is, and turn the outline direction with
      the bones. Static meshes keep their current result.
- [ ] Tests: a bent joint moves the hull and the ink with the body, calling either twice adds
      nothing, and both survive cloning.

### 3. Load characters

- [ ] Move "collect and release GPU resources" out of `wuxiaAssets.ts` into a helper used by both
      loaders.
- [ ] Add `characterModels.ts` with the map (only `hero`), one load per file, one instance per
      actor, the weapon at the hand point, per-character failure and full release. Add
      `SkeletonUtils` to the Vite pre-bundled list next to `GLTFLoader`.
- [ ] Tests: two actors on one file have separate skeletons and shared geometry; a missing
      character, animation or jian file leaves that actor alone; `unarmed` actors hold nothing;
      release happens exactly once, also for a late load; every map key is a known actor.

### 4. Choose and play clips

- [ ] Add `characterAnimator.ts` with the base and one-shot rules, the length table and an
      exhaustive external-art-to-strike map.
- [ ] Tests, driven by plain facts and time steps: each row of the one-shot table, a strike that
      finishes after the pose returned to idle, a second hit that restarts the clip, `defeated`
      holding its last frame, Retry returning to idle, and zero time changing nothing.

### 5. Connect the scene

- [ ] Start character loading when the village pack settles. Hide the old body only on success,
      give the hero ink, give the others the actor render order, and set `data-characters`.
- [ ] Send each visible character its pose, art, movement, dash and frame time. Skip today's pose
      tilt and limb swing for rigged actors.
- [ ] Extend `createWuxiaScene.spec.ts`: both orders of pack result and character result, old
      bodies unchanged for everyone else, two actors on one model playing different clips in the
      same frame, paused frames frozen, and nothing left after `dispose()`.

### 6. Journeys, tuning and docs

- [ ] Add the acceptance checks below to the existing journeys. No new Playwright project or CI job.
- [ ] Tune only the length table and the walk rate against the captured frames.
- [ ] Update the renderer section of `CLAUDE.md`, and `assets/wuxia/README.md` with the one-line
      recipe for the next character.

## E2E acceptance criteria (MCP)

An agent runs all of these with its browser tools or the Playwright commands in `CLAUDE.md`, on
desktop Chromium only. Clock stepping, as the current journeys do it, makes the frames repeatable.

- [ ] **Village** (`wuxia-mvp.e2e.ts`): `data-characters` becomes `ready`. Frames captured while
      standing, walking and dashing show the new Initiate in three clearly different poses, feet
      on the ground, jian in the right hand and no old body showing through.
- [ ] **Training yard** (`wuxia-mvp.e2e.ts`): the first-day spar still completes. Captured frames
      show the Initiate's strike, guard and hit. A strike frame taken after the damage number
      appears still shows the swing.
- [ ] **Shrine grove** (`recruitment.e2e.ts`): the bandit battle still reaches combat. The
      journey now also plays one Initiate turn, and its frames show a move and a strike among the
      recoloured fighters.
- [ ] **Cel look**: a close capture mid-strike has two-tone shading, an even outline around the
      bent arm and a matching ground shadow. With the hero behind a house, the ink silhouette has
      the same pose as the body and no second outline.
- [ ] **Style parity**: a village capture at normal zoom, set beside the ticket's "Style target:
      village with characters" image, matches in proportions, clean shading and outline weight.
      Compare the Initiate only: the village keeps its original textures.
- [ ] **Failure**: with the character request blocked, `data-characters` is `fallback`, the old
      Initiate walks, and the page has no uncaught error.
- [ ] **Recording**: a short stepped-clock clip of walk, dash, strike, hit and guard is attached to
      the PR, not committed, because the media guard rejects tracked video.
- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and all Playwright projects pass.
