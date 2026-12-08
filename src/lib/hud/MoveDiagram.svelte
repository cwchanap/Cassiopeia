<script lang="ts">
	import type { HudArtsMoveCard } from '$lib/game/simulation/types';

	let { move }: { move: HudArtsMoveCard } = $props();

	type MarkedCell = { north: number; side: number };

	/** "1 cell", "2 and 3 cells" — offsets come from the projected marks, not a move table. */
	function offsetText(cells: MarkedCell[]): string {
		const norths = [...new Set(cells.map((cell) => cell.north))].sort((a, b) => a - b);
		if (norths.length === 1) {
			return `${norths[0]} ${norths[0] === 1 ? 'cell' : 'cells'}`;
		}
		return `${norths.slice(0, -1).join(', ')} and ${norths.at(-1)} cells`;
	}

	function cellsText(count: number): string {
		return count === 1 ? 'one cell' : `${count} cells`;
	}

	function arcText(struck: MarkedCell[]): string {
		const parts: string[] = [];
		const left = struck.filter((cell) => cell.side < 0).length;
		const right = struck.filter((cell) => cell.side > 0).length;
		if (struck.some((cell) => cell.side === 0)) {
			parts.push('directly ahead');
		}
		if (left > 0) {
			parts.push(`${cellsText(left)} to the left`);
		}
		if (right > 0) {
			parts.push(`${cellsText(right)} to the right`);
		}
		const sides = parts.length > 1 ? `: ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : '';
		return `The ${struck.length} struck cells sit ${offsetText(struck)} north of you${sides}.`;
	}

	// Plain-language offsets derived from the frozen marks and targeting shape.
	const geometry = $derived.by(() => {
		const { actor, marks } = move.diagram;
		const struck: MarkedCell[] = [];
		const aims: MarkedCell[] = [];
		marks.forEach((row, z) =>
			row.forEach((mark, x) => {
				if (mark === 'affected') {
					struck.push({ north: actor.z - z, side: x - actor.x });
				} else if (mark === 'aim') {
					aims.push({ north: actor.z - z, side: x - actor.x });
				}
			})
		);

		const target =
			move.targeting.shape === 'single'
				? `The chosen target is ${offsetText(struck)} north of you.`
				: move.targeting.shape === 'line'
					? `${struck.length === 1 ? 'The struck cell lies' : `The ${struck.length} struck cells lie`} ${offsetText(struck)} north of you, straight ahead.`
					: arcText(struck);
		const muted =
			aims.length === 0
				? ''
				: ` The muted ${aims.length === 1 ? 'cell' : 'cells'} ${offsetText(aims)} north, between you and the target, ${aims.length === 1 ? 'is another legal aim' : 'are other legal aims'}.`;
		return `${target}${muted}`;
	});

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
		North is up. Ink is you at the bottom centre; cinnabar is struck. {geometry}
		{reach} Illustrative unobstructed board.
	</figcaption>
</figure>
