# HPA-1320 — Recruitment quests and Bandits at the gate (design)

Ticket: [HPA-1320](https://linear.app/cwchanap/issue/HPA-1320/recruitment-quests-and-bandits-at-the-gate).
Implementation: [plan](../plans/2026-12-18-hpa-1320-recruitment-bandits-gate.md).
Baseline: main at ff14541bb5e5b4e1d2d1986ed634fe1da57ffc61 (HPA-1317, HPA-1318 and HPA-1319 merged).
One draft PR for the ticket. It starts with these two planning documents, and the implementation follows on the same branch.

## Goal and scope

The squad becomes a short story. After the first-day quest, four villager errands each recruit
one companion. Once enough companions have joined, Elder Shen offers the first story battle,
Bandits at the Gate, on a second map, the Bamboo Shrine Grove. This ticket is content. It adds no
battle rules, enemy archetypes, generated art, sound, voice lines or cutscenes, and no story past
this battle. All names, lines, stats and positions are placeholders.

In scope:

- **Errands.** Mei: collect three practice darts along the river, then return them to her. Shi:
  win a solo spar in the training yard. Lan: carry Auntie Qin's medicine to Lan at the shrine.
  Tao: win a two-against-two spar beside Senior Brother Lu. Finishing an errand adds that disciple
  to the roster.
- **No more automatic roster.** First-day victory adds only Lu, the same Lu-on-spar-win join that
  HPA-1317 specified. The four-at-once shortcut is removed.
- **Bamboo Shrine Grove.** A 10 × 8 board laid over the Whispering Bamboo Shrine courtyard, built
  the same way as the training yard. Its blocked cells match the real lanterns, bell and bamboo
  there, and battle-only dressing adds bamboo thickets, a stream and one bridge.
- **Bandits at the Gate.** Five deployed disciples against seven bandits: one Bandit Chief
  (Guardian, Stone Palm), four Bandit Blades (Aggressor, Sect Sword Form) and two Bandit Archers
  (Marksman, Willow Darts). It opens when at least four companions have joined. A win pays coin,
  pills and a second manual, once. After a defeat it can be retried from the result scroll, or by
  talking to Shen again.
- **Quest tracking.** The quest scroll, dialogue context, minimap marker and world quest anchor
  follow errands and the battle the same way they follow the first-day quest. Several errands can
  be open at the same time.
- **Persistence.** Errand and battle progress survives a reload, under save v5.

Non-goals and deferrals: no quest journal or manual quest selection, no quest log history, no
errand prerequisites between companions, no companion departure, no new terrain kinds or rules,
no permanent village colliders for the grove dressing, no shop or currency spending (the coin is a
counted bag item only), no balance pass beyond "winnable and losable", and no save migration (v4
saves are ignored, which is the prototype convention). Security hardening and edge cases the
ticket does not name stay out of scope.

## Interpretations (decided, flag in PR)

1. "At least four companions" means four roster members other than the hero
   (`roster.length - 1 >= 4`). Lu counts. That number is enough to field a full squad of five, the
   existing `DEPLOYMENT_SQUAD_LIMIT`.
2. A recruitment errand is open only while its disciple has not joined. Saves that already hold
   a disciple, such as existing test seeds with `FULL_ROSTER`, treat that errand as closed, with
   no bookkeeping.
3. "Thickets block movement and darts" is the existing `obstacle` terrain. "A stream crossed only
   at one bridge" is the existing impassable `water` (rays still cross it) with one `ground` cell.
   New map characters only choose renderer dressing. They map to existing terrain kinds.
4. Bandits at the Gate is a story battle. Winning completes its quest line, so Shen stops offering
   it. The result scroll's replay stays available, as for practice, but pays nothing again.
5. The second manual teaches one new internal art, added as data only. A manual for an existing
   art may already be known, depending on recruitment order: the battle can open without Shi (no
   Monk Staff), and even a full roster lacks Stone Palm until the practice manual is read. A new
   art is a useful reward whatever the order.

## Architecture

The existing boundaries stay. Content is plain data in the existing content files, the
simulation owns every rule, the renderer only draws `GameState`, and the HUD reads
`HudSnapshot`.

### Quest lines (simulation, `villageContent.ts` + `quest.ts`)

The first-day chain does not change. It keeps `QUEST_STEPS`, `state.quest: QuestProgress`,
`activeQuestStep`, `advanceQuest`, `markerProgress` and its existing special cases (dash
markers, bell, quick-slot medicine). The five new lines reuse the same step machinery:

```ts
export type QuestLineId =
	| 'mei_darts'
	| 'shi_spar'
	| 'lan_medicine'
	| 'tao_pair_spar'
	| 'bandits_at_the_gate';
export type QuestUnlock = { kind: 'firstDayComplete' } | { kind: 'companions'; count: number };
export type QuestLine = {
	id: QuestLineId;
	title: string; // chain title shown on the scroll
	unlock: QuestUnlock;
	steps: readonly QuestStep[];
	joins?: DiscipleId; // joins on completion; the line is closed once this disciple has joined
};
export const QUEST_LINES: readonly QuestLine[]; // authored order = tracking priority
```

`QuestStep` gains optional data. It stays a flat type, as it is today:

- `kind` gains `'collect'`, with `points: readonly Vec2[]` to pick up in order using E.
- `encounterId?: EncounterId` names the encounter a `battle` step starts and completes. The
  first-day spar step authors `'first_day_spar'`, so `battleWon` matches on encounter.
- `lines?: readonly string[]` is what the target says while this step is active. It falls back
  to the villager's `questLines`, so the first-day content is untouched.
- `VillagerId` gains the four disciple villagers and `InteractTargetId` gains `'practice_dart'`,
  so `QuestTargetId` picks both up. `nearestVillager` selects from `VILLAGERS` directly, since its
  current "anything but the bell is a villager" guard would hand a dart to `getVillager`.

`quest.ts` turns the current single-chain functions into step-list functions
(`activeStep(steps, p)`, `advanceSteps(steps, p, event)`, `normalizeStepProgress(steps, raw)`).
The first-day exports become one-line wrappers over `QUEST_STEPS`, so their callers and tests
keep their signatures. `collect` needs `points.length` events, each an
`objectUsed: 'practice_dart'` while the step is active. `battleWon` carries `encounterId`.

Line state: `GameState.questLines: Record<QuestLineId, QuestProgress>`, fresh at
`{ stepIndex: 0, stepProgress: 0 }`. Pure helpers derive the rest:

- `isQuestLineOpen(line, state)`: the line is open when it is not complete, its unlock holds
  (first-day complete, or the companion count is reached) and its `joins` disciple is not on
  the roster.
- `advanceOpenLines(state, event): boolean`: applies the event to every open line's current
  step. A line that completes joins its disciple (catalog arts, catalog order) and returns the
  joined name. In exploration it posts feedback such as "Junior Sister Mei joined the squad". On a
  battle win the toast would sit hidden behind the result scroll until its timer expires, so
  `finalizeBattleIfNeeded` records the name on `BattleResult.joinedName` instead. A content
  invariant, enforced by a unit test, guarantees that no villager is the talk or battle target of
  two lines, so a shared event never advances two lines by accident.
- `trackedQuest(state)`: the line the HUD follows, picked in this order:
  1. the first-day step, while it is active;
  2. the line the player is engaging (the open line targeting the current dialogue speaker, or
     the open line whose battle step matches the current encounter);
  3. the first open line already in progress, in authored order;
  4. the first open line;
  5. otherwise null.

  This is derived and never saved, so it is deterministic after a reload.

Roster joins use one pure `joinDisciple(roster, discipleId)` in `battle/squadContent.ts`. It
replaces `expandRoster` and adds the disciple with catalog arts in catalog order, or does nothing
if the disciple is already there. Knowledge stays derived, as HPA-1319 requires. First-day
victory calls `joinDisciple(roster, 'lu')`.

### Errand content

| Line                  | Unlock         | Steps (target → effect)                                              | Joins |
| --------------------- | -------------- | -------------------------------------------------------------------- | ----- |
| `mei_darts`           | first day done | talk Mei → collect 3 darts on the river's west bank → talk Mei       | mei   |
| `shi_spar`            | first day done | battle (talk Shi starts `shi_spar`, a solo spar in the yard)         | shi   |
| `lan_medicine`        | first day done | talk Auntie Qin → talk Lan at the shrine                             | lan   |
| `tao_pair_spar`       | first day done | battle (talk Tao starts `tao_pair_spar`: hero + Lu vs Tao + partner) | tao   |
| `bandits_at_the_gate` | 4 companions   | battle (talk Elder Shen opens `bandits_at_the_gate` deployment)      | —     |

The four disciples become `VillagerContent` entries with posts and ambient lines. A new
`discipleId?: DiscipleId` links each one to its battle actor and portrait. Posts:

- Mei near the west end of the z = 0 bridge.
- Shi in the courtyard.
- Lan beside the shrine.
- Tao near Lu.

Joined disciples stay at their posts with ambient lines. Step titles use only Hanzi already in
the shipped font subset (梅, 石, 岚, 陶 and 敌), so the font does not need regenerating. One
example is `梅 Find the Darts`.

Dialogue precedence is: active first-day step, then the open line step targeting this villager
(its `lines`), then practice lines, then ambient lines. `finishDialogue` follows the same order.
A `talk` step advances. A `battle` step calls `beginEncounter(step.encounterId)`. Defeat, Retry
and Return keep their current behaviour, so an errand battle stays open until it is won.

### Battle content (`battle/content.ts`, `battle/grid.ts`, `battle/squadContent.ts`)

- `BattleBoard = { terrain: readonly string[]; origin: Readonly<Cell> }`. `SECT_TRAINING_YARD_BOARD`
  wraps the existing terrain and origin. `Encounter.terrain` becomes `Encounter.board`.
- The yard cell helpers keep their names and take a **required** `board: BattleBoard` in place
  of the optional `terrain`, so a missed call site fails `bun run check` instead of silently
  projecting onto the yard. Every production call site passes
  `ENCOUNTERS[session.encounterId].board`: the battle session, the deployment, the HUD cell tag,
  runtime picking and the renderer. Yard tests pass `SECT_TRAINING_YARD_BOARD` and keep their
  expected values. Renaming the helpers was rejected as churn only.
- `TERRAIN_BY_CHAR` gains `B: 'obstacle'` (thicket dressing) and `'=': 'ground'` (bridge
  dressing). No rule changes.
- `BAMBOO_SHRINE_GROVE_BOARD` uses origin (-52.25, -14.75), 10 columns × 8 rows, with 1.5 m cells.
  The bell sits at a cell centre and the lanterns and bamboo near cell centres. The bell and the
  lanterns are `#`, the existing bamboo is `T` (as in the yard) and a horizontal stream of `~`
  crosses the board with one `=` bridge. A few `B` thickets give cover on both banks. The squad
  starts on the shrine side and the bandits on the far bank. Tests enforce scenery alignment and
  the single crossing.
- `Encounter` gains an optional `fixedAllies?: EncounterPlacements`. A non-deploy encounter fields
  these roster members next to the hero, which is how Lu fights beside the hero in
  `tao_pair_spar`. A deploy encounter ignores it.
- New encounters:
  - `shi_spar` (yard, solo): Shi uses his catalog template as an Aggressor and reuses enemy id
    `shi`, the same way the first-day spar reuses `lu`.
  - `tao_pair_spar` (yard): Lu is a fixed ally. Tao (catalog template, Marksman) fights with one
    palm "Sparring Partner" (Aggressor).
  - `bandits_at_the_gate` (grove, deploy): six starting cells (the cap of five still applies) and
    seven bandits.
  - None of the three pays a quest reward. Only the bandits authors `firstWinRewards`: Jade Coin
    ×50, Lesser Healing Pill ×2, Lesser Qi Pill ×2 and Manual: Still Lake Method ×1.
- Bandits reuse the three archetype weight sets and existing arts. The Chief is a guardian with a
  post. Their tinted actors come from the existing per-enemy actor loop. Portraits reuse the
  already-painted cells that `labels.ts` reserves for "the bandit encounter": Bandit Chief is
  village 6, and the Blades and Archers use Gate Bandit, battle 7.
- New art data: the internal art `still_lake_method` (maxQi 120, qiRegen 12, gatherBonus 15,
  damageTakenPercent 100, moveBonus 0, placeholder values) and its catalog description. Its
  library icon reuses the Sect Breathing icon cell.

`finalizeBattleIfNeeded` keeps its order:

1. Reconcile pills.
2. If the encounter grants a quest reward and it matches the active first-day battle step, pay the
   random reward, advance the first-day quest and join Lu.
3. Call `advanceOpenLines({ type: 'battleWon', encounterId })`. Any advance sets
   `result.questAdvanced`, and a join sets `result.joinedName`. `BattleResultScroll` shows
   "Brother Shi joined the squad" beside "Objective complete".
4. Pay first-win rewards once through `firstWinsClaimed`.

Defeat still awards nothing and changes no progress.

### Items

- `ItemKind` gains `'currency'`, and `ItemId` gains `jade_coin` (kind currency) and
  `manual_still_lake` (kind manual, `teachesArtId: 'still_lake_method'`).
- `HudInventorySnapshot` gains `currency: HudInventoryItem[]`, a filter on kind, just like
  `consumables`.
- The bag shows a Coin section. `ITEM_ART` maps the coin to a 玉 medallion, a glyph already in
  the font subset. The new manual reuses the painted manual icon, as `manual_stone_palm` does.
- The random `REWARD_TABLE`, quick slots and battle pills are unchanged.

### Persistence (`runtime/save.ts`)

- The save key becomes `cassiopeia.gameProgress.v5`. `GameProgress` and `progressOf` add
  `questLines`, and the old v4 key is ignored.
- Each line is parsed with `normalizeStepProgress(line.steps, raw)`. A missing line or an invalid
  line rejects the whole save and falls back to fresh progress.
- Roster and line progress stay independent. There are no stored cross-invariants: openness is
  derived from both.
- The tracked quest, overlays and sessions are never saved.

### Renderer (`render/createWuxiaScene.ts`)

- The board frame (centre, width, depth) comes from the active encounter's board and feeds the
  camera's existing battle framing.
- Grid lines and edge mist are built once per distinct board. The grove group also holds its
  dressing, built from existing procedural pieces:
  - a bamboo clump per `B` cell, using the `createBamboo` construction;
  - a water plane per `~` cell, using the river material;
  - a plank on the `=` cell, using the bridge material.
    Only the active board's group is visible. The training posts remain village scenery.
- Deployment, combat tiles, the path and the cursor use the active board's cell centres. Each
  board owns its highlight tiles, allocated from its own dimensions and indexed with its own
  column count. Today's 64 tiles and eight-column stride would alias grove (9,5) onto (1,6).
- In the village, the actors for Mei, Shi, Lan and Tao stand at their posts. Each dart point gets
  one small procedural mesh, visible while `collectPointsRemaining(state)` (a simulation helper)
  contains it.

### HUD

- `HudQuestStep` becomes `{ chainId, chainTitle, stepIndex, stepCount, title, instruction }`.
- `HudSnapshot` gains `openQuests: { chainId, chainTitle }[]`, which lists the other open lines.
- `markerProgress` in `HudSnapshot` becomes the tracked step's counted progress: dash markers or
  darts. `GameState.markerProgress` stays dash-only for the renderer.
- `QuestScroll` replaces its fixed chain title, five dots and "of 5" with the chain data. Its
  first-day duel suffix only applies when `chainId === 'first_day'`. The full variant lists the
  other open lines as one-liners.
- `DialogueScroll` uses `stepCount`. Its portrait takes a `PortraitCell`
  (`VILLAGER_PORTRAITS: Record<VillagerId, PortraitCell>`), and the disciple villagers reuse
  their battle portraits.
- The quest target is `points[stepProgress]` for collect steps and the target's position
  otherwise.
- `BattleResultScroll` and `DeploymentHud` need no structural change. Rewards render through
  `ITEM_ART`, and opponents already group by name and archetype.
- Shared battle chrome stops saying "Spar". The `BattleHud` aria label, the terminal forecast
  lines, the result dialog's accessible name, the small-screen fallback, the mode label and the
  `result` prompt say "Battle" or "the battle". The HUD battle snapshot projects the encounter
  `name` beside `objective`, and the objective eyebrow shows it in place of "Spar". Its glyph
  comes from a new `Encounter.hanzi`: 切磋 for the spars and 敌 for the bandits, both in the
  subset.

## Trade-offs

- Keeping the first-day chain separate from `QUEST_LINES` leaves one small asymmetry (the
  `trackedQuest` adapter). In exchange it avoids rewriting about 200 first-day test assertions
  and every saved first-day seed. Merge them later if a third quest system appears.
- Grove dressing exists only during battle, so the village shows open ground where the stream
  runs. Making it permanent would need village colliders (`world.ts`) and is deferred.
- The tracked-quest rule is automatic and has no pinning UI. Add a "track this errand" control
  when players ask for it.
- Bandit stats are placeholders, checked only for "winnable and losable" and an AI planning
  smoke test. Balancing is a follow-up.
