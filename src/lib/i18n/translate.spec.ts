import { describe, expect, it } from 'vitest';
import { msg } from './message';
import { detectLocale, translate } from './translate';

describe('translate', () => {
	it('keeps English as written and fills its placeholders', () => {
		expect(translate('en', 'Victory')).toBe('Victory');
		expect(translate('en', msg('Slot {slot} is empty', { slot: 3 }))).toBe('Slot 3 is empty');
	});

	it('translates a sentence together with the names inside it', () => {
		const message = msg('Received {reward}', {
			reward: msg('{item} x{count}', { item: 'Lesser Healing Pill', count: 2 })
		});
		expect(translate('zh', message)).toBe('獲得 小療傷丹 x2');
		expect(translate('ja', message)).toBe('小回復丹 x2 を受け取った');
	});

	it('falls back to the English source for text without a translation', () => {
		expect(translate('zh', 'Not in the catalog')).toBe('Not in the catalog');
		expect(translate('ja', 'constructor')).toBe('constructor');
	});
});

describe('detectLocale', () => {
	it.each([
		[['zh-TW', 'en'], 'zh'],
		[['zh-Hant-HK'], 'zh'],
		[['fr-FR', 'ja-JP', 'en-US'], 'ja'],
		[['en-GB', 'zh-TW'], 'en'],
		[['fr-FR'], 'en'],
		[[], 'en']
	])('reads %j as %s', (languages, locale) => {
		expect(detectLocale(languages)).toBe(locale);
	});
});
