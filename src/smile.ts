import { DurableObject } from 'cloudflare:workers';
import { parseCacheControl } from './directives';
import { getHierarchyPaths, isSameOrigin } from './url';
import { CacheEntry } from './CacheEntry';
import { SHA256 } from './hash';
import { DEFAULT_MAX_AGE, DEFAULT_STALE_WHILE_REVALIDATE, KEEP_ALIVE } from './defaults';

export class Smile extends DurableObject {
	sql = this.ctx.storage.sql;
	initialized = false;

	constructor(ctx: DurableObjectState, env: unknown) {
		super(ctx, env);
		this.#migrate();
	}

	#log(...messages: string[]) {
		console.log(`[${this.ctx.id}]:`, ...messages);
	}

	#migrate() {
		return this.ctx.blockConcurrencyWhile(async () => {
			this.#log('Initializing storage.');
			this.sql.exec(`
      CREATE TABLE IF NOT EXISTS cache_entries (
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
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_url ON cache_entries (url, url_search, vary_key);
    `);
			this.initialized = true;
		});
	}

	/**
	 * Fetches a request from the origin server and caches the result
	 */
	async fetch(request: Request) {
		if (!this.initialized) {
			await this.#migrate();
		}

		this.ctx.storage.setAlarm(Date.now() + KEEP_ALIVE);

		// Only handle GET requests with caching logic
		if (request.method === 'GET') {
			return this.#handleGETRequest(request);
		}

		// For unsafe methods, forward and invalidate cache
		if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
			return this.#handleUnsafeMethod(request);
		}

		// Forward all other requests directly to origin
		return this.#fetchFromOrigin(request);
	}

	/**
	 * Handles cache eviction of expired entries and Durable Object shutdown
	 */
	async alarm() {
		const NOW = Math.floor(Date.now() / 1000);
		const cursor = this.sql.exec(`DELETE FROM cache_entries WHERE expires_at <= ?`, NOW);

		if (cursor.rowsWritten) {
			this.#log(`Evicted ${cursor.rowsWritten} expired entries.`);
		}

		if (this.size() === 0) {
			this.#log(`All cache entries evicted. Deleting all storage and preparing for shutdown.`);
			// Allow the Durable Object instance to be fully shut down
			this.initialized = false;
			await this.ctx.storage.deleteAll();
		}
	}

	/**
	 * Invalidates (and subsequently revalidates) entries in the cache
	 * @param url A URL or list of URLs to remove from the cache
	 * @returns A list of URLs whose responses were found in the cache, invalidated and subsequently revalidated from the origin server
	 */
	async invalidate(urls: string | string[]) {
		const urlArray = Array.isArray(urls) ? urls : [urls];
		const invalidated: string[] = [];

		for (const url of urlArray) {
			const entry = await this.#findCacheEntry(new Request(url));
			if (entry) {
				this.sql.exec('DELETE FROM cache_entries WHERE url = ? AND url_search = ?', entry.url, entry.url_search);

				// Revalidate
				try {
					const response = await fetch(url);
					if (response.ok) {
						await this.#storeResponse(new Request(url), response);
						invalidated.push(url);
					}
				} catch (error) {
					console.error(`Failed to revalidate ${url}:`, error);
				}
			}
		}

		return invalidated;
	}

	/**
	 * Returns the number of entries currently stored in the cache
	 */
	size() {
		return this.sql.exec(`SELECT COUNT(*) from cache_entries;`).toArray()[0]['COUNT(*)'] as number;
	}

	// This is currently a necessary workaround of an issue
	// where requests from a Durable Object to the origin get caught
	// in a request loop between the calling Worker and Durable Object.
	// We need to flag the request as coming from Smile so the Worker can
	// fetch it from the origin on behalf of the Durable Object instead of handing
	// the request off to the Durable Object again.
	// TODO: remove this when the platform supports Durable Objects requesting
	// the origin directly.
	async #fetchFromOrigin(request: Request) {
		const originRequest = new Request(request);
		originRequest.headers.append('via', 'smile');
		return fetch(originRequest);
	}

	async #handleGETRequest(request: Request) {
		const cacheEntry = await this.#findCacheEntry(request);
		if (cacheEntry?.satisfiesCacheDirectives(request)) {
			const etag = request.headers.get('If-None-Match');
			if (etag && cacheEntry.etag === etag) {
				this.#revalidate(cacheEntry);
				return cacheEntry.toNotModifiedResponse();
			}

			if (cacheEntry.isStale()) {
				this.#revalidate(cacheEntry);
			}

			return cacheEntry.toResponse();
		}

		try {
			// Fetch from origin if no cache hit
			var response = await this.#fetchFromOrigin(request);
		} catch (err) {
			// serve a stale response if the cache is disconnected from the origin server
			if (cacheEntry) {
				return cacheEntry.toResponse();
			}

			throw err;
		}

		if (response.ok) {
			this.#storeResponse(request, response);
		}

		return response;
	}

	async #handleUnsafeMethod(request: Request) {
		const response = await this.#fetchFromOrigin(request);

		if (response.ok) {
			await this.#invalidateHierarchy(request.url);

			const contentLocation = response.headers.get('Content-Location');
			if (contentLocation && isSameOrigin(contentLocation, request.url)) {
				this.#storeResponse(new Request(contentLocation), response.clone());
			}
		}

		return response;
	}

	async #findCacheEntry(request: Request) {
		const { origin, pathname, search } = new URL(request.url);

		const entries = this.sql
			.exec('SELECT * FROM cache_entries WHERE url = ? AND url_search = ? ORDER BY updated_at DESC', origin + pathname, search)
			.toArray()
			.map((record) => new CacheEntry(record));

		for (const entry of entries) {
			const varyKey = await getVaryKey(request, entry.response_headers.get('vary'));
			if (varyKey === entry.vary_key) {
				return entry;
			}
		}

		return null;
	}

	#isCacheable(response: Response) {
		// TODO: support all 2XX status codes, namely 206 Partial Content responses
		if (response.status !== 200) return false;

		if (response.headers.get('vary') === '*') return false;

		const cc = parseCacheControl(response.headers.get('cache-control'));
		if (cc['no-store']) return false;

		return true;
	}

	async #storeResponse(request: Request, response: Response) {
		if (!this.#isCacheable(response)) {
			return false;
		}

		const url = new URL(request.url);
		const responseClone = response.clone();

		const body = await responseClone.arrayBuffer();
		const etag = response.headers.get('Etag') || (await SHA256(body));
		const updatedAt = Math.floor(new Date(response.headers.get('Date') ?? Date.now()).getTime() / 1000);
		const expiresAt = this.#calculateExpiresAt(response);

		this.sql.exec(
			`
      INSERT OR REPLACE INTO cache_entries 
      (url, url_search, vary_key, request_headers, response_status, response_status_text, 
       response_headers, response_body, etag, updated_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
			url.origin + url.pathname,
			url.search,
			await getVaryKey(request, response.headers.get('vary')),
			JSON.stringify(Object.fromEntries(request.headers)),
			response.status,
			response.statusText,
			JSON.stringify(Object.fromEntries(response.headers)),
			body,
			etag,
			updatedAt,
			expiresAt
		);

		return true;
	}

	#calculateExpiresAt(response: Response) {
		const cc = parseCacheControl(response.headers.get('cache-control') || `stale-while-revalidate=${DEFAULT_STALE_WHILE_REVALIDATE}`);
		const maxAge = cc['max-age'] ?? DEFAULT_MAX_AGE;
		const swr = cc['stale-while-revalidate'] ?? 0;

		return Math.floor(Date.now() / 1000) + maxAge + swr;
	}

	#invalidateHierarchy(urlString: string) {
		const url = new URL(urlString);
		const paths = getHierarchyPaths(url.pathname);

		for (const path of paths) {
			this.sql.exec('DELETE FROM cache_entries WHERE url = ?', url.origin + path);
		}
	}

	async #revalidate(cacheEntry: CacheEntry) {
		const request = new Request(cacheEntry.url + cacheEntry.url_search, {
			headers: cacheEntry.request_headers,
		});

		try {
			const response = await this.#fetchFromOrigin(request);
			if (response.ok) {
				return await this.#storeResponse(request, response);
			}
		} catch (error) {
			console.error(`Revalidation failed for ${request.url}:`, error);
		}
	}
}

async function getVaryKey(request: Request, varyHeader: string | null) {
	if (!varyHeader) {
		return null;
	}

	if (varyHeader === '*') {
		return '*';
	}

	const variedOn = Object.fromEntries(
		varyHeader
			.toLowerCase()
			.split(/\s*,\s*/)
			.map((header) => [header, request.headers.get(header)])
	);

	return SHA256(JSON.stringify(variedOn));
}
