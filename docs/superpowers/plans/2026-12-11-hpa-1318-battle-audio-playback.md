# HPA-1318 — Battle audio playback (implementation plan)

Design: [specification](../specs/2026-12-11-hpa-1318-battle-audio-playback.md).
Ticket: [HPA-1318](https://linear.app/cwchanap/issue/HPA-1318/battle-audio-playback).
One draft PR for all implementation and verification. Initial commits are planning only.
Follow AGENTS.md; use Svelte MCP list-sections/get-documentation before Svelte work and
svelte-autofixer on changed Svelte files until clean.

## 1. Publish presentation facts, not audio side effects

- [ ] Add a neutral typed BattlePresentationNotice union and optional frame-local collector
      to simulation/types.ts and stepGame in state.ts; preserve its boolean return,
      optional usage, existing intent ordering and save shape. Thread through
      stepBattleSession and stepDeploymentSession. Use a local notice array at call sites,
      not subscriptions or browser callbacks in simulation.
- [ ] In battleSession.ts, emit event notices exactly when drainPlayback applies real
      BattleEvent values; skip holdHit. Emit movement-start once when animation starts,
      including when a moved event becomes the head during drain; reduced-motion drain
      emits one start per move in original sequence. Keep eventElapsed, duration and
      battleShownPosition unchanged. Capture event-time metadata for side/strike association
      or let runtime mapping track it as specified; no reads from a later turn to infer
      who dealt a hit.
- [ ] Emit accepted select/confirm/cancel notices at existing successful selection/command
      boundaries in battleSession.ts and deployment.ts. Handle Escape's successful
      cancel in state.ts and lifecycle requests (including result Return/Retry). Reuse
      reducer acceptance, not raw intents: no sound for hover, rejected or unchanged
      selections, busy discards, dropped stale confirms, or pause-only Escape. Preserve
      ordered accepted notices even when later intents are rejected or pause the frame.
      No AI UI notices. Do not double-count a pointer or keyboard action.
- [ ] Extend battleSession.spec.ts, deployment.spec.ts and state.spec.ts: real-time
      move begins before completion, repeated ticks don't duplicate, normal/reduced
      drain ordered, holdHit silent, simultaneous and queued input order, pause freezes,
      selection/rejection/cancel/placement paths, accepted Begin/Return/Retry once,
      initial combat still starts from shown state, prior non-collector callers and
      deterministic journey tests unchanged. Add a test that collecting notices does
      not alter final state, rewards, or deterministic AI result.

## 2. Audio mapping and settings (pure logic)

- [ ] Add game/audio/battleAudioCues.ts: typed sound IDs and relative filenames for all
      19 existing MP3s; exhaustive move-ID -> strike map using current catalog IDs.
      Pure notice mapping implements the spec table. Track presented strike association
      and guard/counter suppression for the current playback, including damage/counter
      split across frames and reduced-motion draining. Clear on new session/attack
      as appropriate; ordinary damage/hold/round are silent. Do not recompute battle
      formulas. Chime only for actual squad turns.
- [ ] Add battleAudioCues.spec.ts: all move IDs, each cue including guarded dart and
      independent guard blocks, counter without guard, no duplicate counter guard clip,
      repeated damage/dart impact, defeat/victory, initial/squad/enemy turn handling,
      ignored events and file manifest existence. Node asset existence tests check
      exact filenames without downloading or changing binary files.
- [ ] Add game/audio/settings.ts and settings.spec.ts: { muted, volume } with default
      false/0.7, finite/clamped volume, storage adapter and cassiopeia.audioSettings.v1.
      Defensive parse of missing/malformed data and throwing storage, no-op dirty
      writes, zero volume versus mute, change volume while muted, round trip. No
      changes to simulation progress schema or GAME_SAVE_KEY.

## 3. Native audio controller and runtime integration

- [ ] Add game/audio/createBattleAudio.ts (browser-only construction): lazy native
      AudioContext on actual trusted activation, one master + fixed channel gains,
      concurrent per-file fetch/decode with cache, loop source, bounded one-shot
      sources, immediate gain changes. Resolve static path using SvelteKit base.
      Use injectable narrow platform dependencies in tests if useful; no framework or
      app-wide bus. Ignore early unloaded SFX; start only the currently desired
      music when ready and running. Handle unsupported browser, rejected resume,
      HTTP/decode failures, and source start/stop errors independently. No per-frame
      retry or unhandled rejection; retry unlock on a subsequent gesture if blocked.
- [ ] Implement start/desired track/one-shot/settings/dispose API. Ensure a single
      loop, native buffer looping, old loop stopped at track switch, old one-shots
      cleaned on Retry/Return, same-session outcome sting survives loop switch,
      pause keeps music, and mute changes gain without recreating sources.
      Abort fetch, guard stale async results and close/disconnect idempotently.
- [ ] Unit-test via fake context/gain/source/deferred loader: no source/context before
      activation; blocked resume then success; pending decode music starts exactly
      once; missing asset doesn't prevent other clips; no stale play after rapid
      Return/Retry/dispose; unchanged desired track no restart; result sting overlap;
      one-shot source cap and ended cleanup; muted/unmuted/zero/clamped volume;
      dispose before unlock, after unlock and twice. Use native context in E2E.
- [ ] In runtime/createGameRuntime.ts own settings and audio controller; attach
      activation handlers (trusted pointer/keyboard/click as specified) on start,
      unregister and dispose on normal/partial-init teardown. Collect notices once
      per RAF from the existing stepGame call. After mode/session transitions resolve
      desired music, clear replaced-session cues as specified, handle new combat's
      initial shown squad turn once and play ordered notices. Do not infer events
      by diffing mutable state, polling poses, authoritative outcome or HUD snapshots.
      Deployment->combat keeps source; terminal result switches only once when
      result exists; exit cleans old voices before its UI tick. Keep viewport gate,
      command queue and input.clear semantics. Audio never changes publish/render/save.
- [ ] Expose setMuted/setVolume and optional onAudioSettingsUpdate (publish on start
      and changed values). Update runtime tests and any typed runtime mocks. Extend
      createGameRuntime.raf.spec.ts and createGameRuntime.spec.ts for session lifecycle,
      same-frame transitions, initial turn, no duplicate sounds on idle RAF,
      queued pause edges, early disposed load, render init failure cleanup, and
      progress save count unchanged by audio settings.

## 4. Pause panel

- [ ] Update routes/+page.svelte to hold a reactive audioSettings view synchronized
      by runtime callback, route setter calls directly to runtime (not queued battle
      commands), add labeled checkbox and native range with displayed percent, style
      with existing ink/paper tokens and focus states. No new screen or dialog.
      Preserve pause-panel visibility, keyboard focus and responsive layout;
      Escape resumes and range arrows must not feed gameplay. Verify overlay modal
      remains unaffected. No new artwork/fonts.
- [ ] Add browser-mode route/component tests for loaded and updated settings, click
      and native keyboard activation, zero/mute independence, changing volume while
      muted, Escape resume and runtime teardown. Update mocked runtime API/fixtures
      rather than relaxing assertions. Run Svelte MCP autofixer until clean.

## 5. Automated full-browser regression

- [ ] Extend the existing seeded real-control first-day/squad journeys
      (wuxia-mvp.e2e.ts, squad-practice.e2e.ts) or add a focused battle-audio.e2e.ts
      using their valid v4 fixtures and authored tactic; no production test shortcuts.
      Avoid duplicating a long five-disciple journey solely to check audio. Use
      Playwright init instrumentation of native AudioContext decode/source.start/stop,
      loop flags and master gain without replacing playback or exposing a production
      window hook. Identify clips via fetch URL -> ArrayBuffer -> decoded buffer
      correlation (including concurrent decode); preserve actual browser methods,
      this binding and promises. Wait for relevant real decode completion before
      asserting individual effects; never insert arbitrary sleeps for game correctness.
- [ ] Assert no start before trusted input, no duplicate music on Begin, cue timing
      follows actual presented moves/hits/turns, result loop and matching sting on
      victory and defeat, retry restarts battle loop, return stops it, pause/resume
      does not replay. Validate UI ticks from keyboard and HUD and rejection silence,
      companion chime, persisted settings on reload and no battle-state mutation
      from settings. Reuse reduced-motion scenario to prove multiple same-frame
      notices are not lost. Assert no console unhandled errors.
- [ ] Separate browser network interception for one missing asset plus controller
      unit cases for other failures. Verify normal gameplay still progresses and
      another decoded clip plays. Decode real music files, verify native looping and
      continuous two-pass rendering via OfflineAudioContext (or capture across one
      60 s boundary; check no extra silent interval or source restart). Store evidence
      in test reports, not source. Do not require real audio output hardware in CI.

## 6. MCP end-to-end and visual acceptance (required before marking ready)

- [ ] Use browser/Playwright MCP on the running production build (one Chromium
      platform suffices). Begin with a fresh page and verify the no-activation
      condition using real Web Audio instrumentation. Use real input events from MCP
      to enter the spar, move, attack, guard, gather, end turn, win and lose/retry,
      then return. Demonstrate actual audio sources start with the expected buffer,
      gain and loop status; record start/stop counts and ordering. The automated
      tests supplement, not replace, the MCP journey. Use valid seeded progression
      only to reach the relevant village encounters, not to set combat results.
- [ ] Via MCP, exercise squad deployment selection/confirm/cancel, Begin and
      companion turn; demonstrate battle track retained across Begin. Pause with
      a pending move/attack and resume; inspect exact-once cues and unchanged
      combat timeline. Validate both looping tracks and the result sting once.
- [ ] Via MCP, set volume to 35%, mute, change volume to 50% while muted, reload
      and confirm mute + 50% persisted; unmute and check gain, then set zero and
      restore. Native keyboard range arrows adjust the slider, not the board.
      Intercept a missing MP3 and complete a real battle despite failure.
- [ ] No Linear UI mockup was supplied (issue has no attachments/documents).
      Capture and inspect actual MCP screenshots at 1280×800 and 960×640: pause
      panel label/checkbox/slider/value, fit and visible focus, and deployment,
      combat, result without layout regression. Compare against existing ink-and-paper
      HUD and design spec; document screenshot evidence and concrete pass/fail.
      Keep screenshots in PR attachments/artifacts or temporary output, not Git.
      Audio proof uses measurable actual browser playback rather than a human
      listening/sign-off criterion. Record any missing MCP capability as a blocker;
      do not call it passed based on automated tests alone.

## 7. Final checks and docs

- [ ] Update AGENTS.md runtime/audio boundaries, settings storage/defaults, and
      README controls/asset paths as useful. Document known audio limitations
      (one step per 140 ms move, predecode early cue drop, music phrase restart).
- [ ] Run bun run check; bun run lint; bun run test; bun run build. Review changed
      simulation tests and existing journey outcomes; no AI/quest/reward rebalancing,
      no new generated art/SFX, no unrelated dependency or workflow changes.
- [ ] Self-review against every spec acceptance criterion and ticket. Include
      test commands/results, MCP journey measurements and screenshot links in PR;
      no human acceptance gate and no native platform run. Keep all implementation
      in this one PR, leave HPA-1320 separate.
