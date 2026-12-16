# Founder House

Interactive 3D CEO office and AI agent workspace built with Three.js, React, and Bun.

Walk around a modern startup house in first-person or third-person (`V`), pin Post-it notes on the 3D Kanban whiteboard, hire AI employees into a real management hierarchy, watch them walk to the board and to each other's desks, answer escalations that climb the org chart to you, open any employee's workstation window to read their live logs and generated files, and talk nearby (`F`) or shout across the house (`G`).

## Quick start

```bash
bun install
cp .env.example .env   # optional, works out of the box in Demo mode
bun run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` and `/ws` to the Bun backend on port `3001`.

For a single-process production run:

```bash
bun run build
bun run start
```

## Controls

- `WASD` / arrow keys: walk (`Shift` to sprint, `Space` to hop)
- Drag mouse or double-click canvas: look around (`Esc` releases pointer lock)
- `V`: toggle first-person (FPS) and third-person CEO camera
- `E`: interact with the Kanban whiteboard, an employee, or their desk monitor
- `B`: open the Kanban Post-it board
- `T`: open the org chart and hire new employees
- `X`: open the CEO escalation queue
- `K`: configure Verda, OpenAI / Codex, and Eve API keys
- `F`: voice talk to the closest employee within 6m (or type in the bottom bar)
- `G`: shout across the whole house with an acoustic wave that alerts every employee

## Agent providers

You can set keys in `.env` or paste them at runtime inside the app (`K`). Runtime keys stay in backend memory and are never written to git.

1. **Verda Inference** (`https://inference.verda.com/v1`, `VERDA_INFERENCE_API_KEY`): OpenAI-compatible endpoint for models such as `deepseek-4-1-flash-1017`, `kimi-k3-1-pro`, and `glm-5-4`.
2. **OpenAI / Codex** (`https://api.openai.com/v1`, `OPENAI_API_KEY`): supports models such as `gpt-4o-mini`, `gpt-4o`, and `gpt-5-codex`. Adding an OpenAI key also enables Whisper voice transcription (`/api/audio/transcribe`) and TTS replies (`/api/audio/tts`). Without it, the browser falls back to Web Speech API.
3. **Vercel Eve** (`EVE_BASE_URL`): connects each employee to a durable Eve session (`POST /eve/v1/session` and `GET /eve/v1/session/:id/stream` with `continuationToken`). A starter Eve project lives in `eve-agent/`.
4. **Demo mode**: runs locally with zero API keys so you can test the 3D office, A* NPC pathfinding, peer talks, management escalations, and generated files in `workspace/` immediately.

## Project layout

- `shared/types.ts`: shared world state, Kanban, escalation, and WebSocket types
- `shared/houseLayout.ts`: single source of truth for rooms, doorways, desk slots, and AABB colliders
- `server/index.ts`: Bun HTTP + WebSocket server
- `server/engine.ts`: task triage, peer communication, management chain escalation, CEO steering, and shout handling
- `server/providers/`: Verda/OpenAI-compatible client, Vercel Eve session adapter, Whisper/TTS audio routes, and local Demo simulator
- `src/game/`: Three.js house builder, collision solver, grid A* pathfinder, 3D Kanban sticky notes, articulated NPCs, FPS/3rd-person player controller, and shout shockwaves
- `src/components/`: Kanban board, Employee Workstation Inspector, Org Chart & Hiring, Escalation Queue, and Provider Settings modals
- `eve-agent/`: optional Vercel Eve starter (`agent/agent.ts`, `agent/instructions.md`, `agent/tools/office.ts`)

## Tests

```bash
bun test
bun run typecheck
bun run build
```
