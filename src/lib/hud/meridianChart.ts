import type { MeridianId } from '$lib/game/simulation/battle';

export type MeridianView = 'front' | 'back';

/** Where a point sits on its figure, and the middle of the label edge that faces it. */
export type ChartPoint = {
	readonly x: number;
	readonly y: number;
	readonly labelX: number;
	readonly labelY: number;
};

export type MeridianLayout = {
	readonly view: MeridianView;
	/** The side of the body its labels stand on. */
	readonly side: 'left' | 'right';
	readonly points: readonly [ChartPoint, ChartPoint, ChartPoint];
};

/**
 * One figure is drawn in this box: the 600 x 1200 body art, with room beside it for the labels.
 * Coordinates below are pixels of the art itself, so they may be negative or pass its width.
 */
export const FIGURE_BOX = { width: 940, height: 1230, artWidth: 600, artHeight: 1200 } as const;

/** How far the art is moved to the right in its box; the front needs its room on the right. */
export const FIGURE_ART_LEFT: Readonly<Record<MeridianView, number>> = { front: 175, back: 170 };

export const MERIDIAN_LAYOUT: Readonly<Record<MeridianId, MeridianLayout>> = {
	conception: {
		view: 'front',
		side: 'right',
		points: [
			{ x: 300, y: 525, labelX: 545, labelY: 545 },
			{ x: 300, y: 460, labelX: 545, labelY: 435 },
			{ x: 300, y: 340, labelX: 525, labelY: 325 }
		]
	},
	pericardium: {
		view: 'front',
		side: 'left',
		points: [
			{ x: 145, y: 425, labelX: 100, labelY: 405 },
			{ x: 95, y: 535, labelX: 50, labelY: 520 },
			{ x: 65, y: 615, labelX: 28, labelY: 640 }
		]
	},
	governing: {
		view: 'back',
		side: 'right',
		points: [
			{ x: 300, y: 450, labelX: 535, labelY: 450 },
			{ x: 300, y: 215, labelX: 470, labelY: 215 },
			{ x: 300, y: 65, labelX: 435, labelY: 65 }
		]
	},
	kidney: {
		view: 'back',
		side: 'left',
		points: [
			{ x: 195, y: 1170, labelX: 130, labelY: 1175 },
			{ x: 222, y: 1105, labelX: 130, labelY: 1060 },
			{ x: 210, y: 840, labelX: 130, labelY: 840 }
		]
	}
};
