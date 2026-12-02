import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReceiver } from '../lib/receiver.mjs';
import { DeliveryStore } from '../lib/deliveries.mjs';

const secret = 's'.repeat(32);
const repository = { id: 123, name: 'core', owner: { login: 'Hyperlattice' } };
const richard = { login: 'richardliuu' };
const orange = { login: 'MISPLACEDORANGE' };
const crackle = { login: 'Crackle2K' };
const unmapped = { login: 'unknown' };
const richardId = '1282875421029040169';
const orangeId = '461853034016931841';
const crackleId = '790197280522502166';
const logger = { error() {} };

function pull(action, reviewers = [], extra = {}) {
  return {
    action, repository, pull_request: { number: 20, user: richard, requested_reviewers: reviewers },
    ...extra,
  };
}

async function setup(t, options = {}) {
  const store = new DeliveryStore(':memory:');
  const server = createReceiver({ secret, organization: 'hyperlattice', store, logger, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  let sequence = 0;
  return {
    base, store,
    async post(payload, { event = 'pull_request', id = `test-${++sequence}`, key = secret } = {}) {
      const body = JSON.stringify(payload);
      return fetch(base + '/github/webhook', {
        method: 'POST', body,
        headers: {
          'content-type': 'application/json', 'x-github-event': event, 'x-github-delivery': id,
          'x-hub-signature-256': 'sha256=' + createHmac('sha256', key).update(body).digest('hex'),
        },
      });
    },
  };
}

async function drain(store) {
  const messages = [];
  while (await store.deliverOne(async message => { messages.push(message); })) {}
  return messages;
}

test('PR opening pings all mapped requested reviewers and suppresses duplicate requests', async t => {
  const { post, store } = await setup(t);
  const opened = pull('opened', [orange, crackle, unmapped, orange]);
  assert.equal((await post(opened, { id: 'opening' })).status, 202);
  assert.equal(await (await post(opened, { id: 'opening' })).text(), 'Already queued');
  assert.equal(await (await post(pull('review_requested', [orange, crackle], { requested_reviewer: crackle }))).text(), 'Already queued');
  const [message, duplicate] = await drain(store);
  assert.equal(duplicate, undefined);
  assert.deepEqual(message.users, [orangeId, crackleId]);
  assert.equal(message.content, `<@${orangeId}> <@${crackleId}> PR review requested · <https://github.com/Hyperlattice/core/pull/20>`);
});

test('a later or out-of-order PR request pings only the newly requested reviewer', async t => {
  const { post, store } = await setup(t);
  assert.equal((await post(pull('review_requested', [orange], { requested_reviewer: orange }))).status, 202);
  assert.equal((await post(pull('opened', [orange, crackle]))).status, 202);
  assert.equal((await post(pull('review_requested', [orange, crackle, richard], { requested_reviewer: richard }))).status, 202);
  assert.deepEqual((await drain(store)).map(message => message.users[0]).sort(), [orangeId, crackleId, richardId].sort());
});

test('new issues ping mapped assignees while unassigned issues and unrelated actions stay quiet', async t => {
  const { post, store } = await setup(t);
  const issue = { number: 19, user: richard, assignees: [crackle, orange] };
  const sendIssue = (action, item = issue) => post({ action, repository, issue: item }, { event: 'issues' });
  assert.equal((await sendIssue('opened')).status, 202);
  assert.equal((await sendIssue('opened', { ...issue, number: 21, assignees: [] })).status, 204);
  assert.equal((await sendIssue('assigned')).status, 204);
  assert.equal((await post(pull('synchronize', [orange]))).status, 204);
  assert.equal((await post(pull('opened', [unmapped]))).status, 204);
  const [message, other] = await drain(store);
  assert.equal(other, undefined);
  assert.deepEqual(message.users, [crackleId, orangeId]);
  assert.equal(message.content, `<@${crackleId}> <@${orangeId}> New issue assigned · <https://github.com/Hyperlattice/core/issues/19>`);
});

test('team requests resolve mapped members across pages and deduplicate direct reviewers', async t => {
  const { post, store } = await setup(t, { githubToken: 'test-token' });
  const realFetch = globalThis.fetch;
  const pages = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (typeof url === 'string') return realFetch(url, options);
    assert.equal(url.origin + url.pathname, 'https://api.github.com/orgs/hyperlattice/teams/core/members');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const page = url.searchParams.get('page');
    pages.push(page);
    return page === '1'
      ? Response.json([orange, richard, unmapped], { headers: { link: '<https://api.github.com/...>; rel="next"' } })
      : Response.json([crackle]);
  });
  const action = pull('opened', [orange]);
  action.pull_request.requested_teams = [{ slug: 'core' }];
  assert.equal((await post(action)).status, 202);
  assert.deepEqual(pages, ['1', '2']);
  const [message] = await drain(store);
  assert.deepEqual(message.users, [orangeId, richardId, crackleId]);
});

test('receiver verifies signatures, filters organizations and acknowledges GitHub handshake', async t => {
  const { post, base, store } = await setup(t);
  assert.equal(await (await fetch(base + '/healthz')).text(), 'ok');
  assert.equal((await post(pull('opened', [orange]), { key: 'wrong' })).status, 401);
  const foreign = { ...repository, owner: { login: 'other' } };
  assert.equal((await post(pull('opened', [orange], { repository: foreign }))).status, 403);
  assert.equal(await (await post({ zen: 'test' }, { event: 'ping' })).text(), 'pong');
  assert.equal((await post(pull('review_requested', [], { requested_team: { slug: 'core' } }))).status, 503);
  assert.deepEqual(await drain(store), []);
});

test('the queued notification and reviewer claim survive a restart and stable retries', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'superlattice-notify-'));
  const file = join(dir, 'queue.sqlite');
  const item = { itemKey: '123:pull:20', url: 'https://github.com/Hyperlattice/core/pull/20', label: 'PR review requested' };
  let store = new DeliveryStore(file);
  try {
    assert.equal(store.enqueue('opened', item, [richardId]), true);
    store.close();
    store = new DeliveryStore(file);
    assert.equal(store.enqueue('review-requested', item, [richardId]), false);
    const now = Date.now() + 1000;
    let attempted;
    await store.deliverOne(async message => {
      attempted = message;
      throw Object.assign(new Error('Rate limit'), { retryAfterMs: 60000 });
    }, now);
    assert.equal(await store.deliverOne(() => assert.fail('Retried before cooldown'), now + 59999), false);
    assert.equal(await store.deliverOne(async message => assert.deepEqual(message, attempted), now + 60000), true);
    assert.deepEqual(await drain(store), []);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
