# HPA-1319 — Arts, manuals and the arts scroll (implementation plan)

Design: [HPA-1319 specification](../specs/2026-12-07-hpa-1319-arts-manuals.md).
Ticket: [HPA-1319](https://linear.app/cwchanap/issue/HPA-1319/arts-manuals-and-the-arts-scroll).
All implementation and tests land in this single draft PR. The initial commits are planning
only. No asset generation or recruitment work. Follow AGENTS.md; use Svelte MCP
list-sections/get-documentation before Svelte work and autofixer on changed Svelte files.

## 1. Content and pure progression

- [ ] In battle/content.ts update existing mountain_palm display name to Iron Palm, qi cost
      12, stone_breaker cost 35; retain IDs, damage, single adjacent targeting and guard
      bypass. Add exact catalog and damage/qi/guard tests in battle/content.spec.ts,
      attacks.spec.ts and forecast.spec.ts as applicable. Run AI and squad journeys now;
      if existing practice tactic is no longer legal/winning, reauthor only its explicit
      public-control steps in practiceTactic.ts and prove the new tactic in the headless
      squad journey. Do not change AI weights or enemy stats to make a fixture pass.
- [ ] In simulation/types.ts add ArtId, ArtsProgress (knownArtIds, unseenArtIds,
      claimedManualRewards), manual item kind/teachesArtId, and command types. In items.ts
      add manual_stone_palm (name Manual: Stone Palm), exclude it from pills, slots,
      equipment and random reward table. Update item parser and snapshot to include
      manuals with count/known/readability. Use the same inventory count source; do not
      store duplicate manual counts in arts.
- [ ] Create simulation/arts.ts and arts.spec.ts: create/clone/parse arts progress with
      valid unique catalog IDs, unseen subset, valid claims tied to configured first-win
      rewards and canonical ordering; merge starting arts for new members only, preserving
      existing loadout and library; readManual and equipArt return acceptance/feedback
      and leave all progression unchanged on rejection; inspectArt only removes the
      specified unseen ID. Require joined disciple and known art; update just the
      matching external/internal slot. Unit cases: default hero, starting art merge,
      shared art on multiple disciples, learned art survives no equipped users,
      unknown/absent/nonmanual/already-known read, duplicate read retains extra copy,
      read never equips, unknown/wrong-kind art or unjoined disciple rejected, same-art
      no-op, inspection idempotent. Test parse rejects roster/library inconsistencies.
- [ ] In battle/squadContent.ts factor existing roster-to-ally template derivation and
      add optional firstWinRewards to EncounterOutcomePolicy (practice_spar only).
      battle/rules.ts may expose a small pure stat helper used by both createFighter and
      arts sheet; preserve maxQi, moveBudget, hero equipment behavior and current battle
      formulas. Add tests comparing projected sheet to actual createEncounterSetup +
      createBattle for all joined disciples, each internal art and relevant hero equipment.
      Use legalAimCells and affectedCells to construct north-facing illustrative grid data
      for every MOVES entry; prove range, single target, line and arc diagrams match engine
      output on the same unobstructed board. No parallel attack-shape table.

## 2. Simulation lifecycle, rewards and persistence

- [ ] Update state.ts createInitialGameState, toHudSnapshot, finish/finalize battle and
      GameState/HudSnapshot types. Merge new roster starting arts when first-day victory
      unlocks companions; preserve hero/current equipped entries. A fresh hero may open
      the scroll even before first-day completion. Add pure state journeys for fresh hero,
      first-day unlock, valid joined library, and no Stone Palm until a manual is read.
- [ ] Replace nullable BattleResult.reward with rewards array in types.ts,
      battleSession.ts, state.ts, BattleResultScroll, all HUD fixtures/test assertions.
      In finalizeBattleIfNeeded keep session.finalized, reconcile victory pill counts,
      run existing first-day quest branch when eligible, and independently process authored
      firstWinRewards if not persistently claimed; update inventory/claim/result together
      before returning. Preserve quest reward RNG/lastReward semantics, defeat rollback,
      retry/return and practice replay. Test first-day gets usual random reward only,
      practice first win receives one manual, repeat wins (before and after read), defeat,
      repeated ticks and reload cannot regrant. Result array reflects actual grants.
- [ ] Add a dedicated arts command reducer or an explicit branch in the existing
      processInventoryCommands dispatcher; ensure the existing equip/quick-slot fallback
      cannot process a new command type. Gate read/equip/inspect to unpaused explore,
      independently of UI. Open/close Arts only in explore, reject opening Bag while Arts
      owns focus and vice versa, Escape closes top overlay before pause, explicit pause
      must not coexist with Arts. Suppress movement/interact/dash on overlay transitions
      and while open (including a same-frame close + interact); update prompt/feedback.
      Test stale commands in dialogue, deployment, combat playback, result and pause
      cannot mutate progress. Existing bag/dialogue/focus behavior remains intact.
- [ ] Change runtime/save.ts GAME_SAVE_KEY to v4. Extend GameProgress with arts and
      clone/parse it with roster, validate cross-invariants, ignore v3 without migration.
      Extend createGameRuntime.ts initial state and both dirty/save payloads. Persist claim
      and item/library/loadout changes together, including unseen changes; never persist
      transient menu or encounter. Update save.spec.ts and runtime specs (including RAF
      mocks) plus all hardcoded v3 seeds in route and simulation journeys to v4. Test
      fresh, malformed, legacy ignored, unseen/known/claimed/loadout round-trip, exactly
      one changed-progress write and no writes for previews or rejected commands.
- [ ] Run bun x vitest run src/lib/game/simulation src/lib/game/runtime and fix actual
      regressions before UI work.

## 3. Runtime, input and HUD projection

- [ ] Add toggleArts/closeArts/readManual/equipArt/inspectArt methods to GameRuntime
      using queueCommand. In createInputController.ts add edge-triggered K shortcut and
      toggleArts InputSnapshot field, reset on blur/dispose/snapshot consumption.
      Ensure native focused controls own activation, K is not triggered by text editing,
      and a modal transition clears held gameplay input. Update input controller specs,
      runtime mocks and all InputSnapshot factories. No new global event bus.
- [ ] Expose HudArtsSnapshot containing actual joined identities, current slots, stats,
      known library grouped by category, who practises each art, unseen status, plus
      preview data. Use existing battle art catalog and shared stat/grid helper, stable
      ordering and plain JSON. Precompute per joined disciple per known art previews or
      derive through a pure projection; choose the small existing-catalog projection, no
      global store/caches. Test selection (including internal change) can never mutate
      roster or inventory and preview matches next battle. No changes to Three.js.
- [ ] Update hud/layout.ts to account for artsOpen: no world anchors, prompt/quest,
      interactive technique bar, bag or pause overlays behind an open scroll; extend
      layout.spec.ts. Wire +page.svelte's snapshot, modal mount/focus capture and callbacks.
      Reuse bag's existing focus attachment; trap Tab, restore prior opener if still
      connected or scene host, prevent scrim clicks and background gameplay. Make the
      bag/arts open state mutually exclusive at both simulation and view boundaries.

## 4. Village arts scroll, bag manuals and result scroll

- [ ] Add ArtsScroll.svelte (+ .svelte.spec.ts) under src/lib/hud. Wide paper modal with
      left disciple list, central stats sheet with two current art slots and move cards,
      right library, candidate preview below. Use real joined roster, reuse portrait
      indices/hanzi fallback for companions, optionally render disabled unrecruited
      catalog entries as in mockup; never list unjoined members as practising an art.
      Use local selected disciple/candidate, Change controls filter relevant library
      category, explicit Equip sends command; selected library row sends inspect.
      Test default hero, changing selected disciple resets candidate, correct slot,
      learned/new badge before inspection, shared-user labels, preview and confirmation,
      disabled unjoined entries, accessibility and close. Keep previews visually distinct
      (dashed cinnabar border) and visible without requiring an equip.
- [ ] Render a compact move diagram using derived cells (actor ink, target cinnabar,
      optional reachable aims muted) with text accessible description; do not claim darts
      strike an entire ray. Use actual qi costs, internal pool/regen/passive and stats.
      Shared styles in hud.css and existing typography/tokens; use responsive column
      scrolling at 1180x720 rather than clipping or shrinking text excessively.
- [ ] Add Arts button and K hint to TechniqueBar.svelte, adjust its existing grid
      for the extra button and update component tests. Add Manuals section in the bag
      in +page.svelte, disabled duplicate Read, feedback, no assign/equip control for
      manuals. Reuse existing item art/fallback: update ITEM_ART_INDEX consumers to handle
      manual explicitly (or use partial mapping with safe fallbacks); never display the
      wrong atlas sprite or undefined CSS position. Add required Hanzi to glyph manifest
      and regenerate subset using AGENTS.md documented pinned source, update fonts.spec.ts
      artifacts. No generated image/SFX.
- [ ] Update BattleResultScroll.svelte to display zero/one/many rewards from array;
      manual row uses 秘 medallion and New art tag when unknown, existing reward row
      for pills/equipment and actual count. Preserve quest label only on real quest
      advancement and existing Return/Retry keyboard focus. Add/update component specs
      for defeat/no reward, first-day reward, manual, mixed rewards and focus behavior.
- [ ] Run Svelte autofixer on changed Svelte components, bun run check, focused client
      tests, and bun run lint. Update AGENTS.md architecture/save/shortcut notes.

## 5. End-to-end and automated acceptance

- [ ] Extend existing src/routes/squad-practice.e2e.ts instead of duplicating its expensive
      full-browser victory. Start from a valid v4 completed-quest save with the full
      roster, known starting arts only, no manual and no claim (seed once, never repair
      on reload). Preserve the HPA-1317 five-fighter deployment, tactic win and visual
      checks. If costs change the tactic, share the newly verified tactic with the
      headless squad journey. Confirm victory result row is Manual: Stone Palm (not
      quest advanced), and actual bag count = 1. Capture result at both reference sizes.
- [ ] Return to village using public button/keyboard; open bag, read manual, verify count
      disappears and library New appears. Open Arts by K and button, verify modal focus,
      Escape closes without pausing, no movement or inventory behind it. Select hero
      and Stone Palm, capture preview without equipping, verify current sword slot
      unchanged; Equip then check new slot. Equip a second disciple or exercise internal
      art via component/headless test; assert the relevant shared-users and preview stats.
      Reload using the existing one-shot guard and check library, seen state, claim and
      equipped slot persist. Check both 1600x900 and 1180x720 screenshots with current
      and preview states (include unread state before selecting). Preserve existing
      real-board camera/viewport checks; only use existing documented clock controls.
- [ ] Via public controls start practice again, deploy hero with Stone Palm (and others
      as needed), confirm roster card reflects loadout, battle action bar contains Palm
      Strike/0, Iron Palm/12, Stone Breaker/35 with current enabled state. Use legal
      adjacent move/target and actually attack with Palm Strike; assert target health
      decreases and presentation advances. No artificial battle completion, mutation of
      live state or test hooks; existing pure engine tests cover precise guard bypass,
      qi spending and replay/defeat/reload no second reward. The e2e can stop after the
      new move resolves; avoid requiring a second full browser victory when the headless
      journey already verifies replay reward invariants.
- [ ] Execute the real Chromium browser journey through browser/Playwright MCP (drive
      actual UI, use existing deterministic regression test and public DOM selectors;
      no state-injecting shortcut other than initial one-shot fixture). Capture and
      compare actual result and arts scroll against the Linear attached mockups
      battle-hud-4-victory.jpg and battle-hud-5-arts.jpg at 1600x900, and verify
      readable/no-clipping layouts at 1180x720. Check column proportions, paper/ink
      styling, move mini-grids, New tag, selection/preview, stat strip, close/equip
      and return controls. Note deliberate differences: full six roster, actual stats
      (not mockup illustrative costs except explicit Stone Palm values), no extra pill
      or quest reward, badge clears after inspection, medallions until HPA-1312.
      Attach screenshots as CI/PR artifacts and summarize visual comparison and e2e
      evidence in the PR, not binary files in git. Single web platform is sufficient.
- [ ] Run bun run check, bun run lint, bun run test and bun run build; verify all pass,
      including existing first-day, squad, deployment, input/focus and save regressions.
      MCP acceptance plus automated tests are required before marking this PR ready;
      no human acceptance criterion. No separate PRs or unrelated architecture changes.
