export type MaxAgeDirective = {
	'max-age': number | undefined;
};

export type MaxStaleDirective = {
	'max-stale': number | undefined;
};

export type MinFreshDirective = {
	'min-fresh': number | undefined;
};

export type StaleWhileRevalidateDirective = {
	'stale-while-revalidate': number | undefined;
};

export type NoCacheDirective = {
	'no-cache': boolean | undefined;
};

export type NoStoreDirective = {
	'no-store': boolean | undefined;
};

export type MustRevalidateDirective = {
	'must-revalidate': boolean | undefined;
};

export type CacheDirectives = MaxAgeDirective &
	MaxStaleDirective &
	MinFreshDirective &
	StaleWhileRevalidateDirective &
	NoCacheDirective &
	NoStoreDirective &
	MustRevalidateDirective;

export function parseCacheControl(value: string | null) {
	const directives: CacheDirectives = {
		'max-age': undefined,
		'max-stale': undefined,
		'min-fresh': undefined,
		'stale-while-revalidate': undefined,
		'no-cache': undefined,
		'no-store': undefined,
		'must-revalidate': undefined,
	};

	const rawDirectives = (value ?? '').toLowerCase().split(/\s*,\s*/);
	rawDirectives.reduce((memo, value) => {
		const [directive, argument] = value.split('=');
		switch (directive) {
			case 'max-age':
			case 'max-stale':
			case 'min-fresh':
			case 'stale-while-revalidate':
				memo[directive] = parseInt(argument, 10);
				break;
			case 'no-cache':
			case 'no-store':
			case 'must-revalidate':
				memo[directive] = true;
				break;
			default:
				break;
		}

		return memo;
	}, directives);

	return directives;
}
