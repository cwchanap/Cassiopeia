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
- [ ] Update save.spec.ts, createGameRuntime\*.spec.ts, state.spec.ts and dialogue.spec.ts,
      existing v2 seeds in route E2E and fixtures. Test fresh and malformed save, ignored old
      save, roster round-trip and changed-progress write, absence of in-flight battle from save,
      defeat/retry not joining or rewarding, solo win/unlock once, replay solo remains solo,
      and completed-quest conversation starts practice.

## 3. Implement deployment phase in simulation

- [ ] Add explicit deployment/combat discriminant to the battle-mode session types and
      HudDeployment snapshot. Both variants carry EncounterId; keep combat BattleSession's
      existing fields and shared queued-intent path; no partial or fake combat engine state.
- [ ] Extend BattleIntent with selectDisciple { discipleId: DiscipleId }, reserveDisciple
      { discipleId: DiscipleId } and beginBattle (distinct from confirm). Add simulation/deployment.ts:
      pure placement reducer, default hero slot, authored allowed cells and enemy setups.
      Reuse cursor/hover/click/confirm/cancel/return and integer/bounds checks; enforce legal
      placements and cap at five including hero during edits. Scene confirm places while selecting,
      otherwise begins. Explicit beginBattle always starts with committed placements/count,
      discarding uncommitted selection. Ignore combat-only move/skill/guard/gather/face/pill/retry
      intents in deployment and deployment-only intents in combat. Begin calls createBattle with the
      shared setup builder; do not duplicate reducer/engine validations. Placements and
      selection are not copied into save (roster remains persistent).
- [ ] In stepGame handle deployment separately from combat. Escape is input.pause: make
      cancelBattleSelection phase-aware to clear selected disciple without changing committed
      position, else pause/resume as before. Explicit cancel is equivalent. Respect arrival
      order, inventory gate and stale inputs; switch session identity on Begin/Retry/Return
      so existing runtime input.clear() and projection invalidation apply.
      Update toHudSnapshot and updatePrompt; deploy and combat views are mutually exclusive.
- [ ] Tests (deployment.spec.ts and state integration): initial hero + five reserves, place
      four additional allies (one reserve remains), remove/reposition at cap, hero cannot
      reserve, invalid cell/occupancy/non-roster/fractional coordinate rejection, Escape cancels
      selection without losing old placement, combat hotkeys ignored, beginBattle while placing
      uses committed count, contextual scene Enter, no movement or AI until Begin, no same-frame
      combat action, pause gating, Return and fresh retry. Test legal one- and five-person setups.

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
- [ ] Generalize BattleHud, BattleActionBar, BattleFighterPanel, BattleForecast,
      BattleWorldAnchors and BattleTurnOrder. Remove hero-as-actor assumptions and hardcoded
      'Sparring senior' / 'Lu could not act' in the panel, AI dispatch and battlePrompt;
      label the actual side/actor. Forecast copy distinguishes actorDefeated with outcome
      ongoing (companion falls but battle continues) from terminal counter or attack.
- [ ] Keep solo turn strip and plates visually unchanged. For squads use compact current
      tokens in a bounded horizontal scroll lane reserved against the objective panel; keep
      active token visible, preview at most three next-round tokens on wide, omit visual
      preview on compact/narrow. Filter defeated fighters out of plates; use slim HP/qi bars
      for non-active/non-aimed fighters and full detail for active and aimed where space permits,
      compact crowded targets and rely on forecast for their detail. Design for ten actual
      fighters, not speculative 12-fighter presentation. Preserve solo test IDs where meaningful;
      existing result scroll uses the descriptor's correct Retry/Spar again labels.
- [ ] Component/browser geometry tests: at 960x640, 1180x720 and 1600x900 assert the
      ten-fighter strip does not intersect objective (including turnOrder.right <= objective.left),
      stays in its bounded lane and keeps active token visible; dense starting-cell plates avoid
      overlaps and dead allies have no plate. Forecast tests cover nonterminal companion counter
      defeat, hero counter defeat and victory; test actual enemy name/side in error and HUD copy.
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
      (cloneVillagerModel); clone Player before adding ink or use un-inked Mentor/Rival sources.
      Every NPC clone uses PLAYER_RENDER_ORDER with no IS_INK meshes. Track all clones in
      the existing teardown list, detach before disposeAssets/scene traversal, keep shared
      GLB geometry/texture ownership with loader and tint materials with scene registry.
      Register/clean owned resources once, no pool or dynamic actor allocations. Explicitly
      sync rival.visible with Lu placement; hide unused views and restore village actors on Return. Replace two rings
      with keyed side/facing rings (Lu changes color by side); gold selection and dashed jade
      tiles use shared cell transform. Project living heads and apply shown poses by ID.
- [ ] Extend layout.ts with deployment WIDE/COMPACT/NARROW breakpoints and explicit
      battleLayout(viewport, phase), getBattleInsets(viewport, phase) and
      isBattleViewportSupported(viewport, phase). Use same phase-aware layout for route CSS,
      input gates and scene camera. Camera remains fixed 45/35; deployment focuses board
      centre using existing fit; combat tracks shown active actor. Track renderedBattlePhase
      and reseed immediately on Begin/phase change as well as mode/viewport change, so
      deployment-to-combat does not ease through unsafe insets. Preserve current solo layout.
- [ ] createGameRuntime.ts: deployment clicks use last-rendered frame's ground picking;
      for combat aim body snapping, first resolve a legal getMoveTargets entry whose targetIds
      includes fighterId. Skip unmatched and nonliving shown fighters before measuring distance
      or updating closest; use the matched aim. This excludes allies/out-of-range enemies even
      when they are nearer than a legal target. Guard stale phase/viewport frames and unsupported
      viewport gameplay commands from both keyboard and HUD. Continue input clear on session
      transitions and native focused button activation.
- [ ] Extend createWuxiaScene.spec.ts, camera/layout/battleCameraContract specs, runtime
      and input tests for actual 5+5 views, Lu in reserve/Return, asset-ready while in battle
      and fallback, ink-free clones and one-time disposal, repeated entry/exit, projection,
      deployment highlight/rings and stale frames. battleCameraContract.spec.ts verifies
      deployment clear-field fit at 960x640, 1180x720 and 1600x900 and immediate Begin reseed.
      Runtime tests cover a nearer ineligible body in front of a legal target, ally ignored,
      no legal snap fallback to ground, and valid aim selection.

## 6. Build deployment HUD and integrate route

- [ ] Create src/lib/hud/DeploymentHud.svelte driven by HudDeployment; top banner
      布阵 Deployment, readable opponent group rows and bottom roster cards with both arts,
      Always fights/Placed/Placing/Reserve indicators, explicit Reserve for companions,
      count, Begin and Return. Existing portrait indices for hero/Lu, fallback medallions
      for others. Use paper/ink classes, semantic button labels, focus and disabled state.
- [ ] +page.svelte and hudLayout route deployment vs combat; roster card activation via
      mouse or keyboard explicitly focuses existing sceneHost (preventScroll), enabling
      Arrow/WASD/Enter after keyboard Tab activation. Keep native Reserve/Begin/Return
      buttons, emit explicit beginBattle from Begin even when placing. Hide normal village
      HUD, action bar and turn order during deployment. Lift battle-viewport-fallback out of
      BattleHud into +page.svelte for both phases, block gameplay input below supported size.
      Wide and compact use a single-row tray (six ~150px cards plus ~190px action region
      at 1180, adjust gaps to fit); only narrow uses tighter/two-row cards. Use actual tray
      bands for clear-field insets, not duplicated CSS constants.
- [ ] Font prerequisite: obtain OFL MaShanZheng-Regular.ttf from upstream Google Fonts
      (ofl/mashanzheng), record source revision and SHA-256. It is not in the repo. Add
      布阵梅石岚陶 to hanzi-glyphs.txt and labels.ts. Make the Latin TTF optional in
      scripts/build_wuxia_fonts.py while retaining existing two-argument invocation; rebuild
      Hanzi only and commit MaShanZheng-hanzi.woff2, hanzi-subset-coverage.txt and
      hanzi-subset.sha256 together with manifest. Keep Latin subset unchanged and do not
      commit source TTFs. Extend fonts.spec.ts for these six glyphs and run it; no system
      font fallback or waived coverage gate.
- [ ] Add DeploymentHud.svelte.spec.ts and route/component layout tests for state
      indicators, selection, Reserve/Begin/Return intents, phase switching, pointer/keyboard
      activation and pause, full six-card tray, grouped opponent list and ten-fighter combat
      turn order. Test Tab -> activate card with keyboard -> scene focus -> arrows/WASD -> Enter,
      pointer activation, Escape cancel vs pause, Begin while placing, native controls and Tab
      navigation; unsupported viewport shows exactly one fallback for either phase. Update
      AGENTS.md and README as needed.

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
      or win hooks). Use reduced motion and existing page.clock.install() before navigation,
      await asset readiness, then page.clock.pauseAt(...) and advanceFrame = () =>
      page.clock.fastForward(50) as in wuxia-mvp.e2e.ts; bounded frame/turn waits, no retries.
      Capture deployment at 1600x900 and 1180x720 with existing attachHudShot pattern (advance
      frames after resize), then restore chosen combat viewport. Capture populated combat and
      result once in that same run. Verify no manual reward, replay opens fresh deployment,
      Return/reload persists roster, not battle.
- [ ] In playwright.config.ts keep the current global testMatch, webServer, one worker
      and zero retries. Add projects: default ignores only squad-practice.e2e.ts via testIgnore;
      squad-practice matches only squad-practice.e2e.ts via testMatch. Existing 40-minute CI
      Playwright job passes --project=default; add independent job in the same workflow for
      --project=squad-practice (20-minute initial ceiling), reusing install/build/preview/report
      steps and distinct artifact name. No positional allowlist: demo/playwright/page.svelte.e2e.ts
      and future non-practice E2E specs must still run. Check bun x playwright test --list
      and each --project=... --list: every spec discovered exactly once across both projects;
      local bun run test runs both. Measure real durations; adjust only with evidence,
      preserving bounded failure reporting and zero retries. No parallel WebGL workers on
      one runner. Do not remove the full browser win required by Linear.
- [ ] Unit/integration tests additionally cover loss with hero down, fallen companion
      returns with full stats on retry, shared bag commit on win/rollback on loss, no
      duplicate result grants and optional smaller squads.
- [ ] Agent acceptance via MCP: execute the automated practice E2E through an available
      MCP runner or inspect the actual CI run and screenshot/report artifacts via GitHub MCP.
      This is the single full-browser victory/replay/reload evidence. Use Browser MCP on a
      running preview for live deployment interaction and visual comparison only at 1600x900
      and 1180x720 against Linear attachment Battle HUD mockup 3 (battle-hud-3-deployment.jpg;
      HTML board 3). Verify centered dark banner, paper opponent card, six portrait/hanzi
      cards and arts/state labels, placed count and Begin, jade dashed cells and gold selection,
      single-row compact readability, clear clickable board, no clipping/overlap, pointer and
      keyboard placement/focus. Inspect automated combat/result captures and geometry checks
      for all ten actors, side colors, active actor, controls, initiative and health markers.
      No second manually driven full win. Evidence in PR comment/CI artifacts, not committed
      screenshots. Chromium web only; no human approval or native-platform acceptance requirement.
- [ ] Run bun run check, bun run lint, bun run test (unit and Playwright), and
      bun run build; fix regressions in existing solo, save, camera, UI and E2E suites.
      Record exact commands, result counts and screenshot comparison evidence in same PR.
      No runtime implementation or test execution is claimed by these planning commits.

## Risks and mitigation

| Risk                                                     | Mitigation                                                                                                     |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Active-fighter refactor breaks solo spar                 | Exact-match solo setup test and existing solo session/journey/E2E regressions before presentation work.        |
| No deterministic win with five disciples                 | Prove a complete stepGame win using real intents and tune authored stats/cells before writing browser tactics. |
| Software WebGL makes browser victory slow or flaky       | Single-viewport win, paused clock and explicit frames, bounded waits, isolated project/job, reuse captures.    |
| Missing source Hanzi TTF blocks required glyphs          | Obtain pinned OFL source before HUD labels, rebuild subset and pass font coverage/hash gate.                   |
| Dense squads or HUD focus make placement/combat unusable | Phase-aware focus and camera tests, three-viewport geometry, dead/compact plates, legal-target snap tests.     |

Keep a single draft PR as required by HPA-1317. Review simulation steps 1–4 first using
small coherent commits and passing focused tests, then scene/HUD and E2E changes in the
same PR. Do not land an intermediate half-feature or require another PR.

## Explicitly deferred

HPA-1312 art, HPA-1313 sound effects, HPA-1314 music, HPA-1318 playback, HPA-1319
manuals/library/loadout UI and HPA-1320 recruitment quests/new map/bandit encounter.
No new framework, save migration, generalized quest system, custom tactical AI, separate
seven-enemy encounter or bespoke 12-fighter presentation. Keep the headless rules generic.
