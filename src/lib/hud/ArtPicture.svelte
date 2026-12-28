<script lang="ts">
	import { atlasBackgroundPosition, type AtlasArt } from './labels';

	/** A round painted icon that fills its parent. */
	let { art, testid }: { art: AtlasArt; testid?: string } = $props();
</script>

<span class="art-picture" aria-hidden="true">
	<span
		class="item-art"
		data-testid={testid}
		data-atlas={art.atlas}
		style:background-position={atlasBackgroundPosition(art.index)}
	></span>
</span>

<style>
	.art-picture {
		display: block;
		width: 100%;
		height: 100%;
		border: 1px solid color-mix(in srgb, var(--wood) 45%, transparent);
		border-radius: 50%;
		overflow: hidden;
	}
	.item-art {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
