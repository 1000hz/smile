export function isSameOrigin(url1: string, url2: string) {
	return new URL(url1).origin === new URL(url2).origin;
}

export function getHierarchyPaths(pathname: string) {
	const paths = ['/'];
	const parts = pathname.split('/').filter(Boolean);

	let current = '';
	for (const part of parts) {
		current += '/' + part;
		paths.push(current);
	}

	return paths;
}
