import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../api/control.mjs';

const admin = 'only-for-tests-not-a-real-credential';
const make = (action, auth, method = 'GET') => new Request('https://example.test/api/control?action=' + action, {
  method, headers: auth ? { Authorization: 'Bearer ' + auth } : {}
});
test('Vercel health is available without exposing credentials; jobs never write', async () => {
  const handler = createHandler({ env: {}, fetchGithub: () => assert.fail('unexpected upstream request') });
  assert.deepEqual(await (await handler(make('health'))).json(), { status: 'ok', hosted: true, workerEnabled: false, configured: false });
  assert.equal((await handler(make('issues'))).status, 503);
  assert.equal((await handler(make('jobs', admin, 'POST'))).status, 405);
});
test('hosted GitHub reads require admin auth and return only assigned issue display fields', async () => {
  const calls = [];
  const handler = createHandler({
    env: { ADMIN_TOKEN: admin, GITHUB_TOKEN: 'server-only-test-token' },
    fetchGithub: async (url, opts) => {
      calls.push(url.pathname);
      assert.equal(url.origin, 'https://api.github.com');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.headers.Authorization, 'Bearer server-only-test-token');
      return Response.json(url.pathname === '/user' ? { login: 'person', email: 'private@test' } : [
        { title: 'Open issue', number: 12, html_url: 'https://github.com/owner/repo/issues/12', repository: { full_name: 'owner/repo' }, body: 'private' },
        { pull_request: {} }
      ]);
    }
  });
  assert.equal((await handler(make('issues', 'incorrect'))).status, 401);
  assert.equal(calls.length, 0);
  assert.deepEqual(await (await handler(make('me', admin))).json(), { login: 'person' });
  const rsp = await handler(make('issues', admin));
  assert.match(rsp.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await rsp.json(), [{ title: 'Open issue', number: 12, html_url: 'https://github.com/owner/repo/issues/12', repository: { full_name: 'owner/repo' } }]);
  assert.equal((await handler(make('jobs', admin))).status, 501);
  assert.deepEqual(calls, ['/user', '/issues']);
});
