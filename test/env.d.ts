export interface Env {
	SMILE: DurableObjectNamespace<import('./src/index').Smile>;
}

declare module 'cloudflare:test' {
	interface ProvidedEnv extends Env {}
}
