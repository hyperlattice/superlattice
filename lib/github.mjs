const discordIdsByLogin = new Map([
  ['richardliuu', '1282875421029040169'],
  ['misplacedorange', '461853034016931841'],
  ['crackle2k', '790197280522502166'],
]);

async function teamMembers(organization, team, token, signal) {
  if (!token) throw new Error('GITHUB_TOKEN is required to resolve GitHub team reviewers.');
  if (typeof team.slug !== 'string' || !/^[\w-]+$/.test(team.slug)) throw new TypeError('Invalid team slug.');

  const url = new URL(`https://api.github.com/orgs/${organization}/teams/${team.slug}/members`);
  url.searchParams.set('per_page', '100');
  const members = [];
  for (let page = 1; ; page++) {
    url.searchParams.set('page', String(page));
    const response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error('GitHub team membership lookup failed.');
    members.push(...await response.json());
    if (!response.headers.get('link')?.includes('rel="next"')) return members;
  }
}

export async function resolveReviewerIds({ users, teams }, organization, token) {
  const signal = AbortSignal.timeout(5000);
  const members = await Promise.all(teams.map(team => teamMembers(organization, team, token, signal)));
  const ids = [...users, ...members.flat()].map(user =>
    typeof user?.login === 'string' ? discordIdsByLogin.get(user.login.toLowerCase()) : undefined);
  return [...new Set(ids.filter(Boolean))];
}
