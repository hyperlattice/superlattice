import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Events, GatewayIntentBits } from 'discord.js';
import { readConfig } from '../lib/config.mjs';
import { createBot, connectBot } from '../bot/client.mjs';
import { createMessageSender, fetchDeliveryChannel } from '../bot/delivery.mjs';

const env = {
  DISCORD_BOT_TOKEN: 'fake-token',
  DISCORD_CLIENT_ID: '123456789012345678',
  DISCORD_CHANNEL_ID: '223456789012345678',
  DISCORD_GUILD_ID: '323456789012345678',
  GITHUB_WEBHOOK_SECRET: 's'.repeat(32),
};
const config = readConfig(env);
const logger = { log() {}, error() {}, warn() {} };

test('configuration requires a webhook secret and rejects invalid Discord IDs', () => {
  assert.throws(() => readConfig({ ...env, GITHUB_WEBHOOK_SECRET: '' }), /GITHUB_WEBHOOK_SECRET/);
  assert.throws(() => readConfig({ ...env, GITHUB_WEBHOOK_SECRET: 'short' }), /32/);
  assert.throws(() => readConfig({ ...env, DISCORD_CHANNEL_ID: 'invalid' }), /DISCORD_CHANNEL_ID/);
  assert.equal(readConfig({ ...env, GITHUB_TOKEN: ' token ' }).githubToken, 'token');
});

test('Discord client starts without an interaction handler and disables mentions by default', async () => {
  const client = createBot({ logger });
  assert.equal(client.options.intents.bitfield, GatewayIntentBits.Guilds);
  assert.deepEqual(client.options.allowedMentions, { parse: [], repliedUser: false });
  assert.equal(client.listenerCount(Events.InteractionCreate), 0);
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

test('sender uses only the explicit reviewer allowlist and a stable Discord nonce', async () => {
  const id = '1282875421029040169';
  const channel = {
    guildId: config.guildId,
    isSendable: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    async send(message) {
      assert.deepEqual(message, {
        content: `<@${id}> @everyone`, nonce: 'test-nonce', enforceNonce: true,
        allowedMentions: { parse: [], users: [id], repliedUser: false },
      });
      return { id: 'receipt' };
    },
  };
  const client = {
    isReady: () => true,
    channels: { fetch: async channelId => { assert.equal(channelId, config.channelId); return channel; } },
  };
  await createMessageSender(client, config)({
    content: `<@${id}> @everyone`, nonce: 'test-nonce', users: [id], allowedMentions: { parse: ['everyone'] },
  });
  channel.guildId = 'other';
  await assert.rejects(fetchDeliveryChannel(client, config), /outside/);
});
