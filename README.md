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

## HUD fonts

`static/fonts/wuxia/` ships only the WOFF2 subsets and their OFL licenses. Source TTFs
are never committed. Rebuild both subsets with
`python3 scripts/build_wuxia_fonts.py <MaShanZheng-Regular.ttf> <CormorantGaramond.ttf>`,
or pass only the Hanzi TTF to regenerate `MaShanZheng-hanzi.woff2` together with
`hanzi-subset-coverage.txt` and `hanzi-subset.sha256` while leaving the Latin subset
unchanged. `src/lib/hud/fonts.spec.ts` checks `hanzi-glyphs.txt` coverage and the binary
checksum. MaShanZheng comes from `google/fonts` `ofl/mashanzheng` at revision
`4662aa00aa3cbe69de11428b65ead922c2ab9683`.

## Continuous integration

Three GitHub Actions workflows run on pull requests and pushes to `main`, and can also be run manually:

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
