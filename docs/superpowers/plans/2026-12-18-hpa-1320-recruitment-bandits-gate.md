# HPA-1320 — Recruitment quests and Bandits at the gate (implementation plan)

Design: [specification](../specs/2026-12-18-hpa-1320-recruitment-bandits-gate.md).
Ticket: [HPA-1320](https://linear.app/cwchanap/issue/HPA-1320/recruitment-quests-and-bandits-at-the-gate).
Branch: `jack65786656/hpa-1320-recruitment-quests-and-bandits-at-the`, one draft PR. The first
commit is planning only.

Ground rules:

- Follow AGENTS.md (a symlink to CLAUDE.md).
- Hydrate DVC assets before any build or e2e run (see CLAUDE.md "DVC assets").
- Before any Svelte work, use Svelte MCP `list-sections` and `get-documentation`. Run
  `svelte-autofixer` on every changed `.svelte` file until it reports nothing.
- No new battle rules, archetypes, generated art, sound or font glyphs.
- Every commit leaves `bun run check` green. Each task ends with its focused tests passing.

Scope warning: this is a large ticket. It stays one PR because the ticket says so. The tasks
below are vertical slices, so they can be reviewed one at a time.

## 1. Boards, terrain and battle content

- [ ] In `battle/types.ts` (or `content.ts`), add
      `BattleBoard = { readonly terrain: readonly string[]; readonly origin: Readonly<Cell> }`.
      In `content.ts`, add `SECT_TRAINING_YARD_BOARD`, which wraps the existing terrain and
      origin.
- [ ] Change the yard helpers' optional parameter to
      `board: BattleBoard = SECT_TRAINING_YARD_BOARD`. This applies to
      `sectTrainingYardCellCentre(cell, board)` and `sectTrainingYardCellAt(position, board)`.
      Both use `board.origin` and `board.terrain`. `sectTrainingYardDimensions(terrain)` keeps
      its signature. Calls that pass no board keep their current results.
- [ ] In `grid.ts` `TERRAIN_BY_CHAR`, add `B: 'obstacle'` (thicket dressing) and
      `'=': 'ground'` (bridge dressing). These are renderer hints only.
- [ ] Add `BAMBOO_SHRINE_GROVE_TERRAIN` and `BAMBOO_SHRINE_GROVE_BOARD` with origin
      `{ x: -52.25, z: -14.75 }`. Use this proposal, with row 0 north on the shrine side, and
      adjust thicket cells only if a test below fails:

      ```
      .....#....   bell c5
      ..#.....#.   lanterns c2, c8
      .B......B.
      ....B.....
      ~~~~~~=~~~   stream, bridge c6
      ..B....B..
      ..........
      .T#.T.T.#T   existing bamboo T, lanterns #
      ```

- [ ] Tests in `content.spec.ts`:
  - For every layout prop, tree and `SHRINE_BELL` whose centre falls inside the grove rectangle,
    its cell is `#` (prop or bell) or `T` (tree). Every `#` cell contains such a centre.
  - No building footprint overlaps the board.
  - A breadth-first search over enterable cells shows that the two banks connect only through
    the `=` cell. Removing it disconnects every squad starting cell from every bandit start.
  - `legalAimCells` stops a dart ray at a `B` cell and crosses `~`.
  - The existing yard tests stay green without edits.
- [ ] In `content.ts` and `types.ts` (`InternalArtId`), add the internal art `still_lake_method`:
      "Still Lake Method", maxQi 120, qiRegen 12, gatherBonus 15, damageTakenPercent 100,
      moveBonus 0. Add its entry to `ART_DESCRIPTIONS` in `arts.ts`. Fix any test that counts the
      catalog size.
- [ ] Changes in `squadContent.ts`:
  - Replace `Encounter.terrain` with `board`. Add the optional `fixedAllies?: EncounterPlacements`.
  - In `createEncounterSetup`, use `encounter.deploy ? placements : (encounter.fixedAllies ?? {})`
    and `terrain: encounter.board.terrain`.
  - Extend `EncounterId` with `'shi_spar' | 'tao_pair_spar' | 'bandits_at_the_gate'`.
  - Author `shi_spar`: yard, solo. The enemy has id `shi`, the `DISCIPLES.shi` template and tint,
    cell (5,3), facing W, and the aggressor archetype.
  - Author `tao_pair_spar`: yard, `fixedAllies: { lu: { x: 1, z: 4 } }`. Enemies are `tao`
    (catalog template, marksman, cell (6,3)) and `tao_partner` ("Sparring Partner" / "Partner",
    75/8/12, stone_palm + sect_breathing, aggressor, cell (5,4)).
  - Author `bandits_at_the_gate`: grove, deploy. Starting cells (3,1) (4,1) (5,1) (6,1) (4,2)
    (5,2), with the hero default at (4,1). Seven enemies:
    - `bandit_chief`: "Bandit Chief", 130/10/11, stone_palm + iron_body, guardian with post
      (6,6).
    - `bandit_blade_1` to `bandit_blade_4`: "Bandit Blade" / "Blade n", 85/9/12,
      sect_sword_form + sect_breathing, aggressor, at (3,5) (5,5) (4,6) (8,6).
    - `bandit_archer_1` and `bandit_archer_2`: "Bandit Archer" / "Archer n", 70/8/15,
      willow_darts + flowing_cloud_steps, marksman, at (1,6) (9,5).
    - All seven face N and get distinct tints.
  - Name and objective "Bandits at the Gate" / "Drive the bandits from the shrine grove". Replay
    label "Fight again". The outcome policy is
    `{ grantsQuestReward: false, firstWinRewards: [jade_coin 50, lesser_healing_pill 2, lesser_qi_pill 2, manual_still_lake 1] }`.
  - The other two new encounters use `{ grantsQuestReward: false }`.
- [ ] Add a pure `joinDisciple(roster, discipleId)`. It inserts the catalog entry in catalog order
      and returns an unchanged copy if the disciple is already there. Keep `FULL_ROSTER`, which
      test seeds use.
- [ ] Item changes in `items.ts` and `types.ts`:
  - `ItemKind` gains `'currency'`, and `ItemId` gains `jade_coin` and `manual_still_lake`.
  - Add `ITEM_CATALOG` entries: "Jade Coin" (currency) and "Manual: Still Lake Method" (manual,
    `teachesArtId`).
  - `createHudInventorySnapshot` gains `currency`, filtered by kind.
  - `REWARD_TABLE` is unchanged.
- [ ] Tests in `squadContent.spec.ts`:
  - `createBattle(createEncounterSetup(...))` succeeds for each new encounter, using `FULL_ROSTER`
    and the five-disciple placement.
  - Bandit composition matches the ticket: 1 guardian palm, 4 aggressor sword, 2 marksman darts.
  - `tao_pair_spar` fields the hero and Lu as squad and ignores the passed placements.
  - `joinDisciple` keeps existing slots, keeps catalog order and is idempotent.
- [ ] In `ai.spec.ts`, add a smoke test: from the bandits' opening state, `planBattleTurn`
      returns a legal plan for every bandit. In `ai.perf.spec.ts`, add the bandits opening to the
      opt-in `RUN_AI_BENCH` case.

## 2. Board-aware simulation and runtime

- [ ] Pass the session's encounter board to every production yard-helper call:
  - `battleSession.ts`: `battleShownPosition` and the damage-effect position.
  - `deployment.ts`: enemy `position`, `cursorWorld` and `boardDimensions`. `placementProblem`
    reads `encounter.board.terrain`.
  - `state.ts`: `hudBattle` `cellTag.world`.
  - `createGameRuntime.ts`: pointer `sectTrainingYardCellAt(ground, board)` and the fighter-body
    centre.
  - A grep must show no production call without a board, except yard-only code.
- [ ] Tests:
  - A bandits deployment HUD has enemy positions and a cursor inside the grove rectangle.
  - Combat shown positions for a grove battle equal the grove cell centres.
  - The cell tag world is on the grove.
  - In `createGameRuntime.spec`, a pointer over a grove cell emits that cell while
    `bandits_at_the_gate` is active.

## 3. Quest lines and recruitment

- [ ] Content in `villageContent.ts` and `types.ts`:
  - `VillagerId` gains `junior_sister_mei`, `brother_shi`, `sister_lan` and `brother_tao`.
  - `VillagerContent` gains an optional `discipleId`.
  - Placeholder posts: Mei at (16, 2.5), Shi at (-3.5, 3.5), Lan at (-40.5, -15.5) and Tao at
    (4.6, 2.6). Each gets ambient lines.
  - `QuestTargetId` gains `'practice_dart'`. Add a `PRACTICE_DART` id and name, alongside
    `SHRINE_BELL`.
  - `QuestStep` gains `'collect'` and the optional `points`, `encounterId` and `lines`.
  - The first-day spar step authors `encounterId: 'first_day_spar'`.
  - Add `QUEST_LINES` per the spec table:
    - Chain titles: "Junior Sister Mei's Darts", "Brother Shi's Challenge", "Medicine for Sister
      Lan", "Two Against Two", "Bandits at the Gate".
    - Step titles use only the Hanzi 梅, 石, 岚, 陶 and 敌.
    - Mei's three dart points sit on the west bank, roughly (16.8, -9), (16.8, 9) and (16.8, 16).
- [ ] In `quest.ts`:
  - Add the step-list versions `activeStep`, `advanceSteps` and `normalizeStepProgress`. Keep
    the first-day exports as wrappers.
  - `collect` counts `objectUsed` events for its target up to `points.length`.
  - `battleWon` carries `encounterId` and completes only a battle step with the same id.
  - Add `isQuestLineOpen`, `openQuestLines`, `advanceOpenLines` (with joins and feedback),
    `trackedQuest` (the five-rule order in the spec), `collectPointsRemaining`, and a
    `lineStepFor(state, villagerId)` that returns the open line step targeting that villager.
- [ ] `GameState.questLines: Record<QuestLineId, QuestProgress>`. `createInitialGameState` gains
      a trailing `questLinesProgress` parameter, defaulting to fresh, and clones it.
- [ ] Dialogue: `dialogueLinesFor(progress, villager, lineStep = null)` returns
      `lineStep.lines` when no first-day step targets the villager. `activeDialogueLine` and
      `advanceDialogue` pass `lineStep`. Precedence: first-day, then line step, then practice,
      then ambient.
- [ ] Changes in `state.ts`:
  - `finishDialogue`: when first-day is complete, try `lineStepFor` first. For a `talk` step, call
    `advanceOpenLines(dialogueComplete)`. For a `battle` step, call
    `beginEncounter(step.encounterId)`. Otherwise use the existing practice offer.
  - The first-day `battle` case uses `step.encounterId`.
  - `interactTargets` adds the current point of any open collect step.
  - `handleInteract`: on a `practice_dart`, call `advanceOpenLines(objectUsed)` and show feedback
    "Picked up a practice dart (n/3)".
  - Prompt and `hudInteractTarget` names cover the dart.
  - `updatePrompt` falls back to the tracked step's instruction.
  - `finalizeBattleIfNeeded`: replace `expandRoster` with `joinDisciple(roster, 'lu')`. Pass
    `encounterId` to the first-day `battleWon`. Then call `advanceOpenLines(battleWon)` and set
    `questAdvanced` if anything advanced. First-win rewards stay last.
- [ ] Tests in `quest.spec.ts`, `dialogue.spec.ts` and `state.spec.ts`:
  - A collect step counts in order and completes at three.
  - `battleWon` with the wrong encounter does nothing.
  - Unlock rules:
    - every errand is closed before the first day completes and open after it;
    - an errand closes once its disciple has joined;
    - bandits stay closed at 3 companions and open at 4.
  - Tracked-quest rules, including after a reload, and in dialogue and battle context.
  - Line lines take precedence over practice and ambient lines.
  - First-day victory now joins only Lu. Update the existing `expandRoster` expectations.
- [ ] New headless `simulation/recruitment.journey.spec.ts`, driven only through `stepGame` from a
      seeded first-day-complete state (hero + Lu):
  - **Mei**: talk, pick up three darts in order (out of range does nothing), return. Mei joins
    with her catalog arts. Talking again gives ambient lines.
  - **Shi**: talk to start the solo `shi_spar`, lose, and confirm the errand is still open and
    the roster unchanged. Retry, then win using the `winPractice`-style forced last hit. Shi
    joins.
  - **Lan**: talk to Qin, talk to Lan. Lan joins.
  - **Tao**: talk to start `tao_pair_spar` with the hero and Lu as squad, win, and Tao joins.
  - **Roster**: it never grows without an errand completing.
  - **Bandits**:
    - At 3 companions, Shen gives ambient lines. At 4 he opens the grove deployment, with seven
      enemies and a cap of five.
    - Begin, then lose: no rewards, the line stays open, Retry reopens deployment.
    - Win: the result lists exactly coin ×50, healing ×2, qi ×2 and the manual. The bag gains
      them once. The line completes and Shen gives ambient lines.
    - Replay and win again: rewards are `[]`.
    - Read the new manual: `still_lake_method` becomes known and can be equipped.
  - Round-trip `progressOf` and `loadGameProgress` mid-errand (Mei 2/3) and after bandits, using
    an in-memory `Storage`.

## 4. Save v5

- [ ] Changes in `runtime/save.ts`:
  - The key becomes `cassiopeia.gameProgress.v5`. `GameProgress`, `progressOf`,
    `saveGameProgress` and `loadGameProgress` add `questLines`.
  - Parse every `QUEST_LINES` id with `normalizeStepProgress`. A missing or invalid line falls
    back to fresh progress.
  - The runtime passes `questLines` into `createInitialGameState`.
- [ ] `save.spec.ts`: round trip, missing line, malformed line, a v4-only save loads as fresh.
      Update the existing seeds to v5 with `questLines`.

## 5. HUD projection and components

- [ ] In `types.ts` and `toHudSnapshot`:
  - `HudQuestStep` becomes `{ chainId: 'first_day' | QuestLineId, chainTitle, stepIndex, stepCount, title, instruction }`,
    taken from `trackedQuest`.
  - Add `openQuests: { chainId, chainTitle }[]`, covering the open lines other than the tracked
    one.
  - `objective` is the tracked instruction, or "Village at peace — free roam" when nothing is
    open (keep the substring "free roam").
  - `markerProgress` is the tracked dash or collect count.
  - `questTarget`: gate markers, then the collect point, then the target position.
- [ ] Changes in `labels.ts`:
  - `ITEM_ART`: `jade_coin` maps to the 玉 medallion and `manual_still_lake` to 秘.
  - `ART_ICON.still_lake_method` reuses `battleIcon(BATTLE_ICON_CELLS.sectBreathing)`.
  - `BATTLE_PORTRAITS`:
    - `bandit_chief` uses `villagePortrait(6)`;
    - the blades and archers use `battlePortrait(7)`;
    - `tao_partner` uses `battlePortrait(4)`.
  - Replace `VILLAGER_PORTRAIT_INDEX` with `VILLAGER_PORTRAITS: Record<VillagerId, PortraitCell>`.
    The four disciple villagers reuse their battle cells 0 to 3.
- [ ] Svelte changes, running the autofixer on each:
  - `QuestScroll.svelte`: chain title and dots from `stepCount`, "Step i of n", the duel suffix
    only for the first-day spar, and a compact "Also open" list in the full variant.
  - `DialogueScroll.svelte`: "of n" and the `PortraitCell` portrait using `data-atlas`.
  - Bag in `+page.svelte`: a Coin section with a `bag-currency` test id.
  - Confirm that `BattleResultScroll` renders the coin through `ITEM_ART` and that
    `DeploymentHud` groups 1 Chief, 4 Blades and 2 Archers. Fix only what breaks.
- [ ] Tests:
  - Component specs for `QuestScroll` (errand chain, step count, open list, first-day unchanged),
    `DialogueScroll` (battle-atlas portrait, step count), the bag coin, `BattleResultScroll` with
    the bandit rewards, and `DeploymentHud` with the bandit opponents.
  - `fonts.spec.ts` checks every `QUEST_LINES` step title and the coin medallion against the
    subset. They must pass without regenerating the font.

## 6. Renderer

- [ ] Changes in `createWuxiaScene.ts`:
  - Derive the board frame (centre, width, depth) from the active encounter's board for the
    camera.
  - Build grid lines and edge mist once per distinct board (`Map<BattleBoard, THREE.Group>`).
  - The grove group adds:
    - bamboo clumps on `B` cells, extracting the single-clump builder from `createBamboo`;
    - water planes on `~` cells, using the river material;
    - a plank on `=`, using the village bridge material.
  - Only the active board's group is visible.
  - Deployment, combat tiles, the path and the cursor use the active board.
  - In `renderVillage`, villagers with a `discipleId` show that disciple's actor at their post.
  - Add one small procedural dart mesh per collect point, visible while
    `collectPointsRemaining(state)` contains it.
- [ ] Tests in `createWuxiaScene.spec.ts`:
  - The grove group is visible only during bandits deployment and combat, and the yard group is
    hidden then.
  - Dressing counts equal the `B`, `~` and `=` counts.
  - The four disciple actors are visible at their posts in the village and repositioned in
    battle.
  - Dart meshes hide as they are picked up.
  - The camera centre follows the active board.

## 7. Existing tests and e2e seeds

- [ ] Move every hard-coded v4 seed to the v5 key with `questLines`: `squad-practice.e2e.ts`,
      `arts-scroll.e2e.ts`, `wuxia-mvp.e2e.ts`, `battleAudioProbe.ts`, the runtime specs and the
      HUD fixtures.
- [ ] Seeds that use `FULL_ROSTER` mark `bandits_at_the_gate` complete, so the existing
      "free roam" assertions hold.
- [ ] Update the first-day journeys that expected all six disciples after victory. They now
      expect hero + Lu, and the practice-reward tests seed the roster they need.

## 8. E2E (Chromium Playwright, new `src/routes/recruitment.e2e.ts`)

- [ ] **Test A, recruits Lan.**
  - One-shot v5 seed: first day complete; roster hero, Lu, Mei and Shi; fresh `questLines`.
    The tracked errand is Lan's.
  - Follow the minimap marker (the `walkFramesToPrompt` pattern from `wuxia-mvp.e2e.ts`) to
    Auntie Qin, then advance her lines with E.
  - Assert the scroll shows "Medicine for Sister Lan", step 2 of 2.
  - Follow the marker to Lan at the shrine, talk, and assert the "joined" feedback.
  - Open the arts scroll with U and assert a Lan card.
  - Assert the scroll now tracks "Two Against Two" and lists "Bandits at the Gate" under also
    open.
  - Reload without reseeding. Saved v5 progress keeps Lan in the roster and the Lan line closed,
    and the scroll is unchanged.
  - Attach screenshots: Qin dialogue, the scroll with open errands, Lan at the shrine, the arts
    scroll with Lan.
- [ ] **Test B, opens the bandits on the grove.**
  - One-shot v5 seed: all four recruited; bandits open and tracked; a stock of `jade_coin` in
    the bag.
  - Open the bag and assert the Coin section. Screenshot it.
  - Follow the marker to Elder Shen and talk. The deployment HUD shows "Bandits at the Gate",
    grouped opponents 1 / 4 / 2 and maximum five.
  - Screenshot the grove deployment: stream, bridge, thickets and jade cells.
  - Begin with the hero only. The combat HUD appears. Screenshot it.
  - Assert, by projecting cell centres with `projectWorldToScreen` and the yard-style helpers on
    the grove board, that a jade starting cell and an enemy actor are on screen and inside the
    canvas.
- [ ] Both tests use the existing frame pacing (`page.clock`), reduced motion and the 1600×900
      viewport, and keep the asset-ready waits.

## 9. Docs

- [ ] Update CLAUDE.md:
  - the v5 save key and fields;
  - `QUEST_LINES` and line tracking;
  - `BattleBoard` and the second board;
  - the `B` and `=` dressing characters;
  - the new villagers;
  - the Lu-only first-day join;
  - the coin and currency kind;
  - the second manual and art.
    Keep it terse.

## E2E acceptance criteria (agent-run via MCP, no human steps)

There are no mock-ups on the ticket, so the visual checks are screenshot-based. Everything runs
on desktop Chromium only.

1. **Automated suites.** Run via Bash:
   - `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run build`.
   - `bun x playwright test src/routes/recruitment.e2e.ts src/routes/squad-practice.e2e.ts src/routes/arts-scroll.e2e.ts src/routes/wuxia-mvp.e2e.ts`
     (cloud sessions: follow the CLAUDE.md Playwright workaround and `--trace off`).
   - `bun run test` locally.

   All must pass. The new journey spec covers every errand, the unlock condition, deploy,
   win, loss, one-time rewards and reload.

2. **Recruitment, real app via Playwright MCP.**
   - Start `bun run preview`. Use `browser_navigate` to open it at 1600×900, and seed Test A's
     v5 save with `browser_evaluate` before reload.
   - Drive Qin and then Lan with `browser_press_key`, using the minimap marker for direction.
   - `browser_snapshot` must show the joined feedback. A `browser_evaluate` read of
     `localStorage['cassiopeia.gameProgress.v5']` must show `lan` in `roster`.
   - Reload. The objective chip must read "Two Against Two".
3. **Visual checks with `browser_take_screenshot`, inspected by the agent**, at 1600×900 and
   1180×720:
   - the four disciples standing at their posts with name tags;
   - the dart meshes on the river bank while Mei's errand is active;
   - the quest scroll with a tracked errand and the also-open list, readable and not clipped;
   - the dialogue scroll with a disciple portrait;
   - the bag Coin row with the 玉 medallion;
   - the grove deployment and combat: stream with one bridge, bamboo thickets on `B` cells, grid
     aligned with the lanterns and bell, the five-cap tray, seven grouped opponents, and no HUD
     overlap or horizontal page scroll;
   - the battle result scroll with coin, pills and the manual, from the component screenshot or
     the journey fixture.

   Record intended differences and attach the screenshots to the PR as artifacts, not committed
   binaries.

4. **Persistence.** After step 2's reload, `browser_evaluate` shows that the v5 save has
   `questLines` and the Lan join, and that the v4 key is unused.
