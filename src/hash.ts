export async function SHA256(body: ArrayBuffer | string) {
	if (typeof body === 'string') {
		body = new TextEncoder().encode(body).buffer as ArrayBuffer;
	}

	const digest = await crypto.subtle.digest('SHA-256', body);
	return Array.from(new Uint8Array(digest))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}
