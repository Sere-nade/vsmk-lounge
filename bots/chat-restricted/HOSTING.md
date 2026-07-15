# Hosting Guide

## Recommended: Railway

Railway is the easiest option for this bot because it can run a long-lived Node process, stores your token as a secret variable, and can host multiple bot services in one workspace/project.

### What to upload

Upload this whole `bot` folder to a private GitHub repository.

Do not upload `.env`. It is ignored by `.gitignore`, and the real bot token should stay private.

### Railway steps

1. Create a Railway account and upgrade to the Hobby plan.
2. Create a new project.
3. Choose Deploy from GitHub repo.
4. Select the private repository for this bot.
5. In the service Variables tab, add the same settings from your local `.env`:
   - `DISCORD_BOT_TOKEN`
   - `CHAT_RESTRICTED_ROLE_ID`
   - `CHAT_RESTRICTED_ROLE_NAME`
   - `CHAT_RESTRICTED_MUTED_ROLE_ID`
   - `CHAT_RESTRICTED_MUTED_ROLE_NAME`
   - `CHAT_RESTRICTED_ALLOWED_WORDS`
   - `CHAT_RESTRICTED_MUTE_SECONDS`
   - `CHAT_RESTRICTED_DELETE_INVALID_MESSAGE`
   - `CHAT_RESTRICTED_NOTIFY_CHANNEL`
6. Deploy the service.
7. Open the deploy logs and look for `Chat restriction bot logged in`.

### Hosting multiple bots on Railway

Use one Railway service per bot. Each service can use the same code but should have its own environment variables, especially a different `DISCORD_BOT_TOKEN`.

For example:

- Service 1: `chat-restricted-bot`
- Service 2: `staff-helper-bot`
- Service 3: `mogi-tools-bot`

## Cheaper for many bots: VPS

A VPS is usually cheaper once you have several bots, but it is more technical. DigitalOcean, Hetzner, Linode/Akamai, and Vultr are common choices.

For a VPS, use this project with either Docker or PM2. The included files are:

- `Dockerfile` for Docker-style hosts
- `ecosystem.config.cjs` for PM2 on a Linux server

A small 1 GB RAM server is usually enough for a few simple Discord bots. Use 2 GB RAM if you plan to run several bots or want more breathing room.