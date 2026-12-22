// Publishes files to a dedicated branch through the GitHub API, so the calling
// workflow needs neither a checkout nor another action. The branch only ever
// holds one commit without parents: daily prints do not grow the repository.

export function createClient({ token, apiUrl = 'https://api.github.com', fetch = globalThis.fetch }) {
  return async (method, path, body) => {
    const response = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'user-agent': 'print-my-year',
      },
      body: body && JSON.stringify(body),
    });
    if (response.status === 404 && method === 'GET') return null;
    if (response.status === 403 && method !== 'GET') {
      throw new Error('The workflow token cannot write to this repository. Add "permissions: contents: write" to the workflow.');
    }
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}: ${await response.text()}`);
    return response.json();
  };
}

/** `files` maps file names to text. Returns false when the branch is already up to date. */
export async function publish({ api, repository, branch, files, message }) {
  const root = `/repos/${repository}`;
  const info = await api('GET', root);
  if (!info) throw new Error(`Repository ${repository} not found.`);
  if (branch === info.default_branch) {
    throw new Error(`Refusing to overwrite "${branch}", the default branch of ${repository}. Choose another "branch".`);
  }

  const ref = `heads/${branch.split('/').map(encodeURIComponent).join('/')}`;
  const current = await api('GET', `${root}/git/ref/${ref}`);
  let currentTree = null;
  if (current) {
    const commit = await api('GET', `${root}/git/commits/${current.object.sha}`);
    currentTree = commit.tree.sha;
    const { tree } = await api('GET', `${root}/git/trees/${currentTree}`);
    const foreign = tree.map((entry) => entry.path).filter((path) => !(path in files));
    if (foreign.length) {
      throw new Error(`Refusing to overwrite the branch "${branch}": it holds other files (${foreign.slice(0, 3).join(', ')}). Choose another "branch".`);
    }
  }

  const tree = await api('POST', `${root}/git/trees`, {
    tree: Object.entries(files).map(([path, content]) => ({ path, content, mode: '100644', type: 'blob' })),
  });
  if (tree.sha === currentTree) return false;
  const commit = await api('POST', `${root}/git/commits`, { message, tree: tree.sha, parents: [] });
  if (current) await api('PATCH', `${root}/git/refs/${ref}`, { sha: commit.sha, force: true });
  else await api('POST', `${root}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
  return true;
}
