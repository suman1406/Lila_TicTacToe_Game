# Lila Multiplayer Tic-Tac-Toe

A production-ready, server-authoritative multiplayer Tic-Tac-Toe game built with Nakama and Next.js.

## Architecture & Design Decisions

### Backend: Nakama (TypeScript)
- **Server-Authoritative**: The Tic-Tac-Toe domain logic operates entirely on the server. Clients send `OpCode 10` (moves) and the server validates the turn, handles the board state, and decides wins/draws. Clients cannot cheat or manipulate local state.
- **Matchmaking**: Built-in Nakama matchmaker pairs users based on a `2-player` minimum requirement and `*` wildcard query. Once paired, an authoritative match is created invoking the Match module (`matchInit`, `matchJoin`, `matchLoop`).
- **Domain Isolation**: Game rules are isolated in `/backend/src/domain/tic_tac_toe.ts` with no Nakama-specific imports, strictly following clean architecture.
- **Leaderboard**: Integrated the Nakama Leaderboard engine. Wins automatically increment a player's score globally upon Match termination.

### Frontend: Next.js + React
- **Tech Stack**: Next.js App Router, React, and Vanilla CSS with sleek glassmorphism aesthetics. 
- **Nakama JS Client**: Connected to Nakama via WebSockets. Match state is stored in React context and broadcast payloads (JSON) are parsed into the UI dynamically in real-time.

## Setup and Local Installation

### Prerequisites
- Docker & Docker Compose
- Node.js & npm

### 1. Start the Backend
From the root directory, simply bring up the Docker cluster:
```bash
docker-compose up -d
```
This deploys:
- PostgreSQL (port 5432)
- Nakama Server (ports 7349, 7350, 7351)

*Note: The typescript backend module is mapped inside the container dynamically via volume mounts. The `build/index.js` compiled previously is used by Nakama on startup.*

### 2. Start the Frontend
Navigate into the `frontend` folder and run the Next.js development server:
```bash
cd frontend
npm run dev
```

Open your browser to `http://localhost:3000`. 
To test multiplayer, open two incognito/separate browser windows.

## How to Test Multiplayer Functionality
1. Open up two separate browser windows (e.g. Chrome and Firefox, or normal and Incognito mode) side by side pointing to `http://localhost:3000`.
2. Enter a nickname in Window 1 and hit Continue.
3. Click "Play Now" to enter matchmaking.
4. Enter a different nickname in Window 2 and hit Continue.
5. Click "Play Now" in Window 2.
6. The Nakama server will match the two clients together instantly. A 3x3 board will appear for both. 
7. Proceed to click cells to play Tic-Tac-Toe. Watch how the turns and marks sync seamlessly via authoritative validation!

## Deployment Process Documentation (Free Tier)
To deploy this project for free, utilize the following PaaS solutions:
1. **Frontend (Vercel)**: Import the `frontend/` directory of the repository straight into Vercel for free Hobby-tier global deployment. Ensure you set the Environment Variables `NEXT_PUBLIC_NAKAMA_HOST`, `NEXT_PUBLIC_NAKAMA_PORT`, and `NEXT_PUBLIC_NAKAMA_USE_SSL=true`.
2. **Database (Supabase)**: Spin up a free PostgreSQL instance on Supabase and obtain the connection string (e.g., `postgresql://user:pass@db.supabase.co:5432/postgres`).
3. **Backend (Render / Fly.io)**: Create a Web Service linked to the `/backend` directory's `Dockerfile`. Provide the Postgres connection string from Supabase via the `DB_ADDRESS` variable. Render handles Docker deployments automatically but pauses after 15 mins of inactivity on the free tier.

*(For the purpose of this assignment, the local Docker environment is recommended to test without spinning down instances.)*
