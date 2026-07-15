import "dotenv/config";

import {
  Client,
  GatewayIntentBits,
  type Guild,
  type GuildMember,
  type Message,
  type Role,
} from "discord.js";

const token = requiredEnv("DISCORD_BOT_TOKEN");
const restrictedRoleId = process.env.CHAT_RESTRICTED_ROLE_ID?.trim();
const restrictedRoleName =
  process.env.CHAT_RESTRICTED_ROLE_NAME?.trim() || "Chat Restricted";
const mutedRoleId = process.env.CHAT_RESTRICTED_MUTED_ROLE_ID?.trim();
const mutedRoleName = process.env.CHAT_RESTRICTED_MUTED_ROLE_NAME?.trim() || "Muted";
const muteSeconds = parsePositiveInteger(
  process.env.CHAT_RESTRICTED_MUTE_SECONDS,
  180,
);
const deleteInvalidMessage = parseBoolean(
  process.env.CHAT_RESTRICTED_DELETE_INVALID_MESSAGE,
  true,
);
const notifyChannel = parseBoolean(
  process.env.CHAT_RESTRICTED_NOTIFY_CHANNEL,
  true,
);
const startupCheck = parseBoolean(
  process.env.CHAT_RESTRICTED_STARTUP_CHECK,
  false,
);
const allowedMessages = parseAllowedMessages(
  process.env.CHAT_RESTRICTED_ALLOWED_WORDS,
);
const scheduledUnmutes = new Map<string, NodeJS.Timeout>();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

let startupCheckTimer: NodeJS.Timeout | undefined;

client.once("ready", () => {
  console.log(
    `Chat restriction bot logged in as ${client.user?.tag ?? "unknown user"}. ` +
      `Watching role ${
        restrictedRoleId ? restrictedRoleId : `"${restrictedRoleName}"`
      }; adding muted role ${mutedRoleId ? mutedRoleId : `"${mutedRoleName}"`} ` +
      `for ${formatDuration(muteSeconds)}; ${allowedMessages.size} allowed messages.`,
  );

  if (startupCheck) {
    if (startupCheckTimer) {
      clearTimeout(startupCheckTimer);
    }
    console.log("Startup check passed.");
    void client.destroy();
    process.exit(0);
  }
});

client.on("messageCreate", async (message) => {
  if (!message.inGuild() || message.author.bot || message.webhookId) {
    return;
  }

  const member = await getMessageMember(message);
  if (!member || !hasRestrictedRole(member)) {
    return;
  }

  const result = inspectMessage(message);
  if (result.allowed) {
    return;
  }

  if (deleteInvalidMessage) {
    await message.delete().catch((error) => {
      console.warn(`Could not delete invalid message ${message.id}:`, error);
    });
  }

  const mutedRole = findMutedRole(message.guild);
  if (!mutedRole) {
    console.warn(
      `Could not mute ${member.user.tag}; no ${mutedRoleId ? "configured" : `"${mutedRoleName}"`} role was found.`,
    );
  } else {
    await addTemporaryMutedRole(
      member,
      mutedRole,
      result.reason ?? "message is not whitelisted",
    );
  }

  if (notifyChannel) {
    await sendTemporaryNotice(message, member).catch((error) => {
      console.warn(`Could not send restriction notice for ${message.id}:`, error);
    });
  }
});

client.on("error", (error) => {
  console.error("Discord client error:", error);
});

client.on("shardError", (error) => {
  console.error("Discord connection error:", error);
});

process.on("unhandledRejection", (error) => {
  console.error("Unhandled bot error:", error);
});

console.log("Starting Discord login...");
if (startupCheck) {
  startupCheckTimer = setTimeout(() => {
    console.error("Startup check timed out before Discord sent the ready event.");
    process.exit(2);
  }, 20_000);
}
client
  .login(token)
  .then(() => {
    console.log("Discord login accepted; waiting for the bot to become ready...");
  })
  .catch((error) => {
    console.error("Failed to log in Discord bot:", error);
    process.exitCode = 1;
  });

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

function inspectMessage(message: Message<true>) {
  if (message.attachments.size > 0 || message.stickers.size > 0) {
    return { allowed: false, reason: "attachments and stickers are not allowed" };
  }

  const normalized = normalizeMessageContent(message);
  if (!normalized) {
    return { allowed: false, reason: "message is empty" };
  }

  if (!allowedMessages.has(normalized)) {
    return {
      allowed: false,
      reason: `"${normalized}" is not whitelisted`,
    };
  }

  return { allowed: true };
}

function normalizeMessageContent(message: Message<true>) {
  let content = message.content.normalize("NFKC");

  for (const user of message.mentions.users.values()) {
    const mentionPattern = new RegExp(`<@!?${user.id}>`, "g");
    content = content.replace(mentionPattern, `@${user.username}`);
  }

  return normalizeAllowedEntry(content);
}

function normalizeAllowedEntry(entry: string) {
  return entry
    .normalize("NFKC")
    .replace(/[\u2019`]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function getMessageMember(message: Message<true>) {
  return (
    message.member ??
    (await message.guild.members.fetch(message.author.id).catch(() => null))
  );
}

function hasRestrictedRole(member: GuildMember) {
  if (restrictedRoleId) {
    return member.roles.cache.has(restrictedRoleId);
  }

  return member.roles.cache.some((role) => role.name === restrictedRoleName);
}

function findMutedRole(guild: Guild) {
  if (mutedRoleId) {
    return guild.roles.cache.get(mutedRoleId) ?? null;
  }

  return guild.roles.cache.find((role) => role.name === mutedRoleName) ?? null;
}

async function addTemporaryMutedRole(
  member: GuildMember,
  mutedRole: Role,
  violationReason: string,
) {
  const timerKey = `${member.guild.id}:${member.id}:${mutedRole.id}`;

  if (member.roles.cache.has(mutedRole.id)) {
    console.warn(
      `${member.user.tag} already has the ${mutedRole.name} role but could still send a non-whitelisted message. Check channel permissions for the muted role.`,
    );
    return;
  }

  const reason = `Chat Restricted whitelist violation: ${violationReason}`;
  try {
    await member.roles.add(mutedRole, reason);
  } catch (error) {
    console.warn(
      `Could not add ${mutedRole.name} role to ${member.user.tag}; check Manage Roles permission and role order.`,
      error,
    );
    return;
  }

  scheduleMutedRoleRemoval(member, mutedRole, timerKey);
}

function scheduleMutedRoleRemoval(
  member: GuildMember,
  mutedRole: Role,
  timerKey: string,
) {
  const timer = setTimeout(() => {
    scheduledUnmutes.delete(timerKey);
    void removeMutedRole(member, mutedRole);
  }, muteSeconds * 1000);

  scheduledUnmutes.set(timerKey, timer);
  console.log(
    `Scheduled ${mutedRole.name} removal for ${member.user.tag} in ${formatDuration(muteSeconds)}.`,
  );
}

async function removeMutedRole(member: GuildMember, mutedRole: Role) {
  try {
    await member.roles.remove(mutedRole, "Chat Restricted mute expired");
    console.log(`Removed ${mutedRole.name} role from ${member.user.tag}.`);
  } catch (error) {
    console.warn(
      `Could not remove ${mutedRole.name} role from ${member.user.tag}; check Manage Roles permission and bot role order.`,
      error,
    );
  }
}

async function sendTemporaryNotice(message: Message<true>, member: GuildMember) {
  const notice = await message.channel.send({
    content: `${member}, you can only use whitelisted messages while Chat Restricted. The Muted role has been added for ${formatDuration(muteSeconds)}.`,
  });

  setTimeout(() => {
    void notice.delete().catch(() => undefined);
  }, 10_000).unref();
}

function parseAllowedMessages(raw: string | undefined) {
  const messages = (raw ?? "")
    .split(/[,\n]/)
    .map(normalizeAllowedEntry)
    .filter(Boolean);

  if (messages.length === 0) {
    throw new Error(
      "CHAT_RESTRICTED_ALLOWED_WORDS must include at least one comma-separated allowed message.",
    );
  }

  return new Set(messages);
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
}

function parsePositiveInteger(raw: string | undefined, fallback: number) {
  if (!raw?.trim()) {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${raw} must be a positive integer.`);
  }

  return value;
}

function parseBoolean(raw: string | undefined, fallback: boolean) {
  if (!raw?.trim()) {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

function formatDuration(seconds: number) {
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }

  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

function shutdown() {
  console.log("Shutting down chat restriction bot.");
  for (const timer of scheduledUnmutes.values()) {
    clearTimeout(timer);
  }
  scheduledUnmutes.clear();
  void client.destroy();
}