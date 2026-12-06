# HPA-1317 — Squad battles and deployment (design spec)

- [Linear HPA-1317](https://linear.app/cwchanap/issue/HPA-1317/squad-battles-and-deployment)
- Base: main at 1bed5ef8a1cf8552737c1c0735b1226b796c3d8c; HPA-1315 (#8) and HPA-1316 (#9) merged.
- Implementation: one PR (this draft); design only in the initial commits.

## Goal and scope

After winning the first-day solo spar, recruit Lu and the other four placeholder disciples and
unlock repeatable squad practice in the existing Sect Training Yard. Deploy one to five of six
available disciples, manually command every deployed ally, and fight the authored five enemies.
A companion can fall without ending the battle; the hero falling is defeat and all enemies falling
with the hero alive is victory. All fighters start each encounter fresh. No new art, audio, map,
equipment for companions, manuals, library, or recruitment errands. HPA-1312/1313/1314 remain
independent asset tasks; HPA-1319 adds arts/manuals, HPA-1320 replaces the temporary recruits.

## Current integration gaps

The engine already accepts arbitrary fighter setups, unique IDs, sides, living initiative,
multi-target moves, shared pills and hero-based defeat (battle/rules.ts); AI already accepts
per-actor profiles. Do not rewrite these rules. The hardcoded assumptions are in battleSession.ts
(hero-only selection and LU_PROFILE), state.ts (hero-only HUD, reward and retry), createGameRuntime.ts
(hero-excluding aim picking and v2 persistence), createWuxiaScene.ts (player/rival, two rings),
and the HPA-1316 HUD/camera contract. Keep the pure simulation, sequenced inputs, shown-versus-
authoritative playback, and single fixed camera. Read AGENTS.md and the previous HUD/spar specs.

## Roster and content

Use battle/squadContent.ts beside battle/content.ts. Define closed DiscipleId and EncounterId
unions (not arbitrary strings) and DISCIPLES keyed by DiscipleId. Catalog owns immutable
identity/name/short name/model tint/base template. The saved roster owns ID, externalArtId
and internalArtId in catalog order; no duplicated stats or HP in saves. Starting templates
below are proposed balance values (tune with a deterministic winning journey, not progression).

| ID   | Name              | External art    | Internal art          | HP / power / agility |
| ---- | ----------------- | --------------- | --------------------- | -------------------- |
| hero | Initiate          | Sect Sword Form | Sect Breathing Method | 100 / 10 / 20        |
| lu   | Senior Brother Lu | Sect Sword Form | Iron Body             | 100 / 9 / 10         |
| mei  | Junior Sister Mei | Willow Darts    | Flowing Cloud Steps   | 80 / 9 / 18          |
| shi  | Brother Shi       | Monk Staff      | Iron Body             | 115 / 10 / 9         |
| lan  | Sister Lan        | Sect Sword Form | Flowing Cloud Steps   | 90 / 10 / 16         |
| tao  | Brother Tao       | Willow Darts    | Sect Breathing Method | 85 / 9 / 14          |

The existing solo Lu opponent remains unchanged (Sect Breathing Method and LU_PROFILE).
Hero equipment still adds health/power exactly as today's createSparSetup does; qi derives
from internal art.
Companions get no equipment bonuses. Stone Palm is not a starting disciple art.

Practice encounter ID: practice_spar. Keep SECT_TRAINING_YARD_TERRAIN and its exact world transform.
Proposed starting cells (x,z): (1,2), (1,3), (1,4), (2,2), (2,3), (2,4).
Default hero (1,3), east-facing. Enemy placements are fixed, west-facing.

| ID              | Name              | Profile                | Art / internal              | Cell  | HP / power / agility |
| --------------- | ----------------- | ---------------------- | --------------------------- | ----- | -------------------- |
| practice_senior | Senior Disciple   | guardian, post = spawn | staff / iron body           | (6,3) | 100 / 9 / 10         |
| practice_palm_1 | Sparring Disciple | aggressor              | palm / sect breathing       | (5,2) | 75 / 8 / 12          |
| practice_palm_2 | Sparring Disciple | aggressor              | palm / sect breathing       | (5,3) | 75 / 8 / 12          |
| practice_palm_3 | Sparring Disciple | aggressor              | palm / sect breathing       | (5,4) | 75 / 8 / 12          |
| practice_darts  | Dart Thrower      | marksman               | darts / flowing cloud steps | (6,4) | 70 / 8 / 15          |

Use existing art IDs (monk_staff, stone_palm, willow_darts, iron_body, sect_breathing,
flowing_cloud_steps); no move redesign. Opponent names and individual IDs stay distinct.
Use one ENCOUNTERS: Record<EncounterId, Encounter> (first_day_spar | practice_spar), not two
builders. Both entries hold terrain, objective/display labels, deploy flag, starting cells,
default hero placement, fixed enemy ID/name/shortName/template/cell/facing/profile/tint and
outcome policy. First-day uses deploy=false, hero (1,3), existing Lu (5,3), exact original stats,
LU_PROFILE, facings and order, and the existing quest step/reward; practice uses deploy=true,
the above data and pills-only policy. createEncounterSetup(encounter, placements, roster, items)
replaces createSparSetup and produces the existing BattleSetup. Test exact solo setup equivalence.
Use one encounter start function; retry reads encounter ID and deploy flag. Names, profiles,
objective, result labels and finalize use the same descriptor, with quest reward gated by the
matching active quest step. Do not add a generalized reward or encounter framework.
Keep all loops/counts data-driven for the ticket's four-to-seven enemy scope. Verify 4–7 enemy
counts with a small headless setup/rules test (reuse existing coverage if sufficient); no new
seven-enemy content, bespoke actor pool, 12-fighter HUD design or visual test in this PR.

## Save and quest boundary

Bump GAME_SAVE_KEY from cassiopeia.gameProgress.v2 to cassiopeia.gameProgress.v3 in save.ts;
payload { items, quest, roster }. No migration or dual read. Fresh roster contains hero; validate
known unique IDs, correct art categories and required hero on load; malformed v3 falls back
to fresh progress like current save.ts. Use the same clone/normalize boundary as items/quest.
createInitialGameState accepts roster; runtime's initial and changed-progress serialization
includes it. Never save placements, battle phase, current HP/qi, AI, results or presentation.
Update existing v2 fixture seed keys/payloads, tests and AGENTS.md. Save a consistent roster and
quest in one write, after result finalization.

The final quest step is the solo spar; both unlocks happen on the same successful finalization.
Although membership can currently be derived from quest progress, Linear explicitly requires
roster and arts saved under a new version. Keep v3, but do not build a recruitment service or
generalized join commands. In the one-time matching quest-victory branch, reconcile pills,
grant the existing reward, advance the quest and assign all six catalog-backed starting entries
once. This includes Lu on spar win and the four companions on quest completion. No joins on
defeat/retry/replayed solo victory. Do not derive or overwrite saved roster on reload; later
HPA-1319 can change equipped arts and HPA-1320 can replace the temporary unlock.
After quest completion, talking to Lu at his existing village post offers practice dialogue
and starts deployment at its end. Before completion his quest and ambient dialogue are unchanged.
A solo result's Retry/Spar again still restarts the same solo encounter, even after quest completion;
Return then talking to Lu opens practice. Practice victory reconciles spent pills once; no reward
or quest progress (HPA-1319 owns the manual). Defeat preserves village bag and roster, as today.

## Deployment and session lifecycle

Keep GameMode.kind = battle for both phases, so exploration movement and inventory stay blocked.
Add an explicit session discriminant (deployment | combat) and EncounterId to both variants.
Preserve the existing BattleSession combat object and engine interface; use a DeploymentSession
with encounterId, placements, selected disciple ID, cursor and queued intents. Both phases share the existing arrival-ordered
intent path, pause gating and scene/runtime lifetime. No fake BattleState, initial turn,
or AI before Begin. The deployment command reducer owns legality and changes; HUD emits raw
intents only. Expose deployment-specific plain snapshot alongside the existing combat snapshot.
Narrow consumers of mode.session before using battle/shown/pending; update pause, Escape,
queue and prompt handling, pointer projection, route layout and save boundaries accordingly.

- Enter deployment with hero placed and four open slots. All unlocked companions are reserve.
- Select a roster card to start placing/repositioning. Click a legal empty starting cell to
  commit placement; keyboard arrows move the board cursor and Enter commits while placing.
- Allow repositioning hero but never remove hero. An explicit Reserve control on a placed
  companion removes it. A sixth fighter, enemy/occupied/off-board/non-starting/blocked cell,
  unknown/unrecruited ID and hero removal are rejected without changing committed placement.
  Reuse the existing integer/bounds cell guard and BattleIntent cursor/hover/click/confirm/cancel/
  return semantics. Moving an existing fighter is allowed at cap; clicking its own cell is a no-op.
- Escape cancels uncommitted selection, preserving any old position; otherwise existing pause
  behavior. A visible Return control cancels deployment back to village. No combat starts.
- Begin button (Enter when not placing) calls createBattle(createEncounterSetup(...)) once
  with reducer-owned valid placements; no second placement or enemy validator. Content tests
  prove fixed spawns and every legal squad size. The existing engine validates construction.
  Discard remaining same-frame edges and stale projected frames during the phase transition;
  reuse runtime's existing session-identity check and input.clear().
- Replays/retries create a fresh deployment with only the default hero; no persistent formations.
  Existing battle pause, reduced-motion, playback, result focus and Return behavior remain.

## Squad combat integration

Replace hero-only action ownership with active living squad fighter: derive from authoritative
turn and shown active ID at settled playback, not selected portrait or heroId. Use it consistently
in selectBattle, selection cursor/facing, reachable overlay, skill/qi/health, forecasts, guard,
gather, end turn and quick slots. The existing shared bag quick slots target the acting ally
(self-use only; ally-target selection is out of scope). Keep heroId solely for defeat, identity,
hero-specific equipment and solo logic. Enemy-only turns dispatch planBattleTurn with that
encounter fighter's profile (guardian post is fixed). Preserve first-command/replan-after-drain,
AI error recovery, reduced motion and input discard while busy. No allied AI or skipping turns.
Reconcile shown data and reset selection when active ID changes; a defeated ally cannot receive
commands or occupy living targeting/initiative. Preserve all existing rules and result priority.

HudBattle derives activeIsSquad and active name, action enablement, art, forecast, cell budget
and quick slots from actual actor; keep hero identity separately. Avoid stale hero assumptions
in BattleHud data attrs, BattleWorldAnchors start-cell label, and active marker. Use catalog
identity by encounter/side/ID and fallback hanzi portraits. BattleEffect and HudDamageNumber
use side: BattleSide in place of target: 'player' | 'rival'; DamageNumbers.svelte uses that side
for the existing ally/enemy color styling. Turn order and health plates are designed and checked
for the actual ten fighters, using data-driven rows and generic overflow rather than fixed counts.
No separate layout for a future 12-fighter encounter. Keep busy/terminal
controls disabled, and preserve accessible focus and existing solo tests.

## Renderer, layout and visual reference

Reviewed Linear attachment Battle HUD mockup 3: deployment (battle-hud-3-deployment.jpg);
the ticket also attaches battle-hud-mockup.html (board 3). The reference has top-center dark
ink banner (布阵 Deployment, instruction), parchment opponents card top-right with grouped
types/counts and archetype/art, central courtyard with dashed jade starting cells, side-colored
rings, selected gold ring, and a bottom full-width dark tray with six cards, portraits,
name/two arts, state badges and count/Begin battle button at right. Use existing art for hero
and Lu, fallback hanzi medallions for other four, no generated art. Follow palette, typography,
hierarchy and spacing; use actual existing Three.js courtyard, not the mockup background.
At 1600x900 match board 3; at 1180x720 compact cards into two rows if required, preserving all
six readable cards and accessible Begin. Do not copy inaccurate illustrative placements/counts.

Add a DeploymentHud component; use existing ink/paper styles and label helpers. Read-only
opponent list and projected health/side indicators; cards/Reserve/Return/Begin use existing
runtime onIntent and pointer focus conventions. Snapshot includes available roster state,
selection/placements, enemy view, starting cells, count, cursor and enabled states, all derived
by simulation. No local duplicate placement state. Include glyph manifest/subset coverage for
new hanzi (布阵, portraits 梅 石 岚 陶 and labels if used) using existing font tooling or
document exact fallback per prior HUD conventions. Preserve accessible English names.

Generalize createWuxiaScene's two actors/rings to a Map keyed by fighter ID. Build the union
of authored disciple and encounter enemy IDs once at scene construction: hero uses the existing
player, lu uses the existing village rival on either side (never both in one encounter), and
other IDs use tinted procedural actors. Clone GLB models for these actors in the existing
attachGlbVillagers asset-ready hook using cloneVillagerModel and the resource registry; no
pool or later-actor allocation. Apply shown/interpolated position, facing and pose per fighter;
set ring color by current side (Lu changes sides), hide absent/reserve actors and dead rings,
restore village actors on Return and dispose owned resources once. Test asset-ready after
battle entry and procedural fallback. No per-frame meshes/materials or new art. Use same yard cell transform for
picking, tints, cursor, rings and rendering. During deployment, centre camera on board with no
turn focus (pass board centre as active to existing battleWuxiaCameraPose); extend the shared
layout/insets breakpoints with deployment phase and same rendered projection for picking.
Reseed using the existing mode/viewport transition mechanism when phase/clear rect changes.
During combat use shown active fighter position, keep all board cells in the clear field.
Use compact multi-fighter health/qi plates with active/aimed detail; avoid pair-only collision
logic and unreadable overlaps. Keep existing 960x640 resize fallback and input gating.

## Acceptance

- Single draft PR, no art/SFX production. Unit tests for roster/save/recruit joins, invalid
  placement and count, no early turns, active-ally commands/forecast/items, per-actor enemy
  profiles, companion death, hero death, and all-enemy victory. Confirm headless rules support
  4–7 enemies; no hypothetical seven-enemy rendering/visual fixture.
- Existing first-day solo journey still works, grants reward once, and completes quest. A
  deterministic stepGame journey drives real BattleIntent sequences through deployment, win
  with five deployed disciples, replay and return; assert hero rules, one reserve at cap,
  defeat/retry, save/reload and reward policy. Establish the winning tactics here first.
- Linear requires an E2E test that deploys and wins practice, so retain one dedicated browser
  victory journey at one viewport with a valid v3 completed-quest fixture, deterministic
  tactics from the stepGame journey, reduced motion, bounded waits and its own 15-minute
  initial budget (measure and adjust from actual timings). The original first-day E2E proves
  roster unlock. Use real UI, no in-page mutation, engine forcing, or win hooks. Run the long
  practice spec in a separate CI job (20-minute ceiling initially) so the existing single-worker
  40-minute suite is not extended. Keep bun run test covering both files locally; no test retries.
- Browser MCP executes deployment through victory, replay and reload at one viewport, and
  repeats only deployment/readability checks at the other. Compare deployment screenshots
  at 1600x900 and 1180x720 against Linear board 3 (banner, cards, arts, opponents, dashed jade
  tiles and gold selection, clear board, no clipping/overlap); capture populated combat and
  result once, verify all ten actors/markers/turn controls and pointer + keyboard placement.
  Do not repeat the full victory merely for screenshots. Evidence in PR comments/CI artifacts,
  not repo screenshots. Chromium web only; no human or native-platform sign-off.
- bun run check, bun run lint, bun run test pass. Existing solo HUD/camera and CI coverage
  regressions are not waived. Update docs and mark the implementation acceptance evidence
  before converting the same draft to ready.
