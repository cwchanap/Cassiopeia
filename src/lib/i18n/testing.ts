import type { Message } from './message';
import { translate } from './translate';

/** Test helper: the English sentence a message reads as, keeping null for "no message". */
export function english(message: Message | null | undefined): string | null {
	return message === null || message === undefined ? null : translate('en', message);
}
