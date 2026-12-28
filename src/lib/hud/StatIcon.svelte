<script lang="ts">
	import { STAT_GLYPHS, type StatIconName } from './statGlyphs';

	let { name }: { name: StatIconName } = $props();
</script>

<svg class="stat-icon" data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
	<path d={STAT_GLYPHS[name]} fill="currentColor" fill-rule="evenodd" />
</svg>

<style>
	.stat-icon {
		display: block;
		flex: 0 0 auto;
		width: 1.1em;
		height: 1.1em;
		color: inherit;
	}
	[data-icon='health'] {
		color: var(--health);
	}
	:is([data-icon='qi'], [data-icon='qiRegen'], [data-icon='gather']) {
		color: var(--qi);
	}
	:is([data-icon='power'], [data-icon='pierce'], [data-icon='drain']) {
		color: var(--cinnabar);
	}
	[data-icon='agility'] {
		color: var(--open);
	}
	:is([data-icon='movement'], [data-icon='guard']) {
		color: var(--ink-soft);
	}
</style>
