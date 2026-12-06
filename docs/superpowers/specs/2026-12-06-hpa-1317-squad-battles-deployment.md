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
with encounterId, placements, selected disciple ID, cursor and queued intents. Both phases
share the existing arrival-ordered intent path, pause gating and scene/runtime lifetime. No fake BattleState, initial turn,
or AI before Begin. The deployment command reducer owns legality and changes; HUD emits raw
intents only. Expose deployment-specific plain snapshot alongside the existing combat snapshot.
Narrow consumers of mode.session before using battle/shown/pending; update pause, Escape,
queue and prompt handling, pointer projection, route layout and save boundaries accordingly.

- Enter deployment with hero placed and four open slots. All unlocked companions are reserve.
- Extend BattleIntent with selectDisciple { discipleId: DiscipleId }, reserveDisciple
  { discipleId: DiscipleId }, and beginBattle. These are distinct intents from confirm.
  Select a roster card to start placing/repositioning; on activation by either pointer or
  keyboard, explicitly focus the existing sceneHost (without scrolling), so the input
  controller can deliver arrows/WASD/Enter to the board. Keep Reserve, Begin and Return
  native buttons, and preserve Tab navigation. A legal empty cell click or keyboard confirm
  commits placement. Enter on the scene starts battle only when not placing.
- Allow repositioning hero but never remove hero. An explicit Reserve control on a placed
  companion removes it. A sixth fighter, enemy/occupied/off-board/non-starting/blocked cell,
  unknown/unrecruited ID and hero removal are rejected without changing committed placement.
  Reuse the existing integer/bounds cell guard and BattleIntent cursor/hover/click/confirm/cancel/
  return semantics. Moving an existing fighter is allowed at cap; clicking its own cell is a no-op.
- Escape arrives as input.pause, not cancel. Make cancelBattleSelection phase-aware: clear
  uncommitted selected disciple while preserving the old position; otherwise use existing
  pause/resume behavior. Explicit cancel does the same. Deployment ignores combat-only
  moveMode/selectMove/guard/gatherQi/faceMode/useQuickSlot/retry; combat ignores deployment-only
  intents. A visible Return control cancels deployment back to village. No combat starts.
- Begin button always emits beginBattle, even while placing; discard any uncommitted selection
  and start with exactly the committed positions/count. The scene's confirm is contextual
  (place while selecting, begin otherwise). Begin calls createBattle(createEncounterSetup(...))
  once with reducer-owned valid placements; no second placement or enemy validator. Content
  tests prove fixed spawns and every legal squad size. The existing engine validates construction.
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
for the existing ally/enemy color styling. Remove solo-only copy: BattleFighterPanel uses
side/identity-aware labels; AI failures and state.ts battlePrompt name the actual failing enemy
rather than Lu. BattleForecast.svelte distinguishes terminal outcome from actorDefeated with
outcome=ongoing (a companion falls to a counter, but combat continues).

Design for the actual ten fighters. BattleTurnOrder keeps the existing two-fighter layout;
for squads, use compact current-round tokens in a bounded scrollable lane, keep the active
fighter visible as initiative advances, and cap the visible next-round preview at three tokens
on wide; omit that visual preview on compact/narrow (full current order remains accessible).
Derive lane width from the same layout breakpoints and objective reservation, not the viewport
alone. Geometry tests at 960x640, 1180x720 and 1600x900 must assert no intersection with the
objective panel and no uncontrolled overflow. BattleWorldAnchors filters health > 0; use slim
bar-only plates for non-active/non-aimed fighters and full detail for active and aimed where
space allows. If dense targets would collide, compact them and rely on the existing forecast
panel for full target detail. Avoid pair-only offset logic for dense squads; test crowded starting
cells and defeated fighters. Preserve solo appearance, accessible focus and disabled busy/result
controls. No separate layout for a future 12-fighter encounter.

## Renderer, layout and visual reference

Reviewed Linear attachment Battle HUD mockup 3: deployment (battle-hud-3-deployment.jpg);
the ticket also attaches battle-hud-mockup.html (board 3). The reference has top-center dark
ink banner (布阵 Deployment, instruction), parchment opponents card top-right with grouped
types/counts and archetype/art, central courtyard with dashed jade starting cells, side-colored
rings, selected gold ring, and a bottom full-width dark tray with six cards, portraits,
name/two arts, state badges and count/Begin battle button at right. Use existing art for hero
and Lu, fallback hanzi medallions for other four, no generated art. Follow palette, typography,
hierarchy and spacing; use actual existing Three.js courtyard, not the mockup background.
At 1600x900 match board 3; at 1180x720 keep a compact single-row tray (six roughly 150px cards
and a roughly 190px count/Begin region, with gaps included in the available width). Only the
960x640 narrow layout uses tighter or two-row cards; reserve their actual height in camera insets.
Keep all six names/arts/states readable and controls accessible. Do not copy illustrative counts.

Add a DeploymentHud component; use existing ink/paper styles and label helpers. Read-only
opponent list and projected health/side indicators; cards/Reserve/Return/Begin use existing
runtime onIntent; roster selection transfers focus to sceneHost for keyboard as well as pointer.
Snapshot includes roster state, selection/placements, enemy view, starting cells, count, cursor
and enabled states, all derived by simulation. No local duplicate placement state. Preserve
accessible English names.

Font coverage is mandatory: obtain the OFL MaShanZheng-Regular.ttf from upstream Google Fonts
(ofl/mashanzheng; record source revision and checksum). The source TTF is not in the repo.
Add 布阵梅石岚陶 to hanzi-glyphs.txt and the corresponding labels/fallback mapping. Extend
scripts/build_wuxia_fonts.py to accept an optional Latin TTF argument so a Hanzi-only rebuild
regenerates MaShanZheng-hanzi.woff2, hanzi-subset-coverage.txt and hanzi-subset.sha256 together,
without changing the Latin font; existing two-argument usage still works. Commit regenerated
subset artifacts, not source TTFs. Verify fonts.spec.ts including all six glyphs and the binary
checksum. Do not defer to a system font or waive the gate.

Generalize createWuxiaScene's two actors/rings to a Map keyed by fighter ID. Build the union
of authored disciple and encounter enemy IDs once at scene construction: hero uses the existing
player, lu uses the existing village rival on either side (never both in one encounter), and
other IDs use tinted procedural actors. Clone existing GLB models for these actors in the
asset-ready hook using cloneVillagerModel and the resource registry, before addInkSilhouette
on Player (or use un-inked Mentor/Rival sources). Include all clones in the existing clone
teardown list (rename glbVillagers to glbClones if clearer); detach before disposeAssets and
scene traversal, with shared GLB geometry/texture owned by the asset loader and registered tint
materials owned by the scene. NPCs use PLAYER_RENDER_ORDER with no IS_INK meshes. No pool or
later-actor allocation. Apply shown/interpolated position, facing and pose per fighter; set
ring color by current side (Lu changes sides), explicitly sync rival.visible with Lu placement,
hide absent/reserve actors and dead rings, restore village actors on Return and dispose owned
resources once. Test asset-ready after battle entry and procedural fallback. No per-frame
meshes/materials or new art.

Use same yard cell transform for picking, tints, cursor, rings and rendering. During deployment,
centre camera on board with no turn focus (pass board centre as active to existing
battleWuxiaCameraPose). Add deployment WIDE/COMPACT/NARROW breakpoints in layout.ts; pass
phase explicitly to battleLayout(viewport, phase), getBattleInsets and isBattleViewportSupported
so route CSS, scene clear-field insets and input gating share one contract. Lift the existing
battle-viewport-fallback to +page.svelte for both phases; do not render either phase HUD or
accept gameplay intents below supported size. Track renderedBattlePhase in createWuxiaScene
and reseed on Begin/phase change as well as mode/viewport change. Use the last rendered frame
for picking. In combat aim snapping, find a legal target entry in getMoveTargets whose
targetIds includes the fighter before measuring screen distance or updating closest; skip
unmatched fighters (including allies and out-of-range enemies), retain living/shown checks,
and use the matched aim. During combat track shown active actor, keep all board cells in clear
field. Verify deployment camera contract and fallback at 960x640, 1180x720 and 1600x900.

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
  initial budget (measure and adjust from actual timings). Reuse page.clock install/pauseAt
  after asset readiness and advanceFrame (fastForward(50)) to pace real RAF/render frames.
  The original first-day E2E proves roster unlock. Use real UI, no in-page mutation, engine
  forcing, or win hooks. Capture deployment at both required sizes, populated combat and result
  via attachHudShot in the single automated victory run; resize back before combat.
  Use Playwright projects: default inherits current testMatch and ignores only the new practice
  spec; squad-practice matches only that spec. Each CI job passes its own --project, with 40/20
  minute ceilings initially, one worker, zero retries, distinct artifacts. Local bun run test
  runs both projects, retaining demo and future E2E specs; confirm with playwright --list.
- Agent acceptance via MCP: use the automated real browser victory run and its report/artifacts
  as the victory/replay/reload evidence (execute via available MCP runner or inspect the CI run
  via GitHub MCP). Use Browser MCP on live deployment to exercise pointer and keyboard placement
  and verify visual parity at 1600x900 and readability at 1180x720 against Linear board 3 (banner,
  cards/arts, opponents, dashed jade tiles and gold selection, clear board, no clipping/overlap).
  Inspect combat/result captures from the same run; also assert turn-order/objective geometry,
  full ten-actor presentation and phase/fallback behavior at 960x640 in automated tests.
  No duplicate manually driven 5v5 victory. Evidence in PR comments/CI artifacts, not committed
  screenshots. Chromium web only; no human or native-platform sign-off.
- bun run check, bun run lint, bun run test pass. Existing solo HUD/camera and CI coverage
  regressions are not waived. Update docs and mark the implementation acceptance evidence
  before converting the same draft to ready.
