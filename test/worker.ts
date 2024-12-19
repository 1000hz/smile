export { Smile } from '../src/smile';
import { Env } from './env';

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const sessionId = request.headers.get('x-session-id') ?? 'abc123';
		const id = env.SMILE.idFromName(sessionId);
		const smile = env.SMILE.get(id);
		return smile.fetch(request);
	},
} satisfies ExportedHandler<Env>;
