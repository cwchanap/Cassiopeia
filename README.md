# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project
npx sv create my-app
```

To recreate this project with the same configuration:

```sh
# recreate this project
bun x sv@0.15.3 create --template minimal --types ts --add prettier eslint vitest="usages:unit,component" playwright tailwindcss="plugins:none" sveltekit-adapter="adapter:auto" mcp="ide:claude-code,opencode,other+setup:remote" --install bun Cassiopeia
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## DVC assets

Heavy binary assets (PNG atlases, the GLB model, the Blender scene, battle audio) are stored in DVC (Google Drive remote); Git tracks only per-file `.dvc` pointer files beside each asset, so runtime paths are unchanged. Small WOFF2 fonts, text and pointers stay in Git. See `CLAUDE.md` (DVC assets) for the full workflow; the short version:

```sh
# once per machine: shared venv outside all worktrees
uv venv --python 3.12 "$HOME/.cache/cassiopeia/dvc-venv"
uv pip install --python "$HOME/.cache/cassiopeia/dvc-venv/bin/python" -r requirements-dvc.txt

# activate the venv in each shell (or prefix every dvc call with
# "$HOME/.cache/cassiopeia/dvc-venv/bin/") so bare `dvc` resolves
source "$HOME/.cache/cassiopeia/dvc-venv/bin/activate"

# in every checkout/worktree: shared per-repo cache, then materialize
# (cache.type=reflink,copy is committed in .dvc/config, overriding any global setting)
dvc cache dir --local "$HOME/.cache/cassiopeia/dvc-cache"

# only on a Drive cache miss: local sign-in for pulls (writes only the
# git-ignored .dvc/config.local) — replace the placeholders locally,
# never commit real client id/secret values
dvc remote modify --local gdrive_storage gdrive_client_id <your-client-id>
dvc remote modify --local gdrive_storage gdrive_client_secret <your-client-secret>

dvc checkout   # pull (authorized) only on a cache miss
```

`bun run dev`/`bun run build` (and their npm equivalents) run a `preflight` check first and fail with `DVC assets missing: see CLAUDE.md (DVC assets)` if assets are not materialized — no DVC, network or hashing happens at launch, and intentional local edits are fine. A pre-commit/CI `guard` (`node scripts/check-assets.mjs guard`) rejects tracked media files so new binaries go through `dvc add` + `dvc push -j 4` instead of Git. In an existing dirty workspace run `dvc status` before restoring and never force checkout/pull over edits. Never run `dvc gc` on the shared developer cache or any remote (CI runners may GC only their disposable cache). Agents/CI without authorized assets cannot run full build/unit/E2E; CI restores via the local `.github/actions/restore-dvc-assets` action, and cold fork caches without the Drive secret fail clearly (warm exact cache still works; delete a corrupt exact cache entry via GitHub cache controls and rerun).

## HUD fonts

`static/fonts/wuxia/` ships only the WOFF2 subsets and their OFL licenses. Source TTFs
are never committed. Rebuild the subsets whose source you pass with
`python3 scripts/build_wuxia_fonts.py [--hanzi MaShanZheng-Regular.ttf] [--latin CormorantGaramond.ttf]
[--zh LXGWWenKaiTC-Regular.ttf --ja KleeOne-Regular.ttf]`. Each Hanzi, Chinese or
Japanese rebuild also writes the coverage list and checksum that the unit tests read. The Traditional Chinese and Japanese subsets hold only
the glyphs used in `src/lib/i18n/catalog/`, so rebuild them when a translation adds a character.
`src/lib/hud/fonts.spec.ts` checks `hanzi-glyphs.txt` coverage and the binary
checksum. MaShanZheng comes from `google/fonts` `ofl/mashanzheng` at revision
`4662aa00aa3cbe69de11428b65ead922c2ab9683`.

## Battle audio

Battle sound effects and music loops live in `static/audio/battle/` (17 SFX + 2 music loops; generation prompts in
`assets/wuxia/battle-music-prompts.txt` and `assets/wuxia/battle-sfx-prompts.txt`). Playback uses the native Web Audio
API through `src/lib/game/audio/`: the simulation and renderer stay free of audio code and audio-related DOM listeners,
and cues (`battleAudioCues.ts`) map battle state and presentation
notices onto file-stem `SoundId`s. The lazy `AudioContext` unlocks on the first trusted pointer/key input, music loops
use native `source.loop = true`, and every failed asset warns once and keeps the game playable.

Mute and volume persist independently of game progress under `cassiopeia.audioSettings.v1` (defaults
`{ muted: false, volume: 0.7 }`); the pause panel offers a `Mute sound` checkbox and a `Volume` 0–100% step-5 slider.
Known limitations: one footstep per 140 ms move animation, early one-shot SFX whose buffer has not yet decoded are
dropped rather than replayed late, and the prepared music loops have an audible musical phrase restart at the loop seam.

## Continuous integration

Three GitHub Actions workflows run on pushes to `main` and can also be run manually. The first two
also run on pull requests; **Playwright E2E** does not, because it is slow:

- **Build and lint** runs type checking, Prettier, ESLint, and the production build.
- **Unit tests** runs both Vitest projects (Node and Chromium) with V8 coverage and uploads
  `coverage/lcov.info` to Codecov.
- **Playwright E2E** runs the browser tests against a production build and retains the HTML report,
  failure screenshots, and traces as a workflow artifact for 14 days.

All workflows use Node 22 and the Bun version pinned in `package.json`, with frozen lockfile installs.
Browser jobs use Ubuntu 24.04 for compatibility with the locked Playwright version.

Enable `cwchanap/Cassiopeia` in [Codecov](https://app.codecov.io/gh/cwchanap/Cassiopeia).
The coverage upload uses [GitHub OIDC](https://github.com/codecov/codecov-action#using-oidc), so no
`CODECOV_TOKEN` secret is needed. Upload failures are non-blocking. Fork pull requests still run
the tests and generate coverage, but skip the authenticated upload.

To run the coverage suite locally:

```sh
bun install --frozen-lockfile
bun x playwright install chromium
bun run test:unit:coverage
```
