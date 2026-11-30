import { describe, expect, it, vi } from 'vitest';
import { holdKeys } from './heldKeys';

type Control = {
	down: (key: string) => Promise<void>;
	up: (key: string) => Promise<void>;
};

function control(overrides: Partial<Control> = {}): Control {
	return {
		down: vi.fn(async () => {}),
		up: vi.fn(async () => {}),
		...overrides
	};
}

describe('holdKeys', () => {
	it('presses in order and releases every attempted key in reverse', async () => {
		const keys = control();
		await holdKeys(keys, ['s', 'd'], async () => {
			expect(keys.down).toHaveBeenNthCalledWith(1, 's');
			expect(keys.down).toHaveBeenNthCalledWith(2, 'd');
		});
		expect(keys.up).toHaveBeenNthCalledWith(1, 'd');
		expect(keys.up).toHaveBeenNthCalledWith(2, 's');
	});

	it('releases the first key when the second keydown fails, preserving that primary error', async () => {
		const downError = new Error('second key failed');
		const upError = new Error('release failed');
		const keys = control({
			down: vi
				.fn<Control['down']>()
				.mockResolvedValueOnce(undefined)
				.mockRejectedValueOnce(downError),
			up: vi.fn(async () => {
				throw upError;
			})
		});

		await expect(holdKeys(keys, ['s', 'd'], async () => {})).rejects.toBe(downError);
		expect(keys.up).toHaveBeenCalledTimes(2);
		expect(keys.up).toHaveBeenNthCalledWith(1, 'd');
		expect(keys.up).toHaveBeenNthCalledWith(2, 's');
	});

	it('attempts every release and surfaces a release error only when there is no primary error', async () => {
		const releaseError = new Error('first release failed');
		const keys = control({
			up: vi
				.fn<Control['up']>()
				.mockRejectedValueOnce(releaseError)
				.mockResolvedValueOnce(undefined)
		});

		await expect(holdKeys(keys, ['s', 'd'], async () => {})).rejects.toBe(releaseError);
		expect(keys.up).toHaveBeenCalledTimes(2);
	});

	it('surfaces a null release rejection when the body succeeds', async () => {
		const keys = control({
			up: vi.fn(() => Promise.reject(null))
		});
		let rejection: unknown = 'not rejected';

		await holdKeys(keys, ['s'], async () => {}).then(
			() => {
				throw new Error('expected a rejection');
			},
			(error) => {
				rejection = error;
			}
		);

		expect(rejection).toBeNull();
		expect(keys.up).toHaveBeenCalledTimes(1);
	});
});
