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
- [ ] Add an asset test beside `wuxiaAssets.spec.ts`: every clip exists, the file stays near its
      1 MB budget, materials are lit and will get an outline, height is about 1.9 m with feet at
      ground level, clip lengths are above zero, and there is no net horizontal root travel except
      in `defeated`.
- [ ] In the same test, check what the clips really move. Load the files with `GLTFLoader`, copy the
      model as the game does, and require every track to reach its intended joint or the root, not
      just a node with that name. The hand point must sit under the right hand, and playing part of
      a clip must move the expected bone. Add a small made-up model with clashing names
      (`Right_Hand` and `Right Hand`) that this check must reject.
- [ ] Both checks run over the character map, so each later one-line entry is covered.

### 2. Cel look and ink on skinned bodies

- [ ] Make outline hulls and ink skinned when their source is, and turn the outline direction with
      the bones. Static meshes keep their current result.
- [ ] Tests: a bent joint moves the vertices of the hull and the ink with the body, both share the
      body's own skeleton, neither is culled, calling either twice adds nothing, and the outline
      shader contains the skinned branch.

### 3. Load characters

- [ ] Move "collect and release GPU resources" out of `wuxiaAssets.ts` into a helper used by both
      loaders.
- [ ] Add `characterModels.ts` with the map (only `hero`), one load per file, one instance per
      actor, the weapon at the hand point, shadows, per-character failure and full release. Copy
      the raw model before dressing it. Add `SkeletonUtils` to the Vite pre-bundled list next to
      `GLTFLoader`.
- [ ] Tests: two actors on one file have separate skeletons and shared geometry; a missing
      character, animation or jian file leaves that actor alone and still releases the files that
      did load; `unarmed` actors hold nothing; release happens exactly once, also for a late load, which
      is never dressed; every opponent key is an authored enemy.

### 4. Choose and play clips

- [ ] Add `characterAnimator.ts` with the base and one-shot rules, the length table and an
      exhaustive external-art-to-strike map.
- [ ] Tests, driven by plain facts and time steps: each row of the one-shot table, a strike that
      finishes after the pose returned to idle, a second hit that restarts the clip, `defeated`
      holding its last frame, a reset in the middle of a one-shot, and zero time changing nothing.

### 5. Connect the scene

- [ ] Start character loading when the village pack settles. Hide the old body only on success,
      give the hero ink, give the others the actor render order, and set `data-characters`.
- [ ] Send each visible character its pose, art, movement, dash and frame time, and reset animators
      when the battle session changes, including to and from none. Write neutral height, tilt and
      scale for rigged actors.
- [ ] Turn a striking or countering rigged body toward its target for the length of the clip, and
      leave the ring on the tactical facing.
- [ ] Extend `createWuxiaScene.spec.ts`:
  - pack ready or failed, each with characters ready or failed;
  - `dispose()` before the pack settles starts no character load, and nothing is left afterwards;
  - old bodies unchanged for everyone else, and no battle rings for the four villagers;
  - two actors on one model playing different clips in the same frame;
  - Return and Retry in the middle of a swing, repositioning in deployment, a character arriving
    while its old body leans, and paused frames;
  - a strike to the north by an east-facing fighter: the body points north from the first strike
    frame until the clip ends, also after the event queue is empty, then east again, while the ring
    stays east throughout. The same for a counter, and for a swing cut short by a hit or a reset.

### 6. Journeys, tuning and docs

- [ ] All five journeys pause the clock right after `data-assets` is ready. Give them one shared
      helper that also waits for `data-characters` to settle, so no body swaps in mid-run.
- [ ] Add the acceptance checks below to the existing journeys, with the failure check as its own
      short test. No new Playwright project or CI job.
- [ ] The yard and grove journeys run with reduced motion, where battle clips never play. Turn motion
      on only around the turns that are captured, then back. Share the frame stepping and "wait
      until not busy" helpers from `battleAudioJourney.ts`, because keys pressed during playback are
      dropped.
- [ ] Tune only the length table and the walk rate against the captured frames.
- [ ] Update the renderer section of `CLAUDE.md`, and `assets/wuxia/README.md` with the one-line
      recipe for the next character.

## E2E acceptance criteria (MCP)

An agent runs all of these with its browser tools or the Playwright commands in `CLAUDE.md`, on
desktop Chromium only. Clock stepping, as the current journeys do it, makes the frames repeatable.

- [ ] **Village** (`wuxia-mvp.e2e.ts`): `data-characters` becomes `ready`. Frames captured while
      standing, walking and dashing show the new Initiate in three clearly different poses, feet
      on the ground, jian in the right hand and no old body showing through.
- [ ] **Training yard** (`wuxia-mvp.e2e.ts`): the first-day spar still completes. With motion on,
      captured frames show the Initiate's strike. One Guard turn shows guard and hit; it belongs in the
      defeat part of the mouse journey, so the recorded winning moves stay as they are. The first
      Cloud Sweep is captured twice: when the damage number appears, and on the first frame where
      the game asks for a facing. By then the pose is already idle, so only a real clip still shows
      the swing. The northward sweep of the next turn visibly points at Lu.
- [ ] **Shrine grove** (`recruitment.e2e.ts`): the bandit battle still reaches combat. With motion
      on, the journey also plays the Initiate's first turn: move to (5,3), wait until the game
      accepts input, then Piercing Thrust at (5,4), which hits Blade 2. Its frames show the move and
      the strike among the recoloured fighters.
- [ ] **Cel look**: a close capture mid-strike has two-tone shading, an even outline around the
      bent arm and a matching ground shadow. With the hero behind a house, the ink silhouette has
      the same pose as the body and no second outline.
- [ ] **Style parity**: a village capture at normal zoom, set beside the ticket's "Style target:
      village with characters" image, matches in proportions, clean shading and outline weight.
      Compare the Initiate only: the village keeps its original textures.
- [ ] **No render errors**: the village, yard and grove journeys fail on any console or page error,
      so a broken outline shader cannot pass unnoticed.
- [ ] **Failure**: with the character request blocked, `data-characters` is `fallback`, the old
      Initiate walks, and the page has no uncaught error. The failed request itself may log.
- [ ] **Recording**: a short stepped-clock clip of walk, dash, strike, hit and guard is attached to
      the PR, not committed, because the media guard rejects tracked video.
- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and all Playwright projects pass.
