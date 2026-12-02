# Superlattice

Superlattice posts a Discord ping when a Hyperlattice pull request requests a reviewer or a new GitHub issue has an assignee.

- On PR open, the bot pings the requested reviewers. It also handles GitHub's separate review-request event so reviewers added after the PR opens receive a ping.
- On issue open, the bot pings the issue's assignees. GitHub has review requests for PRs and assignees for issues.
- The bot pings mapped Discord users once per PR or issue and includes a link to GitHub. Add GitHub-to-Discord mappings in [lib/github.mjs](lib/github.mjs).

## Setup

Use Node.js 24 and a Discord application installed with the `bot` scope. Give it **View Channel** and **Send Messages** in the destination channel.

```sh
npm ci
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
# Set the Discord credentials, destination channel, and generated webhook secret in .env.
npm start
```

Create an organization webhook with the **Issues** and **Pull requests** events. Set its public HTTPS URL to `https://YOUR-HOST/github/webhook`, its content type to `application/json`, and its secret to `GITHUB_WEBHOOK_SECRET`. The [Raspberry Pi guide](docs/raspberry-pi.md) covers Docker and the public endpoint.

Set `GITHUB_TOKEN` to a token with organization **Members** read access if you request GitHub teams as reviewers. Direct review requests and issue assignments use the signed webhook payload. Notifications include only users with Discord mappings.

If you installed the previous commands, run `npm run clear-commands` with the same application and guild scope you used to register them.

Run `npm test` to verify notification routing, deduplication, webhook verification, and delivery retries.
