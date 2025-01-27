import { env, fetchMock, runInDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

describe('Smile', () => {
	beforeAll(() => {
		fetchMock.activate();
		fetchMock.disableNetConnect();
	});

	afterAll(() => fetchMock.assertNoPendingInterceptors());

	it('reports the number of cache entries with size()', async () => {
		const stub = env.SMILE.get(env.SMILE.newUniqueId());
		await runInDurableObject(stub, async (smile) => {
			expect(smile.size()).toBe(0);

			fetchMock.get('https://blog.cloudflare.com').intercept({ path: '/' }).reply(200);
			await smile.fetch(new Request('https://blog.cloudflare.com/'));
			await expect.poll(() => smile.size()).toBe(1);

			fetchMock.get('https://blog.cloudflare.com').intercept({ path: '/1' }).reply(200);
			await smile.fetch(new Request('https://blog.cloudflare.com/1'));
			await expect.poll(() => smile.size()).toBe(2);

			await smile.fetch(new Request('https://blog.cloudflare.com/'));
			await expect.poll(() => smile.size()).toBe(2);

			fetchMock.get('https://blog.cloudflare.com').intercept({ path: '/?param' }).reply(200);
			await smile.fetch(new Request('https://blog.cloudflare.com/?param'));
			await expect.poll(() => smile.size()).toBe(3);
		});
	});

	describe('shutdown', () => {
		it('deletes expired entries after keep-alive period', async () => {
			const stub = env.SMILE.get(env.SMILE.newUniqueId());

			await runInDurableObject(stub, async (smile) => {
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=0' } });
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/still-fresh' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=3000' } });

				await smile.fetch(new Request('https://blog.cloudflare.com/'));
				await smile.fetch(new Request('https://blog.cloudflare.com/still-fresh'));
				await expect.poll(() => smile.size()).toBe(2);
			});

			const ran = await runDurableObjectAlarm(stub);
			expect(ran).toBeTruthy();

			await runInDurableObject(stub, async (smile) => {
				expect(smile.size()).toBe(1);
			});
		});

		it('deletes all storage if no cache entries remain', async () => {
			const stub = env.SMILE.get(env.SMILE.newUniqueId());

			let spy;
			await runInDurableObject(stub, async (smile, state) => {
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=0' } });
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/1' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=0' } });

				await smile.fetch(new Request('https://blog.cloudflare.com/'));
				await smile.fetch(new Request('https://blog.cloudflare.com/1'));
				await expect.poll(() => smile.size()).toBe(2);

				spy = vi.spyOn(state.storage, 'deleteAll');
			});

			const ran = await runDurableObjectAlarm(stub);

			expect(ran).toBeTruthy();
			expect(spy).toHaveBeenCalled();

			// future requests reinitialize storage
			await runInDurableObject(stub, async (smile) => {
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=0' } });
				fetchMock
					.get('https://blog.cloudflare.com')
					.intercept({ path: '/1' })
					.reply(200, '', { headers: { 'Cache-Control': 'max-age=0' } });

				await smile.fetch(new Request('https://blog.cloudflare.com/'));
				await smile.fetch(new Request('https://blog.cloudflare.com/1'));
				await expect.poll(() => smile.size()).toBe(2);
			});
		});
	});
});
