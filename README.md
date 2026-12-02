# Superlattice

Superlattice collects GitHub PRs and issues in a Discord channel for teammates to review.

- Run `/submit pr` with a PR link, or `/submit issue` with an issue link. Both commands accept an optional Loom share link, context, and one Discord user to CC.
- The bot looks up the original author on GitHub and pings their mapped Discord account, plus any CC. An author without a mapping gets no automatic ping. The submitter gets a private link to the Discord post.
- Use **Approve** on a PR or **Acknowledge** on an issue. The post records the first person who clicks, then disables the button. These actions update the Discord post only. Use a Discord thread on the post for discussion.

## Setup

Use Node.js 24 and a Discord application installed with the `bot` and `applications.commands` scopes. In the submission channel, give the bot **View Channel**, **Send Messages**, **Embed Links**, and **Read Message History**. Leave the application's **Interactions Endpoint URL** empty to use the Discord Gateway.

```sh
npm ci
cp .env.example .env
chmod 600 .env
# Fill in .env before running the following commands.
npm run deploy-commands
npm start
```

| Variable | Meaning |
| --- | --- |
| `DISCORD_BOT_TOKEN` | Required bot token from the Discord Developer Portal |
| `DISCORD_CLIENT_ID` | Required Discord application ID |
| `DISCORD_CHANNEL_ID` | Required destination text channel. Submissions are accepted from its server |
| `DISCORD_GUILD_ID` | Optional server ID for guild-scoped command registration. Leave blank for global registration |
| `GITHUB_ORGANIZATION` | Organization for submitted GitHub links, defaults to `hyperlattice` |
| `GITHUB_TOKEN` | Required for private repositories. Use a fine-grained token with **Issues** and **Pull requests** read permissions for the repositories the bot handles |

Keep `.env` private. The GitHub-to-Discord author mappings are in [lib/github.mjs](lib/github.mjs).

`npm run deploy-commands` replaces this application's commands in the selected scope. Rerun it after updating the command definitions. If moving between guild and global registration, run `npm run deploy-commands -- --clear` with the old scope first.

For Docker, Discord setup, and migration from the previous GitHub webhook receiver, see the [Raspberry Pi guide](docs/raspberry-pi.md).

## Testing

Run `npm test` to check command registration, author lookup and pings, link validation, and button handling with mocked Discord and GitHub interactions.
