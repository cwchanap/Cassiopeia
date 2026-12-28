<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import { tick } from 'svelte';
	import type { DiscipleId, MasteryStage, MeridianId, WeaponId } from '$lib/game/simulation/battle';
	import type {
		ArtId,
		HudArtsCard,
		HudArtsExternalEntry,
		HudArtsInternalEntry,
		HudArtsMoveCard,
		HudArtsSheet,
		HudArtsSnapshot,
		HudMasteryStage
	} from '$lib/game/simulation/types';
	import {
		ART_ICON,
		BATTLE_PORTRAITS,
		HUD_HANZI_LABELS,
		WEAPON_LABELS,
		atlasBackgroundPosition,
		battleFallbackHanzi
	} from './labels';
	import MeridiansPanel from './MeridiansPanel.svelte';
	import MoveDiagram from './MoveDiagram.svelte';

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
	const currentMoves = $derived(
		arts.library.external.find((entry) => entry.artId === card?.externalArtId)?.moves ?? []
	);
	const candidateExternal = $derived(
		arts.library.external.find((entry) => entry.artId === candidateArtId) ?? null
	);
	const candidateInternal = $derived(
		arts.library.internal.find((entry) => entry.artId === candidateArtId) ?? null
	);
	const candidateSheet = $derived(
		card && candidateInternal
			? (card.internalSheets.find((entry) => entry.artId === candidateInternal.artId)?.sheet ??
					null)
			: null
	);
	const weaponArts = $derived(
		arts.library.external.filter((entry) => entry.weaponId === card?.weaponId)
	);
	const otherArts = $derived(
		arts.library.external.filter((entry) => entry.weaponId !== card?.weaponId)
	);
	const candidate = $derived(candidateExternal ?? candidateInternal);
	const candidateId = $derived(candidate?.artId ?? null);
	const nextStage = $derived(candidate?.stages.find(({ status }) => status === 'next') ?? null);
	const addsCells = $derived(
		candidateExternal?.moves.some(({ diagram }) =>
			diagram.marks.some((row) => row.includes('added'))
		) ?? false
	);

	function selectDisciple(discipleId: DiscipleId): void {
		selectedDiscipleId = discipleId;
		candidateArtId = null;
		// The groups are rebuilt around the new weapon, whose arts come first.
		libraryElement?.scrollTo({ top: 0 });
	}

	function changeSlot(category: ArtCategory): void {
		libraryFilter = libraryFilter === category ? null : category;
		candidateArtId = null;
	}

	async function selectArt(artId: ArtId): Promise<void> {
		candidateArtId = artId;
		onInspect(artId);
		// The sheet scrolls its own column; reveal the candidate and its Equip without hunting.
		await tick();
		previewElement?.scrollIntoView({ block: 'nearest' });
	}

	function equip(): void {
		if (card && candidateId !== null) {
			onEquip(card.discipleId, candidateId);
		}
	}

	function raise(event: MouseEvent): void {
		// The button offers the stage after it right away; a double click must not buy that one too.
		if (event.detail > 1 || !candidate) return;
		onRaiseArt(candidate.artId, (candidate.stage + 1) as MasteryStage);
		libraryElement
			?.querySelector<HTMLButtonElement>(`[data-testid="arts-library-${candidate.artId}"]`)
			?.focus({ preventScroll: true });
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

	function signed(value: number): string {
		return value > 0 ? `+${value}` : `${value}`;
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

{#snippet moveCard(move: HudArtsMoveCard, showNext: boolean)}
	<li class="move-card" data-testid={`arts-move-${move.moveId}`} data-slot={move.slot}>
		<div class="move-head">
			<span class="move-slot">{t(slotLabel(move.slot))}</span>
			<strong>{t(move.name)}</strong>
			<span class="move-cost"
				>{move.qiCost === 0 ? t('No qi') : t('{amount} qi', { amount: move.qiCost })}</span
			>
		</div>
		<p class="move-description">{t(move.description)}</p>
		<div
			class="move-diagram-slot"
			data-testid={`arts-move-diagram-${move.moveId}`}
			data-move-id={move.moveId}
		>
			<MoveDiagram {move} {showNext} />
		</div>
	</li>
{/snippet}

{#snippet moveList(moves: HudArtsMoveCard[], label: string, showNext: boolean)}
	<ul class="move-list" aria-label={label}>
		{#each moves as move (move.slot)}
			{@render moveCard(move, showNext)}
		{/each}
	</ul>
{/snippet}

{#snippet coreStats(sheet: HudArtsSheet)}
	<dl class="stats" aria-label={t('Core stats')}>
		<div>
			<dt>{t('Health')}</dt>
			<dd>{sheet.maxHealth}</dd>
		</div>
		<div>
			<dt>{t('Qi')}</dt>
			<dd>{sheet.maxQi}</dd>
		</div>
		<div>
			<dt>{t('Power')}</dt>
			<dd>{sheet.power}</dd>
		</div>
		<div>
			<dt>{t('Agility')}</dt>
			<dd>{sheet.agility}</dd>
		</div>
		<div>
			<dt>{t('Movement')}</dt>
			<dd>{sheet.movement}</dd>
		</div>
	</dl>
{/snippet}

{#snippet passiveStats(sheet: HudArtsSheet)}
	<dl class="passive-stats" aria-label={t('Passive effects')}>
		<div>
			<dt>{t('Qi regen')}</dt>
			<dd>{sheet.qiRegen}</dd>
		</div>
		<div>
			<dt>{t('Gather')}</dt>
			<dd>{signed(sheet.gatherBonus)}</dd>
		</div>
		<div>
			<dt>{t('Damage taken')}</dt>
			<dd>{sheet.damageTakenPercent}%</dd>
		</div>
		<div>
			<dt>{t('Move bonus')}</dt>
			<dd>{signed(sheet.moveBonus)}</dd>
		</div>
	</dl>
{/snippet}

{#snippet stageList(stages: HudMasteryStage[])}
	<ol class="stages" aria-label={t('Mastery stages')}>
		{#each stages as stage (stage.name)}
			<li class="stage" data-status={stage.status}>
				<div class="stage-title">
					<span class="stage-hanzi hanzi en-only" aria-hidden="true">{t(stage.hanzi)}</span>
					<strong>{t(stage.name)}</strong>
				</div>
				<span class="stage-note">{stageNote(stage)}</span>
				<span class="stage-description">{t(stage.description)}</span>
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet weaponBadge(weaponId: WeaponId)}
	<span class="weapon-badge hanzi" aria-hidden="true">{t(WEAPON_LABELS[weaponId].hanzi)}</span>
{/snippet}

{#snippet libraryRow(
	entry: HudArtsExternalEntry | HudArtsInternalEntry,
	category: ArtCategory,
	otherWeapon = false
)}
	{@const icon = ART_ICON[entry.artId]}
	{@const equipped = !otherWeapon && isEquipped(entry.artId)}
	<li>
		<button
			type="button"
			class={[
				'library-row',
				{
					selected: candidateId === entry.artId,
					equipped,
					'other-weapon': otherWeapon
				}
			]}
			data-testid={`arts-library-${entry.artId}`}
			data-category={category}
			aria-pressed={candidateId === entry.artId}
			aria-controls="arts-preview"
			onclick={() => selectArt(entry.artId)}
		>
			<span class="medallion art-medallion" aria-hidden="true">
				{#if icon.kind === 'atlas'}
					<span
						class="item-art"
						data-testid={`arts-icon-${entry.artId}`}
						data-atlas={icon.atlas}
						style:background-position={atlasBackgroundPosition(icon.index)}
					></span>
				{:else}
					<span class="item-medallion" data-testid={`arts-icon-${entry.artId}`}
						>{t(icon.hanzi)}</span
					>
				{/if}
			</span>
			<span class="library-copy">
				<span class="library-name"
					>{t(entry.name)}{#if entry.isNew}<span
							class="new-pill"
							data-testid={`arts-new-${entry.artId}`}>{t('New')}</span
						>{/if}</span
				>
				<span class="library-status"
					>{otherWeapon && 'user' in entry
						? userLabel(entry)
						: t(equipped ? 'Equipped' : 'Select')}</span
				>
			</span>
			<span class={['library-stage', { raised: entry.stage > 0 }]}>
				<span class="hanzi" aria-hidden="true">{t(entry.stages[entry.stage].hanzi)}</span>
				<span class="sr-only">{t(entry.stages[entry.stage].name)}</span>
			</span>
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
		<div class="cultivation">
			<span class="medallion cultivation-medallion hanzi en-only" aria-hidden="true"
				>{HUD_HANZI_LABELS.cultivation}</span
			>
			<span class="cultivation-copy">
				<strong>{t('Cultivation')}</strong>
				<span>{t('shared by the sect')}</span>
			</span>
			<span class="cultivation-amount" data-testid="arts-cultivation">{arts.cultivation}</span>
		</div>
		<button type="button" class="close" data-testid="arts-close" onclick={onClose}>
			{t('Close')} <kbd>Esc</kbd>
		</button>
	</header>

	{#if card}
		<div class={['arts-columns', { meridians: tab === 'meridians' }]}>
			<nav class="column roster" aria-label={t('Joined disciples')}>
				<span class="eyebrow">{t('Disciples')} · {arts.roster.length}</span>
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
								{@render portrait(entry.discipleId)}
								<span class="disciple-copy">
									<strong>{t(entry.name)}</strong>
									{#if tab === 'arts'}
										<span class="disciple-weapon">{t(WEAPON_LABELS[entry.weaponId].name)}</span>
										<span>{t(entry.externalArtName)}</span>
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
								{#if tab === 'arts'}
									{@render weaponBadge(entry.weaponId)}
								{/if}
							</button>
						</li>
					{/each}
				</ul>
			</nav>

			{#if tab === 'arts'}
				<section class="column sheet" aria-labelledby="arts-sheet-title" data-testid="arts-sheet">
					<div class="sheet-head">
						{@render weaponBadge(card.weaponId)}
						<div>
							<h3 id="arts-sheet-title">{t(card.name)}</h3>
							<p class="sheet-weapon" data-testid="arts-weapon">
								{t('Weapon: {weapon}', { weapon: WEAPON_LABELS[card.weaponId].name })}
							</p>
						</div>
						<span class="sheet-note">{t('Next battle')}</span>
					</div>
					{@render coreStats(card.sheet)}

					<article
						class="art-card"
						data-testid="arts-external-card"
						data-art-id={card.externalArtId}
					>
						<header class="art-head">
							<div>
								<span class="eyebrow">{t('External art')}</span>
								<h4>{t(card.externalArtName)}</h4>
							</div>
							<button
								type="button"
								class="change"
								data-testid="arts-change-external"
								aria-label={t('Change external art')}
								aria-pressed={libraryFilter === 'external'}
								onclick={() => changeSlot('external')}>{t('Change')}</button
							>
						</header>
						{@render moveList(currentMoves, t('{art} moves', { art: card.externalArtName }), false)}
					</article>

					<article
						class="art-card"
						data-testid="arts-internal-card"
						data-art-id={card.internalArtId}
					>
						<header class="art-head">
							<div>
								<span class="eyebrow">{t('Internal art')}</span>
								<h4>{t(card.internalArtName)}</h4>
							</div>
							<button
								type="button"
								class="change"
								data-testid="arts-change-internal"
								aria-label={t('Change internal art')}
								aria-pressed={libraryFilter === 'internal'}
								onclick={() => changeSlot('internal')}>{t('Change')}</button
							>
						</header>
						{@render passiveStats(card.sheet)}
					</article>

					<section
						id="arts-preview"
						class="candidate-preview"
						data-testid="arts-preview"
						data-art-id={candidateId ?? ''}
						aria-label={t('Candidate preview')}
						bind:this={previewElement}
					>
						<span class="eyebrow">{t('Candidate preview')}</span>
						{#if candidate}
							<header class="candidate-head">
								<h4>{t(candidate.name)}</h4>
								<p class="practitioners">
									{candidateExternal
										? userLabel(candidateExternal)
										: candidateInternal && practitionersLabel(candidateInternal)}
								</p>
							</header>
							<p class="candidate-description">{t(candidate.description)}</p>
							{@render stageList(candidate.stages)}
							{#if candidateExternal}
								{@render moveList(
									candidateExternal.moves,
									t('{art} candidate moves', { art: candidateExternal.name }),
									true
								)}
								{#if addsCells && nextStage}
									<p class="candidate-description" data-testid="arts-added-note">
										{t('The dashed red cell is what {stage} adds.', { stage: nextStage.name })}
									</p>
								{/if}
							{:else if candidateSheet}
								{@render coreStats(candidateSheet)}
								{@render passiveStats(candidateSheet)}
							{/if}
							<div class="candidate-actions">
								{#if nextStage}
									{@const affordable = arts.cultivation >= nextStage.cost}
									<button
										type="button"
										class="raise"
										data-testid="arts-raise"
										disabled={!affordable}
										onclick={raise}
										>{affordable
											? t('Raise to {stage} for {cost}', {
													stage: nextStage.name,
													cost: nextStage.cost
												})
											: t('{stage} needs {cost}, the sect has {amount}', {
													stage: nextStage.name,
													cost: nextStage.cost,
													amount: arts.cultivation
												})}</button
									>
								{/if}
								{#if candidateExternal && candidateExternal.weaponId !== card.weaponId}
									<p class="other-weapon-note">
										{t('Only {name} can use this art.', { name: candidateExternal.user.name })}
									</p>
								{:else}
									<button type="button" class="equip" data-testid="arts-equip" onclick={equip}>
										{t('Equip {art}', { art: candidate.name })}
									</button>
								{/if}
							</div>
						{:else}
							<p class="preview-hint">
								{t('Choose an art in the library to preview its moves and next-battle stats.')}
							</p>
						{/if}
					</section>
				</section>

				<div class="library-side">
					<section class="column library" aria-label={t('Sect library')} bind:this={libraryElement}>
						<span class="eyebrow">{t('Sect library')}</span>
						{#if libraryFilter !== 'internal'}
							<section class="library-group">
								<h3 class="library-group-title">
									{t('{weapon} arts, for {name}', {
										weapon: WEAPON_LABELS[card.weaponId].name,
										name: card.name
									})}
								</h3>
								<ul class="library-list">
									{#each weaponArts as entry (entry.artId)}
										{@render libraryRow(entry, 'external')}
									{/each}
								</ul>
							</section>
						{/if}
						{#if libraryFilter !== 'external'}
							<section class="library-group">
								<h3 class="library-group-title">{t('Internal arts, for everyone')}</h3>
								<ul class="library-list">
									{#each arts.library.internal as entry (entry.artId)}
										{@render libraryRow(entry, 'internal')}
									{/each}
								</ul>
							</section>
						{/if}
						{#if libraryFilter !== 'internal' && otherArts.length > 0}
							<section class="library-group">
								<h3 class="library-group-title other">{t('Arts of other weapons')}</h3>
								<ul class="library-list">
									{#each otherArts as entry (entry.artId)}
										{@render libraryRow(entry, 'external', true)}
									{/each}
								</ul>
							</section>
						{/if}
					</section>
					<p class="library-footer">
						{t(
							'Mastery belongs to the sect. Anyone who equips the art fights at its current stage.'
						)}
					</p>
				</div>
			{:else}
				<!-- Each disciple starts on their own next point, not on the one picked for another. -->
				{#key card.discipleId}
					<MeridiansPanel {card} cultivation={arts.cultivation} {onOpenPoint} {onResetPoints} />
				{/key}
			{/if}
		</div>
	{:else}
		<p class="preview-hint">{t('No disciples have joined the sect yet.')}</p>
	{/if}
</div>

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
	.cultivation-medallion {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		color: var(--gold);
		font-size: 15px;
		line-height: 1;
	}
	.cultivation-copy {
		display: grid;
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.25;
	}
	.cultivation-copy strong {
		color: var(--ink);
		font-size: 13px;
		font-weight: 600;
	}
	.cultivation-amount {
		font: 700 24px/1 var(--font-latin);
		font-variant-numeric: tabular-nums;
	}
	.disciple-copy .disciple-points {
		display: flex;
		gap: 6px;
		margin-top: 3px;
	}
	.eyebrow {
		display: block;
		color: var(--cinnabar);
		font-size: 9px;
		font-weight: 400;
		letter-spacing: 0.18em;
		text-transform: uppercase;
	}
	.close,
	.change,
	.equip,
	.raise {
		font: 600 11px/1 var(--font-latin);
		letter-spacing: 0.04em;
		cursor: pointer;
	}
	.close {
		padding: 7px 11px;
		border: 1px solid color-mix(in srgb, var(--wood) 55%, transparent);
		border-radius: 3px;
		background: var(--paper-deep);
		color: var(--ink);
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
		grid-template-columns: 212px minmax(0, 1fr) 280px;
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
	.roster {
		padding-right: 10px;
		border-right: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.library-side {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 10px;
		min-width: 0;
		min-height: 0;
		padding-left: 10px;
		border-left: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
	}
	.library-footer {
		margin: 0;
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.35;
	}
	.roster ul,
	.library-list {
		display: grid;
		gap: 6px;
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
	}
	.disciple-row {
		display: flex;
		align-items: center;
		gap: 9px;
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
	.portrait-frame {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 40px;
		height: 40px;
		border: 1px solid color-mix(in srgb, var(--wood) 50%, transparent);
		border-radius: 50%;
		background: rgb(27 24 21 / 8%);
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
	.disciple-copy {
		display: grid;
		gap: 1px;
		min-width: 0;
	}
	.disciple-copy strong {
		font: 600 13px/1.2 var(--font-latin);
		overflow-wrap: anywhere;
	}
	.disciple-copy span {
		color: var(--ink-soft);
		font-size: 9px;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	.sheet {
		display: grid;
		align-content: start;
		gap: 10px;
		padding-right: 2px;
	}
	.weapon-badge {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 26px;
		height: 26px;
		margin-left: auto;
		border-radius: 50%;
		background: var(--ink-soft);
		color: var(--paper);
		font-size: 15px;
		line-height: 1;
	}
	.disciple-row.selected .weapon-badge,
	.sheet-head .weapon-badge {
		background: var(--cinnabar);
	}
	.sheet-head {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.sheet-head .weapon-badge {
		width: 38px;
		height: 38px;
		margin-left: 0;
		font-size: 22px;
	}
	.sheet-weapon {
		margin: 1px 0 0;
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.2;
	}
	.sheet-head h3 {
		margin: 0;
		font: 600 22px/1.1 var(--font-latin);
	}
	.sheet-note {
		margin-left: auto;
		color: var(--cinnabar);
		font-size: 9px;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.stats,
	.passive-stats {
		display: grid;
		gap: 5px;
		margin: 0;
	}
	.stats {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}
	.passive-stats {
		grid-template-columns: repeat(4, minmax(0, 1fr));
		margin-top: 8px;
	}
	.stats div,
	.passive-stats div {
		min-width: 0;
		padding: 5px 7px;
		border: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
		border-radius: 3px;
		background: rgb(255 255 255 / 14%);
	}
	.stats dt,
	.passive-stats dt {
		color: var(--ink-soft);
		font-size: 8px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.stats dd,
	.passive-stats dd {
		margin: 1px 0 0;
		font: 600 15px/1.1 var(--font-latin);
		font-variant-numeric: tabular-nums;
	}
	.art-card {
		padding: 9px 11px;
		border: 1px solid color-mix(in srgb, var(--wood) 32%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 16%);
	}
	.art-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}
	.art-head h4,
	.candidate-preview h4 {
		margin: 2px 0 0;
		font: 600 18px/1.15 var(--font-latin);
	}
	.change {
		flex: 0 0 auto;
		padding: 4px 8px;
		border: 1px solid color-mix(in srgb, var(--wood) 48%, transparent);
		border-radius: 3px;
		background: var(--paper);
		color: var(--ink-soft);
	}
	.change[aria-pressed='true'] {
		border-color: var(--cinnabar);
		color: var(--cinnabar);
	}
	.stages,
	.move-list {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
	}
	.stages {
		margin: 2px 0 0;
	}
	.stage {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-content: start;
		gap: 0 6px;
		padding: 6px 9px 7px;
		border: 1px solid color-mix(in srgb, var(--wood) 32%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 16%);
	}
	.stage[data-status='next'] {
		border: 1px dashed var(--cinnabar);
		background: color-mix(in srgb, var(--cinnabar) 11%, transparent);
	}
	.stage-title {
		display: grid;
	}
	.stage-hanzi {
		color: var(--ink-soft);
		font-size: 21px;
		line-height: 1.1;
	}
	.stage-note {
		margin-top: 5px;
		color: var(--ink-soft);
		font: 600 11px/1.2 var(--font-latin);
		white-space: nowrap;
	}
	.stage[data-status='reached'] :is(.stage-hanzi, .stage-note) {
		color: color-mix(in srgb, var(--qi) 62%, var(--ink));
	}
	.stage[data-status='next'] :is(.stage-hanzi, .stage-note) {
		color: var(--cinnabar);
	}
	.stage strong {
		font: 600 15px/1.2 var(--font-latin);
	}
	.stage-description {
		grid-column: 1 / -1;
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.move-card {
		min-width: 0;
		padding: 6px 8px;
		border-left: 2px solid color-mix(in srgb, var(--cinnabar) 55%, transparent);
		background: rgb(255 255 255 / 18%);
	}
	.move-head {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 0 7px;
	}
	.move-slot {
		grid-column: 1 / -1;
	}
	.move-slot {
		color: var(--cinnabar);
		font-size: 8px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}
	.move-head strong {
		font: 600 13px/1.2 var(--font-latin);
	}
	.move-cost {
		color: var(--ink-soft);
		font-size: 10px;
		white-space: nowrap;
	}
	.move-description {
		margin: 2px 0 0;
		color: var(--ink-soft);
		font-size: 10px;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.candidate-preview {
		display: grid;
		gap: 5px;
		padding: 10px 12px;
		border: 1px dashed var(--cinnabar);
		border-radius: 4px;
		background: color-mix(in srgb, var(--cinnabar) 4%, transparent);
	}
	.candidate-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 12px;
	}
	.candidate-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-top: 3px;
	}
	.candidate-description {
		margin: 0;
		color: var(--ink-soft);
		font-size: 11px;
		line-height: 1.35;
	}
	.practitioners {
		margin: 0;
		color: color-mix(in srgb, var(--qi) 62%, var(--ink));
		font-size: 10px;
		line-height: 1.3;
	}
	.other-weapon-note {
		margin: 0;
		font: 600 13px/1.3 var(--font-latin);
	}
	.preview-hint {
		margin: 0;
		color: var(--ink-soft);
		font-size: 12px;
		line-height: 1.4;
	}
	.equip,
	.raise {
		padding: 7px 14px;
		border: 1px solid var(--cinnabar);
		border-radius: 3px;
	}
	.raise {
		background: var(--cinnabar);
		color: var(--paper);
	}
	.raise:disabled {
		border-color: transparent;
		background: color-mix(in srgb, var(--ink) 18%, transparent);
		color: color-mix(in srgb, var(--ink) 62%, transparent);
		cursor: default;
	}
	.equip {
		background: var(--paper);
		color: var(--cinnabar);
	}
	.library-group {
		margin-top: 12px;
	}
	.library-group-title {
		margin: 0;
		color: var(--cinnabar);
		font-size: 9px;
		font-weight: 400;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.library-group-title.other {
		color: var(--ink-soft);
	}
	.art-medallion {
		display: block;
		flex: 0 0 auto;
		width: 30px;
		height: 30px;
		font-size: 17px;
	}
	.art-medallion .item-art {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
	}
	.art-medallion .item-medallion {
		color: var(--gold);
	}
	.library-row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 6px 8px;
		border: 1px solid color-mix(in srgb, var(--wood) 26%, transparent);
		border-radius: 4px;
		background: rgb(255 255 255 / 18%);
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.library-row.equipped {
		background: color-mix(in srgb, var(--cinnabar) 9%, transparent);
	}
	.library-row:hover,
	.library-row.selected {
		border-color: var(--cinnabar);
	}
	.library-copy {
		display: grid;
		flex: 1 1 auto;
		gap: 1px;
		min-width: 0;
	}
	.library-stage {
		flex: 0 0 auto;
		color: color-mix(in srgb, var(--ink) 58%, transparent);
		font-size: 17px;
		line-height: 1;
	}
	.library-stage.raised {
		color: color-mix(in srgb, var(--qi) 62%, var(--ink));
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.other-weapon .art-medallion {
		opacity: 0.5;
	}
	.other-weapon .library-name {
		color: var(--ink-soft);
	}
	.library-name {
		font: 600 13px/1.2 var(--font-latin);
		overflow-wrap: anywhere;
	}
	.new-pill {
		margin-left: 6px;
		padding: 1px 5px;
		border-radius: 999px;
		background: var(--cinnabar);
		color: var(--paper);
		font: 600 8px/1.4 var(--font-latin);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.library-status {
		color: var(--ink-soft);
		font-size: 10px;
		line-height: 1.3;
	}
	.equipped .library-status {
		color: color-mix(in srgb, var(--qi) 62%, var(--ink));
		font-weight: 600;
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
		.library-side {
			grid-template-rows: auto auto;
			padding-top: 8px;
			padding-left: 0;
			border-top: 1px solid color-mix(in srgb, var(--wood) 24%, transparent);
			border-left: 0;
		}
	}
</style>
