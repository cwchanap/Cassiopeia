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
- Every commit leaves `bun run check` and the unit suites green. A task that changes a type or
  contract also updates every consumer, fixture and test of it in the same task, including the
  exhaustive `Record` maps in `hud/labels.ts`.
- E2E files change in the task that changes what they assert. Run the affected e2e files at the
  end of Tasks 3, 4 and 5.

Scope warning: this is a large ticket. It stays one PR because the ticket says so. The tasks
below are vertical slices, so they can be reviewed one at a time.

## 1. Boards: the contract change and every caller

- [ ] In `battle/types.ts` (or `content.ts`), add
      `BattleBoard = { readonly terrain: readonly string[]; readonly origin: Readonly<Cell> }`.
      In `content.ts`, add `SECT_TRAINING_YARD_BOARD`, which wraps the existing terrain and
      origin.
- [ ] Make the board a **required** parameter, with no default, so a missed call site fails
      `check`: `sectTrainingYardCellCentre(cell, board)` and `sectTrainingYardCellAt(position, board)`.
      Both use `board.origin` and `board.terrain`. `sectTrainingYardDimensions(terrain)` keeps
      its signature.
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

- [ ] Replace `Encounter.terrain` with `board`. The two existing encounters use
      `SECT_TRAINING_YARD_BOARD`. Move these consumers in the same commit:
  - `deployment.ts:297` (`placementProblem`) and `:359` (`boardDimensions`) read
    `encounter.board.terrain`;
  - `battle/squadContent.spec.ts:264,363,405,449` assert on `board`;
  - `battle/content.spec.ts:336,357,364` pass `{ terrain: ['......', '......'], origin: SECT_TRAINING_YARD_ORIGIN }`
    in place of the raw arrays. The other yard tests pass `SECT_TRAINING_YARD_BOARD` and keep
    their expected values.
- [ ] Pass the session's encounter board to every production call:
  - `battleSession.ts`: `battleShownPosition` and the damage-effect position.
  - `deployment.ts`: enemy `position` and `cursorWorld`.
  - `state.ts`: `hudBattle` `cellTag.world`.
  - `createGameRuntime.ts`: pointer `sectTrainingYardCellAt(ground, board)` and the fighter-body
    centre.
  - `createWuxiaScene.ts`: the deployment cursor, jade cells, rings, path and combat tiles.
- [ ] Renderer camera framing. Replace the yard-only `BOARD_CENTRE`, `BOARD_WIDTH` and
      `BOARD_DEPTH` constants (`createWuxiaScene.ts:86–92`) with a `boardFrame(board)` helper
      that returns `{ centre, width, depth }`. Use it, fed from the active encounter's board, in
      the `renderDeployment` and `renderCombat` fallbacks (`:403`, `:411`) and in the battle
      camera pose (`:272–286`). `camera.ts` already accepts any frame.
- [ ] Renderer tiles. `createBattleOverlay` (`createWuxiaScene.ts:622–633`) allocates 64 tiles
      and `updateCombatOverlay` (`:872–879`) indexes with the yard's eight-column stride, so
      grove (9,5) would alias (1,6). Allocate highlight tiles per distinct encounter board from
      that board's dimensions, and index the active board's tiles with its own column count.
- [ ] Tests in `content.spec.ts`:
  - For every layout prop, tree and `SHRINE_BELL` whose centre falls inside the grove rectangle,
    its cell is `#` (prop or bell) or `T` (tree). Every `#` cell contains such a centre.
  - No building footprint overlaps the board.
  - A breadth-first search over enterable cells shows that the two banks connect only through
    the `=` cell. Removing it disconnects every squad starting cell from every bandit start.
  - `legalAimCells` stops a dart ray at a `B` cell and crosses `~`.
- [ ] A grep shows no yard-helper call without a board, and no production call that passes
      `SECT_TRAINING_YARD_BOARD` where a session board is available.

## 2. Battle content, art, items and AI

- [ ] In `content.ts` and `types.ts` (`InternalArtId`), add the internal art `still_lake_method`:
      "Still Lake Method", maxQi 120, qiRegen 12, gatherBonus 15, damageTakenPercent 100,
      moveBonus 0. In the same commit, add its entry to `ART_DESCRIPTIONS` in `arts.ts` and
      `ART_ICON.still_lake_method` (reuse `battleIcon(BATTLE_ICON_CELLS.sectBreathing)`) in
      `labels.ts`. Fix any test that counts the catalog size.
- [ ] Item changes in `items.ts` and `types.ts`, with `labels.ts` in the same commit:
  - `ItemKind` gains `'currency'`, and `ItemId` gains `jade_coin` and `manual_still_lake`.
  - Add `ITEM_CATALOG` entries: "Jade Coin" (currency) and "Manual: Still Lake Method" (manual,
    `teachesArtId`).
  - `ITEM_ART`: `jade_coin` maps to the 玉 medallion. `manual_still_lake` reuses the painted
    manual icon, `atlasArt(battleIcon(BATTLE_ICON_CELLS.manual))`, like `manual_stone_palm`.
  - `createHudInventorySnapshot` gains `currency`, filtered by kind.
  - `REWARD_TABLE` is unchanged.
- [ ] Changes in `squadContent.ts`:
  - Add the optional `fixedAllies?: EncounterPlacements` and a required `hanzi` (切磋 for the
    spars, 敌 for the bandits) to `Encounter`.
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
  - In the same commit, `BATTLE_PORTRAITS` in `labels.ts`:
    - `bandit_chief` uses `villagePortrait(6)`;
    - the blades and archers use `battlePortrait(7)`;
    - `tao_partner` uses `battlePortrait(4)`.
- [ ] Add a pure `joinDisciple(roster, discipleId)`. It inserts the catalog entry in catalog order
      and returns an unchanged copy if the disciple is already there. Keep `FULL_ROSTER`, which
      test seeds use.
- [ ] Tests in `squadContent.spec.ts`:
  - `createBattle(createEncounterSetup(...))` succeeds for each new encounter, using `FULL_ROSTER`
    and the five-disciple placement.
  - Bandit composition matches the ticket: 1 guardian palm, 4 aggressor sword, 2 marksman darts.
  - `tao_pair_spar` fields the hero and Lu as squad and ignores the passed placements.
  - `joinDisciple` keeps existing slots, keeps catalog order and is idempotent.
- [ ] AI checks on the public engine, in the style of `battle/ai.journey.spec.ts:313–339`. Drive
      actual turns: the active fighter plans with `planBattleTurn`, only the first command is
      applied, then it replans, as `battleSession.ts:563–578` does. Planning every bandit from
      the opening state is not a valid check. The hero acts first, and `ai.ts:97–106` returns
      `[]` for every inactive actor.
  - **First turns.** Each bandit's first real turn yields an accepted command.
  - **Full legal win.** Hero (4,1), Lu (3,1), Mei (5,1), Shi (6,1), Tao (4,2), all facing E.
    Starter gear, Willow Darts on all five, Iron Body on the first four and Tao's default
    internal art. The hero is a Guardian posted at (4,1) and the other four are Marksmen. No
    pills. The battle ends in victory (the design probe won in round 27).
  - **Full legal loss.** Same cells with catalog arts, Marksman for the dart users and Aggressor
    for the rest. The battle ends in defeat (probe: round 4).
  - All three bound the run with a planned-turn limit and use the authored bandit profiles. If
    content changes break the win, retune the squad config before the bandits.
  - In `ai.perf.spec.ts`, add the bandits opening to the opt-in `RUN_AI_BENCH` case.
- [ ] Grove board-aware tests, now that `bandits_at_the_gate` exists:
  - A bandits deployment HUD has enemy positions and a cursor inside the grove rectangle.
  - Combat shown positions for a grove battle equal the grove cell centres.
  - The cell tag world is on the grove.
  - In `createGameRuntime.spec`, a pointer over a grove cell emits that cell while
    `bandits_at_the_gate` is active.
  - In `createWuxiaScene.spec.ts`, highlighting grove (9,5) and (1,6) shows two different tiles
    at those cells' centres, each one alone and then both together.
  - In `createWuxiaScene.spec.ts`, the camera centre follows the active board: the grove centre
    during a bandits deployment, the yard centre during a yard spar.

## 3. Quest lines and recruitment

- [ ] Content in `villageContent.ts` and `types.ts`:
  - `VillagerId` gains `junior_sister_mei`, `brother_shi`, `sister_lan` and `brother_tao`.
  - `VillagerContent` gains an optional `discipleId`.
  - Placeholder posts: Mei at (16, 2.5), Shi at (-3.5, 3.5), Lan at (-40.5, -15.5) and Tao at
    (4.6, 2.6). Each gets ambient lines.
  - `InteractTargetId` gains `'practice_dart'`, so `QuestTargetId` includes it. Add a
    `PRACTICE_DART` id and name, alongside `SHRINE_BELL`.
  - `QuestStep` gains `'collect'` and the optional `points`, `encounterId` and `lines`.
  - The first-day spar step authors `encounterId: 'first_day_spar'`.
  - Add `QUEST_LINES` per the spec table:
    - Chain titles: "Junior Sister Mei's Darts", "Brother Shi's Challenge", "Medicine for Sister
      Lan", "Two Against Two", "Bandits at the Gate".
    - Step titles use only the Hanzi 梅, 石, 岚, 陶 and 敌.
    - Mei's three dart points sit on the west bank, roughly (16.8, -9), (16.8, 9) and (16.8, 16).
- [ ] In the same commit, replace `VILLAGER_PORTRAIT_INDEX` in `labels.ts` with
      `VILLAGER_PORTRAITS: Record<VillagerId, PortraitCell>`. The four disciple villagers reuse
      their battle cells 0 to 3. `DialogueScroll.svelte` draws the `PortraitCell` through
      `data-atlas` (run the autofixer).
- [ ] In `interaction.ts`:
  - `interactTargets` adds the current point of any open collect step.
  - `nearestVillager` selects from `VILLAGERS` directly, not from "every target that is not the
    bell". Otherwise a nearby dart reaches `getVillager` and throws.
  - `interaction.spec.ts`: at the current dart, the nearest interaction is the dart and the
    nearest villager is null. The five-villager assertion at `:72–82` becomes nine.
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
  - `handleInteract`: on a `practice_dart`, call `advanceOpenLines(objectUsed)` and show feedback
    "Picked up a practice dart (n/3)".
  - Prompt and `hudInteractTarget` names cover the dart.
  - `updatePrompt` falls back to the tracked step's instruction.
  - `finalizeBattleIfNeeded`: replace `expandRoster` with `joinDisciple(roster, 'lu')`. Pass
    `encounterId` to the first-day `battleWon`. Then call `advanceOpenLines(battleWon)` and set
    `questAdvanced` if anything advanced. First-win rewards stay last.
  - `BattleResult` (`types.ts:265–272`) gains an optional `joinedName`. On a battle win, set it
    from the join `advanceOpenLines` returns, and post no toast. The toast is hidden while the
    result is open (`layout.ts:52`, `+page.svelte:64–66`) and its timer runs out behind the
    scroll.
- [ ] Tests in `quest.spec.ts`, `dialogue.spec.ts` and `state.spec.ts`:
  - A collect step counts in order and completes at three.
  - `battleWon` with the wrong encounter does nothing.
  - Unlock rules:
    - every errand is closed before the first day completes and open after it;
    - an errand closes once its disciple has joined;
    - bandits stay closed at 3 companions and open at 4.
  - Tracked-quest rules in dialogue and battle context.
  - Line lines take precedence over practice and ambient lines.
  - First-day victory now joins only Lu. Update the existing `expandRoster` expectations.
  - Content invariants in `quest.spec.ts` and `world.spec.ts`:
    - no villager is the talk or battle target of two `QUEST_LINES`;
    - every `battle` step has an `encounterId`, and every `collect` step has non-empty
      `points`;
    - every villager post and dart point passes `canStandAt`. The proposed coordinates were
      probed and all pass.
- [ ] Earned post-spar journey in `wuxia-mvp.e2e.ts:898–929`: the saved roster and the deployment
      cards are hero + Lu, not `FULL_ROSTER`. Its objective assertions change in Task 5.
- [ ] New headless `simulation/recruitment.journey.spec.ts`, driven only through `stepGame` from a
      seeded first-day-complete state (hero + Lu). Forced finishes are fine here; Task 2 owns the
      legal win.
  - **Mei**: talk, pick up three darts in order (out of range does nothing), return. Mei joins
    with her catalog arts. Talking again gives ambient lines.
  - **Shi**: talk to start the solo `shi_spar`, lose, and confirm the errand is still open and
    the roster unchanged. Retry, then win using the `winPractice`-style forced last hit. Shi
    joins, and the result has `joinedName: 'Brother Shi'`.
  - **Lan**: talk to Qin, talk to Lan. Lan joins.
  - **Tao**: talk to start `tao_pair_spar` with the hero and Lu as squad, win, and Tao joins,
    with `joinedName` set on the result.
  - **Roster**: it never grows without an errand completing.
  - **Bandits**:
    - At 3 companions, Shen gives ambient lines. At 4 he opens the grove deployment, with seven
      enemies and a cap of five.
    - Begin, then lose: no rewards, the line stays open, Retry reopens deployment.
    - Win: the result lists exactly coin ×50, healing ×2, qi ×2 and the manual. The bag gains
      them once. The line completes and Shen gives ambient lines.
    - Replay and win again: rewards are `[]`.
    - Read the new manual: `still_lake_method` becomes known and can be equipped.

## 4. Save v5

- [ ] Changes in `runtime/save.ts`:
  - The key becomes `cassiopeia.gameProgress.v5`. `GameProgress`, `progressOf`,
    `saveGameProgress` and `loadGameProgress` add `questLines`.
  - Parse every `QUEST_LINES` id with `normalizeStepProgress`. A missing or invalid line falls
    back to fresh progress.
  - The runtime passes `questLines` into `createInitialGameState`.
- [ ] `save.spec.ts`: round trip, missing line, malformed line, a v4-only save loads as fresh.
- [ ] In the same commit, move every hard-coded v4 seed and read to the v5 key with `questLines`:
      `squad-practice.e2e.ts`, `arts-scroll.e2e.ts`, `wuxia-mvp.e2e.ts` (including the earned
      journey's `localStorage` read), `battleAudioProbe.ts`, the runtime specs and the HUD
      fixtures. Seeds that use `FULL_ROSTER` mark `bandits_at_the_gate` complete.
- [ ] Extend `recruitment.journey.spec.ts`: round-trip `progressOf` and `loadGameProgress`
      mid-errand (Mei 2/3) and after the bandits, using an in-memory `Storage`. The tracked quest
      is the same after the reload.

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
  - The HUD battle snapshot (`state.ts:641–643`) projects the encounter `name` and `hanzi`
    beside `objective`.
- [ ] Neutral battle copy, in shared strings:
  - `BattleHud.svelte:42` aria label "Battle controls". The objective eyebrow (`:61`) shows
    `{battle.hanzi} {battle.name}` in place of "切磋 Spar".
  - `BattleForecast.svelte:16–21`: "The counter ends the battle" and "This attack ends the
    battle".
  - `BattleResultScroll.svelte:124`: "Battle victory" and "Battle defeat".
  - `+page.svelte:99` mode label "Battle". `+page.svelte:416–418` fallback "The battle needs more
    room", with the battle glyph from the snapshot.
  - `state.ts:727`: "The battle is over."
  - Update the existing assertions on these strings in the same commit.
- [ ] Svelte changes, running the autofixer on each:
  - `QuestScroll.svelte`: chain title and dots from `stepCount`, "Step i of n", the duel suffix
    only for the first-day spar, and a compact "Also open" list in the full variant.
  - `DialogueScroll.svelte`: "of n".
  - Bag in `+page.svelte`: a Coin section with a `bag-currency` test id.
  - `BattleResultScroll.svelte:153–155`: when `result.joinedName` is set, show "{name} joined the
    squad" beside "Objective complete".
  - Confirm that `BattleResultScroll` renders the coin through `ITEM_ART` and that
    `DeploymentHud` groups 1 Chief, 4 Blades and 2 Archers. Fix only what breaks.
- [ ] Earned post-spar journey in `wuxia-mvp.e2e.ts:874–880,898–929`: with hero + Lu, the
      objective chip tracks Mei's errand on Return, after the reload and after exiting practice,
      in place of "free roam".
- [ ] Tests:
  - Component specs for `QuestScroll` (errand chain, step count, open list, first-day unchanged),
    `DialogueScroll` (battle-atlas portrait, step count), the bag coin, `BattleResultScroll` with
    the bandit rewards and its accessible name, `BattleResultScroll` with a join line,
    `BattleHud` with the bandit heading, and
    `DeploymentHud` with the bandit opponents.
  - `fonts.spec.ts` checks every `QUEST_LINES` step title, every `Encounter.hanzi` and the coin
    medallion against the subset. They must pass without regenerating the font.

## 6. Renderer

- [ ] Changes in `createWuxiaScene.ts` (camera framing, tiles, cursor, jade and path already
      follow the board from Task 1):
  - Build grid lines and edge mist once per distinct board (`Map<BattleBoard, THREE.Group>`).
  - The grove group adds:
    - bamboo clumps on `B` cells, extracting the single-clump builder from `createBamboo`;
    - water planes on `~` cells, using the river material;
    - a plank on `=`, using the village bridge material.
  - Only the active board's group is visible.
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

## 7. E2E (Chromium Playwright, new `src/routes/recruitment.e2e.ts`)

- [ ] `world.spec.ts`: in the style of the shrine-frontage test (`:76–94`), `moveThroughWorld`
      from Qin's post reaches Lan's post through `(0, -9.5)`, `(0, 8.5)`, `(-44, 8.5)`,
      `(-44, -9)`, `SHRINE_BELL.position` and Lan's post. A direct walk stops near x = −27.3.
- [ ] **Test A, recruits Lan.**
  - One-shot v5 seed: first day complete; roster hero, Lu, Mei and Shi; fresh `questLines`.
    The tracked errand is Lan's.
  - Follow the minimap marker (the `walkFramesToPrompt` pattern from `wuxia-mvp.e2e.ts`) to
    Auntie Qin, then advance her lines with E.
  - Assert the scroll shows "Medicine for Sister Lan", step 2 of 2, and that the minimap shows
    `map-rim-target` (Lan is more than 20 m away), not `map-target`.
  - Walk the waypoints from the `world.spec.ts` route, steering with the `readPlayerPosition`
    minimap inversion (`wuxia-mvp.e2e.ts:555–578`), which reads both marker states. On approach,
    assert `map-target` replaces the rim pointer, then Lan's prompt. Talk, and assert the
    "joined" feedback.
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
  - **During deployment**, select a disciple card and click a projected jade grove cell, using
    the `cellClick`/`expectPlacement` pattern from `squad-practice.e2e.ts:271–304,366–372` with
    the grove board. Assert that disciple's cell and the count. This must happen before Begin,
    because jade cells hide on Begin, and an in-bounds projection alone passes even with broken
    picking.
  - Screenshot the grove deployment: stream, bridge, thickets and jade cells.
  - Begin. The combat HUD shows the "Bandits at the Gate" heading. Assert that an enemy actor's
    projected cell is inside the canvas. Screenshot it.
- [ ] Both tests use the existing frame pacing (`page.clock`), reduced motion and the 1600×900
      viewport, and keep the asset-ready waits.

## 8. Docs

- [ ] Update CLAUDE.md:
  - the v5 save key and fields;
  - `QUEST_LINES` and line tracking;
  - `BattleBoard`, the required board argument and the second board;
  - the `B` and `=` dressing characters;
  - the new villagers;
  - the Lu-only first-day join;
  - the coin and currency kind;
  - the second manual and art;
  - neutral "Battle" chrome with the encounter name.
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
   win, loss, one-time rewards and reload. The AI journey covers a full legal win and loss on
   the grove.

2. **Recruitment, real app via Playwright MCP.**
   - Start `bun run preview`. Use `browser_navigate` to open it at 1600×900, and seed Test A's
     v5 save with `browser_evaluate` before reload.
   - Drive Qin with `browser_press_key` and the minimap marker, then the Test A waypoint route
     to Lan.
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
     aligned with the lanterns and bell, highlights on the far columns, the five-cap tray, seven
     grouped opponents, the "Bandits at the Gate" heading, and no HUD overlap or horizontal page
     scroll;
   - the battle result scroll with coin, pills and the manual, from the component screenshot or
     the journey fixture.

   Record intended differences and attach the screenshots to the PR as artifacts, not committed
   binaries.

4. **Persistence.** After step 2's reload, `browser_evaluate` shows that the v5 save has
   `questLines` and the Lan join, and that the v4 key is unused.
