import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient, publish } from '../src/publish.js';

function fakeApi({ branch, paths = [], tree = 'old' }) {
  const calls = [];
  const api = async (method, path, body) => {
    calls.push({ method, path, body });
    if (method === 'POST') return { sha: path.endsWith('/trees') ? 'new' : 'commit' };
    if (method === 'PATCH') return {};
    if (path.includes('/git/ref/')) return branch ? { object: { sha: 'head' } } : null;
    if (path.includes('/git/commits/')) return { tree: { sha: tree } };
    if (path.includes('/git/trees/')) return { tree: paths.map((p) => ({ path: p })) };
    return { default_branch: 'main' };
  };
  return { api, calls };
}
const options = { repository: 'octocat/octocat', branch: 'print-my-year', files: { 'light.svg': 'a', 'dark.svg': 'b' }, message: 'Print' };

test('creates the branch with a single commit without parents', async () => {
  const { api, calls } = fakeApi({ branch: false });
  assert.equal(await publish({ api, ...options }), true);
  assert.deepEqual(calls.find(({ path }) => path.endsWith('/git/commits')).body, { message: 'Print', tree: 'new', parents: [] });
  assert.deepEqual(calls.at(-1).body, { ref: 'refs/heads/print-my-year', sha: 'commit' });
});

test('replaces its own branch, and leaves it alone when nothing changed', async () => {
  const existing = fakeApi({ branch: true, paths: ['light.svg', 'dark.svg'] });
  assert.equal(await publish({ api: existing.api, ...options }), true);
  assert.equal(existing.calls.at(-1).method, 'PATCH');
  const same = fakeApi({ branch: true, paths: ['light.svg', 'dark.svg'], tree: 'new' });
  assert.equal(await publish({ api: same.api, ...options }), false);
});

test('never overwrites the default branch or a branch with other files', async () => {
  const { api, calls } = fakeApi({ branch: true, paths: ['light.svg', 'thesis.tex'] });
  await assert.rejects(publish({ api, ...options, branch: 'main' }), /default branch/);
  await assert.rejects(publish({ api, ...options }), /other files \(thesis\.tex\)/);
  assert.ok(calls.every(({ method }) => method === 'GET'));
});

test('a read-only token gets a useful hint', async () => {
  const api = createClient({ token: 'x', fetch: async () => new Response('{}', { status: 403 }) });
  await assert.rejects(api('POST', '/x', {}), /contents: write/);
});
