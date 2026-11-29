import type { GameModeKind } from '$lib/game/simulation/types';

export type HudLayoutInput = {
	mode: GameModeKind;
	isPaused: boolean;
	bagOpen: boolean;
	feedbackIsRejection: boolean;
};

export type QuestScrollMode = 'full' | 'line' | null;

export type HudLayout = {
	vitals: boolean;
	quest: QuestScrollMode;
	map: boolean;
	anchors: boolean;
	techniques: boolean;
	battle: boolean;
	dialogue: boolean;
	banner: boolean;
	damageNumbers: boolean;
	itemFeedback: boolean;
};

export function hudLayout({
	mode,
	isPaused,
	bagOpen,
	feedbackIsRejection
}: HudLayoutInput): HudLayout {
	const overlay = isPaused || bagOpen;
	return {
		vitals: mode !== 'dialogue' && !bagOpen,
		quest: mode === 'explore' && !overlay ? 'full' : null,
		map: mode === 'explore' && !overlay,
		anchors: mode === 'explore' && !overlay,
		techniques: mode === 'explore',
		battle: mode === 'battle' && !bagOpen,
		dialogue: mode === 'dialogue' && !overlay,
		banner: mode === 'explore' && !overlay,
		damageNumbers: mode !== 'dialogue' && !overlay,
		itemFeedback: feedbackIsRejection || (mode !== 'dialogue' && !isPaused)
	};
}
