import { ChannelType, PermissionFlagsBits } from 'discord.js';

export async function fetchSubmissionChannel(client, config) {
  const channel = await client.channels.fetch(config.channelId);
  if (channel?.type !== ChannelType.GuildText) {
    throw new Error('DISCORD_CHANNEL_ID must identify a server text channel.');
  }
  if (config.guildId && channel.guildId !== config.guildId) {
    throw new Error('The submissions channel is outside DISCORD_GUILD_ID.');
  }
  const permissions = channel.permissionsFor(client.user);
  if (!permissions?.has([
    PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory,
  ])) {
    throw new Error('The submissions channel requires View Channel, Send Messages, Embed Links, and Read Message History.');
  }
  return channel;
}
