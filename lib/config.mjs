function required(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function snowflake(env, name, optional = false) {
  if (optional && !env[name]?.trim()) return undefined;
  const value = required(env, name);
  if (!/^[1-9]\d{16,19}$/.test(value) || BigInt(value) > 18446744073709551615n) {
    throw new Error(`${name} must be a Discord snowflake ID.`);
  }
  return value;
}

export function readDiscordConfig(env = process.env, { registration = false } = {}) {
  const config = {
    token: required(env, 'DISCORD_BOT_TOKEN'),
    clientId: snowflake(env, 'DISCORD_CLIENT_ID'),
    guildId: snowflake(env, 'DISCORD_GUILD_ID', true),
  };
  if (!registration) config.channelId = snowflake(env, 'DISCORD_CHANNEL_ID');
  return config;
}

export function readConfig(env = process.env) {
  const discord = readDiscordConfig(env);
  const organization = env.GITHUB_ORGANIZATION?.trim() || 'hyperlattice';
  if (!/^[a-z\d-]+$/i.test(organization) || organization.length > 39) {
    throw new Error('GITHUB_ORGANIZATION must be a GitHub organization login.');
  }
  return { ...discord, organization, githubToken: env.GITHUB_TOKEN?.trim() || undefined };
}
