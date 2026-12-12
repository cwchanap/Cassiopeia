# HPA-1318 — Battle audio playback (design)

Ticket: [HPA-1318](https://linear.app/cwchanap/issue/HPA-1318/battle-audio-playback).
Implementation: [plan](../plans/2026-12-11-hpa-1318-battle-audio-playback.md).
Baseline: main at ee463ae87b2dbf05a9236793233eaf826acdb77b, including HPA-1313 and HPA-1314.
One PR for this ticket, starting with these planning documents; implementation follows on the same branch.

## Goal and scope

Play the existing battle sound effects during presented combat and deliberate battle UI actions.
Use one continuous battle music loop during deployment and combat, and the result loop under
both victory and defeat scrolls. Add a persistent master mute and volume control to the existing
pause panel. Sound must never gate play. No new assets, village music, voice, positional audio,
audio library dependency, new combat rules or HPA-1320 recruitment content.

The 17 effects and two music files already exist in static/audio/battle/. Their generation,
processing and loop seam checks are documented in assets/wuxia/battle-sfx-prompts.txt and
battle-music-prompts.txt. The latter notes an audible musical phrase restart, not a silent gap;
do not claim perfect musical continuity or regenerate assets in this ticket.

## Current seams

- runtime/createGameRuntime.ts owns the RAF, one input snapshot per frame, ordered HUD command
  queue, session transitions, persistence and teardown.
- simulation/state.ts stepGame returns an overlay-changed boolean; orders keyboard and HUD
  battle intents, handles Escape before battle reduction, freezes simulation while paused,
  applies deployment reducer results and creates/retries/returns combat sessions.
- simulation/battleSession.ts separates authoritative battle from shown state. Accepted commands
  enqueue BattleEvent values; drainPlayback applies them to shown at 0.14 s intervals (or
  drains all in one tick for reduced motion). battleShownPosition interpolates moved paths
  before their event is applied. holdHit is a presentation-only sentinel. Initial battle
  construction sets shown directly and discards startup events.
- simulation/deployment.ts reduces accepted selection, placement, reserve and Begin/Return,
  including cancel-or-pause. It can consume several ordered intents and drop stale confirms.
- routes/+page.svelte mounts the runtime using a Svelte attachment; its existing pause-panel
  is visible in exploration/deployment/combat when paused, not over results. Input controller
  already protects focused input elements and lets Escape through. Existing progress save
  is cassiopeia.gameProgress.v4, with no audio fields.

## Architecture

Use a small game/audio/ module (battleAudioCues.ts, createBattleAudio.ts, settings.ts) beside
runtime. Pure simulation stays free of browser/DOM/audio code; battle rules, AI, forecast,
renderer and combat math are unchanged. Use existing plain event data and a typed optional
frame-local presentation notice collector, not an event bus, persistent queue or new store.

Extend stepGame with an optional final collector parameter while keeping its existing boolean
return and all callers' default behavior. Thread through state.ts, battleSession.ts and
deployment.ts only where needed. Notices are neutral presentation facts: a presented engine
event (with event-time source art/side metadata if needed), movement-start with actor/path,
and accepted interaction kind (select/confirm/cancel). No sound names in simulation. The
collector is a fresh array owned by the runtime per tick; it receives notices synchronously
at actual presentation/reduction boundaries. Do not change reducer event order, durations,
command acceptance, state persistence or existing feedback behavior.

For normal playback, record movement-start when a moved event first becomes the pending head
and begins advancing; use a tiny session-local marker only if needed to disambiguate head
identity/zero elapsed (not persisted). Emit other events exactly once at applyBattleEvent,
excluding holdHit. For reduced motion, drain all events in original order and emit one
movement cue per moved event; do not schedule invisible intermediate footsteps. Never infer
audio by polling current pose, health, pending[0] or authoritative final state every RAF.
Movement currently lasts 140 ms total regardless of path length: one footstep at movement
start is intentional rather than overlapping a sound for every grid leg. If animation timing
changes later, the same presentation boundary can expose additional paced steps.

Accepted interaction notices are emitted by the existing intent consumption path, not on
raw DOM clicks/keypresses. On selection, use accepted changed selection (mode/art/target or
deployment card); deliberate click/keyboard cursor changes can tick, passive hover never does.
Confirm only on accepted commands/placement/Begin/Retry/Return (including guard, gather,
pill and end turn); cancel only when Escape or Cancel really clears a selection; Reserve is
a confirm when placement changes. No tick on rejected/no-op/stale/busy/viewport-blocked
intents, native duplicated keyboard activation, Escape that only pauses, or AI commands.
Preserve ordering when several intents are consumed in one frame; accepted selection and
command are not double-counted as two UI confirmations. A two-click target selection emits
select then confirm. Deployment-to-combat Begin can emit confirm before first turn chime.
Runtime-created initial combat (including retry) gets a single initial squad turn chime
from its shown active fighter, since startup events are not played. Later turnStarted events
chime only for a living squad fighter (hero or companion), never enemies. Read factual
fighter metadata from the presented session; don't recompute guard/attack rules.

## Sound mapping

All filenames below are relative to static/audio/battle/ and end in .mp3. Keep one typed
catalog with sound IDs, relative paths, and a data table for all current MoveIds, with a
catalog-coverage test so future moves can add a mapping without new branches. Use the
existing MOVES catalog for move metadata, no duplicate rules table. Runtime mapping owns
any remembered last strike per source within the active playback batch for damage events,
or receives the move ID as neutral presentation metadata. Clear it at session change;
countered events establish a new strike association. Do not alter the engine event schema
just to carry a filename.

| Presented fact | Sound |
| --- | --- |
| Movement start (normal or reduced) | footstep-stone |
| sword_cut, cloud_sweep | sword-cut |
| piercing_thrust | sword-thrust |
| palm_strike, mountain_palm, stone_breaker | palm-strike |
| staff_sweep, crossing_staff, whirling_staff | staff-sweep |
| dart_toss, twin_darts, falling_willow | dart-throw |
| damaged by a dart move | dart-hit (one per actual damage event) |
| guarded | guard-up |
| damaged with guardPercent below 100 | guard-block, unless that hit is followed by its counter cue (see below) |
| countered | guard-block when not already emitted for that defender's triggering guarded hit; use its move's strike association for subsequent damage |
| qiGathered | gather-qi |
| defeated | fighter-falls |
| turnStarted for player side, including initial shown turn | turn-chime |
| battleEnded victory/defeat | victory-sting / defeat-sting |
| Accepted select/confirm/cancel | ui-select / ui-confirm / ui-cancel |
| roundStarted, turnEnded, itemUsed, holdHit, ordinary non-dart non-guard damage | silent (pill confirm still ticks) |

guard-block contains a counter whoosh. Prefer playing it once at the guarded damage boundary;
suppress a duplicate on the immediately related countered event (same defender/attacker) by
tracking the guarded hit in the active attack presentation, including when split across
frames; if countered has no preceding guarded sound, play it there. A guarded dart impact
uses guard-block instead of dart-hit. Do not require looking ahead or delaying a hit.
The counter sound represents the counter strike rather than layering an additional identical
weapon sound; record its move ID for counter damage. Multiple independent guarded hits and
counters remain independent, and state is reset at a new attack/turn/session as appropriate.
The mapping is a pure reducer over notices + small ephemeral context; no calls into rules.

## Browser playback and lifecycle

Use native Web Audio: one lazily created AudioContext, one master GainNode (muted => zero),
fixed music/effect gains (music 0.5, effects 0.8, initial master 0.7), cached decoded
AudioBuffers and disposable AudioBufferSourceNodes. Music source.loop = true over the decoded
buffer; no JS timer or repeated play call at the seam. Use the SvelteKit base path for
static URLs. Keep asset loading independent per file, cache successful or failed results for
this runtime lifetime, catch fetch/decode/start/resume failures and avoid per-frame retries.
A failed asset is silent; the rest of the game and other audio continue. No media dependency.

Create/resume the context directly from a trusted activation (capture mouse pointerdown,
touch/pen pointerup, non-modifier keydown or trusted click as fallback; do not prevent default
or stop propagation). No sound before activation; no context work in SSR. Register once on
runtime start, retry resume on subsequent trusted activation if blocked, remove on dispose.
Start loading once on activation. No gameplay wait on decode; early SFX before their buffer
is ready are dropped rather than replayed late, and music starts when its current desired
buffer becomes ready. A late fetch/decode may populate cache but may not start obsolete
music, play stale effects, or resurrect a disposed context. Check lifetime and desired track
after awaits. If unsupported or construction fails, degrade silently.

Runtime drives the controller once per frame with notices and desired music, derived from
actual mode/session/result, not from the authoritative battle outcome:
- Exploration/dialogue, including first page load: no music.
- Deployment and combat before presented result: battle loop. Begin never restarts it.
- Result visible after drain: stop battle source, start result loop, play the outcome sting
  once at presented battleEnded. Sting may overlap result music and must survive this
  same-session transition. No restart on subsequent frames.
- Retry/Replay: cancel old effects, reset cue context; start battle loop and initial turn
  cue when combat begins. Return from result/deployment: stop music and old battle voices;
  allow the single accepted exit UI tick as it belongs to that action, not village ambience.
- Pause: keep current background music and let in-flight short sounds finish; no new combat
  cues while simulation is frozen. Resume never replays cues or restarts music. A master
  mute changes gain immediately without restarting the current track; unmute does not
  replay missed cues. Muted new one-shots may be dropped.
- Dispose: remove activation listeners, abort outstanding asset requests, invalidate
  completions, stop/disconnect every live source and close context (catch close failure).
  Idempotent, including partial initialization failure. Release completed one-shot nodes.
  Keep source counts bounded (e.g. 12 simultaneous one-shots; stop oldest before adding
  another); keep a single music source. No audio exception escapes into the game RAF.

Use the runtime's existing session identity, not encounterId alone, for retry detection.
When Begin replaces deployment with combat retain music; when leaving/replacing a result
stop old sounds before processing transition notices. Never stop the just-started terminal
sting merely because desired music changed within the same combat session.

## Settings and HUD

Runtime-owned AudioSettings = { muted: boolean, volume: number } (0..1), default false/0.7.
Persist alongside gameplay in localStorage under cassiopeia.audioSettings.v1, independent
of v4 progress: no simulation state, progress version bump or migration. Audio preferences
survive a reload or fresh progression; malformed/unavailable storage defaults safely,
finite values clamp, and failed writes do not undo current controls. Persist only actual
setting changes, never on animation frames. Do not save context, tracks or pending cues.

Expose runtime setMuted/setVolume plus an optional onAudioSettingsUpdate callback for the
route; publish the loaded setting on start and changes immediately, independent of stepGame
and its pause gate. In the existing ink-and-paper pause panel, add a labeled checkbox
"Mute sound" and labeled native range "Volume" (0–100%, 5% steps, display numeric value).
Keep the slider usable while muted so it controls the remembered level; zero volume is
silent independently of mute. Style with existing paper/ink/cinnabar tokens and focus
outline, keep Escape resume and range arrow keys native; prevent game movement when
interacting with controls. No new overlay or art. No Linear mockup is attached, so verify
a browser MCP screenshot of the actual pause panel against existing HUD style and the
specified layout, at 1280×800 and the supported 960×640 size.

## Acceptance

- Real Chromium browser journey: no playback before first trusted input; enter a first-day
  spar, see and hear/measure move, attack, guard, gather, turn and terminal cues in
  presentation order; win and lose/retry using normal controls. Result track and matching
  sting occur once, return is silent after the exit tick, gameplay/rewards unchanged.
- In squad practice, deployment plays the battle track, accepted selection/placement
  ticks once, Begin preserves the exact music source, companion turns chime and result
  transitions correctly. Pause mid-playback and resume without duplicated/missed notices.
- Both decoded tracks use a continuous buffer loop with no timer/restart seam; run a
  browser check spanning a loop boundary (or render two passes with OfflineAudioContext
  and inspect the decoded boundary for padding/silence). Asset notes acknowledge musical
  phrase restart; do not mistake this for a scheduling gap.
- Set 35% volume, mute/unmute, verify master gain and immediate state; while muted change
  volume, reload and verify both persisted; confirm range keys do not command fighters.
  Storage failures and missing/invalid assets leave battles and UI usable. Verify a real
  network failure in-browser.
- Browser MCP is required for end-to-end evidence, using real gestures and actual decoded
  Web Audio start/stop/loop/gain instrumentation (test harness only, no production debug
  globals or simulated gameplay commands). Capture the pause, deployment, combat and
  result screenshots; check clipping, labels, style and no HUD regressions at both sizes.
  Attach evidence outside tracked source; one browser platform is sufficient. Automated
  Vitest and Playwright assertions accompany the MCP run.
- All 19 file paths and all current move IDs covered, tests for cue order, repeated
  frames, reduced motion, guard/counter dedupe, initial allied turn, UI acceptance, stale
  loads, failures, mute/volume, cleanup, and unchanged progress/rewards.
- bun run check, bun run lint, bun run test, and bun run build pass.
