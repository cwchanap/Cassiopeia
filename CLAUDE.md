# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Cassiopeia is a SvelteKit + Three.js prototype of a 3D Wuxia RPG ("Mountain Sect Initiate"). A single route (`src/routes/+page.svelte`) hosts a fixed 2.5D isometric mountain-sect scene where a new disciple completes a five-step first-day quest — pay respects to Elder Shen, dash the three gate markers in order, fetch medicine from Auntie Qin, ring the shrine bell at the Whispering Bamboo Shrine, and win a spar with Senior Brother Lu — then roams the village freely. Nine stationary villagers (Elder Shen, Senior Brother Lu, Auntie Qin, Old Zhu, Peddler Wei, plus the Junior Sister Mei, Brother Shi, Sister Lan and Brother Tao disciple posts) stand at authored posts across the map.

- **Language**: TypeScript (strict), Svelte 5 (runes mode forced for all non-`node_modules` files in `svelte.config.js`)
- **Package manager**: bun
- **Stack**: SvelteKit + Vite + Tailwind v4 + Three.js (no game engine; vanilla Three.js)
- **Design spec / implementation plan**: `docs/superpowers/specs/` and `docs/superpowers/plans/` — read these before changing gameplay or architecture.

## Commands

```sh
bun run dev          # vite dev server
bun run build        # production build (used by Playwright webServer)
bun run preview      # preview production build on :4173
bun run check        # svelte-kit sync && svelte-check (typecheck)
bun run lint         # prettier --check + eslint
bun run format       # prettier --write
bun run test:unit    # vitest (both client + server projects)
bun run test:e2e     # playwright install && playwright test
bun run test         # unit (--run) + e2e
```

Run a single test:

```sh
bun x vitest run src/lib/game/simulation/state.spec.ts
bun x vitest run -t 'starts a fresh turn-based spar' # by name
bun x playwright test src/routes/wuxia-mvp.e2e.ts    # e2e file
```

Vitest is split into two projects (see `vite.config.ts`):

- **client**: browser-mode (Playwright/Chromium headless), picks up `*.svelte.{test,spec}.{js,ts}`. Used for component tests via `vitest-browser-svelte`.
- **server**: Node, picks up the rest of `*.{test,spec}.{js,ts}`. Used for pure simulation logic.

Playwright e2e tests live alongside routes with the `.e2e.ts` suffix and share the `src/routes/journeyHelpers.ts` helpers: projection/placement, `waitAssetsSettled` (both model loaders; every journey that pauses the clock after boot or reload waits with it), frame stepping and polling, and `watchPageErrors` (shader errors only log) (see `playwright.config.ts` `testMatch` and its named projects); the webServer builds + previews the app on the test-only loopback default `127.0.0.1:4175`, or `PLAYWRIGHT_PORT` when set. Standalone `bun run preview` still uses port 4173. E2E tests do **not** share the dev server.

## DVC assets

Heavy binary assets (38 per-file pointers at baseline) live in DVC on a private Google Drive remote; Git tracks only the small `.dvc` pointer next to each asset (same name, `.png.dvc` beside `foo.png`). Runtime paths/URLs are unchanged. `static/fonts/wuxia/*.woff2`, text files and pointers stay in Git. Never commit credential JSON, OAuth caches or `.dvc/config.local`; pointers contain only public non-secret metadata.

Shared machine setup (once): one venv outside all worktrees and one content-addressed cache shared per repo — never share writable workspace files or local auth between worktrees:

```sh
uv venv --python 3.12 "$HOME/.cache/cassiopeia/dvc-venv"
uv pip install --python "$HOME/.cache/cassiopeia/dvc-venv/bin/python" -r requirements-dvc.txt
source "$HOME/.cache/cassiopeia/dvc-venv/bin/activate" # in each shell, or prefix dvc calls with "$HOME/.cache/cassiopeia/dvc-venv/bin/"
```

Without another DVC install on PATH, bare `dvc` only resolves after that activation (or venv-executable prefix). In every primary checkout and every new clean worktree, point DVC at the shared cache and materialize. `cache.type = reflink,copy` is committed in `.dvc/config`, so repo config overrides any global `symlink`/`hardlink` setting (**no hardlinks/symlinks** — the atlas script edits runtime PNGs in place); only `cache.dir` is `--local`:

```sh
source "$HOME/.cache/cassiopeia/dvc-venv/bin/activate"
dvc cache dir --local "$HOME/.cache/cassiopeia/dvc-cache"
dvc checkout
```

On a fresh machine, a cache-miss pull needs a local Drive sign-in first (writes only the git-ignored `.dvc/config.local`; replace the placeholders locally — never commit real client id/secret values):

```sh
dvc remote modify --local gdrive_storage gdrive_client_id <your-client-id>
dvc remote modify --local gdrive_storage gdrive_client_secret <your-client-secret>
```

Pull from Drive (authorized local OAuth) only on a cache miss. Two clean worktrees sharing this cache were verified to materialize identical bytes with distinct inodes/link-count 1 and independent writable outputs (editing one worktree's asset leaves the other's bytes untouched) — you can repeat that check with `stat` on the same asset in both worktrees.

Existing (dirty) workspaces: run `dvc status` **before** any restore and preserve intentional edits — never force `dvc checkout`/`dvc pull` over pending changes. After changing an asset: `dvc add <path>` then `dvc push -j 4` **before** pushing the pointer commit to Git.

Garbage collection: **never** run `dvc gc` against the developer/shared cache (another worktree may hold unpushed objects) and **never** remote GC. Only the disposable CI runner cache may be garbage-collected (the pinned Phoenix action does runner-local `dvc gc -w` on non-exact hits). A future R2 migration must preserve all DVC revisions/objects.

Launch guards (`scripts/check-assets.mjs`, dependency-free Node ESM, no DVC/network/hash check):

- `preflight` runs via package `predev`/`prebuild`: each of `assets/` and `static/` must exist and contain at least one `.dvc` pointer, every pointer needs its same-name nonempty regular materialized file, and every media file there needs a pointer. Intentional nonempty local edits pass. Failure prints `DVC assets missing: see CLAUDE.md (DVC assets)` with paths — follow the `dvc cache dir --local` + `dvc checkout` steps above.
- `guard` runs first in `.husky/pre-commit` and as an early `build-and-lint` CI step: `git ls-files -z` (exit-checked) must contain no tracked media (case-insensitive: images, GLB/GLTF/BLEND, audio, video, TTF/OTF). WOFF2/text/pointers are allowed. On violation it lists paths and advises `dvc add`/`dvc push`. CI remains the enforcement boundary if hooks are bypassed (`--no-verify`).

CI reuses the pinned Phoenix composite action `cwchanap/phoenix/.github/actions/restore-dvc-assets@d4d045a60a7250cad44ce99cbf7cff142cd6119c` in all seven jobs (restore after check/lint before build; before the coverage suite; before each Playwright journey — the default suite plus one job and project each for the heavyweight squad-practice, arts-scroll, battle-audio and recruitment journeys), with `tools/check_dvc_hashes.py` vendored from that revision (traversal prunes generated/dependency dirs; see its header). The action restores `.dvc/cache`, checks out and hash-verifies without credentials, and only on failure pulls via the `GDRIVE_CREDENTIALS_DATA` secret (service-account Viewer, fallback step only). `main` seeds the baseline cache; fork PRs without secrets can run only on a complete warm cache — a cold/incomplete fork cache fails clearly. On exact-key cache corruption, delete that cache entry with standard GitHub cache controls and rerun; runner-local repair alone cannot overwrite the immutable entry.

Cloud agents can hydrate assets: a cloud session ran `dvc pull` with no local Drive credentials and got all 38 files (verified 2026-12-15). Run the shared venv setup from above, then `export DVC_NO_ANALYTICS=1` (the proxy blocks analytics.dvc.org, which only adds 403 noise), `dvc cache dir --local "$HOME/.cache/cassiopeia/dvc-cache"`, and `dvc pull -j 4`. Skip the `gdrive_client_id`/`gdrive_client_secret` steps in a cloud session. Only if the cache or Drive pull fails, fall back to code-only work (typecheck/lint and explicitly selected asset-independent tests). In that case the full build, full unit suite and E2E are unavailable — do not claim they ran, and never claim visual/gameplay acceptance from an unhydrated checkout. Do not distribute CI service-account keys to agents by default.

Cloud Playwright: the container's preinstalled Chromium (revision 1243) is newer than the revision that Playwright 1.60 expects (1223), so vitest browser tests and E2E fail to launch. Do not run `playwright install`, which downloads a different build. Instead, create compat links and point Playwright at them:

```sh
mkdir -p /tmp/pw-compat/chromium-1223 /tmp/pw-compat/chromium_headless_shell-1223
ln -sfn /opt/pw-browsers/chromium-1243/chrome-linux64 /tmp/pw-compat/chromium-1223/chrome-linux64
ln -sfn /opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64 /tmp/pw-compat/chromium_headless_shell-1223/chrome-headless-shell-linux64
export PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-compat
bun run test:unit -- --run   # vitest browser (client) project needs the same path
bun x playwright test --trace off
```

`--trace off` skips trace recording, which costs a lot of CPU in this container. When you need a trace for a failure, drop the flag, or rerun that test with `--trace on`.

Do not use `bun run test` or `bun run test:e2e` in cloud sessions. Both run `playwright install` (`test` chains into `test:e2e`), which downloads a different browser build. Use the direct `bun x` commands above. This is a container-only workaround: the repo's Playwright version and config do not change. Re-check the revision numbers when Playwright is upgraded.

## Architecture

The codebase enforces a strict separation between the SvelteKit shell, a pure-TypeScript simulation, a Three.js renderer, and an input controller. They communicate only through plain data (`InputSnapshot`, `GameState`, `HudSnapshot`).

```
src/routes/+page.svelte
  └─ createGameRuntime({ host, onHudUpdate, onError })
       ├─ createInputController(host)        ─► InputSnapshot   (input/)
       ├─ stepGame(state, input, dt)          (simulation/)
       ├─ createWuxiaScene(host).render(state) (render/, Three.js)
       └─ toHudSnapshot(state) ─► onHudUpdate (drives Svelte HUD)
```

- **`src/lib/game/runtime/`** — `createGameRuntime.ts` owns the `requestAnimationFrame` loop and lifecycle (`start` / `dispose`). It maps pointer coordinates to battle cell intents using the last rendered `WuxiaProjectionFrame`; keys, pointer and HUD buttons share an arrival sequence. It catches Three.js init errors and surfaces them through `onError` so the route can render the fallback panel. `dispose` is idempotent and must remain so — the page's `Attachment` returns it as the cleanup callback. `save.ts` persists v5 `{ items, quest, questLines, roster, learnedArtIds, seenArtIds, firstWinsClaimed }` under `cassiopeia.gameProgress.v5`; `progressOf` is the single state-to-progress projection for dirty checks and writes, a malformed save (or a roster equipped outside the derived arts library) falls back to fresh progress, every saved quest line is parsed with `normalizeStepProgress` so a missing or invalid line rejects the whole save, and the v3 and v4 keys are ignored. Overlay, encounter and feedback state never reach a save, and in-progress battles and deployments are session-only. The runtime exposes the arts commands (`toggleArts`/`closeArts`/`readManual`/`equipArt`/`inspectArt`) as queued `GameCommand`s.
- **`src/lib/game/simulation/`** is pure TypeScript. `stepGame` owns exploration, dialogue, inventory, and battle transitions; `toHudSnapshot` is the UI read path. Authored villagers (nine posts; the four disciple villagers carry `discipleId`), dash markers, the `practice_dart` pickup, the shrine bell and the five data-only `QUEST_LINES` (`mei_darts`, `shi_spar`, `lan_medicine`, `tao_pair_spar`, `bandits_at_the_gate`) live in `villageContent.ts`; movement constants, collision and named regions live in `world.ts`; quest progression lives in `quest.ts`, whose step-list helpers (`activeStep`, `advanceSteps`, `normalizeStepProgress`) drive the first-day chain and every quest line alike — `collect` steps count `points` pickups and `battleWon` carries its `encounterId`, `isQuestLineOpen` requires the first day complete (or enough companions — four for the bandits) and the line's disciple not yet joined, `advanceOpenLines` advances every open line and joins `line.joins` on completion, `trackedQuest` derives the HUD chain order, and `collectPointsRemaining`/`lineStepFor` feed pickups and dialogue; dialogue precedence is first-day step, then the villager's line step, then practice lines, then ambient lines. `arts.ts` owns the sect arts library and its commands: `knownArts` derives knowledge from joined disciples' starting arts plus `learnedArtIds` and never from equipped slots, `readManual` learns a manual and consumes one copy, `equipArt` swaps one matching slot of a joined disciple, and `inspectArt` marks a known art seen — an already-seen inspection is accepted and writes nothing. `createHudArtsSnapshot` projects the `HudArtsSnapshot` read model, so preview is Svelte-owned selection over that projection and never mutates; the already-seen `inspectArt` no-op is the no-write regression probe. `moveDiagrams.ts` derives compact frozen `MOVE_DIAGRAMS` once from the engine's own `legalAimCells`/`affectedCells`, never a parallel attack-shape table.
- **`src/lib/game/simulation/battleSession.ts`** owns spar and squad selection, presentation playback and enemy-turn dispatch (each encounter's AI profile) under `stepGame`. The authoritative battle and shown presentation are separate, and commands belong to the living fighter on the shown turn — the hero or a deployed companion — while `heroId` stays the hero-only defeat, identity and equipment key. `deployment.ts` is the pure deployment reducer (placement legality, Reserve, Begin, Return, Escape), and `battle/squadContent.ts` authors the five encounters — `first_day_spar`, `practice_spar`, the solo `shi_spar` yard spar, the `tao_pair_spar` pair spar (`fixedAllies` fields Lu beside the hero) and the `bandits_at_the_gate` deployment against seven bandits (the story battle of its own quest line — a win completes the line) — plus the six-disciple catalog; every encounter carries its `hanzi` chrome glyph (`切磋` spars, `敌` bandits) and `joinDisciple` is the single join rule (`FULL_ROSTER` remains a test seed); `allyTemplate`/`projectAllySheet` derive a joined disciple's fighter and HUD sheet from its roster entry plus equipment (equipment is hero-only). A paused battle freezes playback, and commands are discarded while playback is busy. Victory commits battle pill counts once; the first-day victory joins only Lu (`joinDisciple(roster, 'lu')`) and grants its quest reward, each errand joins its own disciple through its quest line, and `firstWinRewards` pay once through `firstWinsClaimed`, independent of quest rewards (practice: the Stone Palm manual; the bandits: Jade Coin ×50, Lesser Healing Pill ×2, Lesser Qi Pill ×2 and the Still Lake Method manual) — a replay pays nothing. Defeat leaves progress intact and allows Retry or Return.
- **`src/lib/game/simulation/battle/`** is the headless battle engine. Consumers use the public barrel `index.ts` for setup, movement/target queries, commands, forecast, AI and board geometry. A battle plays on a `BattleBoard = { terrain, origin }` (`battle/types.ts`); `content.ts` authors `SECT_TRAINING_YARD_BOARD` and the 10 × 8 `BAMBOO_SHRINE_GROVE_BOARD` (origin `(-52.25, -14.75)`), every encounter declares its `board`, and the yard cell helpers take that board as a required argument so a missed call site fails `check`. `TERRAIN_BY_CHAR` maps the `B` thicket dressing to `obstacle` and the `=` bridge dressing to `ground`; grove dressing is battle-only. `applyBattleCommand` never mutates its input; `forecastMove` uses that same reducer. State and events are plain JSON. Authored data lives in `content.ts`, weighted movement and targeting in `grid.ts`, and validation, damage, counters, items and turns in `rules.ts`. See `battle.journey.spec.ts` and `spar.journey.spec.ts` for the public-engine and authored encounter journeys.
- **Battle AI planner (HPA-1311)** lives in `battle/ai.ts`. `planBattleTurn` scores legal reducer-applied candidates deterministically and returns a complete turn. The spar applies only its first command and replans after playback drains. Profiles are caller-owned and never saved; `LU_PROFILE` is authored in `battle/content.ts`. See `ai.spec.ts`, `ai.journey.spec.ts` and `ai.perf.spec.ts`; `RUN_AI_BENCH=1` enables the optional frame-budget benchmark.
- **`src/lib/game/render/`** owns Three.js. `createWuxiaScene` allocates geometries/materials into a `SceneResources` registry so `dispose()` can tear them down deterministically. `camera.ts` is pure TypeScript: `computeWuxiaCameraPose` builds the fixed 45° azimuth / 35° pitch pose, `orthoFrustum` is the single source of the projection frustum, `projectWorldToScreen` projects world points into host CSS pixels against that same frustum, and `screenDirectionToWorld` maps screen input into world movement. The renderer follows the focus and `viewHeight` only, smooths both by the same factor, reconstructs position from the fixed direction, and reapplies the frustum every frame; camera azimuth, pitch, zoom, and pointer-drag rotation are intentionally absent. Opaque world geometry renders before ink silhouettes and then the player so crossing limbs and gear do not self-ink; NPC actors share the player's render order so an occluded player's ink never draws over them. `wuxiaAssets.ts` loads the `mountain-sect.glb` pack into the `Player`/`Rival`/`Mentor`/`Village` targets and leaves the procedural scene playable on failure; on the ready path the extra villagers (Qin, Zhu, Wei), until they have rigged models of their own, reuse a cloned `Mentor` model that shares GLB geometry/textures and swaps in a registered, per-villager tinted `Handpainted_Wuxia_Atlas` material.

  `celLook.ts` alone decides the cel look (tones, outline width, light colours): `NoToneMapping`, a sky-blue ambient plus one sun whose colours sum to white × π (lit surfaces show the authored colour; facing-away and cast-shadow surfaces share one blue shadow tone), `aimSun` (follows the camera in whole shadow-map texels so hard edges do not crawl, and widens the shadow box with `viewHeight`), `MeshToonMaterial` with a shared two-texel gradient, and inverted-hull outlines of constant CSS-pixel width. A new lit surface takes `cel.material(...)` (procedural, plus `cel.outline(root)` if it is a solid shape) or `cel.dress(root)` (loaded models: `wuxiaAssets.ts` before villagers are cloned, `characterModels.ts` after it copies one), never `MeshStandardMaterial`. Transparent meshes and the GLB materials in `UNOUTLINED` (`Ground_*`, stream and foam, soil, path, rice, distant stone, `Bamboo_leaf_green` — which also covers pines and tea hedges — jade ornament, lip) are shaded but not outlined. Hulls are `IS_OUTLINE` children sharing their source geometry (`createShell` puts a skinned source's hull and ink on the same skeleton): ink and teardown skip them, and actor hulls draw at `PLAYER_RENDER_ORDER`, after the ink. Gameplay overlays stay unlit `MeshBasicMaterial` without outlines.

  **Rigged characters** replace old bodies one actor at a time. `characterModels.ts` holds the actor maps (`PEOPLE` by disciple or bystander id, `OPPONENTS` by encounter fighter id; `unarmed` for people who never fight) and `loadCharacters`. Adding a character is one line there plus `static/models/wuxia/characters/<file>.glb` and its `.dvc` pointer (model contract in `assets/wuxia/README.md`). It starts once the village pack settles (ready or fallback), so the pack has already hidden what actors hold and the recoloured clones have copied the old bodies. Each file loads once; per actor it copies the raw model with `SkeletonUtils.clone`, puts `jian.glb` under `Weapon_R`, and only then runs `cel.dress` (dressing first would give the copy's hulls skeletons of their own). A failed load or setup keeps that actor's old body and reports `fallback` on the canvas `data-characters` (`loading`/`ready`/`fallback`, beside `data-assets`). Skinned meshes are never frustum culled, because their bounds go stale. `gpuResources.ts` collects a loaded model's GPU resources for release, for both loaders.

  `characterAnimator.ts` picks each rigged actor's clip from `CharacterFacts`. A base `idle`/`walk`/`guard`/`defeated` follows the current state; a one-shot starts when something begins (the pose turns `strike`/`hit`, health drops while `hit`, a battle move starts, the village dash cooldown rises) and plays to its end over the base, because strike and hit poses last only a few 0.14 s events: `strike` 0.45 s (clip chosen by the equipped external art), `hit` 0.35 s, `dash` 0.3 s, 0.1 s crossfade, `walk` at `PLAYER_SPEED / 4.7`. A strike turns the actor to its target (`waitingAttackHeading`, from the pending `attacked`/`countered` event) instead of the tactical facing. Paused frames advance nothing, and a change of battle session (start, retry, return) resets every animator. Rigged actors are only placed and turned; old bodies are still posed by code. Under reduced motion battle events drain at once and no battle one-shot plays, so a journey that captures one turns motion on around that turn.

- **`src/lib/game/audio/`** owns Web Audio battle playback. `battleAudioCues.ts` is the stateless mapping from battle data to file-stem `SoundId`s: `cueFor(notice, battle)` per emitted `BattlePresentationNotice` and `desiredTrack(state)` per frame, with `STRIKE` exhaustive over `MoveId`. `createBattleAudio.ts` owns the native `AudioContext`: lazily created and unlocked only on trusted `pointerdown`/`pointerup`/`keydown`, master gain plus fixed music 0.5 / effect 0.8 gains, cached decoded buffers with native `source.loop = true` over full buffers, warn once per failed asset, and idempotent `dispose()`. Simulation and renderer stay free of audio code and audio-related DOM listeners — the runtime constructs audio only after `createWuxiaScene` succeeds, and each frame stops effects on session change, applies `desiredTrack`, then plays that frame's notices (the initial squad-turn chime fires once). Assets live in `static/audio/battle/*.mp3` (17 SFX + 2 music loops; prompts in `assets/wuxia/battle-music-prompts.txt` and `assets/wuxia/battle-sfx-prompts.txt`).
- **`src/lib/game/input/createInputController.ts`** emits one `InputSnapshot` per frame and forwards pointer CSS coordinates to the runtime. WASD and arrows are screen-aligned in exploration and advance the grid cursor in battle. Edge-triggered actions and battle keys are consumed inside `getSnapshot()` — call it exactly once per frame. `I`/`B` toggle the bag and `U` the arts scroll as one-shot edges: both are suppressed while editing, and `U` additionally while Shift is held; both stay usable over focused non-text HUD buttons. `stepGame` opens overlays only in unpaused exploration, so battle refuses them with feedback. `K` only selects the technique slot, and battle intents are applied only by a live battle. The runtime calls `clear()` on every mode/session/overlay change so held movement never leaks across modes. Focused buttons and dialogs otherwise retain native key activation.

There is exactly one fixed isometric view. Keep `camera.ts` free of Three.js, DOM, and Svelte imports, and derive the renderer and world-to-screen projection from the same `orthoFrustum`. Do not reintroduce camera rotation, zoom, drag-to-look, or a compatibility toggle.

Battles reuse the same camera/canvas; each encounter's authored `BattleBoard` drives the overlay for both `unprojectToGround` picking and drawing — the yard spar keeps its 8 × 8 grid and the bandits fight across the 10 × 8 grove. The board and fighter presentation are rendered inside `createWuxiaScene`; `BattleHud.svelte` displays live rounds, actions, forecasts and results from `HudSnapshot` under neutral Battle chrome with the encounter's `hanzi` and name in the objective eyebrow, and `DeploymentHud.svelte` renders the placement phase from `HudDeployment` (banner, grouped opponents, six roster cards and the count/Begin/Return tray). Roster cards focus the scene host on activation so arrows/WASD/Enter reach the board. Village quick slots show counts and assignments; pills are consumed only in battle.

When extending gameplay: add fields to `GameState`/`InputSnapshot`/`HudSnapshot` in `simulation/types.ts`, update `stepGame` and `toHudSnapshot`, then let the renderer and HUD pick up the new snapshot. Don't add gameplay rules into the Three.js layer.

The HUD (HPA-792) is driven entirely by `HudSnapshot` (initial values come from `toHudSnapshot(createInitialGameState())`). `+page.svelte` derives one `hudLayout({ mode, isPaused, overlay, feedbackIsRejection, battleResultOpen, battlePhase })` from `src/lib/hud/layout.ts` that decides which components render per mode/overlay; `overlay` is the single `'bag' | 'arts' | null` modal state, `battlePhase` selects `BattleHud` or `DeploymentHud`, and the page owns the single below-minimum viewport fallback for both phases. Each overlay renders on a `village-scrim`; its panel `manageOverlayFocus` attachment traps Tab, restores the opener on close and falls back to the scene host, while `inert` gates the bottom HUD beneath. The component tree under `src/lib/hud/`: `Vitals` (health/qi brush bars), `QuestScroll` (full or one-line objective from the tracked `HudQuestStep` `{ chainId, chainTitle, stepIndex, stepCount, title, instruction }`, plus the `openQuests` errand list; the HUD `markerProgress` counts the tracked dash/collect step while `GameState.markerProgress` stays dash-only), `MiniMap` (SVG map centered on the player), `WorldAnchors` (camera-projected villager names, quest pointer and the single `game-prompt`), `DialogueScroll`, `DamageNumbers`, `TechniqueBar` (quick slots, cooldowns, bag toggle and the Arts button), `ArtsScroll` (roster cards, known library, equip), `MoveDiagram` (frozen compact move shapes), `DeploymentHud` (squad placement), `BattleResultScroll` (projected rewards, the `HudBattleResult` manual description and the `joinedName` recruit line) and `PlaceBanner` (named-region arrival announcement; bilingual titles in `labels.ts` `REGION_TITLES`). The village bag lists Manuals and a Coin section (`bag-currency`): `jade_coin` has the `currency` item kind, which the inventory snapshot filters into that section. `ITEM_ART` maps every item exhaustively: manuals draw the painted manual icon, the Jade Coin draws its 玉 medallion, and an item with no art yet may use a hanzi medallion instead of wrong atlas art. Portraits and icons name their sheet in `labels.ts` (`BATTLE_PORTRAITS`, `VILLAGER_PORTRAITS`, `ART_ICON`, `MOVE_ART`, `ITEM_ART`; Still Lake Method reuses the Sect Breathing icon cell); `hud.css` maps the `data-atlas` attribute to `ink-portraits-battle.png` and `ink-icons-battle.png`, and `scripts/build_battle_art_atlases.py` rebuilds those sheets from `assets/wuxia/`. All shared styling lives in `src/lib/hud/hud.css`; `+page.svelte` keeps only layout/overlays.

MiniMap math lives in `src/lib/hud/map.ts`: `worldToMap` reuses `worldDirectionToScreen` from `camera.ts` so map bearings match screen movement exactly; `mapTarget` clamps the quest marker to a `MINIMAP_RADIUS_METRES` rim pointer with a metre distance label when the target is off-map. `WorldAnchors` and `DamageNumbers` position screen elements from the renderer's actual `WuxiaProjectionFrame` (the same `orthoFrustum` used to draw), never a recomputed pose.

HUD fonts: `static/fonts/wuxia/` holds `CormorantGaramond.woff2` and the subset `MaShanZheng-hanzi.woff2`; `hanzi-glyphs.txt` lists every glyph the subset must cover (including the three region titles, the battle chrome, the 布阵 deployment banner, the 梅石岚陶 companion medallions, the 剑招 Arts label and the 秘 manual medallion) and is checked by `src/lib/hud/fonts.spec.ts` against the committed coverage dump and WOFF2 checksum. Regenerate subsets with `python3 scripts/build_wuxia_fonts.py <MaShanZheng-Regular.ttf path> [CormorantGaramond.ttf path]`; omitting the Latin TTF rebuilds only the Hanzi subset and leaves the Latin woff2 untouched. Source TTFs are never committed. Upstream source: `google/fonts` `ofl/mashanzheng` at revision `4662aa00aa3cbe69de11428b65ead922c2ab9683` (file blob `11bbfb9867d70612158229d037e7a5f622bd0e38`, SHA-256 `6d2546bb189c732a8ca29af9e22457b152387d158aa459e4ac2ce1e51788b7fb`).

Audio settings persist under the independent key `cassiopeia.audioSettings.v1` (`loadAudioSettings`/`saveAudioSettings` in `runtime/save.ts`, defaults `{ muted: false, volume: 0.7 }`); the gameplay v5 key never stores audio prefs, and the route loads them once and saves only on user input. The pause panel offers the `Mute sound` checkbox and a `Volume` 0–100% step-5 slider (`.pause-panel` sits at `z-index: 3`). Known audio limits: one arrival footstep per 140 ms move animation (revisit paced steps only if movement duration grows); early one-shot SFX whose buffer has not yet decoded are dropped rather than replayed late; music loops use native `source.loop = true` with no silent gap, though the prepared tracks have an audible musical phrase restart at the seam.

The page-level Svelte component uses Svelte 5 runes (`$state`, `$derived`, `$props`) and the new `{@attach}` syntax to mount the runtime on a `<div>`. Keep this pattern when adding new mount points.

## Conventions

- **Prettier**: tabs, single quotes, no trailing commas, 100-col print width. `prettier-plugin-svelte` and `prettier-plugin-tailwindcss` are active.
- **ESLint**: flat config in `eslint.config.js` extends `js`, `typescript-eslint`, and `eslint-plugin-svelte`, then `prettier`. `no-undef` is intentionally off because typescript-eslint covers it.
- **`$lib` alias** is the only configured path alias (SvelteKit default). Use `$lib/game/...` rather than relative paths from routes.
- **Adapter is `adapter-auto`** — no specific deployment target is committed; switch adapters in `svelte.config.js` when targeting a real environment.

## Svelte MCP

The `svelte` MCP server (`.mcp.json`) provides authoritative Svelte 5 / SvelteKit docs. Prefer it over training knowledge.

- `list-sections` first to find relevant docs (call at the start of any Svelte work).
- `get-documentation` to fetch the sections that match the task's `use_cases`.
- `svelte-autofixer` after writing or modifying any `.svelte` code — keep calling until it returns no issues.
- `playground-link` only on user request, and never when the code was written into project files.
