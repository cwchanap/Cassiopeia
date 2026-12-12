# HPA-1318 — Battle audio playback (implementation plan)

Design: [specification](../specs/2026-12-11-hpa-1318-battle-audio-playback.md).
Ticket: [HPA-1318](https://linear.app/cwchanap/issue/HPA-1318/battle-audio-playback).
One draft PR for implementation and verification; initial commits are planning only.
Follow AGENTS.md (symlink to CLAUDE.md); use Svelte MCP list-sections/get-documentation
before Svelte work and svelte-autofixer on changed Svelte files until clean.

Work in vertical slices, each with focused tests and a brief browser smoke check
when applicable. First verify native audio in the real preview build before
expanding UI cue coverage.

## 1. Play music and engine-event sounds

- [ ] Add BattlePresentationNotice (BattleEvent plus uiSelect/uiConfirm/uiCancel)
      to simulation/types.ts. Extend stepGame with final notices = [] argument,
      keep its existing boolean return and commands default; thread the required
      frame-local collector through internal state and battle playback functions.
      Preserve optional default at public direct stepBattleSession boundary so
      existing tests need no mechanical rewrite.
- [ ] In battleSession.ts append each real event once at its apply/drain boundary
      in normal and reduced motion, excluding holdHit. No movement-start tracking:
      moved is a single-event batch and its footstep is at the end of the existing
      140 ms animation. Do not change interpolation, event order or duration.
      Tests: pending event stays silent until applied, repeated frames do not
      duplicate, reduced-motion emits all real events in order, holdHit silent,
      pause freezes playback. Retain existing battle/AI journeys.
- [ ] Add game/audio/battleAudioCues.ts with file-stem SoundId list, exhaustive
      STRIKE: Record<MoveId, SoundId>, stateless cueFor(notice, battle), and
      desiredTrack(state). Implement spec table; damaged uses guardPercent then
      source fighter's fixed externalArtId for dart-hit. Countered is silent because
      triggering guarded damage already plays guard-block; no state or impossible
      unguarded-counter fixture. Initial turn is handled by runtime.
- [ ] Node tests: sample each strike family, ordinary/dart/guarded damage and
      an actual reducer-produced guard/counter sequence (one guard-block for
      triggering hit, no additional on countered, counter damage mapped by
      source); ignoreGuard and multiple guarded hits; hero/companion/enemy turns;
      gather, move, fall, outcome, silent events and UI cues. Test all 19 expected
      static files exist by deriving paths from SoundId; typecheck proves move
      coverage, no redundant catalog-key coverage test.
- [ ] Add game/audio/createBattleAudio.ts: one lazy native AudioContext with
      master gain, fixed music/effect gains and cached buffers; setTrack,
      play, stopEffects, setAudioSettings, dispose. Initial defaults false/0.7;
      controller takes supplied settings once available. Register trusted
      capture pointerdown/pointerup/keydown listeners that create/resume within
      the gesture; remove once running or disposed. Fetch/decode once per file
      via SvelteKit base path. Warn once per failed file and cache failure;
      drop unloaded effects, start desired music when available. One looping
      source, one-shot set with ended cleanup. No eviction cap or fetch abort.
      Public operations and async completions fail soft, recheck disposed and
      current desired track after awaits; close/disconnect/stop on teardown.
- [ ] Fake native-context tests: no activation/no start; blocked resume then
      success; independent asset failure and warning, no repeat retry; late
      music load respects latest desired track; same track no restart; one-shot
      cleanup and session stop, mute/gain changes without source restart;
      dispose before/after unlock and twice, ignore late completions. Keep
      the test seam narrow, no separate dependency framework.
- [ ] Integrate with runtime/createGameRuntime.ts: construct the controller in
      start() after createWuxiaScene succeeds and before publish; no audio or
      activation listeners on scene init failure. Hold a nullable controller
      until creation. Collect frame notices, stop old effects at session
      identity changes, set desired track from
      actual session/result, play notices then initial squad-turn chime on
      entering combat. Preserve music on deployment-to-combat; result sting
      survives same-session music switch; Retry/Return stop old effects;
      no pause-specific audio code. Audio teardown follows runtime disposal if
      constructed. Do not modify renderer, viewport gate, save
      dirty check, command ordering or input.clear semantics.
      Runtime tests: first turn once, enemy first turn silent, same-track
      transition, result/retry/return, no duplicate on idle RAF, scene-init
      failure never constructs audio or installs its activation listeners.
- [ ] Early browser smoke on production preview: trusted gesture unlock, real
      MP3s decode and loop, actual sound sources start on events; check base
      paths and decoded durations (59.996/59.997 s ±5 ms). Investigate failures
      before proceeding. This is a brief risk check, not another full journey.

## 2. Accepted UI ticks (separate commit within this PR)

- [ ] In battleSession.ts classify each accepted intent once in the existing
      loop: true cancel -> uiCancel; accepted applySafely command -> uiConfirm;
      otherwise accepted changed selection -> uiSelect excluding hover and
      pointerExit. Compare meaningful selection fields, not reference identity.
      Rejects/no-ops and AI produce no ticks; preserve feedback/command ordering.
      In stepBattleSessionFrame, emit uiConfirm immediately before the accepted
      Retry/Return signal (including confirm-as-Return), in both result and
      AI-error branches. Only the first consumed lifecycle action ticks.
- [ ] Add notices to DeploymentStepResult, including early returns. Record per
      intent, not accumulated feedback: changed placement/reserve confirms;
      changed deliberate cursor/selection selects; real cancel cancels;
      actual Begin/Return confirm. Same-cell placement and absent reserve
      are silent. Keep stale-confirm dropping, processed count and pure reducer
      behavior. Append notices from result in state.ts. state.ts emits only
      Escape uiCancel when cancelBattleSelection succeeds; both session steppers
      own their lifecycle confirms.
- [ ] Tests in battleSession.spec.ts, deployment.spec.ts and state.spec.ts:
      keyboard and HUD arrival order, accepted versus rejected actions,
      meaningful selection equality, hover and repeated no-ops silent,
      two-click aim select then confirm, move-click confirms once,
      accepted pill/guard/gather/end turn, true Escape cancel vs pause,
      queued pause edges, stale deployment confirms, same-cell/invalid
      placements, reserve, Begin/Retry/Return, mixed success then rejection,
      busy and viewport-blocked inputs. Direct stepBattleSession tests cover
      result and AI-error Retry/Return, confirm-as-Return, ignored intents,
      and multiple lifecycle intents emitting only one confirm; state journey
      verifies no duplicate when replacing/leaving a session. Existing
      simulation results and rewards unchanged. Runtime notice order on Begin/Retry/Return must
      preserve UI tick before initial chime or after stopping old voices.
- [ ] Brief preview smoke for keyboard and pointer UI ticks. Keep UI semantics
      intact; no audio-triggered changes to reducers or HUD navigation.

## 3. Pause controls and saved preferences

- [ ] Add AudioSettings/defaults and loadAudioSettings/saveAudioSettings to
      runtime/save.ts, reuse existing storage?: Storage and parsing pattern;
      separate cassiopeia.audioSettings.v1 key. Validate boolean and finite
      clamped volume; missing/invalid storage defaults, failed writes tolerated.
      Tests for missing/invalid/out-of-range/round trip/throwing storage and
      independent gameplay key. No dirty-write suppression or new adapter.
- [ ] Add initial audioSettings option to runtime and setAudioSettings(full
      settings) forwarding to audio controller. Use defaults for existing
      callers; update typed mocks. No route callback, no runtime settings
      persistence or progress schema change.
- [ ] In routes/+page.svelte load once in browser mountRuntime attachment and
      pass the loaded local value, not reactive state reads that would remount
      runtime on change. Route owns reactive settings and writes on user
      changes only; call runtime.setAudioSettings and save. Add "Mute sound"
      checkbox, "Volume" range 0–100 step 5, numeric value, existing ink/paper
      tokens and focus outline. Slider enabled when muted. Give .pause-panel
      its own z-index: 3 above combat/deployment chrome (1–2), below the
      existing .viewport-fallback (4); keep pointer-events: auto and the
      fallback-panel rule unchanged. Reuse native input and Escape handling;
      no new key listeners.
- [ ] Focused route browser-mode tests for loaded settings, control change,
      zero/mute independence, settings persistence (save unit tests cover
      parsing), no runtime remount on change, Escape resumes and slider arrows
      stay with input. Use existing component mocks. Svelte MCP autofixer
      until clean; smoke the pause panel at supported viewport. Verify the
      new stacking rule and use the shared real-browser journey below for
      pointer hit testing rather than a separate full journey.

## 4. Shared browser journey and MCP acceptance

- [ ] Reuse existing real-control journeys (wuxia-mvp.e2e.ts,
      squad-practice.e2e.ts and authored tactic) and valid v4 seeds. Add
      a focused battle-audio.e2e.ts or extend existing cases; share the
      browser probe and reusable journey steps so automated Playwright and
      MCP do not maintain two different journeys. No new production hooks,
      direct state manipulation to fabricate battle results, or duplicated
      full five-disciple test just for sound.
- [ ] Use a small test-only page init probe wrapping actual native Web Audio
      methods, preserving real playback and promise semantics. Correlate
      URL/buffer identity as needed for named cue assertions; record decoded
      duration, actual source start/stop, loop flag and master gain. Use
      real trusted browser inputs; await relevant decode and visible turn
      boundaries instead of arbitrary sleeps. Reuse this probe in MCP via
      browser-run-code/evaluate as supported by the environment.
- [ ] Shared scenario assertions: no start before input; first-day spar
      movement, attack, guard, gather, turn chime, win and defeat/retry;
      matching terminal sting once, result loop then Return; squad placement
      select/confirm/cancel ticks, exact same music source on Begin, companion
      turn, no reject/hover ticks, pause/resume no replay, reduced-motion
      ordering. Reuse existing automated victory/defeat tactics and assertions
      for unchanged progress. Unit tests cover individual sound families and
      less common branches; no need to exercise every move in the browser.
- [ ] Master gain assertions: 35%, mute, change to 50% while muted, reload,
      persisted mute + 50%, unmute and zero. Native slider arrow does not
      control the board. At 960×640 in both paused deployment and combat,
      click the checkbox and adjust the range with real unforced pointer
      input; assert UI and master gain change (no forced clicks or direct
      assignment). The pause panel must be above mounted HUD chrome; preserve
      viewport fallback precedence at unsupported size. Intercept one MP3
      in a single shared missing-asset scenario; one warning, other sound and gameplay continue, no unhandled
      errors. Fake-context unit tests cover other failures.
- [ ] Native music loop assertion: decoded battle/result duration matches
      prepared 59.996/59.997 s within 5 ms and source.loop=true over the full
      buffer; same desired track keeps source. Existing asset seam checks
      establish content continuity. No timer-driven loop, 60 s wait or offline
      two-pass render; duration alone is not proof of waveform continuity.
- [ ] Run the shared journey through browser/Playwright MCP on production
      preview for E2E acceptance (one Chromium platform). Use the same probe
      and scenario/assertion code through MCP browser execution where supported,
      not a second hand-authored test suite. CI runs the automated regression
      using the same steps. If MCP cannot run the shared script, drive the
      same real controls with MCP and reuse the probe rather than redesigning
      the scenario; missing MCP capability is an acceptance blocker. Report
      actual results, not a human listening/sign-off.
- [ ] No Linear mockup supplied. Capture and inspect actual MCP screenshots
      at 1280×800 and 960×640: pause panel label/checkbox/slider/value/focus,
      fit, stacking and style, including paused deployment and paused combat
      at 960×640; deployment, combat, result for existing HUD parity.
      Document screenshot evidence with pass/fail and measured audio probe
      results. Keep screenshots in PR attachments/artifacts or temporary
      output, not Git. No native platform acceptance.

## 5. Final checks

- [ ] Update CLAUDE.md (AGENTS.md symlink) and README as useful: runtime/audio
      boundaries, settings key, controls, asset locations and known
      limitations (one arrival footstep per 140 ms move, early unloaded SFX
      dropped, musical phrase restart). No generated assets, unrelated
      dependency changes or battle/quest rebalancing.
- [ ] Run bun run check, bun run lint, bun run test and bun run build. Review
      results and existing gameplay journeys. Self-review against ticket/spec;
      attach MCP audio evidence and screenshot links before marking ready.
      Keep all implementation in this one PR, HPA-1320 separate.
