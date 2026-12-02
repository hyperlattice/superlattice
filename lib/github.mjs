const discordIdsByLogin = new Map([
  ['richardliuu', '1282875421029040169'],
  ['misplacedorange', '461853034016931841'],
  ['crackle2k', '790197280522502166'],
]);

export function parseGitHubSubmission(value, kind, organization) {
  const url = URL.parse(value.trim());
  if (url?.origin !== 'https://github.com' || url.username || url.password) return;

  const match = url.pathname.match(/^\/([\w-]+)\/([\w.-]+)\/(pull|issues)\/([1-9]\d*)\/?$/);
  const type = kind === 'pr' ? 'pull' : 'issues';
  if (match?.[1].toLowerCase() !== organization.toLowerCase() || match[3] !== type) return;

  const [, owner, repo, , number] = match;
  const resource = kind === 'pr' ? 'pulls' : 'issues';
  return { link: url.href, apiUrl: `https://api.github.com/repos/${owner}/${repo}/${resource}/${number}` };
}

export async function fetchGitHubSubmission(apiUrl, { kind, token }) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(apiUrl, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (response.status === 404) return;
  if (!response.ok) throw new Error('GitHub lookup failed.');

  const item = await response.json();
  if (kind === 'issue' && item.pull_request) return;
  const login = item.user?.login;
  return { authorDiscordId: discordIdsByLogin.get(login?.toLowerCase()) };
}
