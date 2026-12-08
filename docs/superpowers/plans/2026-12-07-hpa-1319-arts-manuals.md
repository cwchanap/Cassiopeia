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
- [ ] In simulation/types.ts add ArtId, learnedArtIds, seenArtIds and firstWinsClaimed
      to the relevant progress/state types, manual item kind/teachesArtId, and command
      types. In items.ts
      add manual_stone_palm (name Manual: Stone Palm), exclude it from pills, slots,
      equipment and random reward table. Update item parser and snapshot to include
      manuals with count/known/readability. Use the same inventory count source; do not
      store duplicate manual counts in arts.
- [ ] Create simulation/arts.ts and arts.spec.ts: knownArts(roster, learnedArtIds)
      derives catalog starting arts from joined disciples plus learned IDs; isNew is
      known and not seen. Fresh learned list is empty; hero starting arts are seen.
      readManual adds a learned ID and consumes one item; equipArt changes exactly
      the matching slot; inspectArt adds a known ID to seenArtIds. Each rejects
      invalid commands without changing progress. No merge-on-join. Unit cases: fresh
      hero, joining automatically adds unknown starting arts as New without modifying
      learned/seen, enemy/unjoined arts not known, shared art on multiple disciples,
      starting/learned arts persist with no equipped users, unknown/absent/nonmanual/
      already-known read, duplicate read retains extra copy, read never equips, unknown
      art or unjoined disciple rejected, same-art no-op, inspection idempotent.
- [ ] In battle/squadContent.ts extract allyTemplate(entry, items): FighterTemplate from
      createEncounterSetup and reuse it in projection and setup. Add optional
      firstWinRewards to EncounterOutcomePolicy (practice_spar only). Widen rules.ts
      movementBudget's parameter to Pick<BattleFighter, 'agility' | 'internalArtId'>;
      use INTERNAL_ARTS[id].maxQi directly and do not extract another fighter stat
      helper. Preserve hero equipment behavior and formulas. Test projected sheets
      against createEncounterSetup + createBattle for all joined disciples, each
      internal art and relevant hero equipment.
- [ ] Compute frozen MOVE_DIAGRAMS once at module initialization in the simulation
      read model from legalAimCells and affectedCells on an unobstructed board sized
      for max catalog range. Test every move, including single/line/arc shapes, against
      engine output on the same board. No parallel attack-shape table.

## 2. Simulation lifecycle, rewards and persistence

- [ ] Update state.ts createInitialGameState, toHudSnapshot, finish/finalize battle and
      GameState/HudSnapshot types. Preserve existing equipped entries when first-day
      victory expands to the full roster; no arts writes on joins. A fresh hero may open
      the scroll before first-day completion. Add pure state journeys for fresh hero,
      first-day unlock, automatically derived library, and no Stone Palm until read.
- [ ] Replace nullable BattleResult.reward with rewards array in types.ts,
      battleSession.ts, state.ts, BattleResultScroll, all HUD fixtures/test assertions.
      In finalizeBattleIfNeeded keep session.finalized, reconcile victory pill counts,
      run existing first-day quest branch when eligible, and independently process authored
      firstWinRewards if not in top-level firstWinsClaimed; update inventory/claim/result together
      before returning. Preserve quest reward RNG/lastReward semantics, defeat rollback,
      retry/return and practice replay. Test first-day gets usual random reward only,
      practice first win receives one manual, repeat wins (before and after read), defeat,
      repeated ticks and reload cannot regrant. Result array reflects actual grants.
- [ ] Replace GameState.inventoryOpen with overlay: 'bag' | 'arts' | null. Refactor
      processInventoryCommands into an exhaustive switch on GameCommand.type with a
      never default; explicitly handle every existing and new command, leaving
      battleIntent/togglePause with existing owners. Reuse a shared unpaused explore
      mutation gate with command-specific rejection feedback. Route keyboard and HUD
      bag/arts toggles through the same helper: open only in unpaused explore with
      no overlay, toggle off its own overlay, reject the other; close commands close
      only their own overlay. Escape closes current overlay before pause; explicit pause
      closes overlay before pausing. Suppress movement/interact/dash on transitions
      (including same-frame close + interact) and while open; update prompt/feedback.
      Test exclusive overlay, closing wrong overlay is no-op, keyboard/HUD parity,
      focus transitions, explicit pause, stale commands in dialogue, deployment, combat
      playback, result and pause. Existing inventory/dialogue/focus behavior remains.
- [ ] Change runtime/save.ts GAME_SAVE_KEY to v4. Extend GameProgress with top-level
      learnedArtIds, seenArtIds and firstWinsClaimed. Parse required arrays, normalize
      known catalog IDs (dedupe/order, drop unknown), check equipped arts are in
      knownArts, validate claims as catalog EncounterId regardless of reward kind,
      clone arrays and ignore v3. Missing/non-array fields or invalid equipped arts
      reject to fresh progress. Introduce progressOf(state): GameProgress in runtime
      and reuse for initial dirty snapshot, next JSON comparison and saveGameProgress.
      Persist inventory/library/claim/loadout/seen changes in one write, never transient
      overlay or encounter. Update save.spec.ts and runtime specs (including RAF mocks)
      plus all v3 test seeds to valid v4. Test fresh, malformed, unknown IDs,
      normalization, ignored legacy, learned/seen/claimed/loadout round-trip, one
      changed-progress write, no writes for preview alone or rejected commands.

- [ ] Run bun x vitest run src/lib/game/simulation src/lib/game/runtime and fix actual
      regressions before UI work.

## 3. Runtime, input and HUD projection

- [ ] Add toggleArts/closeArts/readManual/equipArt/inspectArt methods to GameRuntime
      using queueCommand. In createInputController.ts add edge-triggered K shortcut and
      toggleArts InputSnapshot field, reset on blur/dispose/snapshot consumption.
      Ensure native focused controls own activation, K is not triggered by text editing,
      and a modal transition clears held gameplay input. Update input controller specs,
      runtime mocks and all InputSnapshot factories. No new global event bus.
- [ ] In toHudSnapshot when overlay is 'arts', emit HudArtsSnapshot with actual joined
      roster cards, current slots and sheets, library grouped by category, practitioners,
      derived New flags, move cards with precomputed MOVE_DIAGRAMS, and per-disciple
      preview sheets for every known internal art (at most 6 x 3 records). Use stable
      catalog order; external changes select move cards without altering stats. Svelte
      only indexes this snapshot and sends commands, no simulation helper imports.
      Test preview matches next battle and cannot mutate roster or inventory.
- [ ] Expose overlay discriminator on HudSnapshot and replace hud/layout.ts bagOpen
      parameter with overlay; derive any inventory isOpen read flag from it. Hide or
      inert underlying controls, anchors, prompt/quest and other overlays as appropriate;
      update layout.spec.ts. Wire +page.svelte snapshot, modal mount/focus capture and
      callbacks. Reuse/generalize the existing bag focus attachment: trap Tab, restore
      prior opener if still connected or scene host, prevent scrim clicks and background
      gameplay. Clear held input via existing controller.clear on overlay transitions.

## 4. Village arts scroll, bag manuals and result scroll

- [ ] Add ArtsScroll.svelte (+ .svelte.spec.ts) under src/lib/hud. Wide paper modal with
      left disciple list, central stats sheet with two current art slots and move cards,
      right library, candidate preview below. Show only joined roster, using existing
      portrait indices and explicit companion Hanzi medallions. No unrecruited cards.
      Use local selected disciple/candidate, Change controls filter relevant library
      category, explicit Equip sends command; selected library row sends inspect.
      Test default hero, changing selected disciple resets candidate, correct slot,
      learned/new badge before inspection, shared-user labels, preview and confirmation,
      absence of unjoined entries, accessibility and close. Keep previews visually distinct
      (dashed cinnabar border) and visible without requiring an equip.
- [ ] Render a compact move diagram using derived cells (actor ink, target cinnabar,
      optional reachable aims muted) with text accessible description; do not claim darts
      strike an entire ray. Use actual qi costs, internal pool/regen/passive and stats.
      Shared styles in hud.css and existing typography/tokens; use responsive column
      scrolling at 1180x720 rather than clipping or shrinking text excessively.
- [ ] Add Arts button and K hint to TechniqueBar.svelte, adjust its existing grid
      for the extra button and update component tests. Add Manuals section in the bag
      in +page.svelte, disabled duplicate Read, feedback, no assign/equip control for
      manuals. Keep an exhaustive Record<ItemId, ItemArt> with explicit atlas-index or
      Hanzi-medallion variants (rename ITEM_ART_INDEX accordingly); map manual to 秘,
      preserve existing atlas indices and update all consumers to branch on descriptor.
      No partial map or silent fallback. Put new Hanzi in labels.ts, add to glyph
      manifest, regenerate subset from AGENTS.md pinned source, and extend fonts.spec.ts
      coverage to include all new labels and medallions. No generated image/SFX.
- [ ] Update BattleResultScroll.svelte to display zero/one/many rewards from array;
      manual row uses 秘 medallion and New art tag when unknown, existing reward row
      for pills/equipment and actual count. Preserve quest label only on real quest
      advancement and existing Return/Retry keyboard focus. Add/update component specs
      for defeat/no reward, first-day reward, manual, mixed rewards and focus behavior.
- [ ] Run Svelte autofixer on changed Svelte components, bun run check, focused client
      tests, and bun run lint. Update AGENTS.md architecture/save/shortcut notes.

## 5. End-to-end and automated acceptance

- [ ] Test A: extend existing src/routes/squad-practice.e2e.ts, without another expensive
      full-browser victory. One-shot valid v4 completed-quest save with full roster,
      empty learnedArtIds, hero starting seen arts, no manual, empty firstWinsClaimed.
      Preserve HPA-1317 five-fighter deployment, tactic win and visual checks; if costs
      change the tactic share the verified replacement with the headless squad journey.
      Confirm actual victory result row Manual: Stone Palm, no quest advancement,
      inventory count = 1 and practice_spar claim persisted; return to village and
      confirm actual bag row. Capture result at 1600x900 and 1180x720.
- [ ] Test B: new src/routes/arts-scroll.e2e.ts starts from a separate valid one-shot v4
      completed-quest seed representing the actual post-win progress from A (one manual
      in bag, practice_spar in firstWinsClaimed, no Stone Palm in learned or seen,
      legal default loadouts). Guard seed against reapplying after reload. Open bag,
      read manual and verify count disappears. Open Arts by K and button; verify focus,
      Escape closes without pause, no movement or inventory behind it. Capture New flag
      before selection and preview before equip; ensure current sword slot unchanged.
      Equip Stone Palm, then reload and verify learned/seen, derived library, claim and
      loadout persisted. Verify shared users and internal preview in component/headless
      tests. Capture arts scroll screenshots at both reference sizes.
- [ ] Continue B via real controls: start practice, deploy hero with Stone Palm
      (other fighters as needed), verify roster card reflects loadout. Action bar has
      Palm Strike/0, Iron Palm/12, Stone Breaker/35. Move into legal adjacent range and
      execute Palm Strike; assert target HP decreases and presentation advances.
      Stop after the move resolves; no second full victory required. Headless journey
      exercises award-to-use and duplicate reward, replay before/after reading, defeat,
      reload, guard bypass, qi spending. No forced completion, live state mutation or
      test hooks beyond initial one-shot seeds and existing clock controls.
- [ ] Browser/Playwright MCP functional acceptance: drive the targeted B journey on
      real Chromium (or execute that real browser test through MCP where supported);
      verify manual reading, preview/equip, reload, deployment and attack, keyboard
      focus and screenshot states. Do not re-drive the expensive A full victory or
      duplicate/replay checks through MCP; use automated A and headless evidence.
      Compare actual screenshots against Linear battle-hud-4-victory.jpg and
      battle-hud-5-arts.jpg at 1600x900 and verify readability at 1180x720. Check
      proportions, paper/ink styling, move grids, New tag, selection/preview, stat
      strip, close/equip and return controls. Note deliberate differences: joined
      roster only, actual stats/costs, no extra pill or quest reward, badge clears
      after inspection, medallions until HPA-1312. Attach screenshots as CI/PR
      artifacts and summarize functional MCP and visual evidence in the PR, not
      binary files in git. Single web platform is sufficient.

- [ ] Run bun run check, bun run lint, bun run test and bun run build; verify all pass,
      including existing first-day, squad, deployment, input/focus and save regressions.
      MCP acceptance plus automated tests are required before marking this PR ready;
      no human acceptance criterion. No separate PRs or unrelated architecture changes.
