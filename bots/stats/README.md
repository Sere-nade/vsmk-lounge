# VSMK Stats Bot

Discord stats bot for VSMK.

## Commands

- `/stats player:<name> ladder:<RR|CT|TT>`
- `/last10 player:<name> ladder:<RR|CT|TT>`
- `/mmr player:<name> ladder:<RR|CT|TT>`

The bot pulls live stats from the lounge website:

```text
http://localhost:3000/api/stats/player
```

## Setup

1. Copy `env.example` to `.env`.
2. Fill in the Discord bot token and guild ID.
3. Run:

```bash
npm install
npm run start
```

## Railway

Use this start command:

```text
npm run start
```

Add every `.env` value in Railway Variables. Do not upload `.env`.
