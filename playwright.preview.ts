/**
 * Shared Playwright preview-server configuration. Kept out of the app bundle: only the Playwright
 * config and its unit test import it.
 */
export const DEFAULT_PLAYWRIGHT_PORT = 4175;
export const PREVIEW_HOST = '127.0.0.1';

/** An empty override means "use the default"; an invalid one fails instead of binding port 0. */
export function resolvePreviewPort(
	raw: string | undefined,
	defaultPort = DEFAULT_PLAYWRIGHT_PORT
): number {
	const value = raw?.trim();
	if (!value) return defaultPort;
	if (!/^\d+$/.test(value)) {
		throw new Error(`PLAYWRIGHT_PORT must be a whole number, received "${raw}"`);
	}
	const port = Number(value);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`PLAYWRIGHT_PORT must be between 1 and 65535, received "${raw}"`);
	}
	return port;
}

/** The same loopback origin used by both the preview process and the browser baseURL. */
export function previewBaseUrl(port: number): string {
	return `http://${PREVIEW_HOST}:${port}/`;
}

const SGR = '\\u001b\\[[0-9;]*m';

/**
 * Readiness is the launched preview's `Local` line naming the exact loopback host and port token.
 * Vite colorizes the line, so SGR escapes may sit before the port and before the trailing slash;
 * a longer port that merely contains or starts with the requested digits must not match.
 */
export function previewReadyPattern(port: number, host = PREVIEW_HOST): RegExp {
	return new RegExp(`Local.*?//${escapeRegExp(host)}:(?:${SGR})*${port}(?:${SGR})*/`);
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
