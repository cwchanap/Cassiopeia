# HPA-1317 — Squad battles and deployment (implementation plan)

Design: [HPA-1317 design spec](../specs/2026-12-06-hpa-1317-squad-battles-deployment.md).
Ticket: [HPA-1317](https://linear.app/cwchanap/issue/HPA-1317/squad-battles-and-deployment).
All steps belong to this single draft PR; no separate infrastructure or asset PRs for this task.
The initial commits are documentation only. Implement in the order below, with tests alongside
each change. Use the Svelte MCP list-sections/get-documentation and autofixer for actual Svelte
changes as AGENTS.md requires.

## 1. Author roster and practice encounter

- [ ] Add battle/squadContent.ts (or equivalently a small data module next to content.ts):
  stable catalog IDs, roster entry type and starting arts, default hero roster, idempotent
  join helper, practice encounter descriptor with fixed enemy cells and per-ID AI profiles.
  Reuse existing FighterTemplate, BattleSetup, MOVES, arts, terrain and world transforms.
- [ ] Factor only the necessary shared setup helpers out of createSparSetup (hero equipment,
  safe shared pill counts). Preserve exact solo setup and LU_PROFILE. Build practice setup
  from roster loadouts and validated placements; never hardcode enemy count in combat code.
- [ ] Add content/roster unit tests: six distinct IDs, expected arts, no Stone Palm disciple,
  valid unique ground cells, profile IDs and guardian post, hero-only equipment bonuses,
  fresh encounter resources and no mutation of shared content.

## 2. Persist roster and unlock practice

- [ ] Extend simulation/types.ts GameState and runtime/save.ts GameProgress with roster.
  Introduce v3 key, parse/clone roster and preserve existing item/quest validation. Reject
  invalid v3; ignore v2 without migration. Update createInitialGameState and runtime's
  initial/changed progress snapshots and serialization. Do not save a battle or formation.
- [ ] Update state.ts finalizeBattleIfNeeded to distinguish encounter identity (first_day_spar
  vs practice_spar); on the quest solo win add Lu, advance quest and join remaining four
  once. Preserve existing reward, bag reconciliation and defeat rollback. Practice wins
  reconcile pills but no manual or equipment rewards. Result retry/replay uses encounter
  identity, not the current quest step.
- [ ] Update villageContent.ts/dialogue.ts and finishDialogue so Lu offers practice only
  after first-day quest completion; keep pre-completion quest dialogue and other NPCs intact.
  No new NPCs or quests.
- [ ] Update save.spec.ts, createGameRuntime*.spec.ts, state.spec.ts and dialogue.spec.ts,
  existing v2 seeds in route E2E and fixtures. Test fresh and malformed save, ignored old
  save, roster round-trip and changed-progress write, absence of in-flight battle from save,
  defeat/retry not joining or rewarding, solo win/unlock once, replay solo remains solo,
  and completed-quest conversation starts practice.

## 3. Implement deployment phase in simulation

- [ ] Add explicit deployment/combat discriminant to the battle-mode session types and
  HudDeployment snapshot. Keep combat BattleSession existing fields and provide a shared
  queued-intent path; no partial or fake combat engine state.
- [ ] Add simulation/deployment.ts: pure placement reducer, default hero slot, authored
  allowed cells and enemy setups; select/reposition/reserve/begin/return, cursor/hover/click
  and confirm/cancel mapping. Validate all placements and cap at five including hero.
  Build combat setup only on Begin; selection and roster are not copied into save.
- [ ] In stepGame handle deployment separately from combat. Respect pause, Escape, arrival
  order, inventory gate and stale inputs; switch session identity on Begin/Retry/Return.
  Update toHudSnapshot and updatePrompt; deploy and combat views are mutually exclusive.
- [ ] Tests (deployment.spec.ts and state integration): initial hero + five reserves, place
  four additional allies (one reserve remains), remove/reposition at cap, hero cannot
  reserve, invalid cell/occupancy/non-roster/fractional coordinate rejection, cancel retains
  original cell, no movement or AI until begin, Enter cannot consume combat action in same
  tick, pause gating, Return and fresh retry. Test legal one- and five-person setups.

## 4. Generalize existing combat session and HUD projection

- [ ] battleSession.ts: replace battleHeroCanAct with an active-squad actor predicate,
  use same actor for selectBattle, idle/facing selection, move/aim/quick slot commands,
  refreshBattleOverlay and afterDrain. Dispatch AI only for enemies using lookup by
  encounter ID + fighter ID; preserve LU_PROFILE and first-command/replan behavior.
  Test input discard and reset selection on next active actor, including counter death.
- [ ] state.ts hudBattle/hudForecast/hudBattleFighter: active actor health/qi, move budget,
  art and quick slot applicability; activeIsSquad, identity and per-encounter objective.
  Keep heroId independent of active actor. Distinguish damage target side, or carry
  fighter ID + side through BattleEffect, HudDamageNumber, DamageNumbers.svelte.
- [ ] Generalize BattleHud, BattleActionBar, BattleFighterPanel, BattleWorldAnchors and
  BattleTurnOrder; replace any hero-as-actor assumptions and two-plate-only placement
  logic, allow up to 12 initiative entries without clipping. Preserve solo behavior and
  stable solo test IDs where meaningful; use actor IDs for new assertions. Existing
  result scroll works for both encounters, with correct Retry/Spar again labels.
- [ ] Add battleSession.spec.ts, battle/rules journey and component tests: each ally's
  commands, forecast, arts, qi and bag self-use; hostile-only AI; three enemy archetypes
  dispatch; dead allies skipped, surviving allies can win after a loss, hero death takes
  precedence, seven-enemy fixture and no premature reward/result. Use existing engine
  reducers, not a new combat implementation. Add a deterministic full 5v5 practice
  journey via public reducers/session commands and tune fixed templates if necessary.

## 5. Wire scene and runtime

- [ ] createWuxiaScene.ts: extract keyed actor lookup/pool with hero and solo Lu reuse;
  create additional tinted procedural actors and clone GLB models on asset-ready and
  when later actors appear. Register/clean resources once, no per-frame allocations
  of meshes/materials; remove or hide unused views, keep village actors restored.
  Replace hero/rival rings with keyed side/facing rings; selected deployment gold
  indicator and dashed jade allowed tiles use shared cell transform. Project all
  living fighter heads and apply shown position/pose/health/death behavior by ID.
- [ ] Extend layout.ts battle layout/insets by phase. Pass explicit phase into existing
  renderer options/getBattleInsets and runtime support gating; use same phase-aware
  layout for route CSS variables and scene camera. Camera remains fixed 45/35;
  deployment focuses whole board and combat tracks shown active actor. Reseed on phase
  and viewport change. Preserve min usable viewport fallback and current solo layout.
- [ ] createGameRuntime.ts: deployment clicks use last-rendered frame's ground picking;
  combat aim body snapping checks living hostile targets of the acting ally, not
  non-hero IDs. Guard stale phase/viewport frames and unsupported viewport commands.
  Continue input clear on session transitions and native focused button activation.
- [ ] Extend createWuxiaScene.spec.ts, camera/layout/battleCameraContract specs, runtime
  and input tests for 5+5/5+7 views, late GLB/fallback, one-time disposal, repeated
  entry/exit, projection, deployment highlight/rings, camera fit and phase transition.

## 6. Build deployment HUD and integrate route

- [ ] Create src/lib/hud/DeploymentHud.svelte driven by HudDeployment; top banner
  布阵 Deployment, readable opponent group rows and bottom roster cards with both arts,
  Always fights/Placed/Placing/Reserve indicators, explicit Reserve for companions,
  count, Begin and Return. Existing portrait indices for hero/Lu, fallback medallions
  for others. Use paper/ink classes, semantic button labels, focus and disabled state.
- [ ] +page.svelte and hudLayout route deployment vs combat, reuse onIntent/onPause
  and existing pointer focus semantics. Hide normal village HUD, action bar and
  turn order during deployment. At unsupported viewport show resize fallback and
  prevent gameplay advancement. Provide readable compact layout at 1180x720.
- [ ] Update labels.ts and font manifest/coverage for new hanzi, reuse font subset build
  pipeline (no image creation). Verify fonts.spec.ts and document any fallback.
- [ ] Add DeploymentHud.svelte.spec.ts and route/component layout tests for state
  indicators, selection, Reserve/Begin/Return intents, phase switching, pointer/keyboard
  activation and pause, full six-card tray, grouped opponent list and 12-fighter combat
  turn order. Update AGENTS.md and README as needed.

## 7. End-to-end verification and acceptance

- [ ] Extend src/routes/wuxia-mvp.e2e.ts first-day journey: normal village interactions
  and solo win add six roster members, reward exactly once, free roam remains available.
  Save reload retains exact roster/arts and quest; v2 seed intentionally ignored.
- [ ] Add focused practice browser E2E (separate .e2e.ts if helpful). Seed a valid v3
  completed-quest roster/items only to shorten setup; approach Lu through normal UI,
  start practice, select cards and use projected cell clicks/keyboard to place five
  (including hero), move one and demonstrate invalid placement/reserve behavior.
  Verify no initiative before Begin and correct five enemies; Begin, play turns with
  each allied fighter, use actual move/skill and facing commands, let AI play,
  defeat all five enemies and assert victory. Script deterministic legal tactics
  from public DOM/board state (no in-page state mutation, engine forcing or win hooks).
  Use reduced motion and bounded turn waits as existing E2E does. Verify no manual
  reward, replay opens fresh deployment, Return/reload persists roster, not battle.
- [ ] Unit/integration tests additionally cover loss with hero down, fallen companion
  returns with full stats on retry, shared bag commit on win/rollback on loss, no
  duplicate result grants and optional smaller squads.
- [ ] Use browser MCP on a running preview for real practice deployment -> combat ->
  victory -> replay -> return/reload. Capture deployment at 1600x900 and 1180x720.
  Compare visually to the Linear attachment Battle HUD mockup 3: deployment
  (battle-hud-3-deployment.jpg; HTML board 3); verify centered dark banner, paper
  opponent card, six portrait/hanzi cards and arts/state labels, placed count and
  Begin, jade dashed starting cells and gold selection. At compact size verify
  readability, no clipped or overlapped controls, clear clickable board. Capture
  populated combat and result at both sizes; verify all actors, side colors, active
  actor, action controls, initiative and health markers; check pointer and keyboard
  placement. Evidence in PR comment/CI artifacts, not committed screenshots.
  Chromium web only; no human approval or native-platform acceptance requirement.
- [ ] Run bun run check, bun run lint, bun run test (unit and Playwright), and
  bun run build; fix regressions in existing solo, save, camera, UI and E2E suites.
  Record exact commands, result counts and screenshot comparison evidence in same PR.
  No runtime implementation or test execution is claimed by these planning commits.

## Explicitly deferred

HPA-1312 art, HPA-1313 sound effects, HPA-1314 music, HPA-1318 playback, HPA-1319
manuals/library/loadout UI and HPA-1320 recruitment quests/new map/bandit encounter.
No new framework, save migration, generalized quest system or custom tactical AI.
