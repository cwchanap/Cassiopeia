import { EXTERNAL_ARTS, INTERNAL_ARTS, MOVES } from './content';
import { meridianEffects, meridianStats } from './meridians';
import type { BattleFighter, FighterPassives, FighterTemplate } from './types';

/** A surviving Guard strikes back at half strength unless a meridian says otherwise. */
const COUNTER_ATTACK_PERCENT = 50;

/** Everything a template decides about a fighter; the arts keep only their identity. */
export type ResolvedFighter = Pick<
	BattleFighter,
	| 'maxHealth'
	| 'maxQi'
	| 'power'
	| 'agility'
	| 'externalArtId'
	| 'internalArtId'
	| 'moves'
	| 'passives'
>;

/**
 * The one place that turns arts, stats and open points into a fighter's own numbers. Battle rules,
 * forecast, AI, HUD and preview sheets read the result and never look an art up again.
 */
export function resolveFighter(template: FighterTemplate): ResolvedFighter {
	const { moves } = EXTERNAL_ARTS[template.externalArtId];
	const internalArt = INTERNAL_ARTS[template.internalArtId];
	const stats = meridianStats(template.openPoints);
	const passives: FighterPassives = {
		qiRegen: internalArt.qiRegen,
		gatherBonus: internalArt.gatherBonus,
		damageTakenPercent: internalArt.damageTakenPercent,
		moveBonus: internalArt.moveBonus,
		counterPercent: COUNTER_ATTACK_PERCENT
	};
	for (const effect of meridianEffects(template.openPoints)) {
		passives.gatherBonus += effect.gatherBonus ?? 0;
		passives.damageTakenPercent =
			(passives.damageTakenPercent * (effect.damageTakenPercent ?? 100)) / 100;
		passives.counterPercent = effect.counterPercent ?? passives.counterPercent;
	}
	return {
		maxHealth: template.maxHealth + stats.maxHealth,
		maxQi: internalArt.maxQi + stats.maxQi,
		power: template.power + stats.power,
		agility: template.agility + stats.agility,
		externalArtId: template.externalArtId,
		internalArtId: template.internalArtId,
		moves: {
			basic: MOVES[moves.basic],
			technique: MOVES[moves.technique],
			finisher: MOVES[moves.finisher]
		},
		passives
	};
}
