import { expect, test } from '@playwright/test';
import { SOUND_IDS } from '$lib/game/audio/battleAudioCues';
import { PRACTICE_DEPLOYMENT } from '$lib/game/simulation/practiceTactic';
import { cloneRoster, createBattle, createEncounterSetup } from '$lib/game/simulation/battle';
import {
	UI_TICK_IDS,
	VIEWPORT,
	assertBattleLoopDecoded,
	assertCueCountsUnchanged,
	assertExactlyOnce,
	assertNoNewSources,
	assertOrderedCueSubsequence,
	assertResultLoopDecoded,
	assertUninterruptedLoopSource,
	clickDeploymentCell,
	countAllStarts,
	cueCounts,
	deploymentPoint,
	expectFallbackAbovePausePanel,
	expectPausePanelAbove,
	focusVolumeSlider,
	openDeployment,
	openSpar,
	paceFrames,
	pollFrames,
	pressDuringBusy,
	readActiveIds,
	readStarts,
	ROUND_TIMEOUT,
	seedProgress,
	setVolumeByPointer,
	sparProgress,
	squadProgress,
	waitAssetsReady,
	waitDecodes
} from './battleAudioJourney';
import { installProbe, readMasterGain, readProbe, startCount } from './battleAudioProbe';

/**
 * The shared real-browser audio journey (HPA-1318 task 4). Every scenario drives the production
 * game through real trusted input — keyboard, mouse and the pause panel — while the test-only
 * probe from battleAudioProbe.ts wraps the native Web Audio seam. The journey seeds, step helpers
 * and probe assertions live in battleAudioJourney.ts so the controller's MCP acceptance pass can
 * execute the same exported definitions; this suite is the automated regression over that journey.
 */

test.use({ viewport: VIEWPORT });

test('first-day spar plays presented cues, native loops, and victory result music', async ({
	page
}) => {
	test.setTimeout(600_000);
	// Missing-asset scenario shares this journey: one aborted effect MP3, one warning, no errors.
	const consoleWarnings: string[] = [];
	const pageErrors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'warning') consoleWarnings.push(message.text());
	});
	page.on('pageerror', (error) => pageErrors.push(error.message));
	await page.route('**/audio/battle/gather-qi.mp3', (route) => route.abort());
	await installProbe(page);
	await seedProgress(page, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);

	// Scenario 1: before any trusted input nothing may have created a context or a source.
	const idleProbe = await readProbe(page);
	expect(idleProbe.contextsCreated).toBe(0);
	expect(idleProbe.sources).toHaveLength(0);

	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');

	// One context, unlocked by the first real keydown; the battle loop decodes and loops natively.
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await assertBattleLoopDecoded(page, pacer);
	// Assets decode concurrently with the music; an unloaded one-shot would be dropped on play.
	// gather-qi is intercepted by the missing-asset scenario and never decodes.
	await waitDecodes(
		page,
		pacer,
		SOUND_IDS.filter((id) => id !== 'gather-qi')
	);

	// Turn 1 (move + Cloud Sweep + face E): the presented move plays exactly one footstep cue.
	const beforeFootstep = await readStarts(page, 'footstep-stone');
	await page.keyboard.press('m');
	await pacer.advanceFrame();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await pollFrames(pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	await pollFrames(pacer, () => readStarts(page, 'footstep-stone')).toBe(beforeFootstep + 1);
	// The walk presentation must finish draining before the attack key, or the busy early-return
	// would silently drop it.
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('select');

	// Turns 1-5 are the recorded victory line; each presented attack starts its strike cue once
	// inside the hero's own turn, where no other fighter can act. The final blow ends the spar,
	// so the post-confirm wait accepts the result scroll instead of a facing phase.
	const result = page.getByTestId('battle-result');
	const attackTurn = async (
		key: string,
		cue: string,
		facing: string | null,
		nextRound: number | null,
		withBusySilence = false,
		afterSettle?: () => Promise<void>
	) => {
		const before = await readStarts(page, cue);
		await page.keyboard.press(key);
		await pollFrames(pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
		await page.keyboard.press('Enter');
		let busyBaseline: Record<string, number> | null = null;
		if (withBusySilence) {
			// Busy-input silence: real command keys pressed while the presentation drains are
			// discarded by the busy early-return, so no ui tick and no gather/guard may start.
			await pressDuringBusy(page, pacer, ['q', 'g', 'ArrowLeft']);
			busyBaseline = cueCounts(await readProbe(page), [...UI_TICK_IDS, 'gather-qi', 'guard-up']);
		}
		await pollFrames(pacer, async () => {
			if ((await result.count()) > 0) return 'facing';
			return (await hud.getAttribute('data-phase')) === 'facing' ? 'facing' : 'busy';
		}).toBe('facing');
		await pollFrames(pacer, () => readStarts(page, cue)).toBe(before + 1);
		// The settle boundary is the facing phase: the presentation has drained and the shown turn
		// is still the hero's own, so a drain plus a re-assert here catches a duplicate on any
		// later presentation frame without counting an enemy strike that legitimately shares the
		// cue in a later turn.
		await assertExactlyOnce(page, pacer, cue, before);
		if (busyBaseline) {
			assertCueCountsUnchanged(busyBaseline, await readProbe(page), 'busy input stays silent');
		}
		if (afterSettle) await afterSettle();
		// Only continuing turns pick a facing and confirm the end; the final blow ends the spar
		// at the aim confirm itself.
		if (nextRound !== null) {
			if (facing) await page.keyboard.press(facing);
			await page.keyboard.press('Enter');
			await pollFrames(pacer, () => round.textContent(), ROUND_TIMEOUT).toBe(`Round ${nextRound}`);
			await pollFrames(pacer, () => page.getByTestId('battle-turn').textContent()).toBe('You');
		}
	};
	await attackTurn('l', 'sword-cut', 'ArrowRight', 2, true, () =>
		assertExactlyOnce(page, pacer, 'footstep-stone', beforeFootstep)
	);
	await attackTurn('l', 'sword-cut', 'ArrowUp', 3);
	await attackTurn('k', 'sword-thrust', 'ArrowRight', 4);
	await attackTurn('j', 'sword-cut', 'ArrowUp', 5);
	await attackTurn('k', 'sword-thrust', null, null);

	await pollFrames(pacer, () => result.count()).toBe(1);
	await expect(result).toHaveAttribute('data-outcome', 'victory');
	await expect(result).toContainText('Victory');
	await expect(result).toContainText('Reinforced Training Robe x1');
	await pollFrames(pacer, () => readStarts(page, 'victory-sting')).toBe(1);
	// Squad turn chimes: the opening combat frame plus hero turns 2-5; enemy turns stay silent.
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(5);
	await assertResultLoopDecoded(page, pacer);
	// Drain past the result transition and re-check: no late chime or sting duplicate either.
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	expect(await readStarts(page, 'turn-chime')).toBe(5);
	expect(await readStarts(page, 'victory-sting')).toBe(1);

	// The music switch stops the battle loop without replacing the result loop.
	let snapshot = await readProbe(page);
	const battleLoop = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(battleLoop).toHaveLength(1);
	expect(battleLoop[0].active).toBe(false);
	expect(battleLoop[0].stoppedAt).not.toBeNull();
	const resultLoopSeq = snapshot.sources.find((source) => source.id === 'music-result-loop')?.seq;
	expect(resultLoopSeq).toBeDefined();

	// Return through the real result control: music silences, rewards unchanged.
	await page.getByTestId('battle-return').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	await expect(result).toBeHidden();
	await expect(hud).toHaveCount(0);
	await expect(page.getByTestId('objective-chip')).toContainText('free roam');
	snapshot = await readProbe(page);
	expect(startCount(snapshot, 'victory-sting')).toBe(1);
	expect(startCount(snapshot, 'music-battle-loop')).toBe(1);
	expect(startCount(snapshot, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);

	// The victory reward is real gameplay progress, untouched by the audio journey.
	await page.getByTestId('bag-toggle').click();
	await pacer.advanceFrame();
	const robe = page.getByTestId('bag-item-reinforced_training_robe');
	await expect(robe).toBeVisible();
	await expect(robe).toContainText(/x1(?!\d)/);
	await page.getByTestId('bag-close').click();
	await pacer.advanceFrame();

	// Missing-asset scenario: exactly one warning for the intercepted MP3, zero page errors.
	// Chromium's software WebGL emits 'GL Driver Message' performance noise on this host; it is
	// environment output, not app audio logging.
	const appWarnings = consoleWarnings.filter((text) => !text.includes('GL Driver Message'));
	const gatherWarnings = appWarnings.filter((text) => text.includes('gather-qi.mp3'));
	expect(gatherWarnings).toHaveLength(1);
	expect(appWarnings).toEqual(gatherWarnings);
	expect(pageErrors).toEqual([]);
});

test('defeat and retry swap result music back to the battle loop through real controls', async ({
	page
}) => {
	test.setTimeout(900_000);
	await installProbe(page);
	await seedProgress(page, sparProgress());
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openSpar(page, pacer);
	// The gather below is the first effect trigger; every one-shot must be decoded by now so a
	// slower concurrent decode cannot drop the cue and flake the exactly-once assertions.
	await waitDecodes(page, pacer);
	const hud = page.getByTestId('battle-hud');
	const round = page.getByTestId('battle-round');
	const result = page.getByTestId('battle-result');

	// Hero gathers every turn through the real keyboard until Lu's line ends in defeat; each
	// gather presents exactly once inside the hero's own turn window. Round 3 guards instead so
	// the guarded-damage ordering is exercised: Lu's strike lands on the guarding hero.
	let gatherTurns = 0;
	let beforeGuardBlock = 0;
	for (let guard = 0; guard < 12; guard += 1) {
		if ((await result.count()) > 0) break;
		gatherTurns += 1;
		const guardTurn = gatherTurns === 3;
		const actionKey = guardTurn ? 'g' : 'q';
		const cue = guardTurn ? 'guard-up' : 'gather-qi';
		const before = await readStarts(page, cue);
		if (guardTurn) beforeGuardBlock = await readStarts(page, 'guard-block');
		await page.keyboard.press(actionKey);
		await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('facing');
		await pollFrames(pacer, () => readStarts(page, cue)).toBe(before + 1);
		await page.keyboard.press('Enter');
		await pollFrames(
			pacer,
			async () => {
				if ((await result.count()) > 0) return 'ended';
				const turn = await page.getByTestId('battle-turn').textContent();
				return (await round.textContent()) === `Round ${gatherTurns + 1}` && turn === 'You'
					? 'round'
					: 'waiting';
			},
			ROUND_TIMEOUT
		).not.toBe('waiting');
		// The next hero turn has settled; the cue must still be exactly once.
		await assertExactlyOnce(page, pacer, cue, before);
		if (guardTurn) {
			// The complete guarded combat ordering: the hero's guard confirm, the guard-up
			// presentation, Lu's strike breaking on the guard (guard-block), then the next hero
			// turn chime — in that order, and the blocked damage exactly once.
			const guarded = await readProbe(page);
			assertOrderedCueSubsequence(guarded, ['ui-confirm', 'guard-up', 'guard-block', 'turn-chime']);
			await assertExactlyOnce(page, pacer, 'guard-block', beforeGuardBlock);
		}
	}
	expect(gatherTurns).toBeGreaterThanOrEqual(6);
	await expect(result).toHaveAttribute('data-outcome', 'defeat');
	await expect(result).toContainText('Defeat');
	await pollFrames(pacer, () => readStarts(page, 'defeat-sting')).toBe(1);
	await assertResultLoopDecoded(page, pacer);
	let snapshot = await readProbe(page);
	const stoppedBattleLoop = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(stoppedBattleLoop).toHaveLength(1);
	expect(stoppedBattleLoop[0].active).toBe(false);

	// Retry through the real control: the battle loop restarts on a new source and the session
	// change stopped every old effect, leaving the fresh music as the only active source.
	await page.getByTestId('battle-retry').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	await pollFrames(pacer, () => round.textContent(), ROUND_TIMEOUT).toBe('Round 1');
	await expect(page.getByTestId('battle-turn')).toHaveText('You');
	await pollFrames(pacer, async () => startCount(await readProbe(page), 'music-battle-loop')).toBe(
		2
	);
	snapshot = await readProbe(page);
	const battleLoops = snapshot.sources.filter((source) => source.id === 'music-battle-loop');
	expect(battleLoops).toHaveLength(2);
	expect(battleLoops[0].active).toBe(false);
	expect(battleLoops[1].active).toBe(true);
	expect(battleLoops[1].seq).not.toBe(battleLoops[0].seq);
	expect(startCount(snapshot, 'music-result-loop')).toBe(1);
	expect(snapshot.sources.find((source) => source.id === 'music-result-loop')?.active).toBe(false);
	// The session change stopped every old effect; the fresh battle loop is the only pre-retry
	// source still sounding (the new session's own opening chime may already be playing).
	const retrySeq = battleLoops[1].seq;
	const staleActive = snapshot.sources.filter(
		(source) => source.active && source.seq < retrySeq && source.id !== 'music-battle-loop'
	);
	expect(staleActive.map((source) => source.id)).toEqual([]);
	expect(startCount(snapshot, 'defeat-sting')).toBe(1);
});

test('squad practice keeps one music source through Begin with ordered ui ticks', async ({
	page
}) => {
	test.setTimeout(900_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	const progress = squadProgress();
	await seedProgress(page, progress);
	// The engine's own opening initiative order grounds the companion chime expectation.
	const opening = createBattle(
		createEncounterSetup(
			'practice_spar',
			PRACTICE_DEPLOYMENT,
			cloneRoster(progress.roster),
			progress.items
		)
	).state;
	const sideOf = (fighterId: string) =>
		opening.fighters.find((fighter) => fighter.id === fighterId)?.side ?? '';
	const companionIndex = opening.turnOrder.findIndex(
		(fighterId) => fighterId !== 'hero' && sideOf(fighterId) === 'squad'
	);
	const companionId = opening.turnOrder[companionIndex] ?? '';
	const companionChimes = opening.turnOrder
		.slice(0, companionIndex + 1)
		.filter((fighterId) => sideOf(fighterId) === 'squad').length;
	await page.goto('/');
	await waitAssetsReady(page);
	const pacer = await paceFrames(page);
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');

	// Deployment music: decoded, looping, started before any Begin.
	await assertBattleLoopDecoded(page, pacer);
	// The ui ticks below are the first effect triggers; wait for every decode first.
	await waitDecodes(page, pacer);
	const deploymentSeq = (await readProbe(page)).sources.find(
		(source) => source.id === 'music-battle-loop'
	)?.seq;
	if (deploymentSeq === undefined) throw new Error('deployment music never started');

	// Accepted selection: exactly one ui-select tick, and the ticks stay ordered.
	const selectCard = async (discipleId: string) => {
		await page.getByTestId(`deployment-select-${discipleId}`).click();
		await pacer.advanceFrame();
		await expect(deployment).toHaveAttribute('data-selected', discipleId);
	};
	let snapshot = await readProbe(page);
	const beforeSelect = startCount(snapshot, 'ui-select');
	await selectCard('mei');
	await pollFrames(pacer, () => readStarts(page, 'ui-select')).toBe(beforeSelect + 1);
	await assertExactlyOnce(page, pacer, 'ui-select', beforeSelect);
	const beforeConfirm = await readStarts(page, 'ui-confirm');
	await clickDeploymentCell(page, PRACTICE_DEPLOYMENT.mei ?? { x: 1, z: 2 });
	await pacer.advanceFrame();
	await pollFrames(pacer, () => readStarts(page, 'ui-confirm')).toBe(beforeConfirm + 1);
	await assertExactlyOnce(page, pacer, 'ui-confirm', beforeConfirm);
	// The placement confirm itself clears the selection, so the cancel tick comes from
	// deselecting the rejected 'tao' selection further below.
	await expect(deployment).toHaveAttribute('data-selected', '');

	// Hover across the board is silent: no source starts at all.
	const startsBeforeHover = countAllStarts(await readProbe(page));
	const viewport = page.viewportSize();
	if (!viewport) throw new Error('viewport is missing');
	const canvas = await page.locator('canvas.wuxia-canvas').boundingBox();
	if (!canvas) throw new Error('scene canvas is missing');
	for (const cell of [
		{ x: 3, z: 2 },
		{ x: 4, z: 3 },
		{ x: 5, z: 4 }
	]) {
		const projected = deploymentPoint(cell, viewport);
		await page.mouse.move(canvas.x + projected.x, canvas.y + projected.y);
		await pacer.advanceFrame();
	}
	expect(countAllStarts(await readProbe(page))).toBe(startsBeforeHover);

	// A rejected placement is silent too, and the accepted selection tick still plays once.
	await selectCard('tao');
	const afterSelectForReject = await readStarts(page, 'ui-select');
	const startsBeforeReject = countAllStarts(await readProbe(page));
	await clickDeploymentCell(page, { x: 4, z: 4 });
	await pacer.advanceFrame();
	await expect(page.getByTestId('deployment-prompt')).toHaveText('Choose a jade starting cell');
	await expect(page.getByTestId('deployment-prompt')).toHaveAttribute('data-rejected', 'true');
	snapshot = await readProbe(page);
	expect(countAllStarts(snapshot), 'rejected placement stays silent').toBe(startsBeforeReject);
	expect(startCount(snapshot, 'ui-select')).toBe(afterSelectForReject);
	const beforeCancel = await readStarts(page, 'ui-cancel');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(deployment).toHaveAttribute('data-selected', '');
	await pollFrames(pacer, () => readStarts(page, 'ui-cancel')).toBe(beforeCancel + 1);
	await assertExactlyOnce(page, pacer, 'ui-cancel', beforeCancel);
	snapshot = await readProbe(page);
	expect(startCount(snapshot, 'ui-select')).toBe(afterSelectForReject);
	expect(startCount(snapshot, 'ui-confirm')).toBe(beforeConfirm + 1);
	const order = (ids: string[]) =>
		ids.map((id) => {
			const index = snapshot.events.findIndex((event) => event.kind === 'start' && event.id === id);
			expect(index, `${id} played`).toBeGreaterThanOrEqual(0);
			return index;
		});
	const [selectIndex, confirmIndex, cancelIndex] = order(['ui-select', 'ui-confirm', 'ui-cancel']);
	expect(selectIndex).toBeLessThan(confirmIndex);
	expect(confirmIndex).toBeLessThan(cancelIndex);

	// Begin keeps the exact same music source: no restart, no second battle-loop start.
	await page.getByTestId('deployment-begin').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	await pollFrames(pacer, () => readActiveIds(page)).toContain('music-battle-loop');
	snapshot = await readProbe(page);
	assertUninterruptedLoopSource(snapshot, deploymentSeq);

	// The opening combat frame chimes once for the hero's squad turn.
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(1);

	// Reduced-motion combat ordering, round 1: the hero's real move + technique attack must play
	// the complete ordered cue chain — mode select, confirm, footstep, attack select, confirm,
	// strike, guarded damage — each exactly once under reduced motion. The engine's own geometry
	// grounds the attack: piercing_thrust is a length-2 line, so stepping to (4,3) puts the
	// posted practice senior at (6,3) on the +x ray.
	const beforeFootstep = await readStarts(page, 'footstep-stone');
	const beforeTechnique = await readStarts(page, 'sword-thrust');
	await page.keyboard.press('m');
	await pollFrames(pacer, () => hud.getAttribute('data-selection-mode')).toBe('move');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await pollFrames(pacer, () => hud.getAttribute('data-hero-cell')).toBe('4,3');
	await pollFrames(pacer, () => readStarts(page, 'footstep-stone')).toBe(beforeFootstep + 1);
	// The 4-cell walk presentation must finish draining before the attack key, or the busy
	// early-return would silently drop it.
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('select');
	await page.keyboard.press('k');
	await pollFrames(pacer, () => hud.getAttribute('data-selection-mode')).toBe('aim');
	await page.keyboard.press('Enter');
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('facing');
	await pollFrames(pacer, () => readStarts(page, 'sword-thrust')).toBe(beforeTechnique + 1);
	// An unguarded hit is silent by design (guard-block only sounds against a guarding target),
	// so the strike itself is the last cue of the attack; the guarded-damage ordering lives in
	// the spar's guard turn. Assert the strike exactly once and end the turn.
	await assertExactlyOnce(page, pacer, 'footstep-stone', beforeFootstep);
	await assertExactlyOnce(page, pacer, 'sword-thrust', beforeTechnique);
	await page.keyboard.press('Enter');

	// The first companion squad turn chimes: opening chime plus every squad turn through it.
	// Mei acts immediately after the hero in the engine's own opening initiative order, so her
	// turn is the last one this journey opens: no enemy ever acts against the advanced hero.
	await pollFrames(pacer, () => hud.getAttribute('data-active'), ROUND_TIMEOUT).toBe(companionId);
	await pollFrames(pacer, () => readStarts(page, 'turn-chime')).toBe(companionChimes);
	// The companion guards through the real keyboard; the guarded cue presents exactly once.
	const beforeGuard = await readStarts(page, 'guard-up');
	await page.keyboard.press('g');
	await pollFrames(pacer, () => hud.getAttribute('data-phase')).toBe('facing');
	await pollFrames(pacer, () => readStarts(page, 'guard-up')).toBe(beforeGuard + 1);

	// Assert the complete ordered combat cue chain under reduced motion: move select, confirm,
	// footstep, attack select, confirm, strike, the companion's squad chime, then her guard
	// confirm and guard-up.
	snapshot = await readProbe(page);
	assertOrderedCueSubsequence(snapshot, [
		'ui-select',
		'ui-confirm',
		'footstep-stone',
		'ui-select',
		'ui-confirm',
		'sword-thrust',
		'turn-chime',
		'ui-confirm',
		'guard-up'
	]);

	// Pause and resume with no replay at all: no new source record, no music restart, and no
	// effect or turn-chime sounding a second time across the pause+resume gap. The battle stays
	// parked on the companion's open facing turn.
	const beforePause = await readProbe(page);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(page.getByTestId('pause-panel')).toBeVisible();
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(page.getByTestId('pause-panel')).toBeHidden();
	const afterPause = await readProbe(page);
	assertNoNewSources(beforePause, afterPause);
	assertUninterruptedLoopSource(afterPause, deploymentSeq);
});

test('pause-panel audio controls persist, drive master gain, and stack above battle chrome', async ({
	page
}) => {
	test.setTimeout(900_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await installProbe(page);
	await seedProgress(page, squadProgress());
	await page.goto('/');
	await waitAssetsReady(page);
	let pacer = await paceFrames(page);
	const panel = page.getByTestId('pause-panel');
	const mute = page.getByTestId('audio-mute');
	const volumeValue = page.getByTestId('audio-volume-value');
	const expectGain = async (expected: number) => {
		expect(await readMasterGain(page)).toBeCloseTo(expected, 4);
	};

	// Still no context before the first trusted input of this document.
	expect((await readProbe(page)).contextsCreated).toBe(0);

	// Escape unlocks inside the trusted gesture; the default 70% is on the live master gain.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await expectGain(0.7);

	// Real pointer: 35%, mute to 0, then 50% while muted keeps the master at 0.
	await setVolumeByPointer(page, 35);
	await expect(volumeValue).toHaveText('35%');
	await expectGain(0.35);
	await mute.click();
	await expect(mute).toBeChecked();
	await expectGain(0);
	await setVolumeByPointer(page, 50);
	await expect(volumeValue).toHaveText('50%');
	await expectGain(0);

	// Reload: muted + 50% persisted; a fresh unlock applies the persisted mute immediately.
	await pacer.resumeClock();
	await page.reload();
	await waitAssetsReady(page);
	pacer = await paceFrames(page);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	expect((await readProbe(page)).contextsCreated).toBe(1);
	await expect(mute).toBeChecked();
	await expect(volumeValue).toHaveText('50%');
	await expectGain(0);
	await mute.click();
	await expect(mute).not.toBeChecked();
	await expectGain(0.5);
	await setVolumeByPointer(page, 0);
	await expect(volumeValue).toHaveText('0%');
	await expectGain(0);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();

	// Paused deployment at 960x640: checkbox and slider with real, unforced pointer input.
	await openDeployment(page, pacer);
	const deployment = page.getByTestId('deployment-hud');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	await expectGain(0);
	await setVolumeByPointer(page, 60);
	await expect(volumeValue).toHaveText('60%');
	await expectGain(0.6);
	await mute.click();
	await expect(mute).toBeChecked();
	await expectGain(0);
	await expectPausePanelAbove(page, ['deployment-hud']);

	// The native slider arrows stay on the slider: the placement cursor must not move.
	const deploymentCursor = await deployment.getAttribute('data-cursor');
	await focusVolumeSlider(page);
	await page.keyboard.press('ArrowRight');
	await pacer.advanceFrame();
	await expect(volumeValue).toHaveText('65%');
	await expectGain(0);
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();
	await expect(deployment).toBeVisible();
	await pollFrames(pacer, () => deployment.getAttribute('data-cursor')).toBe(deploymentCursor);

	// Paused combat at 960x640: the same real-pointer controls over the combat chrome.
	await page.getByTestId('deployment-begin').click();
	await pacer.advanceFrame();
	await pacer.advanceFrame();
	const hud = page.getByTestId('battle-hud');
	await expect(deployment).toHaveCount(0);
	await expect(hud).toBeVisible();
	const combatCursor = await hud.getAttribute('data-cursor');
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeVisible();
	await mute.click();
	await expect(mute).not.toBeChecked();
	// 65%: the deployment slider-arrow step above persisted 65 while muted.
	await expectGain(0.65);
	await setVolumeByPointer(page, 30);
	await expect(volumeValue).toHaveText('30%');
	await expectGain(0.3);
	await expectPausePanelAbove(page, ['battle-fighter-panel', 'battle-controls']);
	await focusVolumeSlider(page);
	await page.keyboard.press('ArrowRight');
	await pacer.advanceFrame();
	await expect(volumeValue).toHaveText('35%');
	await expectGain(0.35);

	// Below the supported 960x640 the viewport fallback takes precedence over the paused panel.
	// The layout's own floor is a 752 px combat width, so 720 px is below both.
	await page.setViewportSize({ width: 720, height: 600 });
	await pacer.advanceFrame();
	await expectFallbackAbovePausePanel(page);
	await page.setViewportSize(VIEWPORT);
	await pacer.advanceFrame();
	await expect(page.getByTestId('battle-viewport-fallback')).toHaveCount(0);
	await expect(panel).toBeVisible();

	// Resuming keeps the combat cursor exactly where the slider arrows left the board.
	await page.keyboard.press('Escape');
	await pacer.advanceFrame();
	await expect(panel).toBeHidden();
	await expect(hud).toBeVisible();
	await pollFrames(pacer, () => hud.getAttribute('data-cursor')).toBe(combatCursor);
});
