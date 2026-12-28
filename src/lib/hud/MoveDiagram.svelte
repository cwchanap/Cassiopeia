<script lang="ts">
	import { currentLocale, t } from '$lib/i18n/locale.svelte';
	import type { HudArtsMoveCard } from '$lib/game/simulation/types';

	/** `showNext` also draws the cells that the art's next mastery stage adds. */
	let { move, showNext = true }: { move: HudArtsMoveCard; showNext?: boolean } = $props();

	const marks = $derived(
		move.diagram.marks.map((row) =>
			row.map((mark) => (mark === 'added' && !showNext ? null : mark))
		)
	);

	type MarkedCell = { north: number; side: number };

	/** "1 cell", "2 and 3 cells" — offsets come from the projected marks, not a move table. */
	function offsetText(cells: MarkedCell[]): string {
		const norths = [...new Set(cells.map((cell) => cell.north))].sort((a, b) => a - b);
		if (norths.length === 1) {
			return cellsText(norths[0]);
		}
		return t('{count} cells', { count: listText(norths.map(String)) });
	}

	function listText(parts: string[]): string {
		return parts.length === 1
			? parts[0]
			: t('{list} and {last}', { list: parts.slice(0, -1).join(t(', ')), last: parts.at(-1)! });
	}

	function cellsText(count: number): string {
		return count === 1 ? t('1 cell') : t('{count} cells', { count });
	}

	function sideText(count: number): string {
		return count === 1 ? t('one cell') : cellsText(count);
	}

	function arcText(struck: MarkedCell[]): string {
		const parts: string[] = [];
		const left = struck.filter((cell) => cell.side < 0).length;
		const right = struck.filter((cell) => cell.side > 0).length;
		if (struck.some((cell) => cell.side === 0)) {
			parts.push(t('directly ahead'));
		}
		if (left > 0) {
			parts.push(t('{cells} to the left', { cells: sideText(left) }));
		}
		if (right > 0) {
			parts.push(t('{cells} to the right', { cells: sideText(right) }));
		}
		const values = { count: struck.length, offset: offsetText(struck) };
		return parts.length > 1
			? t('The {count} struck cells sit {offset} north of you: {sides}.', {
					...values,
					sides: listText(parts)
				})
			: t('The {count} struck cells sit {offset} north of you.', values);
	}

	// Plain-language offsets derived from the frozen marks and targeting shape.
	const geometry = $derived.by(() => {
		const { actor } = move.diagram;
		const struck: MarkedCell[] = [];
		const aims: MarkedCell[] = [];
		const added: MarkedCell[] = [];
		marks.forEach((row, z) =>
			row.forEach((mark, x) => {
				if (mark === 'affected') {
					struck.push({ north: actor.z - z, side: x - actor.x });
				} else if (mark === 'aim') {
					aims.push({ north: actor.z - z, side: x - actor.x });
				} else if (mark === 'added') {
					added.push({ north: actor.z - z, side: x - actor.x });
				}
			})
		);

		const target =
			move.targeting.shape === 'single'
				? t('The chosen target is {offset} north of you.', { offset: offsetText(struck) })
				: move.targeting.shape === 'line'
					? struck.length === 1
						? t('The struck cell lies {offset} north of you, straight ahead.', {
								offset: offsetText(struck)
							})
						: t('The {count} struck cells lie {offset} north of you, straight ahead.', {
								count: struck.length,
								offset: offsetText(struck)
							})
					: arcText(struck);
		const muted =
			aims.length === 0
				? ''
				: t(
						aims.length === 1
							? 'The muted cell {offset} north, between you and the target, is another legal aim.'
							: 'The muted cells {offset} north, between you and the target, are other legal aims.',
						{ offset: offsetText(aims) }
					);
		const next =
			added.length === 0
				? ''
				: t('The next stage also reaches {offset} north of you.', { offset: offsetText(added) });
		return [target, muted, next].filter(Boolean);
	});

	const reach = $derived.by(() => {
		switch (move.targeting.shape) {
			case 'single':
				return t('Range {range}; only the chosen cinnabar cell is struck, never the whole ray.', {
					range: move.targeting.range
				});
			case 'line':
				return t('Line of {length}; every cinnabar cell is struck.', {
					length: move.targeting.length
				});
			case 'arc':
				return t('Reach 1 arc; the cinnabar cell and both flanks are struck.');
		}
	});

	// Chinese and Japanese sentences run on without a space between them.
	const caption = $derived(
		[
			t('North is up. Ink is you at the bottom centre; cinnabar is struck.'),
			...geometry,
			reach,
			t('Illustrative unobstructed board.')
		].join(currentLocale() === 'en' ? ' ' : '')
	);
</script>

<figure class="move-diagram" data-testid={`move-diagram-${move.moveId}`}>
	<div
		class="move-diagram-board"
		aria-hidden="true"
		style:--diagram-columns={move.diagram.columns}
		data-testid={`move-diagram-board-${move.moveId}`}
	>
		{#each marks as row, z (z)}
			{#each row as mark, x (x)}
				<span class="move-diagram-cell" data-mark={mark ?? 'empty'} data-cell={`${x},${z}`}></span>
			{/each}
		{/each}
	</div>
	<figcaption>
		{caption}
	</figcaption>
</figure>
