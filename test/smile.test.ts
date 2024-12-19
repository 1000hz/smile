import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { env, runInDurableObject } from 'cloudflare:test';

describe('Smile', () => {
	it('reports the number of cache entries with size()', async () => {
		const smile = env.SMILE.get(env.SMILE.newUniqueId());
		expect(await smile.size()).toBe(0);
	});
});
