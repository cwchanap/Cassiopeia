# HPA-1318 — Battle audio playback (design)

Ticket: [HPA-1318](https://linear.app/cwchanap/issue/HPA-1318/battle-audio-playback).
Implementation: [plan](../plans/2026-12-11-hpa-1318-battle-audio-playback.md).
Baseline: main at ee463ae87b2dbf05a9236793233eaf826acdb77b, including HPA-1313 and HPA-1314.
One PR for this ticket, starting with these planning documents; implementation follows on the same branch.

## Goal and scope

Play existing sound effects during presented combat and deliberate battle UI actions. Use
one continuous battle music loop during deployment and combat, and the result loop under
both victory and defeat scrolls. Add a persistent master mute and volume control to the
existing pause panel. Audio must never gate play. No new assets, village music, voice,
positional audio, new audio dependency, new battle rules or HPA-1320 recruitment content.

All 17 effects and two music tracks are in static/audio/battle/. Generation, processing
and loop checks are documented in assets/wuxia/battle-sfx-prompts.txt and
battle-music-prompts.txt. The latter notes an audible musical phrase restart, not a silent
gap; do not claim perfect musical continuity or regenerate assets in this ticket.

## Existing seams and architecture

- runtime/createGameRuntime.ts owns RAF, input/command ordering, mode/session identity,
  renderer, persistence and teardown.
- simulation/state.ts stepGame orders keyboard and HUD intents, handles Escape before
  battle reduction, freezes simulation while paused, applies deployment results and
  creates/retries/returns combat sessions.
- simulation/battleSession.ts separates authoritative battle from shown state.
  drainPlayback applies BattleEvent values at 0.14 s intervals (or drains all in one
  tick with reduced motion). Initial combat initializes shown directly; startup events
  are not replayed. Movement is a single-event batch (battle/rules.ts move case).
- simulation/deployment.ts is a pure reducer returning session, signal and processed.
- routes/+page.svelte mounts the runtime via an attachment. Its existing pause panel
  is visible while paused, except over results. Input controller already treats
  native input elements as editing and allows Escape.
- runtime/save.ts persists v4 gameplay progress. render/wuxiaAssets.ts establishes
  the base-path and optional-asset failure conventions.

Add game/audio/battleAudioCues.ts and createBattleAudio.ts. Keep audio/DOM code out of
simulation and the Three.js renderer. Use plain existing events, one runtime controller,
one frame-local notice array and a stateless sound mapping. No event bus, state store,
persistent cue queue or parallel battle rules.

## Presentation notices

In simulation/types.ts define BattlePresentationNotice as BattleEvent plus three
neutral UI facts (uiSelect, uiConfirm, uiCancel, each a type-discriminated object).
stepGame(state, input, dt, commands = [], notices = []) keeps its boolean return;
thread the required collector through internal state/frame and battle-session
functions. Direct stepBattleSession callers can use a default empty array at its
public boundary. For deployment, add notices to the existing DeploymentStepResult
record (including early returns); state.ts appends that ordered result to its frame
collector. Do not put a collector argument on the pure deployment reducer.

At the existing drainPlayback/applyBattleEvent boundary append each applied real
BattleEvent once, skipping holdHit. Use the same boundary for normal and reduced
motion. For moved, play one footstep at the arrival/foot-plant boundary of the current
140 ms whole-path animation. This is intentional: no movement-start notice, pending
head marker, or timers per path leg. If movement duration later becomes longer, revisit
paced steps then. Never poll pending[0], poses, health or authoritative outcome to infer
sounds. Do not change playback, AI or reducer semantics to implement cues.

Classify UI cues at accepted intent boundaries, not on raw DOM events:

- Combat: classify each intent once in the existing stepBattleSession intent loop,
  after selection rejection and applySafely acceptance. An accepted engine command
  is one confirm; a rejected command is silent even if selection changed. A successful
  cancel is one cancel. Otherwise an accepted meaningful selection change is select;
  compare fields (mode, moveId, cursor/aim coordinates, facing, confirmed), not object
  identity, since reducers allocate on no-ops. Passive hover and pointerExit are silent.
  A target click then confirm ticks select then confirm; a movement click that applies
  a command ticks confirm only. Guard, gather, pill, end turn also confirm.
  In stepBattleSessionFrame, emit one uiConfirm immediately before returning an
  accepted Retry or Return signal, including confirm-as-Return, in the result
  and AI-error recovery branches. Only the first consumed lifecycle intent ticks.
- Deployment: record cues per consumed intent in its result. Successful changed
  selection/cursor is select (not passive hover); changed placement/reserve is confirm
  even if it also clears selection. A placement on its own cell or already-reserved
  disciple is a no-op, not a confirm; determine acceptance from the actual per-intent
  result and changed placement, not accumulated feedback. Begin/Return confirm only
  on the actual lifecycle signal. Cancel emits only if it clears selection.
- state.ts emits only Escape cancel when cancelBattleSelection returns true; each
  session stepper owns its own lifecycle confirm. Escape that only pauses/resumes
  is silent.
  Preserve existing ordered intents, stale-confirm suppression and pause-edge queue;
  do not emit for rejected/no-op/busy/discarded/viewport-blocked input or AI commands.
  Accepted earlier intents remain audible if a later one fails or pauses the frame.

A new combat session gets its initial turn chime once if its shown active fighter
is on the squad, since createBattleSession does not replay startup events. Emit after
any accepted Begin/Retry UI cues. Subsequent turnStarted events chime for squad actors
(hero or companion), never enemies. Normal playback and reduced motion use the same
mapping. No change to the battle engine event schema or startup events.

## Stateless sound mapping

Use the 19 file stems as SoundId, with a constant list/union for loading and the
Node file-existence test. Derive each URL as the SvelteKit base followed by
/audio/battle/{id}.mp3, as with the model asset. STRIKE: Record<MoveId, SoundId> is
exhaustive at compile time. Keep file names and sound mappings outside simulation.
cueFor(notice, battle: BattleState | null) returns a sound ID or null. UI notices
need no battle; presented engine events are mapped using the current combat session.
The only fighter data read is stable identity metadata (side and externalArtId).
Fighter arts are fixed at construction for the entire battle; counters use the
defender's own basic move (battle/rules.ts). Do not reconstruct damage formulas.

| Presented fact                                                                 | Sound ID                           |
| ------------------------------------------------------------------------------ | ---------------------------------- |
| moved                                                                          | footstep-stone                     |
| attacked: sword_cut, cloud_sweep                                               | sword-cut                          |
| attacked: piercing_thrust                                                      | sword-thrust                       |
| attacked: palm_strike, mountain_palm, stone_breaker                            | palm-strike                        |
| attacked: staff_sweep, crossing_staff, whirling_staff                          | staff-sweep                        |
| attacked: dart_toss, twin_darts, falling_willow                                | dart-throw                         |
| damaged: guardPercent below 100                                                | guard-block                        |
| damaged: otherwise, source's externalArtId is willow_darts                     | dart-hit                           |
| guarded                                                                        | guard-up                           |
| qiGathered                                                                     | gather-qi                          |
| defeated                                                                       | fighter-falls                      |
| turnStarted: actor on squad                                                    | turn-chime                         |
| battleEnded: victory / defeat                                                  | victory-sting / defeat-sting       |
| uiSelect / uiConfirm / uiCancel                                                | ui-select / ui-confirm / ui-cancel |
| countered, roundStarted, turnEnded, itemUsed, other damaged, enemy turnStarted | silent                             |

The existing guard-block clip includes a counter whoosh. Every counter requires a
surviving guarding defender and a non-ignoreGuard strike (rules.ts resolveAttack,
resolveHit and canCounter); the triggering damaged event already has a guard
reduction. Play guard-block there, not again on countered. The counter damage is
mapped just like other damage using its actual source's immutable art. Guarded
dart damage takes the guard sound instead of dart-hit. Multiple guarded hits map
independently. No strike association, look-ahead, suppression state, reset
bookkeeping or test for an impossible unguarded counter.

## Browser audio and lifecycle

One lazily created native AudioContext, one master GainNode (muted = zero),
fixed music/effect gains (0.5/0.8), cached decoded buffers, one music source
and a set of live one-shot sources removed on ended. Use source.loop = true over
the full decoded music buffer, no JS timer or repeated start at seams.
createBattleAudio exposes setTrack, play, stopEffects, setAudioSettings and dispose.

In createGameRuntime.start(), construct the audio controller only after
createWuxiaScene succeeds, before publish. A failed scene initialization must not
construct audio or attach its activation listeners. Keep the controller nullable
until then; dispose it through the existing runtime cleanup if created. Register
capture pointerdown, pointerup and keydown activation listeners at construction;
only trusted gestures can create/resume the context, in the gesture handler itself.
Remove listeners once the context is running or on dispose. If resume is blocked,
leave listeners for a later gesture. No preventDefault or input changes, no audio
during SSR, and no start before activation. Once activated load each of the 19
static files once using fetch/decode; do not block gameplay. Drop a one-shot if its
buffer is not ready; never replay it late. Start music only once its currently
desired buffer and a running context are available. Warn once per failed file
(console.warn with ID, as for optional model assets); cache failures and continue
loading other files. Do not retry failed assets every frame.

Catch synchronous and asynchronous audio failures at the controller boundary
(including resume, decode, start and close); they must never escape into RAF or
turn into an unhandled rejection. Check disposed after each await before using
resources; check latest desired track before starting music. No obsolete track
or effect may start after Return, replacement or teardown. Cleanup removes
listeners, stops/disconnects sources and closes context, and is safe twice.
Keep this simple: no source cap/eviction, fetch cancellation, elaborate recovery
state machine or per-device activation rules. Outstanding fetches may finish but
are ignored after dispose.

Runtime derives desiredTrack(state):

- Exploration/dialogue: null.
- Deployment and ongoing combat (until session.result exists): music-battle-loop.
- Presented result scroll: music-result-loop, regardless of outcome.

Each frame after stepGame:

1. If the actual session identity changed, stop old effects (not music). Initial
   combat is detected here, including Begin and retry. Same encounter ID is not
   sufficient to detect replacement.
2. setTrack(desiredTrack(state)); identical tracks are a no-op, so deployment to
   combat preserves the exact source. Track change stops the old music source.
3. Play the frame's notices in order, with the current combat metadata where
   present; UI notices work even on Return to exploration. Then play any
   initial squad-turn chime once. When a session changes, lifecycle notices are
   UI-only; do not interpret old combat events against a new session.

A battleEnded sting plays once at the presentation boundary, and survives the
switch to result music within the same combat session. Retry/Replay stops the
old result voices and selects battle music; Return stops old voices/music before
the single accepted exit tick. Pause needs no audio branch: no new combat events
while stepGame is paused; music continues and short in-flight sounds finish.
Mute changes gain immediately without restarting music; unmute does not replay
missed sounds. Muted one-shots can be dropped. No audio errors change state,
rendering, progress or input.

## Settings and HUD

AudioSettings = { muted: boolean, volume: number } (0..1), default false/0.7.
Add loadAudioSettings and saveAudioSettings to runtime/save.ts using its existing
Storage injection and defensive parsing pattern, separate key
cassiopeia.audioSettings.v1. Defaults for malformed/unavailable storage; finite
volume clamps. Progress reset/reload does not reset preferences; v4 gameplay
format and save key are unchanged. Failed writes do not undo the current control.
Only write from user input, not RAF; no special dirty-write machinery.

The route owns reactive audio settings, initialized from storage in the browser
mountRuntime attachment. Pass the loaded local value (not a reactive read which
could re-run the attachment on slider changes) in RuntimeOptions; allow defaults
for existing callers. On change, update route state, call runtime.setAudioSettings
with the full value and save it. No runtime-to-route callback. Runtime forwards
settings to its audio controller; it neither loads nor saves preferences.

Add a labeled checkbox "Mute sound" and labeled native range "Volume" (0–100%,
5% steps, numeric value visible) to the existing pause panel. Slider remains
usable while muted, zero volume is independently silent. Reuse paper/ink/cinnabar
tokens and visible focus. Set z-index: 3 on .pause-panel specifically (not the
shared .fallback-panel rule), above battle/deployment chrome at 1–2 and below
.viewport-fallback at 4. The HUD remains mounted while paused; its panels must
not intercept pointer input on the pause controls, especially at 960×640. Keep
pointer-events: auto. No extra keyboard handlers: the existing input controller
protects input elements and allows Escape resume. No new overlay/art.
No attached Linear mockup; compare actual browser MCP screenshots against
existing ink-and-paper HUD at 1280×800 and supported 960×640.

## Acceptance

- One shared real-browser audio journey, with Playwright automated regression
  assertions and a browser/Playwright MCP execution of the same flow/probe for E2E
  acceptance. Reuse instrumentation and journey steps, not two independently
  maintained scripts. No production test globals, fabricated battle results or
  human acceptance. One Chromium platform is sufficient.
- Before trusted input no context/source starts. In first-day spar, normal
  presented moves, attacks, guard, gather, squad turns and matching outcome
  sounds start exactly once. Win and defeat/retry/return through real controls;
  music changes at result, return silences music, gameplay rewards unchanged.
  In squad practice, accepted selection/confirm/cancel ticks, deployment music,
  uninterrupted Begin, companion chime, reduced motion and pause/resume preserve
  ordered cues; rejected/hover/busy inputs are silent.
- Probe actual native decoded buffer duration and loop/source identity: battle
  59.996 s and result 59.997 s, each within 5 ms per asset preparation notes,
  full-buffer loop=true, no replacement on repeated desired track. No 60 s
  waiting or OfflineAudioContext render. Duration detects unexpected decoded
  padding; it is not proof of waveform continuity on its own. Existing asset
  seam checks plus native looping cover the remaining seam risk.
- Set 35%, mute, change to 50% while muted, reload, verify mute/50% persisted,
  unmute/zero gain and slider keyboard isolation. At supported 960×640 in both
  paused deployment and combat, operate checkbox and slider with real, unforced
  pointer input and verify the values and gain change; the pause panel sits above
  the HUD, while the existing viewport fallback remains above it below minimum.
  Intercept one missing MP3 in the shared browser flow and confirm other sound and gameplay continue
  with a single warning; other failure cases covered by unit tests.
- Browser MCP screenshots of pause controls, deployment/combat/result at the
  two specified sizes; verify fit, focus, control stacking and existing HUD
  visual parity, including a paused deployment and a paused combat screenshot.
  Record source/gain/loop results and screenshot evidence in PR attachments or
  test artifacts, not tracked source. If MCP cannot execute the shared journey,
  use its real browser controls with the same probe; if still unavailable,
  record an acceptance blocker rather than substituting screenshots alone.
- Node tests cover real event mapping, accepted notice ordering and file paths;
  exhaustive MoveId coverage at typecheck. Fake-context tests cover unlock,
  failed assets, stale completions, mute/volume, track and cleanup. Runtime test
  verifies scene creation failure never constructs audio or registers activation
  listeners. Direct session tests verify one lifecycle confirm per Retry/Return
  (including AI-error recovery). Existing gameplay journeys continue passing. bun run check, bun run lint, bun run
  test and bun run build pass.
