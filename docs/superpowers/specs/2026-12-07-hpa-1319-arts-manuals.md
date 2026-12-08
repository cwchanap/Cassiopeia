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

Add a small pure simulation/arts.ts module, using the battle catalog and the existing item
inventory. Use an ArtId union (external or internal) and a persisted ArtsProgress with
knownArtIds: ArtId[], unseenArtIds: ArtId[], and claimedManualRewards: EncounterId[] (only
authored encounter IDs with a configured first-win manual reward). RosterEntry remains the
only source of a disciple's equipped slots. Canonicalize arrays in catalog order, no duplicates;
unseen is a subset of known and every joined disciple's current and starting arts are known.
Fresh progress knows the hero's two starting arts and has no unseen or claimed entries.
On roster expansion, merge catalog starting arts for newly joined members, preserving
existing equipped entries; add only genuinely new IDs to unseen. Keep the existing first-day
unlock of all remaining five companions. Do not infer the library from all catalog disciples
or enemies, or recreate it from currently equipped arts on every load. The learned library
is permanent even after the last disciple stops practising an art.

Use v4 under cassiopeia.gameProgress.v4 with items, quest, roster, arts. Ignore v3 and older
without migration (prototype convention). Parse the arts fields and roster/library cross-
invariants at the save boundary; reject invalid v4 to fresh progress as today. Clone all
persisted arrays, include arts in runtime's initial snapshot, dirty comparison and write, and
persist the whole progression atomically in the existing one localStorage write. Menu visibility,
selected disciple, preview, battle/deployment state and feedback are never saved. Update all
hardcoded v3 test seeds to valid v4 seeds with library consistent with the seeded roster.
No new storage layer or backend.

## Manuals and battle rewards

Add manual_stone_palm to ItemId and a manual item kind with a teachesArtId field; it has no
consumable effect or equipment slot. Use grantItem and inventory counts; do not include it in
the random first-day REWARD_TABLE, quick slots, battle pills or equipment. Add a Manuals
section to the existing village bag with Read and an already-known disabled state. A Read
command checks unpaused explore mode, owned positive count, known catalog manual, and an
unknown taught art; on success decrement/delete exactly one manual, add art to known and unseen,
and publish feedback. Duplicate manual, unknown/nonmanual/absent item, or invalid mode changes
nothing, including count. Reading adds knowledge only, never auto-equips.

Extend EncounterOutcomePolicy with optional firstWinRewards: readonly ItemReward[]; only
practice_spar authors [{ itemId: 'manual_stone_palm', count: 1 }] in this ticket. Change the
battle result from a nullable single reward to a rewards array (empty on defeat and unrewarded
wins); initialize in battleSession.ts, grant only in state.ts finalizeBattleIfNeeded, and update
all HUD and test fixtures. Keep the existing first-day random reward/quest advancement
and victory-only pill reconciliation; do not return early before the practice reward branch.
On a terminal victory after playback, use the existing session.finalized guard and persistent
claimedManualRewards to grant the descriptor rewards once, append only newly granted rows to
the result and record the encounter claim in the same progression update. A replay, retry,
reload, or read manual cannot reset the claim. Defeat awards nothing and does not change claims
or village pill counts. Keep items.lastReward's existing first-day semantics (bag feedback may
describe the new manual separately); result rewards are authoritative for the current win.

## Loadout commands and preview

Add GameCommand variants readManual(itemId), equipArt(discipleId, artId), inspectArt(artId)
and toggleArts/closeArts, with typed runtime methods. Simulation accepts mutations only during
unpaused explore (including village overlays); reject deployment, all combat/result phases,
dialogue and pause even if a stale command is dispatched. An equip changes only the matching
external/internal slot of an existing roster entry, preserves its other slot, and requires a
known art of the correct catalog category; same-art is a harmless no-op. No exclusive ownership
or restrictions by disciple. Inspect clears unseen only on explicit selection of a known art,
not on menu open or rendering; save the change. A newly learned row shows New before selection;
selection clears its persistent badge. Equip requires an explicit confirmation; selection alone
never changes loadout. Roster names/identities/stats remain authored.

Derive a small HudArtsSnapshot from state in toHudSnapshot: joined roster cards, available
library entries with user names from roster, unseen markers, sheet data and art descriptions,
and a projection for previews. Keep selected disciple and candidate in the Svelte scroll
(local ephemeral selection, default hero; reset candidate on disciple/slot change); supply
derived per-disciple current and candidate stats through a pure shared projection function,
not new UI rules. To avoid constructing a dummy encounter per render, extract/reuse the
existing ally-template construction (hero equipment health/power bonuses, companions fixed)
from createEncounterSetup and the battle fighter stat initialization/movement-budget formula
from rules.ts through a small pure shared helper as needed. Preview shows max health, max qi,
power, agility and movement for battle, including internal art changes and accurate passive
text from INTERNAL_ARTS (qiRegen, gatherBonus, damageTakenPercent, moveBonus). The current
battle engine gets maxQi from the internal art, not the hero accessory; show actual battle
values, do not alter village qi or add an accessory combat effect in this ticket. Don't
duplicate numeric formulas or infer them from labels.

For external move cards, show the catalog name, cost, description of targeting/damage/guard
behavior and a compact north-oriented grid: derive legal aims and affected cells from
legalAimCells/affectedCells on a small unobstructed synthetic board sized for the maximum
catalog range. Use a representative north aim (farthest legal north aim for single range)
and distinguish legal selectable cells from affected cells where useful; line/arc use their
actual affected cells. Mark the actor in ink; cinnabar shows affected cells; captions explain
direction/range and that the board is illustrative. Single range darts do not hit every
cell on the ray; grid data is derived once in simulation/read-model helpers, never hardcoded
by move ID in Svelte. Keep actual battle terrain/occupancy logic unchanged.

## Village and result UX

Reviewed both Linear images: Battle HUD mockup 5 (arts scroll), mockup 4 (result scroll with
manual). The arts scroll is a wide, dimmed-background paper modal, with narrow left disciple
list (portrait, name and current arts), wide middle selected sheet (stats strip, stacked
external and internal cards, bordered candidate preview and explicit Equip button), and
right sect library (external/internal medallions, names, descriptions, current practitioners
and New pill). Existing portrait atlases for hero/Lu, single-hanzi medallions for others,
jade/cinnabar highlights and paper/ink design tokens; add disabled unjoined catalog cards
only as noninteractive placeholders, not fake roster entries. Actual HPA-1317 flow has six
joined after quest; the mockup's four-of-six example is not a new recruitment requirement.
Use existing labels and font subset pipeline for new Hanzi (no new image assets); show English
fallback if a glyph is unavailable until the subset is updated.

TechniqueBar opens Arts via button or K (unused shortcut); Escape or Close closes the scroll
without pausing. Bag and arts overlays are mutually exclusive; opening one closes the other
or reject while the other owns focus, consistently (prefer reject while other open); neither
opens in dialogue, battle, result or pause. Freeze exploration movement, dash, interaction and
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
quest advancement. Keep result screen functional with zero or multiple rewards. Adjust
shared atlas typings or make manual icon explicit; never index an undefined atlas cell.

## Acceptance (implementation PR, automated)

- Headless journey: fresh hero-only library; first-day victory joins remaining roster,
  merges starting arts without Stone Palm, then practice victory grants exactly one manual.
  Defeat, replay before and after reading, repeated finalization and reload never grant a
  second manual. Existing first-day reward/quest/pill and solo/squad behavior unchanged.
- Read manual once, new library entry/unseen flag, duplicate read rejects; no auto-equip.
  Inspect clears New only on selection; shared library supports two disciples with the same
  art. Internal preview matches actual next battle qi pool, regeneration, movement/passive;
  selecting without Equip leaves loadout unchanged. Commands rejected during all non-explore
  modes and unknown IDs are rejected. Save round-trip preserves known/unseen, claim and
  equipped slots, no menu/battle state; ignore v3 and reject malformed v4.
- Chromium Playwright e2e extends the existing real squad-practice victory journey:
  one-shot valid v4 seed skips first-day quest only, win through public controls, verify
  result/manual, Return, bag Read, select preview and equip, reload (no reseed), return to
  practice, deploy a newly equipped disciple, verify all three Stone Palm actions/costs and
  actually execute Palm Strike against a legal adjacent hostile, assert HP decreases and
  event/turn presentation advances. Verify actual reward/inventory/library/loadout via UI
  and persisted state; no forced victory, state mutation or test-only gameplay hooks.
- Browser/Playwright MCP acceptance on the real app (same Chromium platform): drive the
  above journey, including bag/arts keyboard focus, verify duplicate/replay behavior with
  deterministic regression evidence, and capture result plus arts scroll before inspection
  and during preview at 1600x900 and 1180x720. Compare screenshots with Linear mockups 4
  and 5 for paper silhouette, typography, three-column structure, cards, move diagrams,
  reward row, selection states, readable controls and no clipping. Document differences
  due to actual roster, stats and rewards, not missing layout features. Capture screenshots
  as test/PR artifacts, not committed binaries. Automated checks and MCP verification are
  the gate; no human sign-off or native platform run.
- bun run check, bun run lint, bun run test, and bun run build pass. Revalidate existing
  practice tactic and AI tests after Stone Palm cost changes. No generated art/audio in PR.
