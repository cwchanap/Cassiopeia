import { CATALOG } from './catalog';
import type { Message } from './message';

export type Locale = 'en' | 'zh' | 'ja';

/** Picker order, each language's own name, and the tag for `<html lang>`. */
export const LOCALES: readonly {
	readonly id: Locale;
	readonly name: string;
	readonly tag: string;
}[] = [
	{ id: 'en', name: 'English', tag: 'en' },
	{ id: 'zh', name: '繁體中文', tag: 'zh-Hant' },
	{ id: 'ja', name: '日本語', tag: 'ja' }
];

export function isLocale(value: unknown): value is Locale {
	return LOCALES.some((entry) => entry.id === value);
}

/** The first supported browser language; every Chinese variant reads Traditional Chinese. */
export function detectLocale(languages: readonly string[]): Locale {
	for (const language of languages) {
		const base = language.toLowerCase().split('-')[0];
		if (isLocale(base)) return base;
	}
	return 'en';
}

/** Text without a catalog entry falls back to its English source. */
export function translate(locale: Locale, message: Message): string {
	const { text, values } = typeof message === 'string' ? { text: message, values: {} } : message;
	const source = locale !== 'en' && Object.hasOwn(CATALOG, text) ? CATALOG[text][locale] : text;
	return source.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
		if (!Object.hasOwn(values, name)) return placeholder;
		const value = values[name];
		return typeof value === 'number' ? String(value) : translate(locale, value);
	});
}
