import { DurableObject } from 'cloudflare:workers';

type Env = unknown;

export class Smile extends DurableObject {
	static DEFAULT_CACHE_CONTROL = 'max-age=60, stale-while-revalidate=3600'; // fresh for 1 minute, revalidate for 1 hour
	static KEEP_ALIVE = 3600000; // 1 hour (ms)

	sql: SqlStorage;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.sql = ctx.storage.sql;

		this.sql.exec(`
      CREATE TABLE IF NOT EXISTS cache_entries (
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
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_url ON cache_entries (url, url_search);
      CREATE INDEX IF NOT EXISTS idx_etags ON cache_entries (etag);
    `);
	}

	async fetch(request: Request) {
		this.ctx.storage.setAlarm(Date.now() + Smile.KEEP_ALIVE);

		if (request.method === 'GET') {
			return fetch(request);
		} else {
			return fetch(request);
		}
	}

	/**
	 * Handles cache eviction of expired entries and Durable Object shutdown
	 */
	async alarm() {
		this.sql.exec(`DELETE FROM cache_entries WHERE expires_at < datetime('now');`);

		if (this.size() === 0) {
			// Allow the Durable Object instance to be fully shut down
			this.ctx.storage.deleteAll();
		}
	}

	/**
	 * Returns the number of entries currently stored in the cache
	 */
	size() {
		return this.sql.exec(`SELECT COUNT(*) from cache_entries;`).toArray()[0]['COUNT(*)'] as number;
	}
}
