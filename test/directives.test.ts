import { describe, expect, test } from 'vitest';
import { parseCacheControl } from '../src/directives';

describe('parseCacheControl', () => {
	test('handles null', () => {
		expect(parseCacheControl(null)).toMatchInlineSnapshot(`
			{
			  "max-age": undefined,
			  "max-stale": undefined,
			  "min-fresh": undefined,
			  "must-revalidate": undefined,
			  "no-cache": undefined,
			  "no-store": undefined,
			  "stale-while-revalidate": undefined,
			}
		`);
	});

	test('handles empty string', () => {
		expect(parseCacheControl('')).toMatchInlineSnapshot(`
			{
			  "max-age": undefined,
			  "max-stale": undefined,
			  "min-fresh": undefined,
			  "must-revalidate": undefined,
			  "no-cache": undefined,
			  "no-store": undefined,
			  "stale-while-revalidate": undefined,
			}
		`);
	});

	test('parses known directives and ignores unknown directives', () => {
		expect(parseCacheControl('max-age=4000, stale-while-revalidate=2000, private, no-cache')).toMatchInlineSnapshot(`
			{
			  "max-age": 4000,
			  "max-stale": undefined,
			  "min-fresh": undefined,
			  "must-revalidate": undefined,
			  "no-cache": true,
			  "no-store": undefined,
			  "stale-while-revalidate": 2000,
			}
		`);
	});
});
