import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';

export const actions = {
  pr: { label: 'Approve', completed: 'Approved', style: ButtonStyle.Success },
  issue: { label: 'Acknowledge', completed: 'Acknowledged', style: ButtonStyle.Primary },
};

function httpsUrl(value) {
  const url = URL.parse(value.trim());
  if (url?.protocol === 'https:' && !url.username && !url.password && !url.port) return url;
}

export function loomLink(value) {
  const url = httpsUrl(value);
  if (['loom.com', 'www.loom.com'].includes(url?.hostname) && /^\/share\/[\w-]+\/?$/.test(url.pathname)) {
    return url.href;
  }
}

export function submissionButton(kind, completed = false) {
  const action = actions[kind];
  return new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId(`submission:${kind}`)
    .setLabel(completed ? action.completed : action.label)
    .setStyle(action.style)
    .setDisabled(completed));
}

export function buildSubmission({ kind, link, loom, context, ccId, submitterId, authorDiscordId }) {
  const label = kind === 'pr' ? 'PR' : 'issue';
  const embed = new EmbedBuilder().setColor(0x5865f2)
    .addFields({ name: kind === 'pr' ? 'PR link' : 'Issue link', value: link });
  if (loom) embed.addFields({ name: 'Loom', value: loom });
  if (context) embed.addFields({ name: 'Other context', value: context });

  const lines = [`<@${submitterId}> submitted ${kind === 'pr' ? 'a' : 'an'} ${label}!`];
  if (authorDiscordId) lines.push(`GitHub author: <@${authorDiscordId}>`);
  if (ccId) lines.push(`CC: <@${ccId}>`);

  return {
    content: lines.join('\n'),
    embeds: [embed],
    components: [submissionButton(kind)],
    allowedMentions: { parse: [], users: [...new Set([authorDiscordId, ccId].filter(Boolean))] },
  };
}
