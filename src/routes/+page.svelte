<script lang="ts">
	import { currentLocale, localeTag, setLocale, t } from '$lib/i18n/locale.svelte';
	import { LOCALES, type Locale } from '$lib/i18n/translate';
	import { createGameRuntime, type GameRuntime } from '$lib/game/runtime/createGameRuntime';
	import {
		DEFAULT_AUDIO_SETTINGS,
		loadAudioSettings,
		loadLocale,
		saveAudioSettings,
		saveLocale,
		type AudioSettings
	} from '$lib/game/runtime/save';
	import { createInitialGameState, toHudSnapshot } from '$lib/game/simulation/state';
	import type { DiscipleId, MasteryStage, MeridianId } from '$lib/game/simulation/battle';
	import type { ArtId, HudSnapshot, ItemId, QuickSlotNumber } from '$lib/game/simulation/types';
	import type { WuxiaProjectionFrame } from '$lib/game/render/createWuxiaScene';
	import type { BattlePhase } from '$lib/game/render/camera';
	import {
		battleLayout,
		getBattleInsets,
		hudLayout,
		isBattleViewportSupported
	} from '$lib/hud/layout';
	import {
		BATTLE_HANZI_LABELS,
		DEPLOYMENT_HANZI_LABELS,
		ITEM_ART,
		atlasBackgroundPosition
	} from '$lib/hud/labels';
	import type { IconArt } from '$lib/hud/labels';
	import Vitals from '$lib/hud/Vitals.svelte';
	import TechniqueBar from '$lib/hud/TechniqueBar.svelte';
	import BattleHud from '$lib/hud/BattleHud.svelte';
	import DeploymentHud from '$lib/hud/DeploymentHud.svelte';
	import QuestScroll from '$lib/hud/QuestScroll.svelte';
	import MiniMap from '$lib/hud/MiniMap.svelte';
	import WorldAnchors from '$lib/hud/WorldAnchors.svelte';
	import DialogueScroll from '$lib/hud/DialogueScroll.svelte';
	import DamageNumbers from '$lib/hud/DamageNumbers.svelte';
	import ArtsScroll from '$lib/hud/ArtsScroll.svelte';
	import PlaceBanner from '$lib/hud/PlaceBanner.svelte';
	import type { Attachment } from 'svelte/attachments';
	import '$lib/hud/hud.css';

	let runtime: GameRuntime | null = null;
	let sceneHost: HTMLDivElement | null = null;
	let bagCloseButton = $state<HTMLButtonElement | null>(null);
	let overlayReturnFocus: HTMLElement | null = null;
	let errorMessage = $state<string | null>(null);
	let hud = $state<HudSnapshot>(toHudSnapshot(createInitialGameState()));
	let frame = $state<WuxiaProjectionFrame | null>(null);
	let audioSettings = $state<AudioSettings>({ ...DEFAULT_AUDIO_SETTINGS });

	const battlePhase = $derived<BattlePhase>(hud.deployment ? 'deployment' : 'combat');

	const layout = $derived(
		hudLayout({
			mode: hud.mode,
			isPaused: hud.isPaused,
			overlay: hud.overlay,
			feedbackIsRejection: hud.inventory.feedbackIsRejection,
			battleResultOpen: Boolean(hud.battle?.result),
			battlePhase
		})
	);

	const resultFeedback = $derived(
		hud.battle?.result && hud.inventory.feedbackIsRejection ? hud.inventory.feedback : null
	);

	// One fallback gates both phases; the runtime applies the same support decision to input.
	const battleSupported = $derived(
		hud.mode === 'battle' && frame ? battleLayout(frame.viewport, battlePhase).supported : true
	);
	const showBattleFallback = $derived(hud.mode === 'battle' && frame !== null && !battleSupported);

	// The deployment HUD owns rejection feedback only while it actually renders; the fallback,
	// the bag and non-rejection messages fall through to the route's global toast.
	const showDeploymentHud = $derived(
		hud.mode === 'battle' && layout.deployment && hud.deployment !== null && battleSupported
	);
	const deploymentFeedback = $derived(
		showDeploymentHud && hud.inventory.feedbackIsRejection ? hud.inventory.feedback : null
	);
	// The fallback panel draws above the toast, so it carries the rejection when it replaces
	// either phase's HUD; otherwise the message would be covered by the overlay.
	const fallbackFeedback = $derived(
		showBattleFallback && hud.inventory.feedbackIsRejection ? hud.inventory.feedback : null
	);

	const battleStyles = $derived(
		hud.mode === 'battle' && frame
			? Object.entries(battleLayout(frame.viewport, battlePhase).cssVars)
					.map(([name, value]) => `${name}: ${value}`)
					.join('; ')
			: ''
	);

	const modeLabel = $derived(
		hud.isPaused
			? 'Paused'
			: hud.mode === 'battle'
				? 'Battle'
				: hud.mode === 'dialogue'
					? (hud.dialogue?.speaker ?? 'Dialogue')
					: 'Quest'
	);

	// The key cap sits inside the sentence, wherever each language puts it.
	const pauseHint = $derived(t('Press {key} to continue your journey.').split('{key}'));

	const volumePercent = $derived(Math.round(audioSettings.volume * 100));

	// Fonts, line breaking and screen readers all follow the document language.
	$effect(() => {
		document.documentElement.lang = localeTag();
	});

	const mountRuntime: Attachment<HTMLDivElement> = (node) => {
		sceneHost = node;
		// Preferences are read once per mount; assigning $state does not subscribe, so later
		// slider changes never tear this attachment down and remount the runtime.
		const initialAudio = loadAudioSettings();
		audioSettings = initialAudio;
		setLocale(loadLocale(navigator.languages));
		runtime = createGameRuntime({
			host: node,
			audioSettings: initialAudio,
			getBattleInsets,
			isBattleViewportSupported,
			onHudUpdate(snapshot, nextFrame) {
				// Capture focus before the HUD becomes inert when either overlay opens.
				if (snapshot.overlay !== null && hud.overlay === null) {
					overlayReturnFocus =
						document.activeElement instanceof HTMLElement ? document.activeElement : null;
				}
				hud = snapshot;
				if (nextFrame) {
					frame = nextFrame;
				}
			},
			onError(message) {
				errorMessage = message;
			}
		});
		runtime.start();

		return () => {
			runtime?.dispose();
			runtime = null;
			sceneHost = null;
		};
	};

	const restorableFocus = [
		'a[href]',
		'button',
		'input',
		'select',
		'textarea',
		'summary',
		'[tabindex]',
		'[contenteditable="true"]'
	].join(',');

	// Body and document can end up active without being real openers; focus() on them is a no-op.
	function isRestorableFocus(element: HTMLElement | null): element is HTMLElement {
		return Boolean(
			element?.isConnected &&
			element !== document.body &&
			element !== document.documentElement &&
			element.matches(restorableFocus) &&
			!element.matches(':disabled') &&
			element.getClientRects().length > 0 &&
			!element.closest('[inert]')
		);
	}

	function restoreOpenerFocus(opener: HTMLElement | null): void {
		if (!sceneHost) {
			return;
		}
		if (isRestorableFocus(opener)) {
			opener.focus({ preventScroll: true });
			// A visible, enabled node can still refuse focus; the scene host is the safe fallback.
			if (document.activeElement === opener) {
				return;
			}
		}
		sceneHost.focus({ preventScroll: true });
	}

	const manageOverlayFocus: Attachment<HTMLDivElement> = (node) => {
		const previouslyFocused = overlayReturnFocus;
		const focusableSelector = [
			'a[href]',
			'button:not([disabled])',
			'input:not([disabled])',
			'select:not([disabled])',
			'textarea:not([disabled])',
			'[tabindex]:not([tabindex="-1"])'
		].join(',');
		let disposed = false;

		function getFocusableElements(): HTMLElement[] {
			return Array.from(node.querySelectorAll<HTMLElement>(focusableSelector)).filter(
				(element) => element.tabIndex >= 0 && element.getAttribute('aria-hidden') !== 'true'
			);
		}

		function focusFirstAvailableElement(): void {
			const [firstFocusable] = getFocusableElements();
			(firstFocusable ?? node).focus();
		}

		function handleKeydown(event: KeyboardEvent): void {
			if (event.key !== 'Tab') {
				return;
			}

			const focusableElements = getFocusableElements();
			if (focusableElements.length === 0) {
				event.preventDefault();
				node.focus();
				return;
			}

			const firstFocusable = focusableElements[0];
			const lastFocusable = focusableElements[focusableElements.length - 1];
			const activeElement = document.activeElement;

			if (activeElement === node) {
				event.preventDefault();
				(event.shiftKey ? lastFocusable : firstFocusable).focus();
				return;
			}

			if (event.shiftKey && activeElement === firstFocusable) {
				event.preventDefault();
				lastFocusable.focus();
				return;
			}

			if (!event.shiftKey && activeElement === lastFocusable) {
				event.preventDefault();
				firstFocusable.focus();
				return;
			}

			if (!(activeElement instanceof Node) || !node.contains(activeElement)) {
				event.preventDefault();
				(event.shiftKey ? lastFocusable : firstFocusable).focus();
			}
		}

		function handleFocusIn(event: FocusEvent): void {
			if (event.target instanceof Node && !node.contains(event.target)) {
				focusFirstAvailableElement();
			}
		}

		const scrim = node.parentElement;
		function handleScrimPointerDown(event: PointerEvent): void {
			// Pressing the dim board must not blur the modal onto the scene behind it.
			if (event.target === scrim) {
				event.preventDefault();
			}
		}

		queueMicrotask(() => {
			if (!disposed) {
				focusFirstAvailableElement();
			}
		});
		document.addEventListener('keydown', handleKeydown, true);
		document.addEventListener('focusin', handleFocusIn, true);
		scrim?.addEventListener('pointerdown', handleScrimPointerDown);

		return () => {
			disposed = true;
			document.removeEventListener('keydown', handleKeydown, true);
			document.removeEventListener('focusin', handleFocusIn, true);
			scrim?.removeEventListener('pointerdown', handleScrimPointerDown);

			queueMicrotask(() => {
				// A new overlay, the pause panel or a torn-down page owns focus; leave it alone.
				if (hud.overlay !== null || hud.isPaused) {
					return;
				}
				restoreOpenerFocus(previouslyFocused);
			});
		};
	};

	function toggleInventory(): void {
		runtime?.toggleInventory();
	}

	function closeInventory(): void {
		runtime?.closeInventory();
	}

	function toggleArts(): void {
		runtime?.toggleArts();
	}

	function readManual(itemId: ItemId): void {
		runtime?.readManual(itemId);
		// Reading removes or disables its own Read button; keep focus inside the dialog.
		bagCloseButton?.focus();
	}

	function equipItem(itemId: ItemId): void {
		runtime?.equipItem(itemId);
	}

	function assignQuickSlot(slot: QuickSlotNumber, itemId: ItemId | null): void {
		runtime?.assignQuickSlot(slot, itemId);
	}

	function closeArts(): void {
		runtime?.closeArts();
	}

	function equipArt(discipleId: DiscipleId, artId: ArtId): void {
		runtime?.equipArt(discipleId, artId);
	}

	// One path for both controls: update route state, forward the full settings and persist.
	// Writes only ever happen here, from real user input — never from the RAF loop.
	function changeAudioSettings(next: AudioSettings): void {
		audioSettings = next;
		runtime?.setAudioSettings(next);
		saveAudioSettings(next);
	}

	function changeLocale(locale: Locale): void {
		setLocale(locale);
		saveLocale(locale);
	}

	function changeMute(event: Event & { currentTarget: EventTarget & HTMLInputElement }): void {
		changeAudioSettings({ muted: event.currentTarget.checked, volume: audioSettings.volume });
	}

	function changeVolume(event: Event & { currentTarget: EventTarget & HTMLInputElement }): void {
		changeAudioSettings({
			muted: audioSettings.muted,
			volume: Math.min(1, Math.max(0, event.currentTarget.valueAsNumber / 100))
		});
	}

	function inspectArt(artId: ArtId): void {
		runtime?.inspectArt(artId);
	}

	function openPoint(discipleId: DiscipleId, meridianId: MeridianId, point: number): void {
		runtime?.openPoint(discipleId, meridianId, point);
	}

	function raiseArt(artId: ArtId, stage: MasteryStage): void {
		runtime?.raiseArt(artId, stage);
	}

	function resetPoints(discipleId: DiscipleId): void {
		runtime?.resetPoints(discipleId);
	}
</script>

<svelte:head>
	<title>{t('Cassiopeia - Mountain Sect Initiate')}</title>
	<meta
		name="description"
		content="A 3D Wuxia RPG prototype set in a misty mountain sect courtyard."
	/>
</svelte:head>

{#snippet art(descriptor: IconArt)}
	{#if descriptor.kind === 'atlas'}
		<span
			class="item-art"
			aria-hidden="true"
			data-atlas={descriptor.atlas}
			style:background-position={atlasBackgroundPosition(descriptor.index)}
		></span>
	{:else}
		<span class="item-medallion" aria-hidden="true">{t(descriptor.hanzi)}</span>
	{/if}
{/snippet}

<main class="game-shell" data-testid="game-shell">
	<div
		class="scene-host"
		{@attach mountRuntime}
		data-testid="scene-host"
		tabindex="-1"
		aria-label={t('Mountain sect courtyard')}
	></div>

	<div
		class={['hud-layer', { 'overlay-open': hud.overlay !== null }]}
		style={battleStyles}
		data-mode={hud.mode}
		data-battle-phase={hud.mode === 'battle' ? battlePhase : undefined}
	>
		{#if layout.map}
			<MiniMap playerPosition={hud.playerPosition} target={hud.questTarget} />
		{/if}

		{#if layout.quest}
			<QuestScroll
				variant={layout.quest}
				{modeLabel}
				region={hud.region}
				quest={hud.quest}
				openQuests={hud.openQuests}
				objective={hud.objective}
				markerProgress={hud.markerProgress}
			/>
		{/if}

		{#if layout.anchors}
			<WorldAnchors
				{frame}
				villagers={hud.villagers}
				target={hud.questTarget}
				interact={hud.interactTarget}
				prompt={hud.prompt}
			/>
		{/if}

		{#if layout.vitals}
			<Vitals
				health={hud.playerHealth}
				maxHealth={hud.playerMaxHealth}
				qi={hud.playerQi}
				maxQi={hud.playerMaxQi}
			/>
		{/if}

		{#if showBattleFallback}
			<div class="viewport-fallback" data-testid="battle-viewport-fallback" role="alert">
				<div class="paper-panel">
					<span class="eyebrow hanzi-small" aria-hidden="true"
						>{t(
							battlePhase === 'deployment'
								? DEPLOYMENT_HANZI_LABELS.deployment
								: (hud.battle?.hanzi ?? BATTLE_HANZI_LABELS.enemy)
						)}</span
					>
					<strong
						>{t(
							battlePhase === 'deployment'
								? 'Deployment needs more room'
								: 'The battle needs more room'
						)}</strong
					>
					<span class="fallback-hint"
						>{t('Resize the window to at least 960 × 640 to bring the board back.')}</span
					>
					{#if fallbackFeedback}
						<span class="fallback-feedback" data-testid="battle-viewport-feedback"
							>{t(fallbackFeedback)}</span
						>
					{/if}
				</div>
			</div>
		{:else if layout.deployment && hud.deployment}
			<DeploymentHud
				deployment={hud.deployment}
				{frame}
				isPaused={hud.isPaused}
				feedback={deploymentFeedback}
				onIntent={(intent) => runtime?.battleIntent(intent)}
				onSceneFocus={() => sceneHost?.focus({ preventScroll: true })}
			/>
		{:else if layout.battle && hud.battle}
			<BattleHud
				battle={hud.battle}
				{frame}
				isPaused={hud.isPaused}
				feedback={resultFeedback}
				onIntent={(intent) => runtime?.battleIntent(intent)}
				onPause={() => runtime?.togglePause()}
				onPointerActivate={() => sceneHost?.focus()}
			/>
		{/if}

		{#if layout.dialogue && hud.dialogue}
			<DialogueScroll dialogue={hud.dialogue} quest={hud.quest} />
		{/if}

		<PlaceBanner region={hud.region} visible={layout.banner} />

		{#if layout.damageNumbers}
			<DamageNumbers {frame} numbers={hud.damageNumbers} />
		{/if}

		<div class="bottom-hud" inert={hud.overlay !== null}>
			{#if layout.techniques}
				<TechniqueBar
					mode={hud.mode}
					isPaused={hud.isPaused}
					dashCooldown={hud.dashCooldown}
					dashCooldownMax={hud.dashCooldownMax}
					quickSlots={hud.inventory.quickSlots}
					itemArt={ITEM_ART}
					onToggleBag={toggleInventory}
					onToggleArts={toggleArts}
				/>
			{/if}
		</div>
		{#if hud.mode === 'explore'}
			<div class="control-hint">
				<span><kbd>W A S D</kbd> / <kbd>{t('Arrows')}</kbd> {t('Move')}</span>
			</div>
			<div class="pause-hint"><kbd>Esc</kbd> {t('Pause')}</div>
		{/if}

		{#if hud.inventory.feedback && layout.itemFeedback && !resultFeedback && !deploymentFeedback && !fallbackFeedback}
			<p class="item-feedback" data-testid="item-feedback" role="status">
				{t(hud.inventory.feedback)}
			</p>
		{/if}

		{#if hud.overlay === 'bag'}
			<div class="village-scrim" data-testid="bag-overlay">
				<div
					class="bag-panel paper-panel"
					data-testid="bag-panel"
					role="dialog"
					aria-modal="true"
					aria-labelledby="bag-panel-title"
					tabindex="-1"
					{@attach manageOverlayFocus}
				>
					<header>
						<div>
							<span class="eyebrow">{t("The journey's essentials")}</span>
							<h2 id="bag-panel-title">{t("Traveler's bag")}</h2>
						</div>
						<button
							type="button"
							class="close-button"
							data-testid="bag-close"
							aria-label={t('Close bag')}
							bind:this={bagCloseButton}
							onclick={closeInventory}>{t('Close')} <kbd>Esc</kbd></button
						>
					</header>

					<div class="bag-grid">
						<section class="bag-section" aria-label={t('Consumables')}>
							<h2>{t('Consumables')}</h2>
							{#each hud.inventory.consumables as item (item.itemId)}
								<article class="bag-row" data-testid={`bag-item-${item.itemId}`}>
									<span class="bag-art">{@render art(ITEM_ART[item.itemId])}</span>
									<div class="item-description">
										<strong>{t(item.name)}</strong>
										<span>{t(item.description)}</span>
									</div>
									<small>x{item.count}</small>
									<div
										class="slot-actions"
										role="group"
										aria-label={t('Assign {item}', { item: item.name })}
									>
										<span>{t('Quick slot')}</span>
										{#each [1, 2, 3] as slot (slot)}
											<button
												type="button"
												data-testid={`bag-assign-${item.itemId}-slot-${slot}`}
												aria-label={t('Assign {item} to slot {slot}', { item: item.name, slot })}
												aria-pressed={hud.inventory.quickSlots[slot - 1]?.itemId === item.itemId}
												onclick={() => assignQuickSlot(slot as QuickSlotNumber, item.itemId)}
												>{slot}</button
											>
										{/each}
									</div>
								</article>
							{:else}
								<p class="empty-list">{t('No consumables')}</p>
							{/each}
						</section>

						<section class="bag-section" aria-label={t('Equipment')}>
							<h2>{t('Equipment')}</h2>
							<div class="equipped-list">
								{#each hud.inventory.equipmentSlots as slot (slot.slot)}
									<div class="equipped-row">
										<span>{t(slot.label)}</span>
										<strong>{t(slot.item ? slot.item.name : 'Empty')}</strong>
									</div>
								{/each}
							</div>
							{#each hud.inventory.equipment as item (item.itemId)}
								<article class="bag-row" data-testid={`bag-item-${item.itemId}`}>
									<span class="bag-art">{@render art(ITEM_ART[item.itemId])}</span>
									<div class="item-description">
										<strong>{t(item.name)}</strong>
										<span>{t(item.description)}</span>
									</div>
									<small>{item.isEquipped ? t('Equipped') : `x${item.count}`}</small>
									<button
										type="button"
										data-testid={`bag-equip-${item.itemId}`}
										disabled={item.isEquipped}
										onclick={() => equipItem(item.itemId)}
									>
										{t('Equip')}
									</button>
								</article>
							{:else}
								<p class="empty-list">{t('No equipment')}</p>
							{/each}
						</section>

						<section class="bag-section bag-currency" aria-label={t('Coin')}>
							<h2>{t('Coin')}</h2>
							{#each hud.inventory.currency as coin (coin.itemId)}
								<article class="bag-row" data-testid="bag-currency">
									<span class="bag-art">{@render art(ITEM_ART[coin.itemId])}</span>
									<div class="item-description">
										<strong>{t(coin.name)}</strong>
										<span>{t(coin.description)}</span>
									</div>
									<small>x{coin.count}</small>
								</article>
							{:else}
								<p class="empty-list">{t('No coin')}</p>
							{/each}
						</section>

						<section class="bag-section bag-manuals" aria-label={t('Manuals')}>
							<h2>{t('Manuals')}</h2>
							{#each hud.inventory.manuals as manual (manual.itemId)}
								<article class="bag-row" data-testid={`bag-manual-${manual.itemId}`}>
									<span class="bag-art">{@render art(ITEM_ART[manual.itemId])}</span>
									<div class="item-description">
										<strong>{t(manual.name)}</strong>
										<span>{t(manual.description)}</span>
									</div>
									<small>x{manual.count}</small>
									<button
										type="button"
										data-testid={`bag-read-${manual.itemId}`}
										disabled={manual.known}
										onclick={() => readManual(manual.itemId)}
									>
										{t(manual.known ? 'Already known' : 'Read')}
									</button>
								</article>
							{:else}
								<p class="empty-list">{t('No manuals')}</p>
							{/each}
						</section>
					</div>
				</div>
			</div>
		{/if}

		{#if hud.overlay === 'arts'}
			<div class="village-scrim" data-testid="arts-overlay">
				<div
					class="arts-panel paper-panel"
					data-testid="arts-panel"
					role="dialog"
					aria-modal="true"
					aria-label={t('Sect scroll')}
					tabindex="-1"
					{@attach manageOverlayFocus}
				>
					<div class="arts-mount" data-testid="arts-mount">
						{#if hud.arts}
							<ArtsScroll
								arts={hud.arts}
								onClose={closeArts}
								onEquip={equipArt}
								onInspect={inspectArt}
								onOpenPoint={openPoint}
								onRaiseArt={raiseArt}
								onResetPoints={resetPoints}
							/>
						{/if}
					</div>
				</div>
			</div>
		{/if}

		{#if hud.isPaused && !hud.battle?.result}
			<section class="pause-panel paper-panel" data-testid="pause-panel" aria-label={t('Paused')}>
				<span class="panel-seal" aria-hidden="true">◇</span><span class="eyebrow"
					>{t('A moment of stillness')}</span
				>
				<strong>{t('Paused')}</strong>
				<div class="pause-settings" data-testid="pause-settings">
					<label class="pause-setting">
						<input
							type="checkbox"
							data-testid="audio-mute"
							checked={audioSettings.muted}
							onchange={changeMute}
						/>
						{t('Mute sound')}
					</label>
					<label class="pause-setting">
						<span>{t('Volume')}</span>
						<input
							type="range"
							data-testid="audio-volume"
							min="0"
							max="100"
							step="5"
							value={volumePercent}
							oninput={changeVolume}
							aria-valuetext={`${volumePercent}%`}
						/>
						<span data-testid="audio-volume-value" aria-hidden="true">{volumePercent}%</span>
					</label>
					<fieldset class="pause-setting locale-setting" data-testid="locale-setting">
						<legend>{t('Language')}</legend>
						{#each LOCALES as option (option.id)}
							<label lang={option.tag}>
								<input
									type="radio"
									name="locale"
									value={option.id}
									data-testid={`locale-${option.id}`}
									checked={currentLocale() === option.id}
									onchange={() => changeLocale(option.id)}
								/>
								<span>{option.name}</span>
							</label>
						{/each}
					</fieldset>
				</div>
				<span>{pauseHint[0]}<kbd>Esc</kbd>{pauseHint[1]}</span>
			</section>
		{/if}

		{#if errorMessage}
			<section class="fallback-panel paper-panel" data-testid="fallback-panel" role="alert">
				<strong>{t('3D scene unavailable')}</strong>
				<span>{t(errorMessage)}</span>
				<button type="button" onclick={() => window.location.reload()}>{t('Retry')}</button>
			</section>
		{/if}
	</div>
</main>

<style>
	:global(html),
	:global(body) {
		margin: 0;
		min-height: 100%;
		background: #1b1815;
		color: #ece2cc;
		font-family: 'Cormorant Garamond', Georgia, serif;
	}
	:global(body) {
		overflow: hidden;
	}
	:global(button) {
		font: inherit;
	}
	.game-shell {
		position: relative;
		width: 100%;
		height: 100vh;
		height: 100dvh;
		overflow: hidden;
		background: var(--ink, #1b1815);
	}
	.game-shell *,
	.game-shell *::before,
	.game-shell *::after {
		box-sizing: border-box;
	}
	.scene-host {
		position: absolute;
		inset: 0;
		outline: none;
	}
	.scene-host :global(canvas.wuxia-canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
	.hud-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.hud-layer.overlay-open .bottom-hud,
	.hud-layer.overlay-open .control-hint,
	.hud-layer.overlay-open .pause-hint,
	.hud-layer.overlay-open .pause-panel {
		visibility: hidden;
	}
	.village-scrim {
		position: absolute;
		inset: 0;
		z-index: 2;
		display: grid;
		place-items: center;
		padding: 14px;
		background: rgb(27 24 21 / 62%);
		pointer-events: auto;
	}
	.eyebrow {
		display: block;
		color: var(--cinnabar);
		font-size: 9px;
		font-weight: 400;
		letter-spacing: 0.2em;
		text-transform: uppercase;
	}
	kbd {
		display: inline-block;
		min-width: 19px;
		padding: 2px 5px;
		border: 1px solid #ece2cc80;
		border-radius: 3px;
		background: #1b1815ef;
		color: #ece2cc;
		font: 10px/1.2 var(--font-latin);
		text-align: center;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
	}
	.bottom-hud {
		position: absolute;
		bottom: max(14px, env(safe-area-inset-bottom));
		left: 50%;
		width: 540px;
		max-width: calc(100% - 28px);
		transform: translateX(-50%);
	}
	.control-hint,
	.pause-hint {
		position: absolute;
		bottom: 18px;
		padding: 5px 7px;
		border-radius: 3px;
		background: #1b1815cc;
		color: #ece2cc;
		font-size: 10px;
	}
	.control-hint {
		left: 26px;
		display: grid;
		gap: 6px;
	}
	.control-hint kbd,
	.pause-hint kbd {
		margin-right: 5px;
	}
	.pause-hint {
		right: 26px;
	}
	.item-feedback {
		position: absolute;
		z-index: 3;
		left: 50%;
		bottom: 198px;
		width: max-content;
		max-width: calc(100% - 36px);
		margin: 0;
		padding: 10px 20px;
		transform: translateX(-50%);
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px 9px 4px 11px / 9px 4px 10px 5px;
		background: color-mix(in srgb, var(--paper) 94%, transparent);
		color: var(--ink);
		font-size: 13px;
		text-align: center;
		box-shadow: 0 3px 18px #0003;
	}
	.hud-layer[data-mode='battle'] .item-feedback {
		left: var(--battle-feedback-centre, 50%);
		bottom: var(--battle-feedback-bottom, 26px);
		max-width: var(--battle-feedback-width, calc(100% - 36px));
		max-height: calc(2 * 1.3em + 20px);
		overflow: hidden auto;
		pointer-events: auto;
		line-height: 1.3;
	}
	/* Deployment HUD rejection copy owns its prompt slot; other messages (Retry's
	   "Deployment reopened") still use this route toast in the upper lane below the banner. */
	@media (max-width: 959px) {
		.hud-layer[data-mode='battle'] .item-feedback {
			left: 50%;
			bottom: calc(var(--battle-tracker-bottom, 140px) + var(--battle-tracker-height, 36px) + 46px);
			max-width: calc(100% - 2 * var(--battle-panel-inset, 10px));
		}
	}
	.hud-layer[data-battle-phase='deployment'] .item-feedback {
		top: calc(var(--deployment-inset, 18px) + var(--deployment-banner-height, 58px) + 6px);
		bottom: auto;
		left: 50%;
		max-width: calc(100% - 2 * var(--deployment-inset, 18px));
	}
	.overlay-open .item-feedback {
		top: auto;
		bottom: 18px;
	}
	.arts-panel {
		width: min(1180px, 100%);
		height: 100%;
		/* The overlay feedback toast owns the lower lane while the modal is open. */
		padding: 26px 26px 76px;
		overflow: hidden;
		pointer-events: auto;
	}
	.arts-mount {
		height: 100%;
		min-height: 0;
	}
	/* Stacked scroll body at narrow widths; the mount scrolls above the reserved feedback lane. */
	@media (max-width: 900px) {
		.arts-mount {
			overflow-y: auto;
		}
	}
	.bag-panel {
		position: absolute;
		z-index: 2;
		top: 50%;
		left: 50%;
		width: min(900px, calc(100% - 48px));
		max-height: calc(100% - 140px);
		padding: 26px;
		transform: translate(-50%, -50%);
		pointer-events: auto;
		overflow: auto;
	}
	.bag-panel header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 24px;
		padding-bottom: 20px;
		border-bottom: 1px solid color-mix(in srgb, var(--wood) 35%, transparent);
	}
	.bag-panel header h2 {
		margin: 6px 0 0;
		font: 600 30px var(--font-latin);
	}
	.bag-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 24px;
	}
	.bag-section {
		display: grid;
		align-content: start;
		gap: 12px;
	}
	.bag-manuals {
		grid-column: 1 / -1;
	}
	.bag-currency {
		grid-column: 1 / -1;
	}
	.bag-section h2 {
		margin: 0 0 4px;
		color: var(--cinnabar);
		font-size: 10px;
		font-weight: 400;
		letter-spacing: 0.18em;
		text-transform: uppercase;
	}
	.bag-row {
		display: grid;
		grid-template-columns: 52px minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
		padding: 12px;
		border: 1px solid color-mix(in srgb, var(--wood) 30%, transparent);
		border-radius: 3px;
		background: #ffffff08;
	}
	.bag-art {
		display: block;
		grid-row: span 2;
		width: 52px;
		height: 52px;
		border: 1px solid color-mix(in srgb, var(--wood) 40%, transparent);
		border-radius: 4px;
		overflow: hidden;
		font-size: 28px;
	}
	.item-description {
		display: grid;
		gap: 5px;
		grid-column: 2 / 4;
	}
	.item-description strong {
		font: 600 16px/1.25 var(--font-latin);
	}
	.item-description span,
	.empty-list {
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.5;
	}
	.bag-row > small {
		color: var(--ink-soft);
		font-size: 11px;
	}
	.bag-row > button {
		padding: 7px 12px;
	}
	.slot-actions {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
		padding-top: 8px;
		border-top: 1px solid color-mix(in srgb, var(--wood) 20%, transparent);
	}
	.slot-actions span {
		margin-right: auto;
		color: var(--ink-soft);
		font-size: 10px;
	}
	.slot-actions button {
		min-width: 34px;
		min-height: 32px;
		padding: 5px 9px;
	}
	.slot-actions button[aria-pressed='true'] {
		border-color: var(--cinnabar);
		color: var(--cinnabar);
		background: color-mix(in srgb, var(--cinnabar) 16%, transparent);
	}
	.equipped-list {
		display: grid;
		gap: 0;
		padding: 5px 12px;
		border-left: 2px solid color-mix(in srgb, var(--qi) 60%, transparent);
		background: color-mix(in srgb, var(--qi) 8%, transparent);
	}
	.equipped-row {
		display: grid;
		grid-template-columns: 68px minmax(0, 1fr);
		gap: 8px;
		padding: 7px 0;
		font-size: 10px;
	}
	.equipped-row span {
		color: var(--ink-soft);
	}
	.equipped-row strong {
		color: color-mix(in srgb, var(--qi) 70%, var(--ink));
		font-weight: 400;
	}
	.pause-panel,
	.fallback-panel {
		position: absolute;
		top: 50%;
		left: 50%;
		display: grid;
		gap: 15px;
		width: min(380px, calc(100% - 40px));
		padding: 32px;
		transform: translate(-50%, -50%);
		pointer-events: auto;
		text-align: center;
	}
	/* Above battle and deployment chrome (1–2), below the viewport fallback (4). */
	.pause-panel {
		z-index: 3;
	}
	.pause-settings {
		display: grid;
		gap: 10px;
		justify-items: center;
	}
	.pause-setting {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--ink);
		font-size: 12px;
	}
	.pause-setting input {
		margin: 0;
		accent-color: var(--cinnabar);
	}
	.pause-setting input[type='range'] {
		width: 170px;
		max-width: 100%;
	}
	.pause-setting input:focus-visible {
		outline: 2px solid var(--cinnabar);
		outline-offset: 4px;
	}
	.locale-setting {
		justify-content: center;
		gap: 0;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.locale-setting legend {
		margin: 0 auto 6px;
		padding: 0;
	}
	.locale-setting label {
		position: relative;
		margin-left: -1px;
		cursor: pointer;
	}
	.locale-setting input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.locale-setting span {
		display: block;
		padding: 6px 12px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		/* Each option draws its own name in its own language, whichever one is active. */
		font-family: 'Cormorant Garamond', 'LXGW WenKai TC', 'Klee One', serif;
	}
	.locale-setting input:checked + span {
		border-color: var(--cinnabar);
		background: var(--cinnabar);
		color: var(--paper);
	}
	.locale-setting input:focus-visible + span {
		outline: 2px solid var(--cinnabar);
		outline-offset: 3px;
	}
	/* One viewport fallback for deployment and combat; route-level like the pause panel. */
	.viewport-fallback {
		position: absolute;
		inset: 0;
		z-index: 4;
		display: grid;
		place-items: center;
		padding: 20px;
		pointer-events: auto;
		background: rgb(20 16 12 / 62%);
	}
	.viewport-fallback .paper-panel {
		display: grid;
		gap: 8px;
		width: min(380px, 100%);
		padding: 24px;
		color: var(--ink, #1b1815);
		text-align: center;
		text-wrap: balance;
	}
	.viewport-fallback .eyebrow {
		color: var(--cinnabar);
		font-size: 11px;
		line-height: 1;
	}
	.viewport-fallback strong {
		font: 600 24px/1.15 var(--font-latin);
	}
	.viewport-fallback .fallback-hint {
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.6;
	}
	.viewport-fallback .fallback-feedback {
		color: var(--cinnabar);
		font-size: 12px;
		font-weight: 600;
		line-height: 1.4;
	}
	.pause-panel > strong,
	.fallback-panel > strong {
		font: 600 30px/1.15 var(--font-latin);
	}
	.pause-panel > span:last-child,
	.fallback-panel > span {
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.6;
	}
	.panel-seal {
		color: var(--cinnabar);
		font: 42px/1 var(--font-hanzi);
	}
	button {
		padding: 10px 16px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px;
		background: color-mix(in srgb, var(--paper-deep) 40%, transparent);
		color: var(--ink);
		font-size: 12px;
		cursor: pointer;
	}
	button:not(:disabled):hover {
		background: color-mix(in srgb, var(--paper-deep) 75%, transparent);
	}
	button:disabled {
		color: var(--ink-soft);
		cursor: default;
	}
	button:focus-visible {
		outline: 2px solid var(--cinnabar);
		outline-offset: 4px;
	}
	.close-button {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	@media (max-width: 860px) {
		.control-hint,
		.pause-hint {
			bottom: 130px;
		}
	}
	@media (max-width: 720px) {
		.bottom-hud {
			bottom: max(12px, env(safe-area-inset-bottom));
			max-width: calc(100% - 20px);
		}
		.control-hint,
		.pause-hint {
			display: none;
		}
		.item-feedback {
			bottom: 160px;
			font-size: 12px;
		}
		.bag-panel {
			width: calc(100% - 24px);
			max-height: calc(100% - 110px);
			padding: 18px;
		}
		.bag-panel header {
			gap: 8px;
			margin-bottom: 18px;
			padding-bottom: 16px;
		}
		.bag-panel header h2 {
			font-size: 24px;
		}
		.bag-panel header .eyebrow {
			font-size: 8px;
			letter-spacing: 0.12em;
		}
		.bag-grid {
			grid-template-columns: 1fr;
			gap: 24px;
		}
		.close-button {
			padding: 9px;
			font-size: 11px;
		}
		.close-button kbd {
			display: none;
		}
		.slot-actions button {
			min-width: 44px;
			min-height: 44px;
		}
	}
	@media (max-height: 540px) and (min-width: 600px) {
		.bottom-hud {
			width: 540px;
			bottom: 8px;
		}
		.item-feedback {
			bottom: 160px;
		}
		.control-hint,
		.pause-hint {
			display: none;
		}
	}
</style>
