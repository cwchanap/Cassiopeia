import { test } from '@playwright/test';
import {
	VIEWPORT,
	runPausePanelJourney,
	runSparDefeatRetryJourney,
	runSparVictoryJourney,
	runSquadPracticeJourney
} from './battleAudioJourney';

/**
 * The automated Playwright regression over the shared real-browser audio journey (HPA-1318 task
 * 4). Every scenario body lives in battleAudioJourney.ts as a reusable runner; this suite only
 * supplies the test shell (viewport, per-test timeout) and executes each runner verbatim. The
 * controller's browser/MCP acceptance pass reuses the same probe script — including its in-page
 * `window.__battleAudio.checks` assertions — plus the v4 seeds from battleAudioProbe.ts while
 * driving the same real controls.
 */

test.use({ viewport: VIEWPORT });

test('first-day spar plays presented cues, native loops, and victory result music', async ({
	page
}) => {
	test.setTimeout(360_000);
	await runSparVictoryJourney(page);
});

test('defeat and retry swap result music back to the battle loop through real controls', async ({
	page
}) => {
	test.setTimeout(360_000);
	await runSparDefeatRetryJourney(page);
});

test('squad practice keeps one music source through Begin with ordered ui ticks', async ({
	page
}) => {
	test.setTimeout(240_000);
	await runSquadPracticeJourney(page);
});

test('pause-panel audio controls persist, drive master gain, and stack above battle chrome', async ({
	page
}) => {
	test.setTimeout(240_000);
	await runPausePanelJourney(page);
});
