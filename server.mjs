import { readConfig } from './lib/config.mjs';
import { createBot, connectBot } from './bot/client.mjs';
import { fetchSubmissionChannel } from './bot/channel.mjs';

async function main() {
  const config = readConfig();
  const client = createBot({ config });
  const controller = new AbortController();
  let shutdown;

  const stop = () => {
    if (shutdown) return shutdown;
    controller.abort();
    shutdown = client.destroy().catch(() => {
      console.error('Unable to disconnect from Discord cleanly.');
      process.exitCode = 1;
    });
    return shutdown;
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  try {
    await connectBot(client, config, { signal: controller.signal });
    if (controller.signal.aborted) return;
    await fetchSubmissionChannel(client, config);
    if (!controller.signal.aborted) console.log('Discord bot online. Ready for /submit pr and /submit issue.');
  } catch {
    if (!controller.signal.aborted) {
      process.exitCode = 1;
      console.error('Startup failed. Check bot credentials, application and channel IDs, channel permissions, and connectivity.');
    }
    await stop();
  }
}

main().catch(error => {
  console.error(/^(DISCORD_|GITHUB_)/.test(error.message) ? error.message : 'Application failed to start.');
  process.exitCode = 1;
});
