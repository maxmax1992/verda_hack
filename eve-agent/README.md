# Founder House — Eve Agent Starter

Optional filesystem-first [Vercel Eve](https://github.com/vercel/eve) agent runtime for durable per-employee sessions.

## Quick start

```bash
cd eve-agent
bun install
bun run dev
```

Then in Founder House (press `K` in-game or edit `.env`):
- Set **Eve Base URL** to `http://127.0.0.1:3030`
- Set provider to `eve` globally or on individual employees.

Each employee in Founder House gets a persistent Eve session (`POST /eve/v1/session` + `GET /eve/v1/session/:id/stream` with `continuationToken`).
