export function readNotification(event, payload) {
  const isPull = event === 'pull_request';
  const { action } = payload;
  if (action !== 'opened' && !(isPull && action === 'review_requested')) return;

  const item = isPull ? payload.pull_request : payload.issue;
  const repo = payload.repository;
  const type = isPull ? 'pull' : 'issues';
  const name = repo?.name;
  if (!Number.isSafeInteger(item?.number) || item.number < 1 ||
      typeof name !== 'string' || !/^[\w.-]+$/.test(name) || ['.', '..'].includes(name)) {
    throw new TypeError('Invalid GitHub item.');
  }
  const owner = repo.owner.login;
  const url = `https://github.com/${owner}/${name}/${type}/${item.number}`;
  const itemKey = `${repo.id ?? `${owner}/${name}`.toLowerCase()}:${type}:${item.number}`;
  const label = isPull ? 'PR review requested' : 'New issue assigned';
  if (action === 'review_requested') {
    const { requested_reviewer: user, requested_team: team } = payload;
    return { itemKey, url, label, users: user ? [user] : [], teams: team ? [team] : [] };
  }
  return {
    itemKey, url, label,
    users: isPull ? (item.requested_reviewers ?? []) : (item.assignees ?? []),
    teams: isPull ? (item.requested_teams ?? []) : [],
  };
}
