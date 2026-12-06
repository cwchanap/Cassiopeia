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

Use a small data module beside battle/content.ts, re-exported through battle/index.ts if needed.
Stable disciple IDs, immutable identity/name/short name/model tint/base template in the catalog;
save joined entries with ID, externalArtId and internalArtId, in catalog order. No duplicated
stats or HP in saves. Starting templates below are proposed balance values (tune within this PR
using a deterministic winning journey, not new progression systems).

| ID   | Name              | External art    | Internal art          | HP / power / agility |
| ---- | ----------------- | --------------- | --------------------- | -------------------- |
| hero | Initiate          | Sect Sword Form | Sect Breathing Method | 100 / 10 / 20        |
| lu   | Senior Brother Lu | Sect Sword Form | Iron Body             | 100 / 9 / 10         |
| mei  | Junior Sister Mei | Willow Darts    | Flowing Cloud Steps   | 80 / 9 / 18          |
| shi  | Brother Shi       | Monk Staff      | Iron Body             | 115 / 10 / 9         |
| lan  | Sister Lan        | Sect Sword Form | Flowing Cloud Steps   | 90 / 10 / 16         |
| tao  | Brother Tao       | Willow Darts    | Sect Breathing Method | 85 / 9 / 14          |

The existing solo Lu opponent remains unchanged (Sect Breathing Method and LU_PROFILE).
Hero equipment still adds health/power as createSparSetup does; qi derives from internal art.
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
Encounter content holds terrain, starting cells and enemy setup/profile/identity. Setup builders
accept placements and saved roster, use current items for hero and shared bag, and create the
existing BattleSetup. Do not hardcode five enemies into rules/UI; support four to seven authored
opponents in data and renderer; only practice is playable here. Test a seven-enemy fixture.

## Save and quest boundary

Bump GAME_SAVE_KEY from cassiopeia.gameProgress.v2 to cassiopeia.gameProgress.v3 in save.ts;
payload { items, quest, roster }. No migration or dual read. Fresh roster contains hero; validate
known unique IDs, correct art categories and required hero on load; malformed v3 falls back
to fresh progress like current save.ts. Use the same clone/normalize boundary as items/quest.
createInitialGameState accepts roster; runtime's initial and changed-progress serialization
includes it. Never save placements, battle phase, current HP/qi, AI, results or presentation.
Update existing v2 fixture seed keys/payloads, tests and AGENTS.md. Save a consistent roster and
quest in one write, after result finalization.

On first-day solo victory, reconcile pills, grant the existing one-time reward and advance the
quest as today; join Lu, then add Mei/Shi/Lan/Tao on quest completion, idempotently. No joins on
defeat/retry/replayed solo victory. Implement addDisciple as a small catalog-backed operation
so HPA-1320 can replace the four automatic joins. Do not derive roster anew on every reload.
After quest completion, talking to Lu at his existing village post offers practice dialogue
and starts deployment at its end. Before completion his quest and ambient dialogue are unchanged.
A solo result's Retry/Spar again still restarts the same solo encounter, even after quest completion;
Return then talking to Lu opens practice. Practice victory reconciles spent pills once; no reward
or quest progress (HPA-1319 owns the manual). Defeat preserves village bag and roster, as today.

## Deployment and session lifecycle

Keep GameMode.kind = battle for both phases, so exploration movement and inventory stay blocked.
Add an explicit session discriminant (deployment | combat). Preserve the existing BattleSession
combat object and engine interface; use a DeploymentSession with encounter ID, placements,
selected disciple ID, cursor and queued intents. Both phases share the existing arrival-ordered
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
  Moving an existing fighter is allowed at cap; clicking its own cell is a no-op.
- Escape cancels uncommitted selection, preserving any old position; otherwise existing pause
  behavior. A visible Return control cancels deployment back to village. No combat starts.
- Begin button (Enter when not placing) validates hero, 1–5 unique legal cells, known joined
  disciples and fixed enemy placements; builds setup once and creates the combat session.
  Discard remaining same-frame edges and stale projected frames during the phase transition.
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
identity by ID and fallback hanzi portraits. Battle effects/damage numbers use fighter ID or
side instead of treating every non-hero as rival; preserve existing ally/enemy color styling.
Turn order supports up to 12 fighters (5+7) with compact medallions/controlled wrapping or
horizontal scrolling, keeping current/next rounds and active fighter visible. Keep busy/terminal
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

Generalize createWuxiaScene's two actors/rings to keyed fighter views; reuse existing hero and
solo rival, pool/allocate bounded additional actors for roster/enemy IDs, clone existing GLB
models with per-actor tinted atlas materials and procedural fallback (cloneVillagerModel and
existing resource registry). Apply shown/interpolated position, facing and pose per fighter;
hide removed/reserve actors and dead rings; reset/hide battle actors on Return, repeated
deployment and disposal. Handle late asset completion and shared geometry/material ownership.
Do not create new meshes/materials every frame. No new art. Use same yard cell transform for
picking, tints, cursor, rings and rendering. During deployment, centre camera on board with no
turn focus; extend the shared layout/insets contract with deployment phase and same rendered
projection for picking. On phase/viewport changes, reseed pose to avoid unsafe interpolation.
During combat use shown active fighter position, keep all board cells in the clear field.
Use compact multi-fighter health/qi plates with active/aimed detail; avoid pair-only collision
logic and unreadable overlaps. Keep existing 960x640 resize fallback and input gating.

## Acceptance

- Single draft PR, no art/SFX production. Unit tests for roster/save/recruit joins, invalid
  placement and count, no early turns, active-ally commands/forecast/items, per-actor enemy
  profiles, companion death, hero death, and all-enemy victory (including 7-enemy fixture).
- Existing first-day solo journey still works, grants reward once, and completes quest. New
  deterministic journey builds authored practice setup and wins with five deployed disciples;
  verify the one remaining reserve at full deployment, hero rules, rejection, defeat/retry and save.
- Playwright browser E2E uses normal UI to unlock/enter practice, place/reposition five,
  start, control multiple allies and win, replay, and reload to verify roster. No direct
  mutation of live battle state or automatic victory shortcuts. A valid v3 completed-quest
  fixture is acceptable for the focused long practice E2E; the first-day E2E must separately
  verify actual roster unlock.
- Browser MCP executes the real flow and captures deployment at 1600x900 and 1180x720; compare
  against Linear board 3 for visual parity (banner, cards/badges, readable arts, opponents,
  dashed jade tiles and gold selection, clear board, no clipping/overlap). Capture populated
  combat and result at those sizes, verify all actors/markers/turn controls, and exercise
  pointer + keyboard placement and retry. Keep evidence as PR attachments/CI artifacts, not
  repo screenshots. Browser Chromium is sufficient; no human or native-platform sign-off.
- bun run check, bun run lint, bun run test pass. Existing solo HUD/camera and CI coverage
  regressions are not waived. Update docs and mark the implementation acceptance evidence
  before converting the same draft to ready.
