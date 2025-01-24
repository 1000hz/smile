export interface Env {
	SMILE: DurableObjectNamespace<import('../src/smile').Smile>;
}

declare module 'cloudflare:test' {
	interface ProvidedEnv extends Env {}
}
