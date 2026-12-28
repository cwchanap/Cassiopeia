<script lang="ts">
	import { t } from '$lib/i18n/locale.svelte';
	import { atlasBackgroundPosition, type IconArt } from './labels';

	/** A round painted icon that fills its parent, or a Hanzi medallion where nothing is painted. */
	let { art, testid }: { art: IconArt; testid?: string } = $props();
</script>

<span class="art-picture" aria-hidden="true">
	{#if art.kind === 'atlas'}
		<span
			class="item-art"
			data-testid={testid}
			data-atlas={art.atlas}
			style:background-position={atlasBackgroundPosition(art.index)}
		></span>
	{:else}
		<span class="item-medallion" data-testid={testid}>{t(art.hanzi)}</span>
	{/if}
</span>

<style>
	.art-picture {
		display: block;
		width: 100%;
		height: 100%;
		border: 1px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 50%;
		overflow: hidden;
		container-type: inline-size;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
	}
	.item-medallion {
		color: var(--gold);
		font-size: 56cqi;
	}
</style>
