import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ChannelType, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { readConfig, readDiscordConfig } from '../lib/config.mjs';
import { createBot, connectBot } from '../bot/client.mjs';
import { fetchSubmissionChannel } from '../bot/channel.mjs';
import { createInteractionHandler } from '../bot/interactions.mjs';
import { registerCommands } from '../bot/register.mjs';

const richard = '1282875421029040169';
const orange = '461853034016931841';
const crackle = '790197280522502166';
const cc = '523456789012345678';
const actor = '623456789012345678';
const env = {
  DISCORD_BOT_TOKEN: 'fake-secret', DISCORD_CLIENT_ID: '123456789012345678',
  DISCORD_CHANNEL_ID: '223456789012345678', DISCORD_GUILD_ID: '323456789012345678',
};
const config = readConfig(env);
const logger = { error() {}, warn() {} };

function mockClient(send) {
  const channel = {
    type: ChannelType.GuildText, guildId: config.guildId, permissionsFor: () => ({ has: () => true }), send,
  };
  const client = {
    channels: {
      fetch: async id => { assert.equal(id, config.channelId); return channel; },
      cache: new Map([[config.channelId, channel]]),
    },
    user: { id: config.clientId },
  };
  return { client, channel };
}

function mockInteraction(data = {}) {
  return {
    id: '723456789012345678', guildId: config.guildId, channelId: config.channelId, user: { id: actor }, calls: [],
    inGuild: () => true, isChatInputCommand: () => true, isButton: () => false, commandName: 'submit',
    async reply(payload) { this.calls.push(payload); this.replied = true; },
    async deferReply(payload) { this.calls.push(payload); this.deferred = true; },
    async deferUpdate() { this.deferred = true; },
    async editReply(payload) { this.calls.push(payload); },
    async followUp(payload) { this.calls.push(payload); },
    ...data,
  };
}

function commandOptions(kind, link, { loom, context, ccId } = {}) {
  const strings = { link, loom, context };
  return {
    getSubcommand: () => kind,
    getString: name => strings[name],
    getUser: () => ccId ? { id: ccId } : null,
  };
}

test('configuration validates IDs and accepts an optional GitHub token', () => {
  for (const key of ['DISCORD_BOT_TOKEN', 'DISCORD_CLIENT_ID', 'DISCORD_CHANNEL_ID']) {
    assert.throws(() => readConfig({ ...env, [key]: '' }), new RegExp(key));
  }
  for (const key of ['DISCORD_CLIENT_ID', 'DISCORD_CHANNEL_ID', 'DISCORD_GUILD_ID']) {
    assert.throws(() => readConfig({ ...env, [key]: 'bad-secret-value' }), error =>
      error.message.includes(key) && !error.message.includes('bad-secret-value'));
  }
  assert.throws(() => readConfig({ ...env, GITHUB_ORGANIZATION: 'bad/org' }), /GITHUB_ORGANIZATION/);
  assert.equal(config.githubToken, undefined);
  assert.equal(readConfig({ ...env, GITHUB_TOKEN: ' test-token ' }).githubToken, 'test-token');
  assert.equal(readConfig({ ...env, DISCORD_GUILD_ID: '' }).guildId, undefined);
  assert.equal(readDiscordConfig({ ...env, DISCORD_CHANNEL_ID: '' }, { registration: true }).clientId, config.clientId);
});

test('bot uses only Guilds intent and suppresses mentions by default', async () => {
  const client = createBot({ config }, { logger });
  assert.equal(client.options.intents.bitfield, GatewayIntentBits.Guilds);
  assert.deepEqual(client.options.allowedMentions, { parse: [], repliedUser: false });
  await client.destroy();
});

test('startup waits for ready, validates application, and bounds failed connections', async () => {
  const client = new EventEmitter();
  client.application = { id: config.clientId };
  client.login = async token => { assert.equal(token, config.token); client.emit(Events.ClientReady); };
  await connectBot(client, config);
  client.application.id = 'wrong';
  await assert.rejects(connectBot(client, config), /startup failed/);
  client.login = () => new Promise(() => {});
  await assert.rejects(connectBot(client, config, { timeoutMs: 5 }), /startup failed/);
  assert.equal(client.listenerCount(Events.ClientReady), 0);
});

test('submission channel must be a text channel in the configured server with all required permissions', async () => {
  const { client, channel } = mockClient();
  assert.equal(await fetchSubmissionChannel(client, config), channel);
  channel.type = ChannelType.PublicThread;
  await assert.rejects(fetchSubmissionChannel(client, config), /server text channel/);
  channel.type = ChannelType.GuildText;
  channel.guildId = 'other';
  await assert.rejects(fetchSubmissionChannel(client, config), /outside/);
  channel.guildId = config.guildId;
  channel.permissionsFor = () => ({ has: bits => !bits.includes(PermissionFlagsBits.ReadMessageHistory) });
  await assert.rejects(fetchSubmissionChannel(client, config), /Read Message History/);
});

test('PR command looks up the author, pings that author and CC, and confirms privately', async t => {
  const github = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/Hyperlattice/core/pulls/42');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return Response.json({ user: { login: 'richardliuu' } });
  });
  const posts = [];
  const messageUrl = `https://discord.com/channels/${config.guildId}/${config.channelId}/message`;
  const { client } = mockClient(async post => { posts.push(post); return { url: messageUrl }; });
  const handle = createInteractionHandler({ client, config: { ...config, githubToken: 'test-token' } }, { logger });
  const input = mockInteraction({ options: commandOptions('pr', ' https://github.com/Hyperlattice/core/pull/42#files ', {
    loom: 'https://www.loom.com/share/video-id', context: 'Read all changes. @everyone', ccId: cc,
  }) });

  await handle(input);
  assert.equal(github.mock.callCount(), 1);
  assert.deepEqual(input.calls, [
    { flags: MessageFlags.Ephemeral },
    { content: `Posted your submission. <${messageUrl}>` },
  ]);
  assert.equal(posts.length, 1);
  const [post] = posts;
  assert.equal(post.content, `<@${actor}> submitted a PR!\nGitHub author: <@${richard}>\nCC: <@${cc}>`);
  assert.deepEqual(post.allowedMentions, { parse: [], users: [richard, cc] });
  assert.equal(post.nonce, input.id);
  assert.equal(post.enforceNonce, true);
  assert.deepEqual(post.embeds[0].toJSON().fields, [
    { name: 'PR link', value: 'https://github.com/Hyperlattice/core/pull/42#files' },
    { name: 'Loom', value: 'https://www.loom.com/share/video-id' },
    { name: 'Other context', value: 'Read all changes. @everyone' },
  ]);
  assert.equal(post.components[0].toJSON().components[0].label, 'Approve');
});

test('issue command works with a mapped or unmapped author in the destination server', async t => {
  const authors = ['misplacedORANGE', 'Crackle2K', 'unmapped'];
  const github = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/hyperlattice/core/issues/9');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({ user: { login: authors.shift() } });
  });
  const posts = [];
  const { client } = mockClient(async post => { posts.push(post); return { url: 'https://discord.com/channels/test' }; });
  const handle = createInteractionHandler({ client, config: { ...config, guildId: undefined } }, { logger });
  const options = commandOptions('issue', 'https://github.com/hyperlattice/core/issues/9');
  await handle(mockInteraction({ options, guildId: 'another-server' }));
  await handle(mockInteraction({ options: commandOptions('issue', 'https://github.com/hyperlattice/core/issues/9', { ccId: orange }) }));
  await handle(mockInteraction({ options }));
  await handle(mockInteraction({ options }));
  assert.equal(github.mock.callCount(), 3);
  assert.equal(posts.length, 3);
  assert.deepEqual(posts[0].allowedMentions, { parse: [], users: [orange] });
  assert.deepEqual(posts[1].allowedMentions, { parse: [], users: [crackle] });
  const post = posts[2];
  assert.equal(post.content, `<@${actor}> submitted an issue!`);
  assert.deepEqual(post.allowedMentions, { parse: [], users: [] });
  assert.deepEqual(post.embeds[0].toJSON().fields, [
    { name: 'Issue link', value: 'https://github.com/hyperlattice/core/issues/9' },
  ]);
  assert.equal(post.components[0].toJSON().components[0].label, 'Acknowledge');
});

test('invalid links and failed sends get private responses', async t => {
  const github = t.mock.method(globalThis, 'fetch', async () => Response.json({ user: { login: 'unmapped' } }));
  let sendAttempts = 0;
  const { client } = mockClient(async () => { sendAttempts++; throw new Error('Discord unreachable'); });
  const handle = createInteractionHandler({ client, config }, { logger });
  const validLink = 'https://github.com/hyperlattice/core/pull/42';
  for (const link of [
    'https://github.com/hyperlattice/core/issues/42', 'https://github.com/elsewhere/core/pull/42',
    'https://github.com.attacker.test/hyperlattice/core/pull/42', 'http://github.com/hyperlattice/core/pull/42',
  ]) {
    const invalid = mockInteraction({ options: commandOptions('pr', link) });
    await handle(invalid);
    assert.equal(invalid.calls[0].flags, MessageFlags.Ephemeral);
    assert.match(invalid.calls[0].content, /Use a link/);
  }
  const invalidLoom = mockInteraction({ options: commandOptions('pr', validLink, { loom: 'https://www.loom.com/edit/video-id' }) });
  await handle(invalidLoom);
  assert.match(invalidLoom.calls[0].content, /Loom share link/);
  assert.equal(sendAttempts, 0);
  assert.equal(github.mock.callCount(), 0);

  const failed = mockInteraction({ options: commandOptions('pr', validLink) });
  await handle(failed);
  assert.equal(sendAttempts, 1);
  assert.equal(failed.calls[0].flags, MessageFlags.Ephemeral);
  assert.match(failed.calls[1].content, /Unable/);
});

test('GitHub lookup failures stop before posting and get private responses', async t => {
  const replies = [
    new Response(null, { status: 404 }),
    Response.json({ user: { login: 'richardliuu' }, pull_request: {} }),
    new Response(null, { status: 429 }),
  ];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const { client } = mockClient(async () => assert.fail('An unverified issue was posted'));
  const handle = createInteractionHandler({ client, config }, { logger });
  for (const expected of [/could not find/, /could not find/, /Unable to look up/]) {
    const item = mockInteraction({ options: commandOptions('issue', 'https://github.com/hyperlattice/core/issues/9') });
    await handle(item);
    assert.equal(item.calls[0].flags, MessageFlags.Ephemeral);
    assert.match(item.calls[1].content, expected);
  }
});

for (const [kind, label, completed] of [['pr', 'Approve', 'Approved'], ['issue', 'Acknowledge', 'Acknowledged']]) {
  test(`the ${label} button records one click across overlapping requests and restarts`, async () => {
    const { client, channel } = mockClient();
    const customId = `submission:${kind}`;
    const message = {
      id: 'message', author: client.user, content: `Submitted by <@${cc}>\nGitHub author: <@${richard}>`,
      components: [{ components: [{ customId, disabled: false }] }],
    };
    channel.messages = {
      async fetch(options) {
        assert.deepEqual(options, { message: message.id, force: true });
        return message;
      },
    };
    const click = () => mockInteraction({
      isChatInputCommand: () => false, isButton: () => true, message, channel, customId,
      async editReply(payload) {
        this.calls.push(payload);
        message.content = payload.content;
        const { disabled } = payload.components[0].toJSON().components[0];
        message.components = [{ components: [{ customId, disabled }] }];
      },
    });
    const handle = createInteractionHandler({ client, config }, { logger });
    const first = click();
    const concurrent = click();
    await Promise.all([handle(first), handle(concurrent)]);
    assert.equal(first.calls[0].content, `Submitted by <@${cc}>\nGitHub author: <@${richard}>\n\n<@${actor}> clicked **${label}**.`);
    assert.deepEqual(first.calls[0].allowedMentions, { parse: [] });
    const button = first.calls[0].components[0].toJSON().components[0];
    assert.equal(button.label, completed);
    assert.equal(button.disabled, true);
    assert.match(concurrent.calls[0].content, /already updating/);

    const stale = click();
    await createInteractionHandler({ client, config }, { logger })(stale);
    assert.match(stale.calls[0].content, /already been handled/);
    assert.equal(stale.calls[0].flags, MessageFlags.Ephemeral);
  });
}

test('registration replaces old commands with the submission command in the selected scope', async () => {
  for (const guildId of [config.guildId, undefined]) {
    const calls = [];
    const rest = { put: async (...args) => calls.push(args) };
    assert.equal(await registerCommands({ ...config, guildId }, rest), 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], guildId ? `/applications/${config.clientId}/guilds/${guildId}/commands` : `/applications/${config.clientId}/commands`);
    const [command] = calls[0][1].body;
    assert.equal(command.name, 'submit');
    assert.deepEqual(command.options.map(option => option.name), ['pr', 'issue']);
    for (const subcommand of command.options) {
      assert.deepEqual(subcommand.options.map(option => [option.name, option.required]), [
        ['link', true], ['loom', false], ['context', false], ['cc', false],
      ]);
    }
    if (!guildId) assert.deepEqual(command.contexts, [0]);
    await registerCommands({ ...config, guildId }, rest, { clear: true });
    assert.deepEqual(calls[1][1].body, []);
  }
});
