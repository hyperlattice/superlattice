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

## Create and invite the Discord bot

1. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application and copy its Application ID to `DISCORD_CLIENT_ID`.
2. Open **Bot** and copy the bot token to `DISCORD_BOT_TOKEN`. Leave privileged intents disabled and the **Interactions Endpoint URL** empty. The bot receives events over the Discord Gateway.
3. Install it with the `bot` and `applications.commands` scopes. Grant **View Channel**, **Send Messages**, **Embed Links**, and **Read Message History** in the submissions channel.
4. Enable **Developer Mode** under **Settings → Advanced** in Discord. Right-click the destination text channel and choose **Copy Channel ID** for `DISCORD_CHANNEL_ID`. To register commands in that server, set `DISCORD_GUILD_ID` using **Copy Server ID**.
5. For private repositories, set `GITHUB_TOKEN` to a fine-grained GitHub token with **Issues** and **Pull requests** read permissions on those repositories. The bot uses it to identify the original author.

## Configure and start

```sh
git clone https://github.com/hyperlattice/superlattice.git
cd superlattice
cp .env.example .env
chmod 600 .env
nano .env
sudo docker compose build
sudo docker compose run --rm --no-deps discordbot npm run deploy-commands
sudo docker compose up -d
sudo docker compose logs --tail=100
```

Try `/submit pr` and `/submit issue` in the destination server. Check that each message appears in the configured channel, that the **Approve** and **Acknowledge** buttons record a click, and that a mapped GitHub author receives a ping. Allow members to create and participate in public threads in that channel if they need threaded discussion.

If the commands are missing, check the installation scopes and server ID, verify that members can use application commands, then rerun registration. Global commands can take time to propagate. If startup fails, check the application credentials, channel ID, bot membership, and channel permissions in Discord.

## Upgrade from the GitHub webhook receiver

Keep the existing Discord credentials and destination channel. Grant the bot **Read Message History**, then rebuild and register the commands again in the same scope to remove the old slash commands.

Remove the organization webhook that points to this bot. If the old bot was the only service using its public tunnel, remove that tunnel as well. The new container uses outbound Discord and GitHub connections. Compose no longer mounts the old `deliveries` volume. It remains on disk unless separately removed, and any pending automatic alerts there stay unsent.

After changing `.env`, recreate the container with `sudo docker compose up -d --force-recreate`. A restart alone uses the old environment.
