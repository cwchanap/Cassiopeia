import { defineConfig } from '@playwright/test';
import {
	PREVIEW_HOST,
	previewBaseUrl,
	previewReadyPattern,
	resolvePreviewPort
} from './playwright.preview';

// 4175 is the test-only default; standalone `vite preview` still defaults to 4173. PLAYWRIGHT_PORT
// remains the intentional override for concurrent runs. Readiness is the launched preview's own
// startup output, not any listener that happens to occupy the port.
const previewPort = resolvePreviewPort(process.env.PLAYWRIGHT_PORT);
const previewUrl = previewBaseUrl(previewPort);

export default defineConfig({
	forbidOnly: !!process.env.CI,
	// One browser at a time: this suite renders the whole Three.js scene through software WebGL,
	// so parallel workers only starve each other's animation frames and layout effects.
	workers: 1,
	// The default project's declared test budgets total about 45 min; a retry can exceed its
	// 60-minute workflow ceiling. Fail fast and let the uploaded report capture the first attempt
	// instead of claiming retries that would be killed by the job timeout.
	retries: 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: previewUrl, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
	webServer: {
		command: `npm run build && npm run preview -- --host ${PREVIEW_HOST} --port ${previewPort} --strictPort`,
		// Readiness is the launched preview's own `Local` line; Vite colorizes it, so the matcher
		// tolerates ANSI escapes.
		wait: { stdout: previewReadyPattern(previewPort) },
		// A full SvelteKit build approaches the old 60 s budget on a quiet host and can exceed it
		// under external load; this is startup, not gameplay acceptance.
		timeout: 180000,
		reuseExistingServer: false
	},
	testMatch: '**/*.e2e.{ts,js}',
	// Dedicated projects keep the heavyweight practice, arts, battle-audio and recruitment journeys
	// in their own CI jobs while the default job still discovers every other E2E spec by pattern
	// (demo, future specs), not by a positional allowlist. Local `bun run test:e2e`/`bun run test`
	// runs all projects.
	projects: [
		{
			name: 'default',
			testIgnore: [
				'**/squad-practice.e2e.{ts,js}',
				'**/arts-scroll.e2e.{ts,js}',
				'**/battle-audio.e2e.{ts,js}',
				'**/recruitment.e2e.{ts,js}',
				'**/cultivation.e2e.{ts,js}'
			]
		},
		{
			name: 'squad-practice',
			testMatch: '**/squad-practice.e2e.{ts,js}'
		},
		{
			name: 'arts-scroll',
			testMatch: '**/arts-scroll.e2e.{ts,js}'
		},
		{
			name: 'battle-audio',
			testMatch: '**/battle-audio.e2e.{ts,js}'
		},
		{
			name: 'recruitment',
			testMatch: ['**/recruitment.e2e.{ts,js}', '**/cultivation.e2e.{ts,js}']
		}
	]
});
