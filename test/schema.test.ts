import { describe, expect, it } from 'vitest';
import { env, runInDurableObject } from 'cloudflare:test';

describe('schema', () => {
	it('currently looks like this', async () => {
		const stub = env.SMILE.get(env.SMILE.newUniqueId());
		await runInDurableObject(stub, async (instance, state) => {
			expect(
				Array.from(
					state.storage.sql.exec(`SELECT name, sql FROM sqlite_master WHERE type = 'table' OR type = 'index' AND name != '_cf_KV'`)
				)
			).toMatchInlineSnapshot(`
				[
				  {
				    "name": "cache_entries",
				    "sql": "CREATE TABLE cache_entries (
				        id INTEGER PRIMARY KEY NOT NULL,
				        url TEXT NOT NULL, -- exclusive of query string
				        url_search TEXT NOT NULL, -- the query string of the request URL, e.g. "?foo=bar&baz=quux"
				        vary_key TEXT, -- SHA-256 digest of any request header key-value pairs listed in the Vary response header
				        request_headers TEXT NOT NULL, -- JSON-stringified representation of the request headers
				        response_status INTEGER NOT NULL,
				        response_status_text TEXT NOT NULL,
				        response_headers TEXT NOT NULL, -- JSON-stringified representation of the response headers
				        response_body BLOB,
				        etag TEXT NOT NULL,
				        updated_at DATETIME NOT NULL, -- timestamp of when the response was last updated (as determined by the \`Date\` header on the response)
				        expires_at DATETIME NOT NULL -- timestamp of when the response is destined to become unusable
				      )",
				  },
				  {
				    "name": "idx_url",
				    "sql": "CREATE UNIQUE INDEX idx_url ON cache_entries (url, url_search, vary_key)",
				  },
				]
			`);
		});
	});
});
