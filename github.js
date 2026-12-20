// Reads and writes one JSON file in a GitHub repo through the file contents API.
// No DOM, so it runs in the page, the service worker, and Node tests (pass a fake fetch).

export const REPO = { owner: 'mattsoave', repo: 'mattsoave-todos-data', path: 'data.json', branch: 'main' };

export class GitHubError extends Error {
  constructor(kind, status, message) {
    super(message);
    this.kind = kind; // 'conflict' | 'auth' | 'access' | 'network' | 'other'
    this.status = status;
  }
}

export function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function decodeBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function url(repo) {
  return `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${repo.path}`;
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function send(fetchFn, input, init) {
  try {
    return await fetchFn(input, init);
  } catch {
    throw new GitHubError('network', 0, 'No connection to GitHub');
  }
}

async function failure(res) {
  let detail = '';
  try { detail = (await res.json()).message || ''; } catch { /* no body */ }
  if (res.status === 401) return new GitHubError('auth', 401, 'GitHub rejected the token. Check it in Settings.');
  if (res.status === 403 || res.status === 404) {
    return new GitHubError('access', res.status, `The token can't reach ${REPO.owner}/${REPO.repo}. Check that it has Contents read and write on that repo.`);
  }
  if (res.status === 409 || res.status === 422) return new GitHubError('conflict', res.status, detail || 'The file changed on GitHub');
  return new GitHubError('other', res.status, `GitHub error ${res.status}${detail ? `: ${detail}` : ''}`);
}

// Returns { data, sha }, or { data: null, sha: null } when the file doesn't exist yet.
export async function readFile({ token, repo = REPO, fetchFn = fetch }) {
  const res = await send(fetchFn, `${url(repo)}?ref=${repo.branch}`, { headers: headers(token), cache: 'no-store' });
  if (res.status === 404) {
    // 404 means either no file yet or no access to the repo. Tell them apart by reading the repo itself.
    const repoRes = await send(fetchFn, `https://api.github.com/repos/${repo.owner}/${repo.repo}`, { headers: headers(token), cache: 'no-store' });
    if (repoRes.ok) return { data: null, sha: null };
    throw await failure(repoRes);
  }
  if (!res.ok) throw await failure(res);
  const body = await res.json();
  return { data: JSON.parse(decodeBase64(body.content)), sha: body.sha };
}

// Writes the file and returns the new sha. sha is null when creating the file.
export async function writeFile({ token, data, sha, message, committer, repo = REPO, fetchFn = fetch }) {
  const body = {
    message,
    content: encodeBase64(`${JSON.stringify(data, null, 2)}\n`),
    branch: repo.branch,
    ...(sha ? { sha } : {}),
    ...(committer ? { committer } : {}),
  };
  const res = await send(fetchFn, url(repo), { method: 'PUT', headers: { ...headers(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await failure(res);
  return (await res.json()).content.sha;
}
