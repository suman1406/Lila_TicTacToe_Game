"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useNakama } from "../lib/NakamaContext";

type GameMode = "classic" | "timed";

interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  currentWinStreak: number;
  bestWinStreak: number;
  timeoutsWon: number;
  timeoutsLost: number;
}

function parsePayload<T>(payload: unknown): T {
  return typeof payload === "string" ? JSON.parse(payload) as T : payload as T;
}

async function getErrorMessage(error: unknown): Promise<string> {
  if (error instanceof Response) {
    try {
      const payload = await error.json();
      return payload.message || `Request failed (${error.status}).`;
    } catch {
      return `Request failed (${error.status}).`;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Dashboard data is unavailable.";
}

export default function Home() {
  const { client, session, socket, login, isReady } = useNakama();
  const router = useRouter();

  const [nickname, setNickname] = useState("");
  const [selectedMode, setSelectedMode] = useState<GameMode>("classic");
  const [isFindingMatch, setIsFindingMatch] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);
  const [openMatches, setOpenMatches] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [playerStats, setPlayerStats] = useState<PlayerStats | null>(null);
  const [playerRank, setPlayerRank] = useState<number | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  useEffect(() => {
    if (!socket) {
      return;
    }

    socket.onmatchmakermatched = (matched) => {
      setIsFindingMatch(false);
      setTicket(null);
      sessionStorage.setItem("pendingMatch", JSON.stringify({
        matchId: matched.match_id,
        token: matched.token,
      }));
      router.push(`/game/${matched.match_id}`);
    };

    return () => {
      socket.onmatchmakermatched = () => {};
    };
  }, [router, socket]);

  useEffect(() => {
    if (!session) {
      return;
    }

    const loadDashboard = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const [roomsResponse, records, statsResponse] = await Promise.all([
            client.rpc(session, "list_rooms", {}),
            client.listLeaderboardRecords(session, "tictactoe_rankings", [], 10),
            client.rpc(session, "get_player_stats", {}),
          ]);

          const roomsPayload = parsePayload<{ matches?: any[] }>(roomsResponse.payload);
          const statsPayload = parsePayload<{ stats: PlayerStats; rank: number | null }>(statsResponse.payload);

          setOpenMatches(roomsPayload.matches ?? []);
          setLeaderboard(records.records ?? []);
          setPlayerStats(statsPayload.stats);
          setPlayerRank(statsPayload.rank);
          setDashboardError(null);
          return;
        } catch (error) {
          const message = await getErrorMessage(error);
          console.error("Failed to load dashboard data", message);
          if (attempt === 2) {
            setDashboardError(message);
            return;
          }
          await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
      }
    };

    void loadDashboard();
  }, [client, session]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!nickname) {
      return;
    }

    await login(nickname);
  };

  const findMatch = async () => {
    if (!socket) {
      return;
    }

    setIsFindingMatch(true);
    const response = await socket.addMatchmaker("*", 2, 2, {
      game: "tic-tac-toe",
      mode: selectedMode,
      turnSeconds: selectedMode === "timed" ? "30" : "0",
    });
    setTicket(response.ticket);
  };

  const cancelMatchmaking = async () => {
    if (!socket || !ticket) {
      setIsFindingMatch(false);
      return;
    }

    await socket.removeMatchmaker(ticket);
    setTicket(null);
    setIsFindingMatch(false);
  };

  const createRoom = async () => {
    if (!session) {
      return;
    }

    const response = await client.rpc(session, "create_room", {
      mode: selectedMode,
      turnSeconds: selectedMode === "timed" ? 30 : 0,
    });
    const payload = parsePayload<{ matchId?: string }>(response.payload);
    if (!payload.matchId) {
      throw new Error("Missing match ID from create_room RPC.");
    }

    sessionStorage.setItem("pendingMatch", JSON.stringify({ matchId: payload.matchId }));
    router.push(`/game/${payload.matchId}`);
  };

  const joinRoom = (matchId: string) => {
    sessionStorage.setItem("pendingMatch", JSON.stringify({ matchId }));
    router.push(`/game/${matchId}`);
  };

  const statsSummary = useMemo(() => {
    if (!playerStats) {
      return [];
    }

    return [
      { label: "Rank", value: playerRank ? `#${playerRank}` : "Unranked" },
      { label: "Wins", value: playerStats.wins },
      { label: "Losses", value: playerStats.losses },
      { label: "Best Streak", value: playerStats.bestWinStreak },
      { label: "Current Streak", value: playerStats.currentWinStreak },
      { label: "Timeout Wins", value: playerStats.timeoutsWon },
    ];
  }, [playerRank, playerStats]);

  if (!isReady) {
    return <div className="container"><div className="spinner"></div></div>;
  }

  if (!session) {
    return (
      <main className="container login-container">
        <div className="modal">
          <h2>Who are you?</h2>
          <form onSubmit={handleLogin}>
            <input
              type="text"
              placeholder="Nickname"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              className="input-field"
              required
            />
            <button type="submit" className="btn primary">Continue</button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="container dashboard-shell">
      {isFindingMatch ? (
        <div className="modal finding-match">
          <div className="spinner"></div>
          <h2>Finding a {selectedMode} match...</h2>
          <p>Mode selection is part of matchmaking now. Timed games use 30-second turns.</p>
          <button onClick={cancelMatchmaking} className="btn secondary-button">Cancel</button>
        </div>
      ) : (
        <div className="dashboard-content">
          <div className="hero-panel modal">
            <p className="eyebrow">Server authoritative Tic-Tac-Toe</p>
            <h1>Welcome, {session.username}</h1>
            <p className="hero-copy">
              Choose a mode, jump into matchmaking, or host a room. Rankings are computed from persisted player stats.
            </p>

            <div className="mode-switch" role="tablist" aria-label="Game mode">
              {(["classic", "timed"] as GameMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`mode-pill ${selectedMode === mode ? "active" : ""}`}
                  onClick={() => setSelectedMode(mode)}
                >
                  {mode === "classic" ? "Classic" : "Timed 30s"}
                </button>
              ))}
            </div>

            <div className="action-row">
              <button onClick={findMatch} className="btn primary action-button">Play Now</button>
              <button onClick={createRoom} className="btn secondary-button action-button">Create Room</button>
            </div>
          </div>

          {dashboardError && (
            <div className="modal status-card">
              <p className="error-text">{dashboardError}</p>
            </div>
          )}

          <div className="stats-grid">
            <section className="modal stats-panel">
              <h3>Your Stats</h3>
              {playerStats ? (
                <div className="stats-summary">
                  {statsSummary.map((item) => (
                    <div key={item.label} className="stat-tile">
                      <span className="stat-label">{item.label}</span>
                      <strong>{item.value}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted-copy">Stats will appear after your first sync with Nakama.</p>
              )}
            </section>

            {leaderboard.length > 0 && (
              <section className="modal leaderboard-panel">
                <h3>Global Rankings</h3>
                <div className="list-stack">
                  {leaderboard.map((record: any, index) => (
                    <div key={`${record.owner_id}-${index}`} className="list-row">
                      <div>
                        <span className="rank-badge">#{index + 1}</span>
                        <strong>{record.username || record.owner_id?.slice(0, 8)}</strong>
                      </div>
                      <div className="record-meta">
                        <span>{record.score} wins</span>
                        <span>{record.metadata?.losses ?? 0} losses</span>
                        <span>{record.metadata?.bestWinStreak ?? 0} best streak</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <section className="modal room-panel">
            <div className="panel-header">
              <h3>Open Rooms</h3>
              <span className="muted-copy">Join any waiting room. Timed and classic rooms stay isolated.</span>
            </div>

            {openMatches.length === 0 ? (
              <p className="muted-copy">No open rooms right now. Create one or use matchmaking.</p>
            ) : (
              <div className="list-stack">
                {openMatches.map((match: any) => (
                  <button
                    key={match.matchId}
                    onClick={() => joinRoom(match.matchId)}
                    className="btn room-button"
                  >
                    <div className="room-copy">
                      <strong>{match.mode === "timed" ? "Timed Room" : "Classic Room"}</strong>
                      <span>{match.matchId.slice(0, 12)}...</span>
                    </div>
                    <div className="room-meta">
                      <span>{match.size}/2 players</span>
                      <span className={`mode-dot ${match.mode}`}>{match.mode}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
