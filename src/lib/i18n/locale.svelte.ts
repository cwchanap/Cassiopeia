import { msg, type Message } from './message';
import { LOCALES, translate, type Locale } from './translate';

/**
 * The language on screen. Components read `t` in markup, so a change redraws every label. The
 * server render and the first client frame stay English; the page then applies the saved choice.
 */
let current = $state<Locale>('en');

export function currentLocale(): Locale {
	return current;
}

export function setLocale(locale: Locale): void {
	current = locale;
}

export function localeTag(): string {
	return LOCALES.find((entry) => entry.id === current)!.tag;
}

/**
 * Translates game text, or UI text with its placeholder values. Missing text draws nothing, the
 * way Svelte renders a missing value.
 */
export function t(
	message: Message | null | undefined,
	values?: Readonly<Record<string, Message | number | null | undefined>>
): string {
	if (message === null || message === undefined) return '';
	if (!values || typeof message !== 'string') return translate(current, message);
	const present = Object.entries(values).map(([name, value]) => [name, value ?? '']);
	return translate(current, msg(message, Object.fromEntries(present)));
}
