# HPA-1319 — Arts, manuals and the arts scroll (design)

Ticket: [HPA-1319](https://linear.app/cwchanap/issue/HPA-1319/arts-manuals-and-the-arts-scroll).
Implementation: [plan](../plans/2026-12-07-hpa-1319-arts-manuals.md).
Baseline: main at 62cca4e6e414ab1d8d9b8ac24c4e8161ae9344e1, merged HPA-1317 (#10).
One PR for the ticket, starting with these two planning documents; implementation follows on the same branch.

## Goal and scope

The first victory in the repeatable squad practice (practice_spar, not first_day_spar) awards
one Manual: Stone Palm. Return to the village, read it in the bag, inspect the newly learned
art in the sect library, equip it on any joined disciple and use that disciple's new moves in
the next battle. Internal arts can be reassigned too; a shared library never limits the number
of disciples practising an art. No levels, experience, mastery, companion equipment, recruitment
quests, new maps, new generated art/audio, or unrelated battle changes. HPA-1312 owns portraits
and move art; HPA-1320 owns replacing the current all-at-once recruitment shortcut.

## Existing seams and decisions

The headless engine already owns EXTERNAL_ARTS, INTERNAL_ARTS and MOVES (battle/content.ts),
legalAimCells/affectedCells (battle/grid.ts), movementBudget and fighter construction
(battle/rules.ts). battle/squadContent.ts already persists RosterEntry with two equipped art
IDs and builds every allied fighter from that entry; deployment already displays equipped arts.
state.ts owns battle finalization and inventory commands; runtime/save.ts stores v3 items,
quest and roster; createGameRuntime.ts owns change detection and command dispatch.
Use those seams. No separate arts engine, store, inventory or renderer. UI state is a projection
of the same authoritative simulation.

Stone Palm already exists in the engine and three practice enemies use it. The ticket is
authoritative for its moves: keep stable move ID mountain_palm but rename its display name to
Iron Palm and change its cost to 12; change stone_breaker cost to 35. Palm Strike remains free.
Keep existing damage (15/23/36), single cardinal adjacent-cell targeting, and Stone Breaker's
existing ignoreGuard rule. This also affects enemy Stone Palm, so revalidate AI, deterministic
practice tactic and all affected tests; do not silently weaken enemies or fork player/enemy
arts. Other move costs and internal passive values remain unchanged, regardless of mockup
illustrations. Enemy arts do not confer sect knowledge.

## Persistent progression and invariants

Add a small pure simulation/arts.ts module, using the battle catalog and existing item
inventory. Use ArtId (external or internal), and persist only learnedArtIds: ArtId[] and
seenArtIds: ArtId[] alongside roster; derive the library via knownArts(roster, learnedArtIds):
the union of DISCIPLES catalog starting arts for joined members and learnedArtIds, in stable
catalog order. RosterEntry remains the sole source of equipped slots, never the source of
knowledge. An art is New if it is known and absent from seenArtIds. Fresh progress learns
nothing from manuals, marks the hero's two starting arts seen, and knows only those two arts.
A newly joined member makes their catalog arts known automatically, with New on previously
unseen arts; there is no merge-on-join or second membership source. Preserve existing equipped
entries when expanding to the full roster on first-day victory. Roster membership is permanent
in this and HPA-1320's scope; falling in battle does not remove a member. If permanent departure
is ever introduced, preserve departing starting arts as learned then, not now. Learned arts
and joined members' starting arts remain available even if nobody equips them. Enemy or
unjoined catalog arts do not confer knowledge.

Persist firstWinsClaimed: EncounterId[] at the top level of progress, independent of arts:
firstWinRewards can contain any item. Fresh claims are empty. Use v4 under
cassiopeia.gameProgress.v4 with items, quest, roster, learnedArtIds, seenArtIds and
firstWinsClaimed. Ignore v3 and older without migration (prototype convention). Parse the
required arrays at the save boundary: reject missing/non-array fields, normalize valid
catalog IDs by deduping and sorting, drop unknown IDs, and reject an otherwise parsed
roster if any equipped art is absent from the derived library. No stored known/unseen
cross-invariants or per-join bookkeeping. Retain only catalog IDs in seenArtIds, with New
computed from known; inspecting unknown art is not allowed. Validate claims against known
EncounterId values, not reward kind. Other malformed v4 falls back to fresh progress as today.

Clone persisted arrays. Define progressOf(state): GameProgress once in the runtime and use it
for initial lastSavedProgress, per-frame dirty comparison and saveGameProgress. Save the
whole progress atomically in the existing one localStorage write. Menu visibility, selected
disciple, preview, battle/deployment and feedback are never saved. Update hardcoded v3 test
seeds to valid v4 seeds with equipped arts legal in the derived library. No new storage layer
or backend.

## Manuals and battle rewards

Add manual_stone_palm to ItemId and a manual item kind with a teachesArtId field; it has no
consumable effect or equipment slot. Use grantItem and inventory counts; do not include it in
the random first-day REWARD_TABLE, quick slots, battle pills or equipment. Add a Manuals
section to the existing village bag with Read and an already-known disabled state. A Read
command checks unpaused explore mode, owned positive count, known catalog manual, and an
unknown taught art from knownArts; on success decrement/delete exactly one manual, append the
art to learnedArtIds and publish feedback. Its New flag is derived (do not mark it seen).
Duplicate manual, unknown/nonmanual/absent item, or invalid mode changes nothing, including
count. Reading adds knowledge only, never auto-equips. Compute knownArts once per
toHudSnapshot, pass that read-only set into createHudInventorySnapshot for manual
known/readable flags, and use it in the battle and arts projections. items.ts accepts
ReadonlySet<ArtId> as data and must not import arts.ts: arts.ts imports squadContent.ts,
which already imports items.ts.

Extend EncounterOutcomePolicy with optional firstWinRewards: readonly ItemReward[]; only
practice_spar authors [{ itemId: 'manual_stone_palm', count: 1 }] in this ticket. Change the
battle result from a nullable single reward to a rewards array (empty on defeat and unrewarded
wins); initialize in battleSession.ts, grant only in state.ts finalizeBattleIfNeeded, and update
all HUD and test fixtures. Keep the existing first-day random reward/quest advancement
and victory-only pill reconciliation; do not return early before the practice reward branch.
On a terminal victory after playback, use the existing session.finalized guard and persistent
firstWinsClaimed to grant the descriptor rewards once, append only newly granted rows to
the result and record the encounter claim in the same progression update. A replay, retry,
reload, or read manual cannot reset the claim. Defeat awards nothing and does not change claims
or village pill counts. Keep items.lastReward's existing first-day semantics (bag feedback may
describe the new manual separately); result rewards are authoritative for the current win.

Keep BattleResult.rewards as plain ItemReward[] (actual grants). Define a separate
HudBattleResult as the existing BattleResult fields with rewards: HudBattleReward[],
where HudBattleReward is ItemReward plus kind: ItemKind, description: string and
isNewArt: boolean. In hudBattle(state, session, known), project session.result or null:
read kind/description from ITEM_CATALOG and set isNewArt only for a manual with a
teachesArtId absent from the derived known set; false for other rewards or already-known
manuals. Pass the projection via HudBattle.result even when the arts overlay is closed.
BattleResultScroll renders the projected flag and catalog description; no hardcoded
New art badge, duplicate subtitle table, or library lookup in the view. Test unknown
and known manual rewards, nonmanual rows and null/empty results at the projection
boundary and in the component.

## Loadout commands and preview

Add GameCommand variants readManual(itemId), equipArt(discipleId, artId), inspectArt(artId)
and toggleArts/closeArts, with typed runtime methods. Simulation accepts mutations only during
unpaused explore (including village overlays); reject deployment, all combat/result phases,
dialogue and pause even if a stale command is dispatched. Refactor processInventoryCommands
into one exhaustive switch on GameCommand.type with a never check in the default branch;
handle existing inventory commands explicitly, leave battleIntent/togglePause to their existing
owners, share the existing explore/unpaused mutation gate and use command-specific feedback.
An equip changes only the matching external/internal slot of an existing roster entry,
preserves its other slot, and requires a known art of the correct catalog category; same-art
is a harmless no-op. No exclusive ownership or restrictions by disciple. Inspect adds the art
to seenArtIds only on explicit selection of a known art, not on menu open or rendering; save
the change. A newly learned row shows New before selection;
selection clears its persistent badge. Equip requires an explicit confirmation; selection alone
never changes loadout. Roster names/identities/stats remain authored.

Derive a small HudArtsSnapshot in toHudSnapshot, only when the arts overlay is open: joined
roster cards, available library entries with practitioner names from roster, derived New flags,
art descriptions, and for each joined disciple a current sheet plus a sheet for each known
internal art. With at most six disciples and three internal arts, this is a tiny projection,
not a cache or store. Svelte keeps only selected disciple and candidate (default hero; reset
candidate on disciple/slot change), and indexes snapshot entries for all current/preview
data. External art changes move cards but not stats. No simulation helper imports in the
scroll or new gameplay logic in Svelte.

Extract allyTemplate(entry, items): FighterTemplate in battle/squadContent.ts from the
existing createEncounterSetup block and use it in both encounter setup and projection.
Read maxQi directly from INTERNAL_ARTS[template.internalArtId].maxQi as createFighter does.
Widen movementBudget's parameter to Pick<BattleFighter, 'agility' | 'internalArtId'> so a
template can be passed directly; leave the implementation and all other callers unchanged.
No additional stat helper in rules.ts. Preview shows actual battle max health, max qi, power,
agility, movement, and passive text from INTERNAL_ARTS (qiRegen, gatherBonus,
damageTakenPercent, moveBonus). The current engine gets maxQi from internal art, not the
hero accessory; do not alter village qi or add an accessory combat effect. Test projection
against createEncounterSetup + createBattle.

For external move cards, show the catalog name, cost, description of targeting/damage/guard
behavior and a compact north-oriented grid. Separate engine computation from display:
derive maxRange from MOVES (single range, line length, arc reach 1; currently 4). Run
legalAimCells and affectedCells on an unobstructed square of side 2 \* maxRange + 1
(currently 9x9), with origin (maxRange, maxRange), so all four rays fit. Select the
farthest legal north aim for single-target moves and the adjacent north aim for line/arc.
Keep north-ray legal aims (same x, smaller z) and affectedCells for that representative
aim, then translate into a five-column display with actor at (2, maxRange) and
maxRange + 1 rows (currently 5x5). The displayed actor/aim/affected positions are engine
coordinates translated relative to origin, not a second targeting calculation. No east,
west or south aims are drawn in this north-facing illustration; no north affected cell
may be clipped. Mark the actor in ink, actual affected cells in cinnabar, and other legal
aims in muted styling. A ranged single-target dart hits only the chosen cell, never its
whole ray. Captions explain north orientation, range and the illustrative unobstructed
board. Compute frozen MOVE_DIAGRAMS keyed by MoveId once at module initialization
in the simulation read model and include the relevant data in the snapshot. Test every
move against the engine helpers, including range-4 darts and the three-cell arc, and
assert all displayed cells fit the compact window. No per-move pattern table or change
to actual battle terrain/occupancy.

## Village and result UX

Reviewed both Linear images: Battle HUD mockup 5 (arts scroll), mockup 4 (result scroll with
manual). The arts scroll is a wide, dimmed-background paper modal, with narrow left disciple
list (portrait, name and current arts), wide middle selected sheet (stats strip, stacked
external and internal cards, bordered candidate preview and explicit Equip button), and
right sect library (external/internal medallions, names, descriptions, current practitioners
and New pill). Existing portrait atlases for hero/Lu, single-hanzi medallions for others,
jade/cinnabar highlights and paper/ink design tokens. Show only joined roster members: hero
alone initially, six after first-day victory. Omit unrecruited placeholder cards; the mockup's
four-of-six example is not a new recruitment requirement. Put every new Hanzi in labels.ts,
extend the glyph manifest and regenerate the licensed subset via the pinned font pipeline.
Extend fonts.spec.ts to cover every new label/medallion; missing glyphs fail validation, not a
runtime fallback. No new image assets.

TechniqueBar opens Arts via button or U (unused in the existing input bindings);
Escape or Close closes the scroll without pausing. U is a one-shot edge like I/B,
usable over focused non-editing HUD controls; do not intercept text editing, modified
keys or repeats. K remains exclusively the existing combat technique hotkey, including
its current focus rules, and must not emit toggleArts or an arts rejection. Replace GameState.inventoryOpen with overlay: 'bag' | 'arts' | null; expose
the same discriminator on HudSnapshot and pass it to hudLayout. Any legacy bag isOpen display
field is derived from overlay === 'bag', never separately stored. A shared toggle helper is
used by keyboard and command paths: open in unpaused explore with no overlay, close if the
requested overlay is already open, reject if the other overlay owns focus. Close commands
only close their own overlay; Escape closes the current overlay before pausing. Explicit
pause closes the open overlay before pausing. Neither overlay opens in dialogue, deployment,
combat, result or pause. Freeze exploration movement, dash, interaction and
background shortcuts while the modal owns focus; do not let same-frame close/confirm leak to
the world. Generalize the bag's dialog attachment and capture the opener before inerting
the underlying HUD. Add an explicit scrim for each overlay and reuse BattleResultScroll's
pointerdown preventDefault pattern on the scrim itself (not modal children); background
clicks never blur or move the scene. Trap Tab/focus within the dialog; restore the opener
if connected and focusable, otherwise the scene host, after teardown (only if no new
overlay/pause owns focus). Preserve native Tab/Enter/Space and existing Escape handling.
Keep modal input/focus session-only; reset toggleArts in getSnapshot() and clear() and use
existing controller.clear() on overlay transitions. No new window blur listener in this
ticket; preserve listener disposal. At 1600x900
match the reference three-column layout and preview styling; at 1180x720 use constrained
panel height, scroll within columns and reachable controls without overlap or horizontal
page scroll. Smaller viewport may stack or scroll; no mobile redesign.

BattleResultScroll renders the projected HudBattleResult reward list: manual row with 秘
medallion, name, New art tag only when isNewArt is true, and the projected catalog
description; other rewards use their actual counts and existing art. Preserve result focus handling, Return/Retry and quest-complete indication only when
quest actually advanced. The mockup's sample two healing pills and quest update are
illustrative: practice grants just the manual on first win, no invented extra reward or
quest advancement. Keep result screen functional with zero or multiple rewards. Replace the
numeric-only item art mapping with an exhaustive Record<ItemId, ItemArt> (atlas index or an
explicit Hanzi medallion descriptor); map the manual to 秘 and existing items to their unchanged
indices. Update +page.svelte, TechniqueBar.svelte, BattleActionBar.svelte and
BattleResultScroll.svelte to branch by descriptor, with no partial map or silent fallback.

## Acceptance (implementation PR, automated)

- Headless journey: fresh hero-only library; first-day victory joins remaining roster,
  derives starting arts without Stone Palm, then practice victory grants exactly one manual.
  Defeat, replay before and after reading, repeated finalization and reload never grant a
  second manual. Existing first-day reward/quest/pill and solo/squad behavior unchanged.
- Read manual once, new library entry/derived New flag, duplicate read rejects; no auto-equip.
  Inspect clears New only on selection; shared library supports two disciples with the same
  art. Internal preview matches actual next battle qi pool, regeneration, movement/passive;
  selecting without Equip leaves loadout unchanged. Commands rejected during all non-explore
  modes and unknown IDs are rejected. Verify U opens/closes Arts, K still emits only the
  technique intent in combat, and focus is restored with a scene-host fallback. Verify
  projected reward flags for unknown/known manual and nonmanual rewards. Save round-trip
  preserves learned/seen, derived library,
  claims and equipped slots, no overlay/battle state; ignore v3 and reject invalid v4.
- Chromium Playwright e2e A extends the existing real squad-practice victory: one-shot valid
  v4 seed skips first-day quest only, win through public controls, verify actual manual result,
  inventory and claim, capture result screenshots and return to village. Headless journey
  covers complete award-to-use lifecycle and duplicate/replay/defeat invariants.
- Chromium Playwright e2e B uses a separate one-shot valid v4 seed representing the result
  of test A (one manual in bag and practice claim recorded, Stone Palm unknown). Read,
  preview, equip, reload without reseeding, start practice, deploy newly equipped disciple,
  verify all three Stone Palm actions/costs and execute Palm Strike against a legal adjacent
  hostile; assert HP decreases and event/turn presentation advances. No forced victory,
  live state mutation or test-only gameplay hooks. Assert overlay focus, shortcuts, New
  behavior and persistence. Capture arts scroll before inspection and during preview.
- MCP acceptance on the real Chromium app: use the existing Test B scenario as the
  functional acceptance, executing that browser test via MCP where supported rather than
  requiring both an extra standalone run and a second interactive replay. If the available
  MCP browser cannot execute the test script, drive the targeted B read/equip/reload/deploy/
  attack path with public UI controls once via MCP. Do not re-drive A's expensive full
  victory or headless replay/duplicate reward checks. Use the resulting browser screenshot
  artifacts for MCP visual comparison against Linear mockups 4 and 5 at 1600x900 and
  readability/no clipping at 1180x720: paper silhouette, typography, three-column structure,
  cards, move diagrams, reward row and selection states. Document intended differences and
  attach evidence as test/PR artifacts, not committed binaries. Functional and visual MCP
  acceptance plus automated tests are required; no human sign-off or native run.
- bun run check, bun run lint, bun run test, and bun run build pass. Revalidate existing
  practice tactic and AI tests after Stone Palm cost changes. No generated art/audio in PR.
