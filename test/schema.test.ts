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
				        url TEXT NOT NULL, -- exclusive of query string, trailing slashes removed
				        url_search TEXT NOT NULL DEFAULT "", -- the query string of the request URL, e.g. "?foo=bar&baz=quux"
				        request_headers TEXT, -- JSON-stringified representation of the request headers
				        response_status INTEGER NOT NULL,
				        response_status_text TEXT,
				        response_headers TEXT, -- JSON-stringified representation of the response headers
				        response_body BLOB,
				        etag TEXT NOT NULL UNIQUE,
				        updated_at DATETIME NOT NULL, -- timestamp of when the response was last updated (as determined by the \`Date\` header on the response)
				        expires_at DATETIME NOT NULL, -- timestamp of when the response is destined to become stale
				        last_hit_at DATETIME, -- timestamp of when the response was last read from cache
				        refresh_count INTEGER NOT NULL DEFAULT 0 -- the number of times this response has been refreshed since last being read
				      )",
				  },
				  {
				    "name": "sqlite_autoindex_cache_entries_1",
				    "sql": null,
				  },
				  {
				    "name": "idx_url",
				    "sql": "CREATE UNIQUE INDEX idx_url ON cache_entries (url, url_search)",
				  },
				  {
				    "name": "idx_etags",
				    "sql": "CREATE INDEX idx_etags ON cache_entries (etag)",
				  },
				]
			`);
		});
	});

	it('has rows', async () => {
		const stub = env.SMILE.get(env.SMILE.newUniqueId());
		await runInDurableObject(stub, async (instance, state) => {
			expect(Array.from(state.storage.sql.exec(`SELECT COUNT(*) FROM sqlite_master`))[0]['COUNT(*)']).toBe(4);
		});
	});
});
