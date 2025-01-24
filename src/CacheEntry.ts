import { DEFAULT_MAX_AGE, DEFAULT_STALE_WHILE_REVALIDATE } from './defaults';
import { CacheDirectives, parseCacheControl } from './directives';

type CacheControl = Omit<CacheDirectives, 'max-age'> & Required<Pick<CacheDirectives, 'max-age'>>;

export class CacheEntry {
	id: string;
	url: string;
	url_search: string;
	vary_key: string | null;
	request_headers: Headers;
	response_status: number;
	response_status_text: string;
	response_headers: Headers;
	response_body: ArrayBuffer;
	etag: string;
	updated_at: number;
	expires_at: number;

	cacheControl: CacheControl;

	constructor(record: Record<string, SqlStorageValue>) {
		this.id = record.id as string;
		this.url = record.url as string;
		this.url_search = record.url_search as string;
		this.vary_key = record.vary_key as string | null;
		this.request_headers = new Headers(JSON.parse(record.request_headers as string));
		this.response_status = record.response_status as number;
		this.response_status_text = record.response_status_text as string;
		this.response_headers = new Headers(JSON.parse(record.response_headers as string));
		this.response_body = record.response_body as ArrayBuffer;
		this.etag = record.etag as string;
		this.updated_at = record.updated_at as number;
		this.expires_at = record.expires_at as number;

		this.cacheControl = parseCacheControl(
			this.response_headers.get('cache-control') || `stale-while-revalidate=${DEFAULT_STALE_WHILE_REVALIDATE}`
		);

		this.cacheControl['max-age'] ??= DEFAULT_MAX_AGE;
	}

	/**
	 * How many seconds this request has left until it becomes stale
	 */
	get fresh() {
		return this.expires_at - Math.floor(Date.now() / 1000);
	}

	/**
	 * How many seconds have elapsed since this response was generated
	 */
	get age() {
		return Math.floor(Date.now() / 1000) - this.updated_at;
	}

	matchesVaryHeader(request: Request) {
		const varyHeader = this.response_headers.get('vary');

		if (!varyHeader) {
			return true;
		}

		if (varyHeader === '*') {
			return false;
		}

		for (const header of varyHeader.toLowerCase().split(/\s*,\s*/)) {
			if (this.request_headers.get(header) !== request.headers.get(header)) {
				return false;
			}
		}

		return true;
	}

	matchesCacheDirectives(request: Request) {
		const requestCacheControl = parseCacheControl(request.headers.get('cache-control'));

		// Check no-cache
		if (requestCacheControl['no-cache'] || this.cacheControl['no-cache']) {
			return false;
		}

		// Check min-fresh
		if (requestCacheControl['min-fresh']) {
			if (this.fresh < requestCacheControl['min-fresh']) {
				return false;
			}
		}

		// Check staleness constraints
		const maxAge = requestCacheControl['max-age'] ?? this.cacheControl['max-age']!;
		const stale = this.age - maxAge;
		if (requestCacheControl['max-stale'] !== undefined) {
			if (stale > requestCacheControl['max-stale']) {
				return false;
			}
		} else if (this.cacheControl['stale-while-revalidate'] !== undefined) {
			if (stale > this.cacheControl['stale-while-revalidate']) {
				return false;
			}
		}

		// Check must-revalidate
		if (this.cacheControl['must-revalidate'] && this.age > maxAge) {
			return false;
		}

		return true;
	}

	isStale() {
		return this.age > this.cacheControl['max-age']!;
	}

	toResponse() {
		const headers = new Headers(this.response_headers);
		headers.set('Age', this.age.toString());
		headers.set('ETag', this.etag);

		return new Response(this.response_body, {
			status: this.response_status,
			statusText: this.response_status_text,
			headers,
		});
	}

	toNotModifiedResponse() {
		const headers = new Headers(this.response_headers);
		headers.set('Age', this.age.toString());

		return new Response(null, {
			status: 304,
			statusText: 'Not Modified',
			headers,
		});
	}
}
