# Cassiopeia DVC asset migration — design specification

**Status:** Draft; planning only. Implement on this same PR.  
**Baseline:** main at `ee463ae87b2dbf05a9236793233eaf826acdb77b` (2026-12-12).  
**Source:** [Game Repo Slimming & DVC Migration Plan v2 (Agent Handoff)](https://docs.google.com/document/d/1MKEc9hkkty_HKuxxFdxRgTguSHZXxXJA0EsLyZBUUxI/edit?tab=t.0#heading=h.jqvxb0yc6ziv). CI installation is explicitly overridden to use uv, not standalone pip.  
**Companion:** [Implementation plan](../plans/2026-12-12-dvc-asset-migration.md).

## 1. Objective and non-goals

Move heavy runtime and editable binary assets into content-addressed DVC storage on personal Google Drive; preserve their current repository-relative paths, bytes, source-art rebuild recipes, runtime URLs, and gameplay. Git owns code, text, manifests, small fonts and DVC metadata; Drive owns versioned payloads. Complete phases 0–3 in this single draft-to-implementation PR. Phases 4–5 are separately authorized, post-merge operational steps, not a second PR. Historical commits before migration need not build outside the immutable backup; all retained post-migration asset revisions must remain restorable.

No runtime asset loader changes, new game mechanics/art/audio, packing, atlas regeneration, DVC pipelines, remote GC, custom caching service, automatic history rewrite, or new paid storage. R2 is a documented future backend only.

## 2. Repository audit

Cassiopeia is a SvelteKit 2/Svelte 5, Three.js and Bun web game, not Godot. GitHub reports repository size 89,587 KB (provider metadata, not measured clone size). The complete recursive main tree contains 249 tracked files; there is no current .dvc directory, requirements-dvc.txt, or .gitattributes. This does **not** establish that Git LFS was never used. Sixteen visible branches (including main) and one open draft PR, [#15 HPA-1318](https://github.com/cwchanap/Cassiopeia/pull/15), were found. The tag-list API was not accessible during planning; actual tags, stashes, full ref history, historic path classification, pack sizes and credentials must be checked locally in phase 0.

| Current path | Count | Bytes | Proposed classification |
| --- | ---: | ---: | --- |
| assets/wuxia (binary subset) | 12 | 46,464,859 | DVC individual file targets, preserve source layout |
| static/images/wuxia | 6 | 19,452,358 | DVC directory |
| static/models/wuxia | 1 | 19,084,596 | DVC directory |
| static/audio/battle | 19 | 2,622,926 | DVC directory |
| static/fonts/wuxia (entire directory) | 7 | 51,718 | Git, includes 42,364 bytes of WOFF2 |
| assets/wuxia (text subset) | 8 | 34,664 | Git |

38 migrated files, 87,624,739 bytes (~83.6 MiB) of current Git blob content, before any deduplication/compression. This is an inventory, not a promised Git size saving. Three directory manifests plus twelve file pointers; no path moves. Main-tree asset-related contents total about 87.7 MB including retained text/fonts. Historical savings require a real clone and the post-merge rewrite.

### Exact proposed DVC targets

The three binary-only directories above may be tracked as a whole after rechecking that no text, licenses, metadata or new files have appeared. Do not add the entire assets/wuxia directory; it contains the asset README and eight total text files.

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

**Deliberate exception to the source plan's generic exclusion of working .blend files:** this editable Blender scene is a required input to the existing ground-only recipe, which opens the saved scene, and the exporter can update that source with compression. It must be version-locked with the other original textures, not lost or stored separately in an unversioned working folder. Keep the current bytes, even for generated runtime GLB/PNG output; do not rebuild the assets as part of this migration. See [asset pack README](../../../assets/wuxia/README.md) and [Blender recipe](../../../scripts/build_wuxia_assets.py).

Keep the small WOFF2 files and their OFL licenses, glyph inventory, subset coverage, and SHA-256 manifest together in Git. The font test directly reads both WOFF2s and checks the committed checksum. Keep all prompts, source recipes (including scripts/build_battle_art_atlases.py and scripts/build_wuxia_fonts.py), world-layout.json, TS/Svelte/CSS, all existing docs and configs. Exclude node_modules, .svelte-kit, build, .output, coverage, reports and other reproducible caches/outputs; strip only approved historical occurrences. No blanket extension or parent-directory history deletion: identify actual obsolete paths and OIDs and preserve retained text, fonts, pointer and ignore files. Future text metadata added to a binary-only directory must be kept outside that DVC target or the target narrowed.

### Real dependency boundaries

- src/lib/game/render/wuxiaAssets.ts loads /models/wuxia/mountain-sect.glb. A missing pack silently yields a procedural scene, so a successful app launch/build is insufficient.
- src/lib/game/render/wuxiaAssets.spec.ts reads the actual GLB and checks the four roots, geometry and export contract. Unit tests are therefore asset-dependent, despite being named "Unit tests".
- HUD CSS and labels consume the PNG atlases and the Git-retained fonts. E2E explicitly requires canvas data-assets=ready, not fallback. Existing art scripts rely on original PNGs and the Blender source at their present paths.
- Nineteen MP3s already exist on main. PR #15 plans gameplay playback. Do not implement playback as part of DVC. If #15 is not merged at the migration baseline, prove representative BGM/SFX bytes decode and actually play directly in a browser MCP session, without changing gameplay. If merged, exercise its actual in-game audio cues too.

## 3. Storage and tooling

Use one committed requirements-dvc.txt containing exact DVC and dvc-gdrive pins. Start from the proven sibling Phoenix configuration (dvc==3.67.1, dvc-gdrive==3.0.1), Python 3.12, uv 0.13.8; confirm clean installation and remote smoke test at implementation, changing both local/CI together if compatibility demands it. Use astral-sh/setup-uv with the existing sibling's immutable action pin or a verified equivalent. CI installs with uv venv and uv pip install --python <venv>/bin/python -r requirements-dvc.txt into RUNNER_TEMP, not a repository virtualenv or standalone pip. Local instructions use the same uv commands/pins; no Node/Bun dependency changes.

DVC default remote gdrive_storage = gdrive://<dedicated-folder-id>, jobs 4, gdrive_acknowledge_abuse true, core.autostage true; use copy/reflink (not hardlink/symlink) to avoid modifying cache objects while editing. Public folder ID is an identifier, not permission. Dedicated non-public folder shared only with the developer and read-only service account; no credential in the repo or PR. Developer write access is via local OAuth Desktop credentials; CI reads via GDRIVE_CREDENTIALS_DATA only during fallback (gdrive_use_service_account set with --local, remove override afterward). Git ignores .dvc/cache, config.local and temp/auth artifacts. No automatic remote GC; dvc push -j 4 must succeed before publishing pointer commits. Source art updates must preserve both editable sources and their resulting runtime assets in the same logical change. Local agents inspect dvc status before any restore and never auto-force checkout over changes.

## 4. CI architecture

Reuse the existing three workflow files, five jobs, Node 22, Bun lockfile, Playwright project split, Codecov OIDC, report uploads, push/main and pull_request triggers, concurrency and compatible runner images. No workflow consolidation or new mandatory checks unless necessary. Add one small local composite action .github/actions/restore-dvc-assets/action.yml based on the tested Phoenix pattern; invoke after repository checkout, prior to consuming assets. Avoid five duplicated blocks.

| Workflow/job | Integration |
| --- | --- |
| build-and-lint.yml / build-and-lint | Keep check/lint asset-free; restore immediately before build (move earlier only if typecheck actually requires assets). |
| unit-tests.yml / unit-tests | Restore before coverage suite; real GLB test and browser HUD components require asset files. Preserve Codecov and permissions. |
| playwright.yml / playwright | Restore before default E2E builds and starts preview. |
| playwright.yml / squad-practice | Same restoration; preserve dedicated project. |
| playwright.yml / arts-scroll | Same restoration; preserve dedicated project. |

All five asset-consuming jobs restore the full small snapshot to keep a single key and clean whole-repo DVC status. Do not split Vitest or add job orchestration purely for this migration. If cold misses fan out concurrently, record duplicate download/API volume and save races; a benign immutable-key save collision must not fail tests or hide actual restoration failures. Existing 10/10/60/20/15 minute job ceilings are starting budgets; adjust only based on measured added installation/download time and keep browser timeouts/projects unchanged.

1. Install pinned tooling in RUNNER_TEMP. Verify Git-tracked pointer/config presence. Compute one versioned cache key dvc-cache-v1-<hash of tracked pointers and .dvc/config, optionally requirements pins>, before restoring or materializing assets. Reuse the exact saved output key, prefix dvc-cache-v1-. Never hash Git SHA or runtime assets. Cache only .dvc/cache, not credentials, .dvc/config.local, working trees or the venv.
2. Restore with separate actions/cache/restore; no credential available to the cache-checkout step. Run dvc checkout and require parsed dvc status --json == {}. Also verify actual restored file hashes against .dvc pointer hashes and directory manifests, using a small tested integrity checker adapted from the sibling implementation if needed (not a DVC wrapper). DVC status alone is insufficient to detect a poisoned cache object under its expected name. Fail on malformed/missing metadata or LFS stubs; no network on success.
3. Only on failed local validation, use read-only credentials, set local service-account mode, dvc pull -j 4, revalidate status and content hashes. On invalid exact cache or corrupt prefix cache, clear only the disposable runner-local cache and retry once with forced checkout/pull as appropriate; never do this in developer workspaces. Fail clearly if missing credentials (including a fork PR with incomplete cache) or still invalid. No pull_request_target, secret elevation, unauthenticated remote call or placeholder success; trusted main warm cache can serve unchanged fork PRs; a maintainer-controlled branch with uploaded objects is required for new binary revisions.
4. If restored and not an exact cache hit, run local-only dvc gc -w -f and save immediately before build/test, even if later tests fail. A bad exact immutable cache must be invalidated using standard cache controls before it can be repopulated. Preserve existing main push workflow seeding and fork trust boundaries. No automated cache deletion.
5. SvelteKit static files remain exactly in their original directories; DVC puts directory pointers adjacent to those dirs. Public repo metadata may appear in static build output under the framework's normal copy behavior; this is acceptable non-secret metadata for this public prototype, not a reason to add a staging pipeline. Verify no auth/config/credential/cache files in deployed static output and verify exact runtime asset bytes/URLs. Exclude .dvc cache/venv from formatter traversal if needed; don't broadly exclude code.

## 5. Operational boundaries, prerequisites and evidence

Before execution: obtain dedicated Drive folder ID, enabled API, developer OAuth desktop credentials (appropriate consent/app status), Viewer service account JSON in GitHub Actions secret, and approved exact path classification, including LFS/history. No credentials or external backups were inspected/created during planning. Approval is a prerequisite for migration and especially the destructive phase, not an automated acceptance criterion.

Phase 0 creates an immutable verified external mirror and complete LFS store when applicable, records baseline clone/pack sizes, refs, approved unwanted historical blob OIDs, SHA-256 manifests and baseline screenshots. Phase 3 proves fresh restoration, cache modes, all checks and gameplay/visual parity before merge. After merge and main CI, reconcile active pre-DVC branches/PR #15 (merge first or rebase onto migrated main and preserve any branch-specific assets); archive obsolete branches only with explicit handling. Obtain separate authorization to freeze writes and rewrite heads/tags with exact leases; do not mutate main/history in this PR. Keep freeze through post-rewrite cold/warm verification and rollback if it fails.

Record before/after clone and Git object sizes, per-job cold/warm/incremental restore time, cache bytes/hits, Drive API metrics or explicit inability to measure, actual checksums and CI URLs. Distinguish server storage reclamation (PR refs/GC may keep old objects) from fresh-clone reduction. Retain both backup points; no remote garbage collection. Future R2 cutover must replicate every post-migration object including intermediate revisions, verify historical pulls with a local remote override, and retire Drive only after parity; no R2 provisioning in this task.

## 6. Acceptance

All executable criteria in the companion plan must pass; no human acceptance as DoD. One Chromium browser MCP session is sufficient (no native/platform-specific work); compare pre/post screenshots at matched state, viewport, DPR and camera; require real model ready and no missing atlas/font/audio responses, not merely a visible fallback. A planning-only PR is not a completed migration.
