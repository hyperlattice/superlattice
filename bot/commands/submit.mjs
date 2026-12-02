import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { fetchGitHubSubmission, parseGitHubSubmission } from '../../lib/github.mjs';
import { fetchSubmissionChannel } from '../channel.mjs';
import { buildSubmission, loomLink } from '../submission.mjs';

export const data = new SlashCommandBuilder()
  .setName('submit')
  .setDescription('Post a GitHub pull request or issue in the submissions channel.');

for (const [kind, label] of [['pr', 'pull request'], ['issue', 'issue']]) {
  data.addSubcommand(subcommand => subcommand
    .setName(kind)
    .setDescription(`Submit a GitHub ${label}.`)
    .addStringOption(option => option.setName('link').setDescription(`GitHub ${label} URL`).setRequired(true).setMaxLength(512))
    .addStringOption(option => option.setName('loom').setDescription('Loom share URL').setMaxLength(512))
    .addStringOption(option => option.setName('context').setDescription('Anything readers should know').setMaxLength(1024))
    .addUserOption(option => option.setName('cc').setDescription('Someone else to notify')));
}

export async function execute(interaction, { client, config }) {
  const kind = interaction.options.getSubcommand();
  const submission = parseGitHubSubmission(interaction.options.getString('link', true), kind, config.organization);
  if (!submission) {
    const path = kind === 'pr' ? 'pull' : 'issues';
    await interaction.reply({
      content: `Use a link like https://github.com/${config.organization}/repo/${path}/123.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const loomInput = interaction.options.getString('loom');
  const loom = loomInput && loomLink(loomInput);
  if (loomInput && !loom) {
    await interaction.reply({
      content: 'Use a Loom share link like https://www.loom.com/share/video-id.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let item;
  try {
    item = await fetchGitHubSubmission(submission.apiUrl, { kind, token: config.githubToken });
  } catch {
    await interaction.editReply({ content: 'Unable to look up the author on GitHub right now. Please try again.' });
    return;
  }
  if (!item) {
    await interaction.editReply({ content: 'GitHub could not find this submission. Check the link and the bot’s access to the repository.' });
    return;
  }

  const channel = await fetchSubmissionChannel(client, config);
  const message = await channel.send({
    ...buildSubmission({
      kind, link: submission.link, loom,
      context: interaction.options.getString('context')?.trim(),
      ccId: interaction.options.getUser('cc')?.id,
      submitterId: interaction.user.id,
      authorDiscordId: item.authorDiscordId,
    }),
    nonce: interaction.id,
    enforceNonce: true,
  });
  await interaction.editReply({ content: `Posted your submission. <${message.url}>` });
}
