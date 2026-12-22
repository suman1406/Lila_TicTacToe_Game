# Lila Multiplayer Tic-Tac-Toe

Server-authoritative multiplayer Tic-Tac-Toe built with Nakama and Next.js.

## Live Deployment
- **Frontend (Play Here):** [https://lila-tictactoegame.vercel.app/](https://lila-tictactoegame.vercel.app/)
- **Backend API:** [https://lila-nakama-d6b7.onrender.com/](https://lila-nakama-d6b7.onrender.com/)

## Implemented Scope

### Required
- Server-authoritative match logic in Nakama.
- Server-side move validation and anti-cheat flow.
- Automatic matchmaking.
- Manual room creation, discovery, and joining.
- Real-time match state updates in the UI.
- Responsive web frontend optimized for mobile layouts.

### Optional
- Concurrent match support with isolated authoritative rooms.
- Persistent player stats: wins, losses, draws, current streak, best streak, timeout wins/losses.
- Global ranking leaderboard with player metadata.
- Timed mode with per-turn countdown and automatic forfeit on timeout.
- Matchmaking mode selection: `classic` or `timed`.

## Architecture

### Backend
- Runtime entry: [backend/src/main.ts](backend/src/main.ts)
- Match handler: [backend/src/match_handler.ts](backend/src/match_handler.ts)
- Domain rules: [backend/src/domain/tic_tac_toe.ts](backend/src/domain/tic_tac_toe.ts)
- Persistent stats helpers: [backend/src/player_stats.ts](backend/src/player_stats.ts)

Design decisions:
- Every match runs as an authoritative Nakama match. Clients only submit move intents.
- Match labels include `game`, `mode`, and `open`, which keeps room discovery mode-aware and isolated.
- Player performance is persisted in Nakama storage and mirrored into leaderboards for ranking queries.
- Timed games keep the deadline on the server and broadcast `turnDeadlineAt` to the frontend.

### Frontend
- Dashboard: [frontend/app/page.tsx](frontend/app/page.tsx)
- Match screen: [frontend/app/game/[matchId]/page.tsx](frontend/app/game/%5BmatchId%5D/page.tsx)
- Nakama client context: [frontend/lib/NakamaContext.tsx](frontend/lib/NakamaContext.tsx)

UI behavior:
- Players choose `classic` or `timed` before matchmaking or room creation.
- The dashboard shows ranked players and the current player’s persisted stats.
- Timed matches render a live countdown derived from the server deadline.

## Local Setup

### Prerequisites
- Docker
- Node.js

### Start Nakama
```bash
docker compose up -d
```

When backend code changes:
```bash
cd backend
npm run build
cd ..
docker compose restart nakama
```

### Start the frontend
```bash
cd frontend
npm run dev
```

Open `http://localhost:3000`.

## Multiplayer Test Flow

1. Open two separate browser sessions.
2. Log in with different nicknames.
3. Choose `Classic` or `Timed 30s`.
4. Use `Play Now` for matchmaker or `Create Room` and join from the second session.
5. Play moves and observe server-authoritative updates.

## Automated Verification

Integration suite:
```bash
cd backend
npm test
```

The suite verifies:
- classic matchmaking and authoritative gameplay,
- timed matchmaking mode selection,
- room creation, discovery, joining, and concurrent room isolation,
- timed-mode timeout forfeits,
- persistent stats and leaderboard metadata.

## Free Deployment

The free deployment path prepared in this repo is:
- Frontend: Vercel Hobby
- Backend: Render Free Web Service
- Database: Render Free Postgres

This is suitable for the assignment demo. It is not a durable production setup because Render's free web service spins down when idle and free Postgres expires after 30 days.

### Backend on Render

Files added for deployment:
- [render.yaml](render.yaml)
- [backend/Dockerfile](backend/Dockerfile)
- [backend/entrypoint.sh](backend/entrypoint.sh)

What the backend deployment does:
- builds the TypeScript Nakama runtime inside Docker,
- runs Nakama on Render's assigned `PORT`,
- uses `/healthcheck` for service health,
- provisions generated secrets for the server key, session keys, and console password,
- provisions a generated console signing key and a non-default console username,
- connects Nakama to a Render Postgres instance via the Blueprint.

Deploy steps:
1. Push this repository to GitHub or GitLab.
2. In Render, create a new Blueprint and point it at the repository.
3. Render will create:
   - a free Postgres database named `lila-nakama-db`,
   - a free Docker web service named `lila-nakama`.
4. After the first deploy, open the service settings and copy:
   - the public service hostname,
   - the generated value for `NAKAMA_SERVER_KEY`.

### Frontend on Vercel

Deploy `frontend` as a separate Vercel project with the root directory set to `frontend`.

Use [frontend/.env.example](frontend/.env.example) as the template, then set:
- `NEXT_PUBLIC_NAKAMA_HOST`: your Render service hostname, without `https://`
- `NEXT_PUBLIC_NAKAMA_PORT`: `443`
- `NEXT_PUBLIC_NAKAMA_USE_SSL`: `true`
- `NEXT_PUBLIC_NAKAMA_SERVER_KEY`: the `NAKAMA_SERVER_KEY` value from Render

Example production values:
```bash
NEXT_PUBLIC_NAKAMA_HOST=lila-nakama.onrender.com
NEXT_PUBLIC_NAKAMA_PORT=443
NEXT_PUBLIC_NAKAMA_USE_SSL=true
NEXT_PUBLIC_NAKAMA_SERVER_KEY=<copy-from-render>
```

### Notes

- The frontend now reads `NEXT_PUBLIC_NAKAMA_SERVER_KEY`, so production auth no longer depends on the local default.
- Render only exposes one public HTTP port on the free web service. Nakama HTTP and WebSocket traffic both run through that port.
- The root [docker-compose.yml](docker-compose.yml) remains the local reference setup.

## Engineering notes

This project is a useful example of a stateful realtime backend with a separate UI: clients submit moves, while the Nakama match handler owns validation, game state and timing. Test the domain rules on the backend before changing client behaviour.

- Install workspace dependencies in both `backend/` and `frontend/` using the package manager before running the existing build/dev commands.
- The example frontend configuration uses `NEXT_PUBLIC_NAKAMA_HOST`, `NEXT_PUBLIC_NAKAMA_PORT`, `NEXT_PUBLIC_NAKAMA_USE_SSL` and `NEXT_PUBLIC_NAKAMA_SERVER_KEY`. Public client configuration must not contain administrative or private credentials.
- `npm test` in `backend/` runs the TypeScript requirements test script; the frontend manifest does not contain a meaningful automated test command yet.
- The deployment links above describe the configured demo, not an uptime or availability guarantee. Free hosting may sleep or change.
