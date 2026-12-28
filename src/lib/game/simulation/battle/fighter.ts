import { masteryStage, resolveArtMoves, resolveArtNumbers } from './mastery';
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
 * The one place that turns arts, their mastery, stats and open points into a fighter's own numbers.
 * Battle rules, forecast, AI, HUD and preview sheets read the result and never look an art up again.
 */
export function resolveFighter(template: FighterTemplate): ResolvedFighter {
	const { externalArtId, internalArtId, mastery } = template;
	const { maxQi, ...numbers } = resolveArtNumbers(
		internalArtId,
		masteryStage(mastery, internalArtId)
	);
	const stats = meridianStats(template.openPoints);
	const passives: FighterPassives = { ...numbers, counterPercent: COUNTER_ATTACK_PERCENT };
	for (const effect of meridianEffects(template.openPoints)) {
		passives.gatherBonus += effect.gatherBonus ?? 0;
		passives.damageTakenPercent =
			(passives.damageTakenPercent * (effect.damageTakenPercent ?? 100)) / 100;
		passives.counterPercent = effect.counterPercent ?? passives.counterPercent;
	}
	return {
		maxHealth: template.maxHealth + stats.maxHealth,
		maxQi: maxQi + stats.maxQi,
		power: template.power + stats.power,
		agility: template.agility + stats.agility,
		externalArtId,
		internalArtId,
		moves: resolveArtMoves(externalArtId, masteryStage(mastery, externalArtId)),
		passives
	};
}
