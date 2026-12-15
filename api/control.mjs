import { createHash, timingSafeEqual } from 'node:crypto';
import { collectPages } from '../packages/core/src/github-pagination.mjs';

const info = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (data, status = 200, extra = {}) => Response.json(data, { status, headers: { ...info, ...extra } });
const hash = value => createHash('sha256').update(value).digest();

export function createHandler({ env = process.env, fetchGithub = fetch } = {}) {
  return async function handle(request) {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const configured = Boolean(env.ADMIN_TOKEN?.length >= 24 && env.GITHUB_TOKEN);
    if (request.method !== 'GET') return json({ error: 'This deployment is read-only.' }, 405, { Allow: 'GET' });
    if (action === 'health') return json({ status: 'ok', workerEnabled: false, hosted: true, configured });
    if (!configured) return json({ error: 'GitHub access has not been configured on this deployment.' }, 503);
    const match = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i);
    if (!match || !timingSafeEqual(hash(match[1]), hash(env.ADMIN_TOKEN))) return json({ error: 'Unauthorized' }, 401);
    const gh = async path => {
      const destination = new URL(path, 'https://api.github.com');
      if (destination.origin !== 'https://api.github.com' || !['/issues', '/user'].includes(destination.pathname)) {
        throw new Error('Unexpected GitHub endpoint');
      }
      const result = await fetchGithub(destination, {
        headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(7000), redirect: 'error'
      });
      if (!result.ok) throw new Error('GitHub request failed');
      return { items: await result.json(), link: result.headers.get('link') || '' };
    };
    try {
      if (action === 'me') {
        const { items } = await gh('/user');
        if (typeof items?.login !== 'string') throw new Error('Invalid GitHub account response');
        return json({ login: items.login });
      }
      if (action === 'issues') {
        const result = await collectPages(gh, '/issues?filter=assigned&state=open&per_page=100', 3);
        return json(result.items.filter(issue => !issue.pull_request).map(issue => ({
          title: issue.title, number: issue.number, html_url: issue.html_url,
          repository: { full_name: issue.repository?.full_name }
        })), 200, { 'X-Dripforge-Truncated': String(result.truncated) });
      }
      if (action === 'jobs') return json({ error: 'Job history is not connected to this Vercel deployment.' }, 501);
      return json({ error: 'Not found' }, 404);
    } catch {
      return json({ error: 'GitHub could not be reached with this server configuration.' }, 502);
    }
  };
}
export default { fetch: createHandler() };
