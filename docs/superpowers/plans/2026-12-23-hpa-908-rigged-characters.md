# HPA-908 — Rigged characters with real animations in the game (implementation plan)

Design: [specification](../specs/2026-12-23-hpa-908-rigged-characters.md).
Ticket: CASSIO-11 in Plane, moved from Linear [HPA-908](https://linear.app/cwchanap/issue/HPA-908/rigged-characters-with-real-animations-in-the-game).
One draft PR for the whole ticket.

Ground rules:

- HPA-907 is merged. Run `dvc pull` as described in `CLAUDE.md` to get its model files.
- No simulation, save, timing or HUD changes. A diff under `simulation/` means something went wrong.
- Every commit leaves `bun run check`, `bun run lint` and the unit tests green.

## Tasks

### 1. Check the clips on a loaded model

HPA-907 already added `characterAssets.spec.ts`, which covers every character file: size, lit
materials, height, unique joint names, the hand point, the clip list and clips that stay in place.
It reads the raw files, so one gap is left.

- [x] Extend that spec to check what the clips really move. Load the files with `GLTFLoader`, copy
      the model as the game does, and require every track to reach its intended joint or the root,
      not just a node with that name. Playing part of a clip must move the expected bone. Add a
      small made-up model with clashing names (`Right_Hand` and `Right Hand`) that this check must
      reject. It runs over every character file, like the rest of the spec.
- [x] Check that every file named in the character map exists, that clip lengths are above zero,
      and that no character material is on the list that gets no outline.

### 2. Cel look and ink on skinned bodies

- [x] Make outline hulls and ink skinned when their source is, and turn the outline direction with
      the bones. Static meshes keep their current result.
- [x] Tests: a bent joint moves the vertices of the hull and the ink with the body, both share the
      body's own skeleton, neither is culled, calling either twice adds nothing, and the outline
      shader contains the skinned branch.

### 3. Load characters

- [x] Move "collect and release GPU resources" out of `wuxiaAssets.ts` into a helper used by both
      loaders.
- [x] Add `characterModels.ts` with the map (only `hero`), one load per file, one instance per
      actor, the weapon at the hand point, shadows, per-character failure and full release. Copy
      the raw model before dressing it. Add `SkeletonUtils` to the Vite pre-bundled list next to
      `GLTFLoader`.
- [x] Tests: two actors on one file have separate skeletons and shared geometry; a missing
      character, animation or jian file leaves that actor alone and still releases the files that
      did load; `unarmed` actors hold nothing; release happens exactly once, also for a late load, which
      is never dressed; every opponent key is an authored enemy.

### 4. Choose and play clips

- [x] Add `characterAnimator.ts` with the base and one-shot rules, the length table and an
      exhaustive external-art-to-strike map.
- [x] Tests, driven by plain facts and time steps: each row of the one-shot table, a strike that
      finishes after the pose returned to idle, a second hit that restarts the clip, `defeated`
      holding its last frame, a reset in the middle of a one-shot, and zero time changing nothing.

### 5. Connect the scene

- [x] Start character loading when the village pack settles. Hide the old body only on success,
      give the hero ink, give the others the actor render order, and set `data-characters`.
- [x] Send each visible character its pose, art, movement, dash and frame time, and reset animators
      when the battle session changes, including to and from none. Write neutral height, tilt and
      scale to a rigged actor's group, and leave the model's own `Armature` scale alone.
- [x] Turn a striking or countering rigged body toward its target for the length of the clip, and
      leave the ring on the tactical facing.
- [x] Extend `createWuxiaScene.spec.ts`:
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

- [x] All five journeys pause the clock right after `data-assets` is ready. Give them one shared
      helper that also waits for `data-characters` to settle, so no body swaps in mid-run.
- [x] Add the acceptance checks below to the existing journeys, with the failure check as its own
      short test. No new Playwright project or CI job.
- [x] The yard and grove journeys run with reduced motion, where battle clips never play. Turn motion
      on only around the turns that are captured, then back. Share the frame stepping and "wait
      until not busy" helpers from `battleAudioJourney.ts`, because keys pressed during playback are
      dropped.
- [x] Tune only the length table and the walk rate against the captured frames. The frames called for
      no change.
- [x] Update the renderer section of `CLAUDE.md`, and `assets/wuxia/README.md` with the one-line
      recipe for the next character.

## E2E acceptance criteria (MCP)

An agent runs all of these with its browser tools or the Playwright commands in `CLAUDE.md`, on
desktop Chromium only. Clock stepping, as the current journeys do it, makes the frames repeatable.

- [x] **Village** (`wuxia-mvp.e2e.ts`): `data-characters` becomes `ready`. Frames captured while
      standing, walking and dashing show the new Initiate in three clearly different poses, feet
      on the ground, jian in the right hand and no old body showing through.
- [x] **Training yard** (`wuxia-mvp.e2e.ts`): the first-day spar still completes. With motion on,
      captured frames show the Initiate's strike. One Guard turn shows guard and hit; it belongs in the
      defeat part of the mouse journey, so the recorded winning moves stay as they are. The first
      Cloud Sweep is captured twice: when the damage number appears, and on the first frame where
      the game asks for a facing. By then the pose is already idle, so only a real clip still shows
      the swing. The northward sweep of the next turn visibly points at Lu.
- [x] **Shrine grove** (`recruitment.e2e.ts`): the bandit battle still reaches combat. With motion
      on, the journey also plays the Initiate's first turn: move to (5,3), wait until the game
      accepts input, then Piercing Thrust at (5,4), which hits Blade 2. Its frames show the move and
      the strike among the recoloured fighters.
- [x] **Cel look**: a close capture mid-strike has two-tone shading, an even outline around the
      bent arm and a matching ground shadow. With the hero behind a house, the ink silhouette has
      the same pose as the body and no second outline.
- [x] **Style parity**: a village capture at normal zoom, set beside the ticket's "Style target:
      village with characters" image, matches in proportions, clean shading and outline weight.
      Compare the Initiate only: the village keeps its original textures. Two differences come from
      the model itself: the under-robe is blue where the target is dark green, and the jian is in the
      hand, not on the back.
- [x] **No render errors**: the village, yard and grove journeys fail on any console or page error,
      so a broken outline shader cannot pass unnoticed.
- [x] **Failure**: with the character request blocked, `data-characters` is `fallback`, the old
      Initiate walks, and the page has no uncaught error. The failed request itself may log.
- [ ] **Recording**: a short stepped-clock clip of walk, dash, strike, hit and guard is attached to
      the PR, not committed, because the media guard rejects tracked video.
- [x] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and all Playwright projects pass.
