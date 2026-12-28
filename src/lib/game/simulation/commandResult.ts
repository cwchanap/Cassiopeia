import type { Message } from '$lib/i18n/message';

/** Command feedback plus whether the mutation was accepted; rejections change nothing. */
export type CommandResult = {
	accepted: boolean;
	message: Message;
};

export function accept(message: Message): CommandResult {
	return { accepted: true, message };
}

export function reject(message: Message): CommandResult {
	return { accepted: false, message };
}
