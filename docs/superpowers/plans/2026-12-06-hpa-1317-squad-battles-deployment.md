# HPA-1317 — Squad battles and deployment (implementation plan)

Design: [HPA-1317 design spec](../specs/2026-12-06-hpa-1317-squad-battles-deployment.md).
Ticket: [HPA-1317](https://linear.app/cwchanap/issue/HPA-1317/squad-battles-and-deployment).
All steps belong to this single draft PR; no separate infrastructure or asset PRs for this task.
The initial commits are documentation only. Implement in the order below, with tests alongside
each change. Use the Svelte MCP list-sections/get-documentation and autofixer for actual Svelte
changes as AGENTS.md requires.

## 1. Author roster and unified encounters

- [ ] Add battle/squadContent.ts: closed DiscipleId and EncounterId unions, DISCIPLES catalog,
  roster entry type and starting arts, default hero roster, and ENCOUNTERS with both
  first_day_spar (deploy=false) and practice_spar (deploy=true). Each encounter owns terrain,
  objective/display labels, slots/default placement, enemy identity/setup/profile/tint and
  outcome policy. Reuse FighterTemplate, BattleSetup, arts, terrain and world transforms.
- [ ] Replace createSparSetup with createEncounterSetup(encounter, placements, roster, items).
  Reuse hero equipment and safe shared pill count logic; keep original LU_PROFILE and exact
  solo setup (including fighter ordering). Update imports/barrel and existing tests rather
  than adding a compatibility wrapper. Keep counts generic; no encounter framework.
- [ ] Add content/roster unit tests: six distinct IDs, expected arts, no Stone Palm disciple,
  exact original solo setup, valid unique spawns and guardian post, hero-only equipment
  bonuses, fresh resources and immutable catalog. Prove createBattle succeeds for every
  authored encounter at every legal squad size (solo 1, practice 1–5). Reuse existing
  headless 4–7 enemy coverage or add a small parameterized setup/rules test if needed.

## 2. Persist roster and unlock practice

- [ ] Extend simulation/types.ts GameState and runtime/save.ts GameProgress with roster.
  Introduce v3 key, parse/clone roster and preserve existing item/quest validation. Reject
  invalid v3; ignore v2 without migration. Update createInitialGameState and runtime's
  initial/changed progress snapshots and serialization. Do not save a battle or formation.
  Keep this minimal: Linear explicitly requires saved roster and arts under a new version.
- [ ] Update state.ts to start/retry using encounter ID and descriptor deploy flag, finalize
  using descriptor outcome policy and the matching active quest step. The first-day spar
  is the final quest step: on its first successful finalization reconcile pills, grant
  reward, advance quest and assign all six catalog-backed roster entries in one write.
  No separate recruitment service, join commands or second membership source. Subsequent
  solo victories and practice victories reconcile pills only; defeat rolls back bag.
  Do not overwrite persisted arts/roster on reload.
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
  HudDeployment snapshot. Both variants carry EncounterId; keep combat BattleSession's
  existing fields and shared queued-intent path; no partial or fake combat engine state.
- [ ] Add simulation/deployment.ts: pure placement reducer, default hero slot, authored
  allowed cells and enemy setups; select/reposition/reserve/begin/return, cursor/hover/click
  and confirm/cancel mapping. Reuse BattleIntent and integer/bounds checks; enforce legal
  placements and cap at five including hero during edits. Begin calls createBattle with the
  shared setup builder; do not duplicate reducer/engine validations. Placements and
  selection are not copied into save (roster remains persistent).
- [ ] In stepGame handle deployment separately from combat. Respect pause, Escape, arrival
  order, inventory gate and stale inputs; switch session identity on Begin/Retry/Return
  so existing runtime input.clear() and projection invalidation apply.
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
  ENCOUNTERS[encounterId] and fighter ID; preserve LU_PROFILE and first-command/replan behavior.
  Test input discard and reset selection on next active actor, including counter death.
- [ ] state.ts hudBattle/hudForecast/hudBattleFighter: active actor health/qi, move budget,
  art and quick slot applicability; activeIsSquad, identity and per-encounter objective.
  Keep heroId independent of active actor. Replace damage target with side: BattleSide
  through BattleEffect, HudDamageNumber, DamageNumbers.svelte and update fixtures.
- [ ] Generalize BattleHud, BattleActionBar, BattleFighterPanel, BattleWorldAnchors and
  BattleTurnOrder; replace any hero-as-actor assumptions and two-plate-only placement
  logic, design for the ten actual fighters with generic overflow (no special 12-fighter
  layout). Preserve solo behavior and
  stable solo test IDs where meaningful; use actor IDs for new assertions. Existing
  result scroll works for both encounters, with correct Retry/Spar again labels.
- [ ] Add battleSession.spec.ts, battle/rules journey and component tests: each ally's
  commands, forecast, arts, qi and bag self-use; hostile-only AI; three enemy archetypes
  dispatch; dead allies skipped, surviving allies can win after a loss, hero death takes
  precedence and no premature reward/result. Use existing engine reducers, not a new
  combat implementation. Add a deterministic full 5v5 stepGame journey through the same
  BattleIntent sequences as UI: deploy, win, replay, return, and verify persistence and
  reward behavior. Prove a winning tactic before UI work; tune fixed templates if necessary.
  Reuse the existing multi-fighter AI benchmark; no separate performance project.

## 5. Wire scene and runtime

- [ ] createWuxiaScene.ts: build keyed actor map once from DISCIPLES and ENCOUNTERS.
  Hero uses player, Lu uses existing rival for either side, all other IDs get tinted
  procedural actors. Extend existing attachGlbVillagers asset-ready hook with clones
  (cloneVillagerModel); register/clean owned resources once, no pool or dynamic actor
  allocations. Hide unused views and restore village actors on Return. Replace two rings
  with keyed side/facing rings (Lu changes color by side); gold selection and dashed jade
  tiles use shared cell transform. Project living heads and apply shown poses by ID.
- [ ] Extend layout.ts battle layout/insets by phase. Pass explicit phase into existing
  renderer options/getBattleInsets and runtime support gating; use same phase-aware
  layout for route CSS variables and scene camera. Camera remains fixed 45/35;
  deployment focuses board centre using existing camera fit; combat tracks shown active
  actor. Extend existing camera reseed on mode/viewport change to phase/clear rect change.
  Preserve min usable viewport fallback and current solo layout.
- [ ] createGameRuntime.ts: deployment clicks use last-rendered frame's ground picking;
  combat aim body snapping checks living hostile targets of the acting ally, not
  non-hero IDs. Guard stale phase/viewport frames and unsupported viewport commands.
  Continue input clear on session transitions and native focused button activation.
- [ ] Extend createWuxiaScene.spec.ts, camera/layout/battleCameraContract specs, runtime
  and input tests for actual 5+5 views, asset-ready while in battle and fallback, one-time
  disposal, repeated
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
  activation and pause, full six-card tray, grouped opponent list and ten-fighter combat
  turn order. Update AGENTS.md and README as needed.

## 7. End-to-end verification and acceptance

- [ ] Extend src/routes/wuxia-mvp.e2e.ts first-day journey: normal village interactions
  and solo win add six roster members, reward exactly once, free roam remains available.
  Save reload retains exact roster/arts and quest; v2 seed intentionally ignored.
- [ ] Add dedicated src/routes/squad-practice.e2e.ts with its own initial 900,000 ms
  timeout (15 minutes). Seed valid v3 completed-quest roster/items only to shorten
  setup; approach Lu through normal UI, select cards, use projected clicks and keyboard
  to place five including hero, reposition/reserve and exercise invalid placement.
  Verify no initiative before Begin; confirm ten actors, order and actual actions with
  every ally, then use tactics from the stepGame journey to win at one viewport. Drive
  legal inputs from public DOM/board state (no in-page state mutation, engine forcing
  or win hooks). Reduced motion, bounded turn/frame waits, no retries. Verify no manual
  reward, replay opens fresh deployment, Return/reload persists roster, not battle.
- [ ] Keep the existing 40-minute CI Playwright job and one-worker config; exclude this
  dedicated spec from that job using the positional test-file filter (or an equivalent
  simple filter). Add one independent job in .github/workflows/playwright.yml for the
  practice spec, reusing existing install/build/preview/report steps, with separate
  artifact name and initially 20-minute ceiling. Measure durations on the real runner;
  adjust only with evidence, retaining bounded failure reporting and zero retries.
  No separate workflow or parallel WebGL workers on one runner. bun run test continues
  to run both files locally. Do not remove the full browser win required by Linear.
- [ ] Unit/integration tests additionally cover loss with hero down, fallen companion
  returns with full stats on retry, shared bag commit on win/rollback on loss, no
  duplicate result grants and optional smaller squads.
- [ ] Use browser MCP on a running preview for real practice deployment -> combat ->
  victory -> replay -> return/reload at one viewport. Repeat only deployment checks at
  the other size; capture deployment at 1600x900 and 1180x720. Compare visually to the
  Linear attachment Battle HUD mockup 3: deployment (battle-hud-3-deployment.jpg;
  HTML board 3); verify centered dark banner, paper opponent card, six portrait/hanzi
  cards and arts/state labels, placed count and Begin, jade dashed starting cells and
  gold selection. At compact size verify readability, no clipping/overlap and clear
  clickable board. Capture populated combat and result once; verify all ten actors,
  side colors, active actor, controls, initiative and health markers; check pointer
  and keyboard placement. No second full win just for screenshots. Evidence in PR
  comment/CI artifacts, not committed screenshots. Chromium web only; no human
  approval or native-platform acceptance requirement.
- [ ] Run bun run check, bun run lint, bun run test (unit and Playwright), and
  bun run build; fix regressions in existing solo, save, camera, UI and E2E suites.
  Record exact commands, result counts and screenshot comparison evidence in same PR.
  No runtime implementation or test execution is claimed by these planning commits.

## Risks and mitigation

| Risk                                               | Mitigation                                                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Active-fighter refactor breaks solo spar           | Exact-match solo setup test and existing solo session/journey/E2E regressions before presentation work.                   |
| No deterministic win with five disciples           | Prove a complete stepGame win using real intents and tune authored stats/cells before writing browser tactics.            |
| Software WebGL makes browser victory slow or flaky | Single-viewport win, reduced motion, bounded waits, dedicated measured test/job budgets, no repeated win for screenshots. |

Keep a single draft PR as required by HPA-1317. Review simulation steps 1–4 first using
small coherent commits and passing focused tests, then scene/HUD and E2E changes in the
same PR. Do not land an intermediate half-feature or require another PR.

## Explicitly deferred

HPA-1312 art, HPA-1313 sound effects, HPA-1314 music, HPA-1318 playback, HPA-1319
manuals/library/loadout UI and HPA-1320 recruitment quests/new map/bandit encounter.
No new framework, save migration, generalized quest system, custom tactical AI, separate
seven-enemy encounter or bespoke 12-fighter presentation. Keep the headless rules generic.
