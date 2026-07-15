module.exports = {
  apps: [
    {
      name: "chat-restricted-bot",
      script: "npm",
      args: "start",
      cwd: __dirname,
      autorestart: true,
      max_memory_restart: "300M",
    },
  ],
};