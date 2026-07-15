# Chat Restricted Discord Bot

This bot watches members with the `Chat Restricted` role. While they have that role, each message must exactly match one of your whitelisted entries. If they type anything else, the bot deletes the message and adds the `Muted` role for 3 minutes.

## Setup

1. Create a Discord application and bot in the Discord Developer Portal.
2. Enable the bot's Message Content Intent.
3. Invite the bot with these permissions:
   - View Channels
   - Send Messages
   - Read Message History
   - Manage Messages
   - Manage Roles
4. Create/configure a `Muted` role in your Discord server so it cannot send messages in the channels you want muted.
5. Put the bot role above the `Muted` role in server role settings.
6. Copy `.env.example` to `.env` and fill in:
   - `DISCORD_BOT_TOKEN`
   - `CHAT_RESTRICTED_ROLE_ID` or `CHAT_RESTRICTED_ROLE_NAME`
   - `CHAT_RESTRICTED_MUTED_ROLE_ID` or `CHAT_RESTRICTED_MUTED_ROLE_NAME`
   - `CHAT_RESTRICTED_ALLOWED_WORDS`
   - `CHAT_RESTRICTED_MUTE_SECONDS`
7. Install dependencies:

```bash
npm install
```

8. Start the bot:

```bash
npm start
```

Or double-click `start-bot.bat`.

## Notes

- Role IDs are safer than role names because role names can be duplicated.
- The default mute duration is 180 seconds, which is 3 minutes.
- The bot only auto-removes the `Muted` role when the bot added it. If someone already has `Muted` and can still talk, the bot logs a channel-permission warning and leaves it alone.
- If the bot restarts during a 3-minute mute, that in-memory removal timer is lost and the role may need to be removed manually.
- The whitelist is exact after lowercasing and trimming extra spaces. For example, `can sub` is allowed, but `can sub please` is not.
- Discord mentions like `@MogiBot c` are normalized from Discord's internal mention format before checking.
- Attachments and stickers are rejected.