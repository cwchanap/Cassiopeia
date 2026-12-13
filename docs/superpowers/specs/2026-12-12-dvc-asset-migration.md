# Cassiopeia DVC asset migration — design specification

**Status:** Draft; planning only. Implement in this same PR.  
**Baseline:** main at `ee463ae87b2dbf05a9236793233eaf826acdb77b` (2026-12-12).  
**Source:** [Game Repo Slimming & DVC Migration Plan v2](https://docs.google.com/document/d/1MKEc9hkkty_HKuxxFdxRgTguSHZXxXJA0EsLyZBUUxI/edit?tab=t.0#heading=h.jqvxb0yc6ziv). CI uses uv instead of standalone pip.  
**Reviews:** [Initial design review](https://github.com/cwchanap/Cassiopeia/pull/16#pullrequestreview-6315269772) and [follow-up design review](https://github.com/cwchanap/Cassiopeia/pull/16#pullrequestreview-6315370878).  
**Companion:** [Implementation plan](../plans/2026-12-12-dvc-asset-migration.md).

## 1. Objective and scope

Move heavy runtime and editable binary assets into content-addressed DVC storage on personal Google Drive without changing paths, bytes, URLs, rebuild recipes, or gameplay. Keep code, prompts, small fonts, textual manifests and pointer files in Git. Stop future Git binary growth and provide a predictable, fast asset restoration path for developer/agent worktrees and CI.

**Scope adjustment after review:** defer the destructive history rewrite. The reviewer measured a full local clone at 115 MiB packed across 333 commits and only eight superseded binary versions; those measurements are reported evidence, not independently reproduced by this planning session. Rewriting all retained branches/tags and disrupting active worktrees is disproportionate here. Existing Git history remains intact and recoverable, so this PR will not reduce the historical Git pack/fresh-clone size; it prevents future binary bloat. Revisit rewriting if pack size approaches 1 GiB or clone cost becomes material. If later authorized, follow the source plan's complete phases 0, 4 and 5 (verified external mirrors including LFS if applicable, exact path/OID and ref inventories, write freeze, explicit leases, fresh-clone verification and rollback). Do not rewrite history, freeze writes, delete refs, or create rewrite-specific backup/analysis artifacts now.

No changes to runtime loading, asset art/audio generation, asset packing, DVC pipelines, paid storage, automatic remote GC, custom download services, or CI orchestration. Implement phases 0–3 in this single PR. R2 remains a possible future remote, not an implementation requirement.

## 2. Current inventory and path classification

Cassiopeia uses SvelteKit 2/Svelte 5, Three.js and Bun. GitHub reports 89,587 KB repository size (not a clone measurement). The main tree has 249 tracked files, no current DVC or .gitattributes. The reviewer reports no historical LFS config or attributes in a local clone; do a cheap, fail-closed LFS check at implementation, not a full historical blob audit. One open draft [PR #15 HPA-1318](https://github.com/cwchanap/Cassiopeia/pull/15) plans playback of existing audio. No branch reconciliation is necessary without rewriting history; normal merge/rebase applies.

| Current path                 | Files |      Bytes | Strategy     |
| ---------------------------- | ----: | ---------: | ------------ |
| assets/wuxia (binary subset) |    12 | 46,464,859 | Per-file DVC |
| static/images/wuxia          |     6 | 19,452,358 | Per-file DVC |
| static/models/wuxia          |     1 | 19,084,596 | Per-file DVC |
| static/audio/battle          |    19 |  2,622,926 | Per-file DVC |
| static/fonts/wuxia           |     7 |     51,718 | Git          |
| assets/wuxia (text subset)   |     8 |     34,664 | Git          |

Total migrated: 38 binaries, 87,624,739 bytes (~83.6 MiB), before deduplication/compression. Use **38 per-file pointers**, each next to its asset, with generated ignore entries. No directory outputs or parent-directory ignore patterns. This reuses Phoenix's tested per-file MD5 checker, avoids a new directory-manifest walker and allows text to coexist anywhere with binaries. Recheck inventory on the implementation base; new files follow the same rule.

### Exact baseline targets

- assets/wuxia/ground-earth.png
- assets/wuxia/ground-grass.png
- assets/wuxia/hud-concept.png
- assets/wuxia/ink-icon-monk-staff-original.png
- assets/wuxia/ink-icons-battle-original.png
- assets/wuxia/ink-icons-original.png
- assets/wuxia/ink-portrait-bandit-chief-original.png
- assets/wuxia/ink-portraits-battle-original.png
- assets/wuxia/ink-portraits-original.png
- assets/wuxia/material-atlas.png
- assets/wuxia/mountain-sect.blend
- assets/wuxia/rice-paper-original.png
- static/images/wuxia/{hud-atlas,ink-icons-battle,ink-icons,ink-portraits-battle,ink-portraits,rice-paper}.png
- static/models/wuxia/mountain-sect.glb
- static/audio/battle/{dart-hit,dart-throw,defeat-sting,fighter-falls,footstep-stone,gather-qi,guard-block,guard-up,music-battle-loop,music-result-loop,palm-strike,staff-sweep,sword-cut,sword-thrust,turn-chime,ui-cancel,ui-confirm,ui-select,victory-sting}.mp3

The brace notation above denotes individual existing paths, not directory pointers. Preserve the editable .blend despite the generic source plan's exclusion of working files: the ground-only recipe opens this scene and the exporter may save it back. Keep original PNGs used by art scripts, plus exact current runtime assets (no regeneration). See [asset README](../../../assets/wuxia/README.md), [Blender recipe](../../../scripts/build_wuxia_assets.py), [atlas recipe](../../../scripts/build_battle_art_atlases.py).

Keep both WOFF2 subsets (~41 KiB together), licenses, glyph inventory, coverage and SHA-256 metadata in Git, as well as prompts, scripts, world-layout.json, docs, configs, TS/Svelte/CSS. Build outputs, node_modules, .svelte-kit, coverage, reports and disposable evidence remain ignored. Do not remove historical blobs in this PR.

### Dependency boundaries

- `wuxiaAssets.ts` loads the GLB and warns/falls back to a procedural scene if missing; launch/build alone is not proof of real assets.
- `wuxiaAssets.spec.ts` reads the real GLB and validates its roots/export contract. The unit suite is asset-dependent. HUD CSS uses the image atlases and retained fonts; existing E2E tests require canvas `data-assets=ready`.
- `fonts.spec.ts` directly checks the small WOFF2 files and subset SHA-256.
- Audio files already exist; gameplay playback is separately planned in #15. Do not implement audio or generate art in the migration. If playback has landed when implementing, exercise actual in-game BGM/SFX in the existing MCP smoke; otherwise verify HTTP 200 and SHA-256 of representative BGM/SFX responses against the baseline in the built preview. No synthetic decode/playback harness for a game without audio playback.

## 3. DVC tooling, auth and local workflow

Use root requirements-dvc.txt with exact tested pins: dvc==3.67.1, dvc-gdrive==3.0.1, Python 3.12 and uv 0.13.8, matching Phoenix's currently verified configuration. If smoke testing requires a change, update local/CI pins together. Use `uv venv` and `uv pip install --python <venv>/bin/python -r requirements-dvc.txt`; no standalone pip. Local venv is outside all worktrees (e.g. $HOME/.cache/cassiopeia/dvc-venv); runner venv is outside checkout in RUNNER_TEMP. No Bun dependency changes.

Default remote gdrive_storage = gdrive://<dedicated-folder-id>, jobs 4, gdrive_acknowledge_abuse true, core.autostage true. Dedicated private Drive folder, developer writes via local OAuth Desktop credentials, CI Viewer service account reads using GDRIVE_CREDENTIALS_DATA only in conditional fallback; remove local override afterward. Never commit credential JSON, OAuth cache or .dvc/config.local. Real nonempty auth smoke (upload via developer, download in clean cache via Viewer and checksum) before migrating actual assets.

### Developer and agent worktrees

Follow [Phoenix's existing workflow](https://github.com/cwchanap/phoenix/blob/d4d045a60a7250cad44ce99cbf7cff142cd6119c/CLAUDE.md#L835-L905).

- Each primary checkout and new clean worktree runs `dvc cache dir --local "$HOME/.cache/cassiopeia/dvc-cache"`, then `dvc checkout`. Share the venv and content-addressed cache only, never writable workspace files or local auth. Copy/reflink only, no hardlink/symlink: the atlas script edits a runtime PNG in place.
- On a cache miss, use authorized local OAuth to pull, or seed the required revision into the same cache from an authorized checkout. Existing workspaces must run dvc status before restoration; preserve pending intentional edits, never auto-force checkout/pull over them. Run dvc add on changed files and dvc push -j 4 before pushing pointer commits.
- **No developer/shared-cache GC**, since another worktree may hold unpushed objects. Only disposable CI cache may run local GC; no remote GC ever.
- Cloud agents without the shared cache or authorized Drive access can work on code-only tasks (typecheck/lint and explicitly selected asset-independent tests). They cannot run dev/build/full unit/E2E or claim gameplay/visual acceptance until provisioned with an authorized cache or read-only access. Do not automatically distribute service account keys to agents.
- Add a dependency-free Node ESM script at `scripts/check-assets.mjs` with `preflight` and `guard` modes. Invoke `node scripts/check-assets.mjs preflight` from package.json `predev` and `prebuild`; keep `dev` and `build` as direct Vite commands to preserve argument forwarding under both Bun and npm (Playwright's webServer uses npm run build). Enumerate per-file .dvc sidecars under assets/ and static/ and check corresponding same-name outputs (strip .dvc; enforced naming contract); fail if pointers are absent, targets missing/not files/empty, or naming convention unsupported. No DVC executable, auth, network, hashing or auto-restore during launch. Permit intentional nonempty local edits. In CI the full hash verifier still runs. Error: "DVC assets missing: see CLAUDE.md (DVC assets)" with offending paths.

### Prevent reintroducing Git binaries

One fail-closed, asset-free tracked-media guard uses Git's tracked-file list (NUL-delimited, check command exit) and a case-insensitive media extension policy across the repository. Reject new tracked PNG/JPEG/WebP/GIF/BMP/TIFF/AVIF, GLB/GLTF/BLEND, MP3/WAV/OGG/FLAC/M4A, video and source TTF/OTF files, including new art/audio directories. Keep WOFF2 subsets, text and .dvc pointers permitted. Run the same `node scripts/check-assets.mjs guard` at the start of `.husky/pre-commit` (before existing `bun run lint`, fail immediately) and as an explicit early build-and-lint CI step. Git index inspection prevents accidentally staged binaries from reaching a local commit; CI remains the enforcement boundary if a hook is bypassed. Do not add blanket ignore patterns that hide new assets before dvc add; report paths with instructions to track in DVC. Evidence screenshots belong in artifacts, not Git. Both checks share the small Node ESM script; no custom DVC wrapper.

## 4. CI — reuse the existing Phoenix action

Reuse the public sibling's [restore action](https://github.com/cwchanap/phoenix/blob/d4d045a60a7250cad44ce99cbf7cff142cd6119c/.github/actions/restore-dvc-assets/action.yml) by immutable commit SHA at five call sites, rather than copying its orchestration. At that revision the action explicitly invokes caller-workspace `tools/check_dvc_hashes.py`, so vendor the [matching tested checker](https://github.com/cwchanap/phoenix/blob/d4d045a60a7250cad44ce99cbf7cff142cd6119c/tools/check_dvc_hashes.py) at that exact path. Record upstream SHA and the small local traversal adaptation: prune `.git`, `.dvc`, `node_modules`, `.svelte-kit`, `build`, `.output`, `dist`, `coverage`, `test-results`, `playwright-report`, `.vercel`, `.netlify` and `.wrangler` from os.walk so stale copied static pointers and dependency directories are never verified. Keep per-file hashing and fail-closed behavior unchanged; extend existing --self-test with a stale generated-output pointer fixture that must be ignored while a real corrupt tracked asset still fails. This avoids counting or failing on stale SvelteKit outputs after local builds and walking node_modules in CI. No Phoenix change or second PR; the runner temp venv's Phoenix-specific name is harmless. Update action/checker together when intentionally upgrading, retaining the traversal adaptation. If the pin becomes unavailable, use the identical verified implementation locally until a durable shared action ref exists; do not use a moving main branch.

The pinned action installs via setup-uv and uv pip from caller requirements-dvc.txt; it computes the pointer/config cache key once before materialization, restores .dvc/cache with dvc-cache-v1- prefix, attempts dvc checkout and clean dvc status --json plus actual per-file MD5 verification without credentials. On failure only, it configures local Viewer auth, pulls and re-verifies; invalid runner-local caches can be repaired on disposable runners, not dev. A non-exact restored hit gets local-only GC and immediate cache save before tests. An invalid exact immutable key must be deleted through standard cache controls before it can be replaced. Cache save races are benign; restoration failures are not. No pull_request_target, secret escalation, remote writes or automatic cache cleanup workflow.

| Workflow/job                        | Placement                                                          |
| ----------------------------------- | ------------------------------------------------------------------ |
| build-and-lint.yml / build-and-lint | Binary guard before checks; restore after check/lint, before build |
| unit-tests.yml / unit-tests         | Restore before existing coverage suite                             |
| playwright.yml / playwright         | Restore before default browser journey                             |
| playwright.yml / squad-practice     | Restore before dedicated journey                                   |
| playwright.yml / arts-scroll        | Restore before dedicated journey                                   |

Retain existing triggers on main/PR/manual, runner versions, Node 22/Bun, Chromium setup, concurrency, Codecov OIDC, report uploads, and project split. All five jobs restore one small snapshot; no extra coordinator job or Vitest split. Existing job timeouts are starting budgets; adjust only if actual added restoration time requires it. A fork with complete warm cache can run; cold/incomplete cache fails clearly without credentials. Trusted main seeds warm cache for subsequent PRs.

Per-file pointers/ignore files below static/ may be copied by SvelteKit; they contain public non-secret metadata, not credentials. Keep asset URLs and bytes unchanged; verify no credential or cache material served. Add `.dvc/` to `.prettierignore` unconditionally because Prettier does not reliably honor nested `.dvc/.gitignore` when traversing the repository. No staging pipeline. Place focused Node script tests in `scripts/check-assets.spec.ts` and extend the Vitest server project's include in `vite.config.ts` with `scripts/**/*.{test,spec}.{js,ts}` so existing unit/coverage commands actually discover them; retain current client project and source coverage configuration.

## 5. Verification and cost discipline

Use the existing GLB test, three E2E projects and adapted Phoenix checker self-test rather than creating another engine or DVC test suite. Require fresh-clone SHA-256 parity for every baseline target and cold/exact warm CI runs with fallback skipped. **Do not synthesize and upload a disposable asset revision to production Drive**: remote GC is prohibited and that would retain unnecessary test objects. The pinned action already exercises prefix restoration upstream; verify incremental/two-revision behavior on the first genuine asset revision when available, not as a migration merge gate. This is an explicit scope reduction from the source template. Add focused tests for new guard/preflight behavior and the checker's generated-directory exclusion. Run existing full checks and a **short browser MCP smoke** with a matched before/after screenshot of the real loaded village/HUD (and a representative battle screen if reached in the same run). Reuse existing first-day gameplay E2E rather than duplicating the entire quest by MCP. Check served audio bytes, or actual in-game audio if #15 landed, as described above. Screenshot/MCP remain project acceptance requirements.

Record actual cold/warm outcomes and durations from CI logs, cache size if available, and pre-migration inventory/checksums. Incremental/two-revision integration is explicitly not run unless a genuine asset revision is available; report it as deferred rather than claiming proof. No separate metrics infrastructure, repeated clone-size experiments, Drive API instrumentation or post-rewrite runbook execution. Do not claim history size reduction. Future remote revisions remain restorable by design; no remote garbage collection. Full history rewrite prerequisites and recovery procedure apply only if separately authorized later.

Prerequisites: private dedicated Drive folder ID, API enabled, developer OAuth Desktop credentials, Viewer service account shared on folder and GitHub Actions secret. No Drive credentials or live assets were accessed during planning. No human acceptance as DoD; automated evidence and MCP on one Chromium platform suffice. See companion plan for checklist.
