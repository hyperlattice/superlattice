# Run Superlattice on a Raspberry Pi 5

Use Raspberry Pi OS 64-bit (Debian-based) or Debian ARM64. `uname -m` should report `aarch64`. The official Node.js 24 image supports ARM64 natively; Compose selects the host architecture. No x86 emulation or additional public bot port is needed.

## Install prerequisites

If Docker Engine and its Compose plugin are already installed, skip installation and enable the services below. For a fresh supported Debian-based Pi OS installation, follow [Docker's Debian installation guide](https://docs.docker.com/engine/install/debian/). These commands configure Docker's official apt repository:

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF_DOCKER
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: ${VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF_DOCKER
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
```

Use `sudo docker` if your account does not have Docker access. Commands below use `sudo` consistently. The Pi must remain powered and have internet access for continuous operation.

## Configure Discord and start the bot

1. Create a Discord application in the [Discord Developer Portal](https://discord.com/developers/applications) and put its Application ID and bot token in `DISCORD_CLIENT_ID` and `DISCORD_BOT_TOKEN`.
2. Install the bot in your server with the `bot` scope. Give it **View Channel** and **Send Messages** in the destination channel. Leave privileged intents disabled.
3. Enable Developer Mode in Discord, then copy the channel ID into `DISCORD_CHANNEL_ID`. You can also set `DISCORD_GUILD_ID` to restrict the destination to that server.
4. Generate a webhook secret with `openssl rand -hex 32` and set `GITHUB_WEBHOOK_SECRET`. If GitHub teams can be requested as reviewers, set `GITHUB_TOKEN` with organization **Members** read access.

```sh
git clone https://github.com/hyperlattice/superlattice.git
cd superlattice
cp .env.example .env
chmod 600 .env
nano .env
sudo docker compose up -d --build
curl --fail http://127.0.0.1:3000/healthz
```

When upgrading from the slash-command version, clear the old commands with the same `DISCORD_GUILD_ID` setting used to install them.

```sh
sudo docker compose run --rm --no-deps discordbot npm run clear-commands
```

## Give GitHub a public HTTPS endpoint

GitHub cannot call a private LAN address or a Tailscale-only address. Use a public HTTPS reverse proxy or Tailscale Funnel. The Compose port is bound to the Pi's localhost interface so it is available to a local tunnel without opening the port on your LAN.

For Tailscale Funnel:

1. Install Tailscale on the Pi and sign in, following [Tailscale's Linux instructions](https://tailscale.com/download/linux).
2. Run:

   ```sh
   sudo tailscale funnel --bg 3000
   sudo tailscale funnel status
   ```

3. Follow any prompts to enable HTTPS and Funnel for your tailnet. Copy the public HTTPS URL shown by Tailscale, such as `https://your-pi.your-tailnet.ts.net`.
4. From a different device, confirm that `https://your-pi.your-tailnet.ts.net/healthz` returns `ok`.

The `--bg` option keeps Funnel configured in the background and resumes after a restart. Keep the Pi's Tailscale service running. Funnel makes the endpoint public; GitHub signatures protect webhook submissions. See [Funnel requirements](https://tailscale.com/docs/features/tailscale-funnel) and [the Funnel command reference](https://tailscale.com/docs/reference/tailscale-cli/funnel).

If you already have a domain and HTTPS reverse proxy, forward `/github/webhook` to `http://127.0.0.1:3000/github/webhook` and preserve the raw body and GitHub headers. Do not put a login page in front of that path.

## Create one organization webhook

Open [Hyperlattice organization webhook settings](https://github.com/organizations/hyperlattice/settings/hooks), then select **Add webhook**. You must be an organization owner.

| Setting | Value |
| --- | --- |
| Payload URL | `https://YOUR-PUBLIC-HOST/github/webhook` |
| Content type | `application/json` |
| Secret | The exact `GITHUB_WEBHOOK_SECRET` from the Pi's `.env` |
| SSL verification | Enable |
| Events | Select individual events: **Issues** and **Pull requests** |
| Active | Checked |

Create the webhook in the organization settings, not an individual repository. It covers all repositories owned by Hyperlattice, including private repositories and repositories created later. The receiver uses repository-owner checks, so transferred-out repositories are rejected.

GitHub calls the Pi at `/github/webhook`; the Pi queues notifications and sends them through the Discord bot account.

## Verify delivery

1. Open the organization webhook's **Recent Deliveries** and confirm the signed `ping` returns `pong`.
2. Open a PR and request a mapped reviewer. Open an issue with a mapped assignee. Check the destination channel for a ping with the corresponding GitHub link.
3. If delivery fails, check the webhook response and `sudo docker compose logs --tail=100`. A team lookup failure returns HTTP 503. Check the token's organization membership access and redeliver the webhook after fixing it.

The bot retries queued Discord messages. After fixing a persistent delivery failure, requeue failed messages with:

```sh
sudo docker compose exec discordbot node server.mjs --retry-failed
```

Keep the `deliveries` volume to retain queued notifications and per-user deduplication. The queue uses `reviewer-notifications.sqlite`, so alerts queued by the earlier generic webhook bot are not replayed. After changing `.env`, run `sudo docker compose up -d --force-recreate`.
