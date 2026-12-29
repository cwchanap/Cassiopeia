<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import { tick } from 'svelte';
	import type { DiscipleId, MasteryStage, MeridianId, WeaponId } from '$lib/game/simulation/battle';
	import type {
		ArtId,
		HudArtsCard,
		HudArtsExternalEntry,
		HudArtsInternalEntry,
		HudArtsPractitioner,
		HudArtsMoveCard,
		HudArtsSheet,
		HudArtsSnapshot,
		HudMasteryStage
	} from '$lib/game/simulation/types';
	import {
		ART_ICON,
		BATTLE_PORTRAITS,
		CORE_STATS,
		HUD_HANZI_LABELS,
		MOVE_ART,
		WEAPON_LABELS,
		atlasBackgroundPosition,
		battleFallbackHanzi
	} from './labels';
	import ArtPicture from './ArtPicture.svelte';
	import MeridiansPanel from './MeridiansPanel.svelte';
	import MoveDiagram from './MoveDiagram.svelte';
	import StatChip from './StatChip.svelte';
	import StatIcon from './StatIcon.svelte';

	let {
		arts,
		onClose,
		onEquip,
		onInspect,
		onOpenPoint,
		onRaiseArt,
		onResetPoints
	}: {
		arts: HudArtsSnapshot;
		onClose: () => void;
		onEquip: (discipleId: DiscipleId, artId: ArtId) => void;
		onInspect: (artId: ArtId) => void;
		onOpenPoint: (discipleId: DiscipleId, meridianId: MeridianId, point: number) => void;
		onRaiseArt: (artId: ArtId, stage: MasteryStage) => void;
		onResetPoints: (discipleId: DiscipleId) => void;
	} = $props();

	type ArtCategory = 'external' | 'internal';
	type Tab = 'arts' | 'meridians';

	const TABS: { id: Tab; name: string }[] = [
		{ id: 'arts', name: 'Martial arts' },
		{ id: 'meridians', name: 'Meridians' }
	];

	let tab = $state<Tab>('arts');

	let selectedDiscipleId = $state<DiscipleId>('hero');
	let candidateArtId = $state<ArtId | null>(null);
	let libraryFilter = $state<ArtCategory | null>(null);
	let previewElement = $state<HTMLElement | null>(null);
	let libraryElement = $state<HTMLElement | null>(null);

	// A vanished selection falls back to the first joined card; joined cards are all that render.
	const card = $derived(
		arts.roster.find((entry) => entry.discipleId === selectedDiscipleId) ?? arts.roster[0]
	);
	/** The art in the detail panel: the player's pick, or else the equipped external art. */
	const shownId = $derived(candidateArtId ?? card?.externalArtId ?? null);
	const shownExternal = $derived(
		arts.library.external.find((entry) => entry.artId === shownId) ?? null
	);
	const shownInternal = $derived(
		arts.library.internal.find((entry) => entry.artId === shownId) ?? null
	);
	const shown = $derived(shownExternal ?? shownInternal);
	const shownSheet = $derived(
		card && shownInternal
			? (card.internalSheets.find((entry) => entry.artId === shownInternal.artId)?.sheet ?? null)
			: null
	);
	const nextStage = $derived(shown?.stages.find(({ status }) => status === 'next') ?? null);
	const weaponArts = $derived(
		arts.library.external.filter((entry) => entry.weaponId === card?.weaponId)
	);
	const otherArts = $derived(
		arts.library.external.filter((entry) => entry.weaponId !== card?.weaponId)
	);

	/** While only internal arts are listed, the panel opens on the internal slot's art. */
	function showSlotArt(): void {
		candidateArtId = libraryFilter === 'internal' ? (card?.internalArtId ?? null) : null;
	}

	function selectDisciple(discipleId: DiscipleId): void {
		selectedDiscipleId = discipleId;
		showSlotArt();
		// The groups are rebuilt around the new weapon, whose arts come first.
		libraryElement?.scrollTo({ top: 0 });
	}

	/** Shows the slot's art and only the arts that fit the slot; a second press shows all again. */
	function changeSlot(category: ArtCategory): void {
		libraryFilter = libraryFilter === category ? null : category;
		showSlotArt();
	}

	async function selectArt(artId: ArtId): Promise<void> {
		candidateArtId = artId;
		onInspect(artId);
		// The sheet scrolls its own column; reveal the candidate and its Equip without hunting.
		await tick();
		previewElement?.scrollIntoView({ block: 'nearest' });
	}

	/** Both actions replace their button, so focus moves on to the art's place in the library. */
	function focusLibrary(artId: ArtId): void {
		libraryElement
			?.querySelector<HTMLButtonElement>(`[data-testid="arts-library-${artId}"]`)
			?.focus({ preventScroll: true });
	}

	function equip(): void {
		if (!card || !shown) return;
		onEquip(card.discipleId, shown.artId);
		focusLibrary(shown.artId);
	}

	function raise(event: MouseEvent): void {
		// The button offers the stage after it right away; a double click must not buy that one too.
		if (event.detail > 1 || !shown || !nextStage) return;
		onRaiseArt(shown.artId, (shown.stage + 1) as MasteryStage);
		// Without enough cultivation the command is refused with the reason, and the button stays.
		if (arts.cultivation >= nextStage.cost) focusLibrary(shown.artId);
	}

	function stageNote(stage: HudMasteryStage): string {
		switch (stage.status) {
			case 'reached':
				return t('Reached');
			case 'next':
				return t('Next, {cost}', { cost: stage.cost });
			case 'locked':
				return t('Later, {cost}', { cost: stage.cost });
		}
	}

	function stageOf(artId: ArtId): HudMasteryStage | undefined {
		const entry = [...arts.library.external, ...arts.library.internal].find(
			(art) => art.artId === artId
		);
		return entry?.stages[entry.stage];
	}

	function practitionersLabel(entry: HudArtsInternalEntry): string {
		return entry.practitioners.length > 0
			? t('Practised by {names}', {
					names: entry.practitioners.map((person) => t(person.name)).join(t(', '))
				})
			: t('No one currently practises it');
	}

	function userLabel(entry: HudArtsExternalEntry): string {
		return t('{weapon}, for {name}', {
			weapon: WEAPON_LABELS[entry.weaponId].name,
			name: entry.user.name
		});
	}

	function meridianLabel(entry: HudArtsCard): string {
		return t('{name}, {open} of {total} points open', {
			name: entry.name,
			open: entry.meridians.reduce((sum, { openCount }) => sum + openCount, 0),
			total: entry.meridians.reduce((sum, { points }) => sum + points.length, 0)
		});
	}

	function isEquipped(artId: ArtId): boolean {
		return artId === card?.externalArtId || artId === card?.internalArtId;
	}

	function slotLabel(slot: HudArtsMoveCard['slot']): string {
		return slot === 'basic' ? 'Basic' : slot === 'technique' ? 'Technique' : 'Finisher';
	}

	/** The move's own picture; a copy of its art's icon would only repeat the one above. */
	function moveArt(move: HudArtsMoveCard, artId: ArtId) {
		const art = MOVE_ART[move.moveId];
		return art === ART_ICON[artId] ? undefined : art;
	}

	function signed(value: number): string {
		return value > 0 ? `+${value}` : `${value}`;
	}

	function change(value: number, current: number): string {
		return value === current ? '' : signed(value - current);
	}
</script>

{#snippet portrait(discipleId: DiscipleId)}
	{@const cell = BATTLE_PORTRAITS[discipleId]}
	<span class="portrait-frame" aria-hidden="true">
		{#if cell !== undefined}
			<span
				class="portrait"
				data-atlas={cell.atlas}
				style:background-position={atlasBackgroundPosition(cell.index)}
			></span>
		{:else}
			<span class="fallback hanzi">{t(battleFallbackHanzi(discipleId, 'squad'))}</span>
		{/if}
	</span>
{/snippet}

{#snippet weaponBadge(weaponId: WeaponId)}
	<span class="weapon-badge hanzi" aria-hidden="true">{t(WEAPON_LABELS[weaponId].hanzi)}</span>
{/snippet}

{#snippet stageMark(stage: HudMasteryStage)}
	<span class="stage-mark" data-raised={stage.cost > 0}>
		<span class="hanzi" aria-hidden="true">{t(stage.hanzi)}</span>
		<span class="sr-only">{t(stage.name)}</span>
	</span>
{/snippet}

{#snippet coreStats(sheet: HudArtsSheet, current: HudArtsSheet)}
	<div class="stats" role="group" aria-label={t('Core stats')}>
		{#each CORE_STATS as stat (stat)}
			<StatChip {stat} value={sheet[stat]} note={change(sheet[stat], current[stat])} />
		{/each}
	</div>
{/snippet}

{#snippet passiveStats(sheet: HudArtsSheet)}
	<span class="passive-stats" role="group" aria-label={t('Passive effects')}>
		<StatChip stat="qiRegen" value={sheet.qiRegen} />
		{#if sheet.gatherBonus !== 0}
			<StatChip stat="gatherBonus" value={signed(sheet.gatherBonus)} />
		{/if}
		{#if sheet.damageTakenPercent !== 100}
			<StatChip stat="damageTakenPercent" value={`${sheet.damageTakenPercent}%`} />
		{/if}
		{#if sheet.moveBonus !== 0}
			<StatChip stat="moveBonus" value={signed(sheet.moveBonus)} />
		{/if}
	</span>
{/snippet}

{#snippet moveCard(move: HudArtsMoveCard, artId: ArtId)}
	{@const art = moveArt(move, artId)}
	<li
		class="move-card"
		data-testid={`arts-move-${move.moveId}`}
		data-slot={move.slot}
		title={t(move.description)}
	>
		<span class="sr-only">{t(slotLabel(move.slot))}</span>
		{#if art}
			<span class="move-picture"><ArtPicture {art} /></span>
		{/if}
		<strong>{t(move.name)}</strong>
		<p class="sr-only">{t(move.description)}</p>
		<div
			class="move-diagram-slot"
			data-testid={`arts-move-diagram-${move.moveId}`}
			data-move-id={move.moveId}
		>
			<MoveDiagram {move} />
		</div>
		<div class="move-numbers">
			<StatChip
				stat="baseDamage"
				value={move.baseDamage}
				note={move.damageBonusPercent > 0 ? `+${move.damageBonusPercent}%` : ''}
			/>
			<StatChip stat="qiCost" value={move.qiCost} />
			{#if move.ignoreGuard}
				<StatChip stat="ignoreGuard" />
			{/if}
			{#if move.qiDrain > 0}
				<StatChip stat="qiDrain" value={move.qiDrain} />
			{/if}
			{#if move.qiReturnPercent > 0}
				<StatChip stat="qiReturn" value={`${move.qiReturnPercent}%`} />
			{/if}
		</div>
	</li>
{/snippet}

{#snippet stageTrack(stages: HudMasteryStage[])}
	<ol
		class="stages"
		aria-label={t('Mastery stages')}
		title={t('Mastery belongs to the sect. Anyone who equips the art fights at its current stage.')}
	>
		{#each stages as stage (stage.name)}
			<li class="stage" data-status={stage.status} title={t(stage.description)}>
				<span class="stage-seal hanzi" aria-hidden="true">{t(stage.hanzi)}</span>
				<strong class="en-only" aria-hidden="true">{t(stage.name)}</strong>
				<span class="sr-only">{t(stage.name)} {stageNote(stage)} {t(stage.description)}</span>
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet users(people: HudArtsPractitioner[], label: string)}
	<span class="users" title={label}>
		{#each people as { discipleId } (discipleId)}
			{@render portrait(discipleId)}
		{/each}
		<span class="sr-only">{label}</span>
	</span>
{/snippet}

{#snippet slot(category: ArtCategory, artId: ArtId, name: string, sheet: HudArtsSheet | null)}
	{@const stage = stageOf(artId)}
	<article
		class={['art-slot', { selected: shownId === artId }]}
		data-testid={`arts-${category}-card`}
		data-art-id={artId}
	>
		<button
			type="button"
			data-testid={`arts-change-${category}`}
			aria-pressed={libraryFilter === category}
			title={t(category === 'external' ? 'Change external art' : 'Change internal art')}
			onclick={() => changeSlot(category)}
		>
			<span class="slot-picture"><ArtPicture art={ART_ICON[artId]} /></span>
			<span class="slot-copy">
				<span class="sr-only"
					>{t(category === 'external' ? 'Change external art' : 'Change internal art')}</span
				>
				<strong>{t(name)}</strong>
				<span class="slot-facts">
					{#if stage}{@render stageMark(stage)}{/if}
					{#if sheet}{@render passiveStats(sheet)}{/if}
				</span>
			</span>
			<span class="slot-swap"><StatIcon name="swap" /></span>
		</button>
	</article>
{/snippet}

{#snippet libraryTile(
	entry: HudArtsExternalEntry | HudArtsInternalEntry,
	category: ArtCategory,
	otherWeapon = false
)}
	{@const equipped = !otherWeapon && isEquipped(entry.artId)}
	<li>
		<button
			type="button"
			class={[
				'library-tile',
				{ selected: shownId === entry.artId, equipped, 'other-weapon': otherWeapon }
			]}
			data-testid={`arts-library-${entry.artId}`}
			data-category={category}
			aria-pressed={shownId === entry.artId}
			aria-controls="arts-preview"
			title={t(entry.description)}
			onclick={() => selectArt(entry.artId)}
		>
			<span class="tile-picture">
				<ArtPicture art={ART_ICON[entry.artId]} testid={`arts-icon-${entry.artId}`} />
				{#if entry.isNew}
					<span class="new-dot" data-testid={`arts-new-${entry.artId}`}
						><span class="sr-only">{t('New')}</span></span
					>
				{/if}
				{#if otherWeapon && 'user' in entry}
					<span class="tile-user">{@render portrait(entry.user.discipleId)}</span>
				{:else if equipped}
					<span class="tile-check"><StatIcon name="check" /></span>
				{/if}
			</span>
			<span class="library-name">{t(entry.name)}</span>
			<span class="library-status sr-only"
				>{otherWeapon && 'user' in entry
					? userLabel(entry)
					: t(equipped ? 'Equipped' : 'Select')}</span
			>
			{@render stageMark(entry.stages[entry.stage])}
		</button>
	</li>
{/snippet}

<div class="arts-scroll" data-testid="arts-scroll">
	<header class="arts-header">
		<div class="tabs">
			{#each TABS as { id, name } (id)}
				<button
					type="button"
					class="tab"
					data-testid={`arts-tab-${id}`}
					aria-pressed={tab === id}
					onclick={() => (tab = id)}
				>
					<span class="tab-hanzi hanzi en-only" aria-hidden="true">{HUD_HANZI_LABELS[id]}</span>
					{t(name)}
				</button>
			{/each}
		</div>
		<div class="cultivation" title={`${t('Cultivation')} · ${t('shared by the sect')}`}>
			{@render cultivationSeal()}
			<span class="sr-only">{t('Cultivation')} {t('shared by the sect')}</span>
			<span class="cultivation-amount" data-testid="arts-cultivation">{arts.cultivation}</span>
		</div>
		<button type="button" class="close" data-testid="arts-close" onclick={onClose}>
			{t('Close')} <kbd>Esc</kbd>
		</button>
	</header>

	{#if card}
		<div class={['arts-columns', { meridians: tab === 'meridians' }]}>
			<nav class="column roster" aria-label={t('Joined disciples')}>
				<ul>
					{#each arts.roster as entry (entry.discipleId)}
						<li>
							<button
								type="button"
								class={['disciple-row', { selected: entry.discipleId === card.discipleId }]}
								data-testid={`arts-disciple-${entry.discipleId}`}
								aria-pressed={entry.discipleId === card.discipleId}
								aria-label={tab === 'meridians' ? meridianLabel(entry) : undefined}
								onclick={() => selectDisciple(entry.discipleId)}
							>
								<span class="disciple-picture">
									{@render portrait(entry.discipleId)}
									{@render weaponBadge(entry.weaponId)}
								</span>
								<span class="disciple-copy">
									<strong>{t(entry.name)}</strong>
									{#if tab === 'arts'}
										<span class="disciple-weapon sr-only"
											>{t(WEAPON_LABELS[entry.weaponId].name)}</span
										>
										<span class="disciple-arts">
											<ArtPicture art={ART_ICON[entry.externalArtId]} />
											<ArtPicture art={ART_ICON[entry.internalArtId]} />
										</span>
										<span class="sr-only"
											>{t(entry.externalArtName)} {t(entry.internalArtName)}</span
										>
									{:else}
										<span class="disciple-points">
											{#each entry.meridians as { id, points } (id)}
												<span class="dots">
													{#each points as { status }, index (index)}
														<span class={['dot', { open: status === 'open' }]}></span>
													{/each}
												</span>
											{/each}
										</span>
									{/if}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</nav>

			{#if tab === 'arts'}
				<section class="column sheet" aria-labelledby="arts-sheet-title" data-testid="arts-sheet">
					<div class="sheet-head">
						<h3 id="arts-sheet-title">{t(card.name)}</h3>
						<span class="sr-only" data-testid="arts-weapon"
							>{t('Weapon: {weapon}', { weapon: WEAPON_LABELS[card.weaponId].name })}</span
						>
						{@render coreStats(card.sheet, card.sheet)}
					</div>

					<div class="art-slots">
						{@render slot('external', card.externalArtId, card.externalArtName, null)}
						{@render slot('internal', card.internalArtId, card.internalArtName, card.sheet)}
					</div>

					{#if shown}
						<section
							id="arts-preview"
							class="art-detail"
							data-testid="arts-preview"
							data-art-id={shown.artId}
							aria-label={t('Selected art')}
							bind:this={previewElement}
						>
							<div class="detail-head">
								<span class="detail-picture"><ArtPicture art={ART_ICON[shown.artId]} /></span>
								<div class="detail-copy">
									<header>
										<h4 title={t(shown.description)}>{t(shown.name)}</h4>
										<span class="sr-only">{t(shown.description)}</span>
										{#if shownExternal}
											{@render users([shownExternal.user], userLabel(shownExternal))}
										{:else if shownInternal}
											{@render users(
												shownInternal.practitioners,
												practitionersLabel(shownInternal)
											)}
										{/if}
									</header>
									{@render stageTrack(shown.stages)}
								</div>
							</div>
							{#if shownExternal}
								<ul class="move-list" aria-label={t('{art} moves', { art: shownExternal.name })}>
									{#each shownExternal.moves as move (move.slot)}
										{@render moveCard(move, shownExternal.artId)}
									{/each}
								</ul>
							{:else if shownSheet}
								<div class="detail-sheet">
									{@render coreStats(shownSheet, card.sheet)}
									{@render passiveStats(shownSheet)}
								</div>
							{/if}
							<div class="detail-actions">
								{#if nextStage}
									{@const values = {
										stage: nextStage.name,
										cost: nextStage.cost,
										amount: arts.cultivation
									}}
									{@const affordable = arts.cultivation >= nextStage.cost}
									{@const label = affordable
										? t('Raise to {stage} for {cost}', values)
										: t('{stage} needs {cost}, the sect has {amount}', values)}
									<button
										type="button"
										class="raise"
										data-testid="arts-raise"
										aria-label={label}
										title={label}
										aria-disabled={!affordable}
										onclick={raise}
									>
										{t('Raise')}
										{@render cultivationSeal()}
										{nextStage.cost}
									</button>
									<span class="next-gain" data-testid="arts-next-gain"
										>{t(nextStage.description)}</span
									>
								{:else}
									{@const master = shown.stages[shown.stage]}
									<span class="next-gain" data-testid="arts-master-gain"
										>{@render stageMark(master)} {t(master.description)}</span
									>
								{/if}
								{#if shownExternal && shownExternal.weaponId !== card.weaponId}
									<p class="other-weapon-note">
										{t('Only {name} can use this art.', { name: shownExternal.user.name })}
									</p>
								{:else if isEquipped(shown.artId)}
									<span class="equipped-mark" data-testid="arts-equipped"
										><StatIcon name="check" /> {t('Equipped')}</span
									>
								{:else}
									<button
										type="button"
										class="equip"
										data-testid="arts-equip"
										aria-label={t('Equip {art}', { art: shown.name })}
										onclick={equip}>{t('Equip')}</button
									>
								{/if}
							</div>
						</section>
					{/if}
				</section>

				<section class="column library" aria-label={t('Sect library')} bind:this={libraryElement}>
					{#if libraryFilter !== 'internal'}
						<section class="library-group">
							<h3 class="library-group-title">
								{@render weaponBadge(card.weaponId)}
								{t('{weapon} arts', { weapon: WEAPON_LABELS[card.weaponId].name })}
							</h3>
							<ul class="library-list">
								{#each weaponArts as entry (entry.artId)}
									{@render libraryTile(entry, 'external')}
								{/each}
							</ul>
						</section>
					{/if}
					{#if libraryFilter !== 'external'}
						<section class="library-group">
							<h3 class="library-group-title">{t('Internal arts')}</h3>
							<ul class="library-list">
								{#each arts.library.internal as entry (entry.artId)}
									{@render libraryTile(entry, 'internal')}
								{/each}
							</ul>
						</section>
					{/if}
					{#if libraryFilter !== 'internal' && otherArts.length > 0}
						<section class="library-group">
							<h3 class="library-group-title other">{t('Other weapons')}</h3>
							<ul class="library-list">
								{#each otherArts as entry (entry.artId)}
									{@render libraryTile(entry, 'external', true)}
								{/each}
							</ul>
						</section>
					{/if}
				</section>
			{:else}
				<!-- Each disciple starts on their own next point, not on the one picked for another. -->
				{#key card.discipleId}
					<MeridiansPanel {card} cultivation={arts.cultivation} {onOpenPoint} {onResetPoints} />
				{/key}
			{/if}
		</div>
	{:else}
		<p class="empty">{t('No disciples have joined the sect yet.')}</p>
	{/if}
</div>

{#snippet cultivationSeal()}
	<span class="medallion cultivation-seal hanzi" aria-hidden="true"
		>{t(HUD_HANZI_LABELS.cultivationSeal)}</span
	>
{/snippet}

<style>
	.arts-scroll {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		gap: 14px;
		height: 100%;
		min-height: 0;
		color: var(--ink);
	}
	.arts-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding-bottom: 10px;
		border-bottom: 1px solid color-mix(in srgb, var(--wood) 35%, transparent);
	}
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 24px;
	}
	.tab {
		padding: 2px 2px 6px;
		border: 0;
		border-bottom: 3px solid transparent;
		background: none;
		color: color-mix(in srgb, var(--ink) 62%, transparent);
		font: 600 24px/1.05 var(--font-latin);
		cursor: pointer;
	}
	.tab:hover,
	.tab[aria-pressed='true'] {
		color: var(--ink);
	}
	.tab[aria-pressed='true'] {
		border-bottom-color: var(--cinnabar);
	}
	.tab[aria-pressed='true'] .tab-hanzi {
		color: var(--cinnabar);
	}
	.cultivation {
		display: flex;
		align-items: center;
		gap: 9px;
		margin-left: auto;
	}
	.cultivation-seal {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		color: var(--gold);
		font-size: 21px;
		line-height: 1;
	}
	.cultivation-amount {
		font: 700 24px/1 var(--font-latin);
		font-variant-numeric: tabular-nums;
	}
	.close,
	.equip,
	.raise {
		font-family: var(--font-latin);
		font-weight: 600;
		line-height: 1;
		cursor: pointer;
	}
	.close {
		padding: 7px 11px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px;
		background: var(--paper-deep);
		color: var(--ink);
		font-size: 11px;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.close kbd {
		margin-left: 4px;
		padding: 1px 4px;
		border: 1px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 2px;
		background: var(--paper);
		font: 600 9px/1.2 var(--font-latin);
	}
	.arts-columns {
		display: grid;
		grid-template-columns: 184px minmax(0, 1fr) 296px;
		gap: 16px;
		min-height: 0;
		overflow: hidden;
	}
	.arts-columns.meridians {
		grid-template-columns: 200px minmax(0, 1fr) 256px;
	}
	.column {
		min-width: 0;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.arts-scroll ul,
	.stages {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Pictures: every round frame is sized by its place and filled by its picture. */
	.portrait-frame {
		display: block;
		width: 100%;
		height: 100%;
		border: 1px solid color-mix(in srgb, var(--wood) 50%, transparent);
		border-radius: 50%;
		background: var(--paper);
		overflow: hidden;
	}
	.portrait {
		display: block;
		width: 100%;
		height: 100%;
	}
	.fallback {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		background: radial-gradient(circle at 35% 30%, #2a241d, var(--ink) 72%);
		color: var(--gold);
		font-size: 19px;
		line-height: 1;
	}
	.weapon-badge {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border: 1px solid var(--paper);
		border-radius: 50%;
		background: var(--ink-soft);
		color: var(--paper);
		font-size: 14px;
		line-height: 1;
	}
	.stage-mark {
		color: color-mix(in srgb, var(--ink) 58%, transparent);
		font-size: 15px;
		line-height: 1.25;
	}
	.stage-mark[data-raised='true'] {
		color: var(--open);
	}

	.roster {
		padding-right: 10px;
		border-right: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.roster ul {
		display: grid;
		gap: 6px;
	}
	.disciple-row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 7px;
		border: 1px solid transparent;
		border-radius: 4px;
		background: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.disciple-row:hover,
	.disciple-row.selected {
		border-color: color-mix(in srgb, var(--cinnabar) 62%, transparent);
		background: color-mix(in srgb, var(--cinnabar) 7%, transparent);
	}
	.disciple-picture {
		position: relative;
		flex: 0 0 auto;
		width: 60px;
		height: 60px;
	}
	.disciple-picture .weapon-badge {
		position: absolute;
		right: -4px;
		bottom: -3px;
	}
	.disciple-row.selected .weapon-badge,
	.library-group-title .weapon-badge {
		background: var(--cinnabar);
	}
	.disciple-copy {
		min-width: 0;
	}
	.disciple-copy strong {
		display: block;
		font: 600 14px/1.1 var(--font-latin);
		overflow-wrap: anywhere;
	}
	.disciple-arts {
		display: grid;
		grid-template-columns: repeat(2, 24px);
		grid-auto-rows: 24px;
		gap: 4px;
		margin-top: 4px;
	}
	.disciple-points {
		display: grid;
		grid-template-columns: repeat(2, max-content);
		gap: 4px 8px;
		margin-top: 5px;
	}

	.sheet {
		display: grid;
		align-content: start;
		gap: 10px;
	}
	.sheet-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
	}
	.sheet-head h3 {
		margin: 0;
		font: 600 24px/1.1 var(--font-latin);
	}
	.stats {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		font-size: 17px;
	}
	.stats :global(.stat-chip) {
		padding: 5px 9px;
		border: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 20%);
	}
	.passive-stats {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 2px 10px;
	}
	.art-slots {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	.art-slot button {
		display: flex;
		align-items: center;
		gap: 11px;
		width: 100%;
		height: 100%;
		padding: 8px 10px;
		border: 1px solid color-mix(in srgb, var(--wood) 32%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 16%);
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.art-slot button:hover,
	.art-slot.selected button {
		border-color: var(--cinnabar);
	}
	.slot-picture {
		flex: 0 0 auto;
		width: 56px;
		height: 56px;
	}
	.slot-copy {
		flex: 1 1 auto;
		min-width: 0;
		font-size: 14px;
	}
	.slot-copy strong {
		display: block;
		font: 600 16px/1.1 var(--font-latin);
	}
	.slot-facts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 10px;
		margin-top: 4px;
	}
	.slot-facts .stage-mark {
		font-size: 17px;
	}
	.slot-swap {
		flex: 0 0 auto;
		color: var(--ink-soft);
		font-size: 18px;
	}
	.art-slot button[aria-pressed='true'] .slot-swap {
		color: var(--cinnabar);
	}

	.art-detail {
		display: grid;
		gap: 12px;
		padding: 12px 14px;
		border: 1px dashed var(--cinnabar);
		border-radius: 4px;
		background: color-mix(in srgb, var(--cinnabar) 4%, transparent);
	}
	.detail-head {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.detail-picture {
		flex: 0 0 auto;
		width: 108px;
		height: 108px;
	}
	.detail-copy {
		flex: 1 1 auto;
		min-width: 0;
	}
	.detail-copy header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.detail-copy h4 {
		margin: 0;
		font: 600 23px/1.15 var(--font-latin);
	}
	.users {
		display: flex;
		flex: 0 0 auto;
	}
	.users .portrait-frame {
		width: 28px;
		height: 28px;
	}
	.users .portrait-frame + .portrait-frame {
		margin-left: -7px;
	}
	.stages {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		margin-top: 8px;
	}
	.stage {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 1px;
	}
	.stage + .stage::before {
		content: '';
		position: absolute;
		top: 20px;
		right: calc(50% + 30px);
		left: calc(-50% + 30px);
		border-top: 2px solid color-mix(in srgb, var(--wood) 26%, transparent);
	}
	.stage + .stage[data-status='reached']::before {
		border-color: var(--open);
	}
	.stage + .stage[data-status='next']::before {
		border-top: 2px dashed var(--cinnabar);
	}
	.stage-seal {
		display: grid;
		place-items: center;
		width: 48px;
		height: 42px;
		border: 1px solid color-mix(in srgb, var(--wood) 32%, transparent);
		border-radius: 21px;
		background: rgb(255 255 255 / 20%);
		color: var(--ink-soft);
		font-size: 19px;
		line-height: 1;
	}
	.stage[data-status='reached'] .stage-seal {
		border-color: var(--open);
		background: var(--open);
		color: var(--paper);
	}
	.stage[data-status='next'] .stage-seal {
		border: 1px dashed var(--cinnabar);
		color: var(--cinnabar);
	}
	.stage strong {
		font: 600 14px/1.1 var(--font-latin);
	}

	.move-list {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}
	.move-card {
		display: grid;
		align-content: space-between;
		justify-items: center;
		gap: 6px;
		min-width: 0;
		padding: 10px 6px;
		border: 1px solid color-mix(in srgb, var(--wood) 14%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 22%);
		text-align: center;
	}
	.move-picture {
		width: 60px;
		height: 60px;
	}
	.move-card strong {
		font: 600 16px/1.1 var(--font-latin);
	}
	.move-diagram-slot {
		--diagram-cell: 13px;
	}
	.move-numbers {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 2px 12px;
		font-size: 16px;
	}
	.detail-sheet {
		display: grid;
		justify-items: center;
		gap: 14px;
		padding: 16px 0;
	}
	.detail-sheet .stats {
		justify-content: center;
		font-size: 20px;
	}
	.detail-sheet .passive-stats {
		gap: 4px 20px;
		font-size: 20px;
	}

	.detail-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
	}
	.equip,
	.raise {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 36px;
		padding: 5px 16px;
		border: 1px solid var(--cinnabar);
		border-radius: 3px;
		font-size: 15px;
	}
	.raise {
		background: var(--cinnabar);
		color: var(--paper);
	}
	.raise .cultivation-seal {
		width: 22px;
		height: 22px;
		font-size: 13px;
	}
	.raise[aria-disabled='true'] {
		border-color: transparent;
		background: color-mix(in srgb, var(--ink) 18%, transparent);
		color: color-mix(in srgb, var(--ink) 62%, transparent);
		cursor: default;
	}
	.next-gain {
		flex: 1 1 0;
		min-width: 120px;
		color: var(--ink-soft);
		font-size: 14px;
		line-height: 1.2;
	}
	.equip {
		margin-left: auto;
		background: var(--paper);
		color: var(--cinnabar);
	}
	.equipped-mark {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		margin-left: auto;
		color: var(--open);
		font: 600 15px/1 var(--font-latin);
	}
	.other-weapon-note {
		margin: 0 0 0 auto;
		font: 600 14px/1.2 var(--font-latin);
	}
	.empty {
		margin: 0;
		color: var(--ink-soft);
		font-size: 12px;
	}

	.library {
		padding-left: 10px;
		border-left: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.library-group + .library-group {
		margin-top: 12px;
	}
	.library-group-title {
		display: flex;
		align-items: center;
		gap: 7px;
		margin: 0 0 4px;
		color: var(--cinnabar);
		font: 600 13px/1.2 var(--font-latin);
	}
	.library-group-title.other {
		color: var(--ink-soft);
	}
	.library-list {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 4px;
	}
	.library-tile {
		display: grid;
		align-content: start;
		justify-items: center;
		width: 100%;
		height: 100%;
		padding: 6px 1px 5px;
		border: 1px solid transparent;
		border-radius: 4px;
		background: none;
		color: inherit;
		text-align: center;
		cursor: pointer;
	}
	.library-tile:hover,
	.library-tile.selected {
		border-color: var(--cinnabar);
	}
	.library-tile.selected {
		background: color-mix(in srgb, var(--cinnabar) 9%, transparent);
	}
	.tile-picture {
		position: relative;
		width: 52px;
		height: 52px;
	}
	.equipped .tile-picture {
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--open);
	}
	.other-weapon .tile-picture > :global(.art-picture) {
		opacity: 0.55;
	}
	.new-dot {
		position: absolute;
		top: 0;
		right: 0;
		width: 11px;
		height: 11px;
		border: 1.5px solid var(--paper);
		border-radius: 50%;
		background: var(--cinnabar);
	}
	.tile-user,
	.tile-check {
		position: absolute;
		right: -5px;
		bottom: -4px;
		width: 23px;
		height: 23px;
	}
	.tile-check {
		display: grid;
		place-items: center;
		width: 19px;
		height: 19px;
		border: 1px solid var(--paper);
		border-radius: 50%;
		background: var(--open);
		color: var(--paper);
		font-size: 11px;
	}
	.library-name {
		margin-top: 5px;
		font: 600 11.5px/1.1 var(--font-latin);
		overflow-wrap: anywhere;
	}
	.other-weapon .library-name {
		color: var(--ink-soft);
	}

	/* Below the three-column reference width, stack the columns and let the mount scroll. */
	@media (max-width: 900px) {
		.arts-scroll {
			height: auto;
			grid-template-rows: auto auto;
		}
		.arts-header {
			flex-wrap: wrap;
		}
		.tab {
			font-size: 20px;
		}
		.arts-columns,
		.arts-columns.meridians {
			grid-template-columns: minmax(0, 1fr);
			overflow: visible;
		}
		.column {
			overflow: visible;
		}
		.roster {
			padding-right: 0;
			padding-bottom: 8px;
			border-right: 0;
			border-bottom: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
		}
		.library {
			padding-top: 8px;
			padding-left: 0;
			border-top: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
			border-left: 0;
		}
	}
	@media (max-width: 520px) {
		.art-slots {
			grid-template-columns: minmax(0, 1fr);
		}
		.detail-picture {
			width: 64px;
			height: 64px;
		}
		/* The stages take a full row below the picture and the name. */
		.detail-head {
			flex-wrap: wrap;
			gap: 8px 16px;
		}
		.detail-copy {
			display: contents;
		}
		.detail-copy header {
			flex: 1 1 0;
			min-width: 0;
		}
		.stages {
			flex: 1 0 100%;
			margin-top: 0;
		}
		.move-list {
			gap: 6px;
		}
		.move-card {
			grid-template-columns: minmax(0, 1fr);
			padding: 8px 2px;
		}
		.move-numbers {
			font-size: 13px;
		}
		.move-diagram-slot {
			--diagram-cell: 9px;
		}
	}
</style>
