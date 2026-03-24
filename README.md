# Lila Multiplayer Tic-Tac-Toe

Server-authoritative multiplayer Tic-Tac-Toe built with Nakama and Next.js.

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
- Runtime entry: [backend/src/main.ts](/d:/Projects_External/Lila/backend/src/main.ts)
- Match handler: [backend/src/match_handler.ts](/d:/Projects_External/Lila/backend/src/match_handler.ts)
- Domain rules: [backend/src/domain/tic_tac_toe.ts](/d:/Projects_External/Lila/backend/src/domain/tic_tac_toe.ts)
- Persistent stats helpers: [backend/src/player_stats.ts](/d:/Projects_External/Lila/backend/src/player_stats.ts)

Design decisions:
- Every match runs as an authoritative Nakama match. Clients only submit move intents.
- Match labels include `game`, `mode`, and `open`, which keeps room discovery mode-aware and isolated.
- Player performance is persisted in Nakama storage and mirrored into leaderboards for ranking queries.
- Timed games keep the deadline on the server and broadcast `turnDeadlineAt` to the frontend.

### Frontend
- Dashboard: [frontend/app/page.tsx](/d:/Projects_External/Lila/frontend/app/page.tsx)
- Match screen: [frontend/app/game/[matchId]/page.tsx](/d:/Projects_External/Lila/frontend/app/game/[matchId]/page.tsx)
- Nakama client context: [frontend/lib/NakamaContext.tsx](/d:/Projects_External/Lila/frontend/lib/NakamaContext.tsx)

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

## Deployment Notes

### Frontend
- Deploy `frontend` to Vercel or any Next.js-capable host.
- Set:
  - `NEXT_PUBLIC_NAKAMA_HOST`
  - `NEXT_PUBLIC_NAKAMA_PORT`
  - `NEXT_PUBLIC_NAKAMA_USE_SSL`

### Backend
- Build the Nakama runtime from `backend`.
- Mount `backend/build/index.js` and `backend/local.yml` into Nakama.
- Point Nakama at a PostgreSQL instance.

The root [docker-compose.yml](/d:/Projects_External/Lila/docker-compose.yml) shows the local reference setup.
