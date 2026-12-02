import { MessageFlags } from 'discord.js';
import { commands } from './commands/index.mjs';
import { actions, submissionButton } from './submission.mjs';

export function createInteractionHandler(context, { logger = console } = {}) {
  const updating = new Set();
  const replyPrivately = (interaction, content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  async function completeSubmission(interaction, kind) {
    const { id } = interaction.message;
    if (updating.has(id)) {
      await replyPrivately(interaction, 'Someone is already updating this submission.');
      return;
    }
    updating.add(id);
    try {
      await interaction.deferUpdate();
      const message = await interaction.channel.messages.fetch({ message: id, force: true });
      const button = message.components.flatMap(row => row.components)
        .find(component => component.customId === interaction.customId);
      if (!button || button.disabled) {
        await interaction.followUp({ content: 'This submission has already been handled.', flags: MessageFlags.Ephemeral });
        return;
      }

      const action = actions[kind];
      await interaction.editReply({
        content: `${message.content}\n\n<@${interaction.user.id}> clicked **${action.label}**.`,
        components: [submissionButton(kind, true)],
        allowedMentions: { parse: [] },
      });
    } finally {
      updating.delete(id);
    }
  }

  return async interaction => {
    const isCommand = interaction.isChatInputCommand();
    const kind = interaction.isButton() && /^submission:(pr|issue)$/.exec(interaction.customId)?.[1];
    if (!isCommand && !kind) return;

    try {
      const targetGuildId = context.client.channels.cache.get(context.config.channelId)?.guildId;
      if (!interaction.inGuild() || interaction.guildId !== (context.config.guildId || targetGuildId)) {
        await replyPrivately(interaction, 'Use this workflow in the configured server.');
        return;
      }
      if (kind) {
        if (interaction.channelId !== context.config.channelId || interaction.message.author.id !== context.client.user.id) {
          await replyPrivately(interaction, 'Use the button on the original submission.');
          return;
        }
        await completeSubmission(interaction, kind);
        return;
      }
      const command = commands.get(interaction.commandName);
      if (!command) {
        await replyPrivately(interaction, 'Use /submit pr or /submit issue.');
        return;
      }
      await command.execute(interaction, context);
    } catch {
      // Discord errors may include request bodies and credentials.
      logger.error('Submission interaction failed. Check Discord connectivity and channel permissions.');
      const content = 'Unable to complete this action. Please try again.';
      try {
        if (isCommand && interaction.deferred) await interaction.editReply({ content });
        else if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
        else await replyPrivately(interaction, content);
      } catch {
        logger.error('Unable to send the interaction error response.');
      }
    }
  };
}
