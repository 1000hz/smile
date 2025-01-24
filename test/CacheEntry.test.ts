import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CacheEntry } from '../src/CacheEntry';

describe('CacheEntry', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test('cacheEntry.fresh', () => {
		const cacheEntry = new CacheEntry({
			id: '1',
			url: 'https://blog.cloudflare.com',
			url_search: '',
			request_headers: '{}',
			response_status: 200,
			response_status_text: 'OK',
			response_headers: '{}',
			response_body: null,
			etag: '',
			updated_at: 0,
			expires_at: 3000,
		});

		vi.setSystemTime(new Date(1000000));

		expect(cacheEntry.fresh).toBe(2000);
	});

	test('cacheEntry.age', () => {
		const cacheEntry = new CacheEntry({
			id: '1',
			url: 'https://blog.cloudflare.com',
			url_search: '',
			request_headers: '{}',
			response_status: 200,
			response_status_text: 'OK',
			response_headers: '{}',
			response_body: null,
			etag: '',
			updated_at: 0,
			expires_at: 3000,
		});

		vi.setSystemTime(new Date(1000000));

		expect(cacheEntry.age).toBe(1000);
	});

	test('cacheEntry.toResponse()', async () => {
		const cacheEntry = new CacheEntry({
			id: '1',
			url: 'https://blog.cloudflare.com',
			url_search: '',
			request_headers: '{}',
			response_status: 200,
			response_status_text: 'OK',
			response_headers: '{"x-foo": "bar"}',
			response_body: 'body',
			etag: 'etag',
			updated_at: 0,
			expires_at: 3000,
		});

		vi.setSystemTime(new Date(1000000));

		const response = cacheEntry.toResponse();
		expect(response.status).toBe(200);
		expect(response.statusText).toBe('OK');
		expect(response.headers.get('Age')).toBe('1000');
		expect(response.headers.get('Etag')).toBe('etag');
		expect(response.headers.get('X-Foo')).toBe('bar');
		expect(await response.text()).toBe('body');
	});

	test('cacheEntry.toNotModifiedResponse()', () => {
		const cacheEntry = new CacheEntry({
			id: '1',
			url: 'https://blog.cloudflare.com',
			url_search: '',
			request_headers: '{}',
			response_status: 200,
			response_status_text: 'OK',
			response_headers: '{}',
			response_body: 'body',
			etag: 'etag',
			updated_at: 0,
			expires_at: 3000,
		});

		vi.setSystemTime(new Date(1000000));

		const response = cacheEntry.toNotModifiedResponse();
		expect(response.status).toBe(304);
		expect(response.statusText).toBe('Not Modified');
		expect(response.headers.get('Age')).toBe('1000');
		expect(response.body).toBeNull();
	});
});
