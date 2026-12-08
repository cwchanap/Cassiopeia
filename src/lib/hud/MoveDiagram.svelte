<script lang="ts">
	import type { HudArtsMoveCard } from '$lib/game/simulation/types';

	let { move }: { move: HudArtsMoveCard } = $props();

	// Words only; the engine projection already decided every mark and its position.
	const reach = $derived.by(() => {
		switch (move.targeting.shape) {
			case 'single':
				return `Range ${move.targeting.range}; only the chosen cinnabar cell is struck, never the whole ray.`;
			case 'line':
				return `Line of ${move.targeting.length}; every cinnabar cell is struck.`;
			case 'arc':
				return 'Reach 1 arc; the cinnabar cell and both flanks are struck.';
		}
	});
</script>

<figure class="move-diagram" data-testid={`move-diagram-${move.moveId}`}>
	<div
		class="move-diagram-board"
		aria-hidden="true"
		style:--diagram-columns={move.diagram.columns}
		data-testid={`move-diagram-board-${move.moveId}`}
	>
		{#each move.diagram.marks as row, z (z)}
			{#each row as mark, x (x)}
				<span class="move-diagram-cell" data-mark={mark ?? 'empty'} data-cell={`${x},${z}`}></span>
			{/each}
		{/each}
	</div>
	<figcaption>
		North is up. Ink is you; cinnabar is struck; muted cells are other legal aims. {reach} Illustrative
		unobstructed board.
	</figcaption>
</figure>
