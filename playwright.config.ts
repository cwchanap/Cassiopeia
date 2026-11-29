import { defineConfig } from '@playwright/test';

export default defineConfig({
	forbidOnly: !!process.env.CI,
	// One browser at a time: this suite renders the whole Three.js scene through software WebGL,
	// so parallel workers only starve each other's animation frames and layout effects.
	workers: 1,
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: { trace: 'on-first-retry', screenshot: 'only-on-failure' },
	webServer: {
		command: process.env.PLAYWRIGHT_PORT
			? `npm run build && npm run preview -- --port ${process.env.PLAYWRIGHT_PORT}`
			: 'npm run build && npm run preview',
		port: Number(process.env.PLAYWRIGHT_PORT || 4173),
		// A full SvelteKit build already approaches the old 60 s budget on a quiet host and can
		// exceed it under external load; this is startup, not gameplay acceptance.
		timeout: 180000
	},
	testMatch: '**/*.e2e.{ts,js}'
});
