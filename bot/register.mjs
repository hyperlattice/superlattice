import { REST, Routes } from 'discord.js';
import { readDiscordConfig } from '../lib/config.mjs';

try {
  const config = readDiscordConfig(process.env, { registration: true });
  const route = config.guildId
    ? Routes.applicationGuildCommands(config.clientId, config.guildId)
    : Routes.applicationCommands(config.clientId);
  await new REST({ version: '10', timeout: 15_000 }).setToken(config.token).put(route, { body: [] });
  console.log(`Cleared the previous commands in the ${config.guildId ? 'guild' : 'global'} scope.`);
} catch {
  console.error('Could not clear commands. Check Discord token, application ID, and guild ID.');
  process.exitCode = 1;
}
