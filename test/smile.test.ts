import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('Smile', () => {
	it('reports the number of cache entries with size()', async () => {
		const stub = env.SMILE.get(env.SMILE.newUniqueId());
		await runInDurableObject(stub, async (smile, state) => {
			expect(smile.size()).toBe(0);

			await smile.fetch(new Request('https://blog.cloudflare.com/'));
			await expect.poll(() => smile.size()).toBe(1);

			await smile.fetch(new Request('https://blog.cloudflare.com/behind-the-scenes-with-stream-live-cloudflares-live-streaming-service/'));
			await expect.poll(() => smile.size()).toBe(2);

			await smile.fetch(new Request('https://blog.cloudflare.com/'));
			await expect.poll(() => smile.size()).toBe(2);

			await smile.fetch(new Request('https://blog.cloudflare.com/?param'));
			await expect.poll(() => smile.size()).toBe(3);
		});
	});
});
