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
art to learnedArtIds and publish feedback. Its New flag is derived (do not mark it seen). Duplicate manual, unknown/nonmanual/absent item, or invalid mode changes
nothing, including count. Reading adds knowledge only, never auto-equips.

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

## Loadout commands and preview

Add GameCommand variants readManual(itemId), equipArt(discipleId, artId), inspectArt(artId)
and toggleArts/closeArts, with typed runtime methods. Simulation accepts mutations only during
unpaused explore (including village overlays); reject deployment, all combat/result phases,
dialogue and pause even if a stale command is dispatched. Refactor processInventoryCommands
into one exhaustive switch on GameCommand.type with a never check in the default branch;
handle existing inventory commands explicitly, leave battleIntent/togglePause to their existing
owners, share the existing explore/unpaused mutation gate and use command-specific feedback.
An equip changes only the matching
external/internal slot of an existing roster entry, preserves its other slot, and requires a
known art of the correct catalog category; same-art is a harmless no-op. No exclusive ownership
or restrictions by disciple. Inspect adds the art to seenArtIds only on explicit selection of a known art, not on menu open
or rendering; save the change. A newly learned row shows New before selection;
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
behavior and a compact north-oriented grid: derive legal aims and affected cells from
legalAimCells/affectedCells on a small unobstructed synthetic board sized for the maximum
catalog range. Use a representative north aim (farthest legal north aim for single range)
and distinguish legal selectable cells from affected cells where useful; line/arc use their
actual affected cells. Mark the actor in ink; cinnabar shows affected cells; captions explain
direction/range and that the board is illustrative. Single range darts do not hit every
cell on the ray. Compute frozen MOVE_DIAGRAMS keyed by MoveId once at module initialization
in the simulation read model using those engine helpers; include the relevant data in the
snapshot, never hardcode a move pattern in Svelte. Keep actual battle terrain/occupancy unchanged.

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

TechniqueBar opens Arts via button or K (unused shortcut); Escape or Close closes the scroll
without pausing. Replace GameState.inventoryOpen with overlay: 'bag' | 'arts' | null; expose
the same discriminator on HudSnapshot and pass it to hudLayout. Any legacy bag isOpen display
field is derived from overlay === 'bag', never separately stored. A shared toggle helper is
used by keyboard and command paths: open in unpaused explore with no overlay, close if the
requested overlay is already open, reject if the other overlay owns focus. Close commands
only close their own overlay; Escape closes the current overlay before pausing. Explicit
pause closes the open overlay before pausing. Neither overlay opens in dialogue, deployment,
combat, result or pause. Freeze exploration movement, dash, interaction and
background shortcuts while the modal owns focus; do not let same-frame close/confirm leak to
the world. Reuse the bag's dialog focus trap/restore pattern, inert underlying HUD, native
Tab/Enter/Space, and existing Escape edge handling in stepGame. Keep modal input/focus
session-only and clear held gameplay input on overlay transitions as needed. At 1600x900
match the reference three-column layout and preview styling; at 1180x720 use constrained
panel height, scroll within columns and reachable controls without overlap or horizontal
page scroll. Smaller viewport may stack or scroll; no mobile redesign.

BattleResultScroll renders a reward list: manual row with 秘 medallion, name, New art tag
when unknown and explanatory subtitle; other rewards use their actual counts and existing
art. Preserve result focus handling, Return/Retry and quest-complete indication only when
quest actually advanced. The mockup's sample two healing pills and quest update are
illustrative: practice grants just the manual on first win, no invented extra reward or
quest advancement. Keep result screen functional with zero or multiple rewards. Replace the
numeric-only item art mapping with an exhaustive Record<ItemId, ItemArt> (atlas index or an
explicit Hanzi medallion descriptor); map the manual to 秘 and existing items to their unchanged
indices. Update all consumers to branch by descriptor, with no partial map or silent fallback.

## Acceptance (implementation PR, automated)

- Headless journey: fresh hero-only library; first-day victory joins remaining roster,
  derives starting arts without Stone Palm, then practice victory grants exactly one manual.
  Defeat, replay before and after reading, repeated finalization and reload never grant a
  second manual. Existing first-day reward/quest/pill and solo/squad behavior unchanged.
- Read manual once, new library entry/derived New flag, duplicate read rejects; no auto-equip.
  Inspect clears New only on selection; shared library supports two disciples with the same
  art. Internal preview matches actual next battle qi pool, regeneration, movement/passive;
  selecting without Equip leaves loadout unchanged. Commands rejected during all non-explore
  modes and unknown IDs are rejected. Save round-trip preserves learned/seen, derived library,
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
- Browser/Playwright MCP functional acceptance on the real Chromium app: execute the
  targeted B read/equip/reload/deploy/attack journey through MCP (or execute the actual
  browser test via MCP where supported), verifying UI behavior and screenshots. Do not
  manually re-drive the expensive full victory A or replay duplicate reward checks through
  MCP; use their automated evidence. Compare result and arts screenshots with Linear
  mockups 4 and 5 at 1600x900, and verify readability/no clipping at 1180x720; assess paper
  silhouette, typography, three-column structure, cards, move diagrams, reward row and
  selection states. Document intended differences for actual roster/stats/rewards and
  attach screenshots as test/PR artifacts, not committed binaries. Automated tests plus
  MCP functional and visual verification are required; no human sign-off or native run.


- bun run check, bun run lint, bun run test, and bun run build pass. Revalidate existing
  practice tactic and AI tests after Stone Palm cost changes. No generated art/audio in PR.
