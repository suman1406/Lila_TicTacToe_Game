"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Match, MatchData, Presence } from "@heroiclabs/nakama-js";
import { useNakama } from "../../../lib/NakamaContext";

export enum Mark { EMPTY = 0, X = 1, O = 2 }

type GameMode = "classic" | "timed";

interface MatchPayload {
  state: {
    board: Mark[];
    currentTurn: Mark;
    winner: Mark | null;
    isDraw: boolean;
    marksPlaced: number;
  };
  marks?: Record<string, Mark>;
  playerCount?: number;
  mode?: GameMode;
  turnSeconds?: number;
  turnDeadlineAt?: number | null;
  reason?: string;
  winnerUserId?: string;
  error?: string;
}

export default function Game() {
  const params = useParams();
  const router = useRouter();
  const matchId = params.matchId as string;
  const { socket, session } = useNakama();

  const [gameState, setGameState] = useState<MatchPayload["state"] | null>(null);
  const [myMark, setMyMark] = useState<Mark>(Mark.EMPTY);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [players, setPlayers] = useState<Presence[]>([]);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchMode, setMatchMode] = useState<GameMode>("classic");
  const [turnSeconds, setTurnSeconds] = useState<number>(30);
  const [turnDeadlineAt, setTurnDeadlineAt] = useState<number | null>(null);
  const [turnCountdown, setTurnCountdown] = useState<number | null>(null);
  const [resultReason, setResultReason] = useState<string | null>(null);
  const [awaitingTimeoutResult, setAwaitingTimeoutResult] = useState(false);

  const activeMatchIdRef = useRef<string | null>(null);
  const marksRef = useRef<Record<string, Mark>>({});

  useEffect(() => {
    if (!socket || !session) {
      return;
    }

    socket.onmatchdata = (matchData: MatchData) => {
      const opCode = matchData.op_code;
      if (opCode !== 1 && opCode !== 2 && opCode !== 3) {
        return;
      }

      const payloadString = new TextDecoder().decode(matchData.data);

      try {
        const payload = JSON.parse(payloadString) as MatchPayload;

        if (opCode === 3) {
          setMatchError(payload.reason || (payload as any).error || "Move rejected by server.");
          return;
        }

        const nextMarks = payload.marks ?? marksRef.current;
        marksRef.current = nextMarks;
        setMarks(nextMarks);
        setGameState(payload.state);
        setMatchMode(payload.mode ?? "classic");
        setTurnSeconds(payload.turnSeconds ?? 30);
        setTurnDeadlineAt(payload.turnDeadlineAt ?? null);
        setResultReason(payload.reason ?? null);
        setAwaitingTimeoutResult(false);
        setMatchError(payload.reason === "opponent_left" ? "Your opponent left the match." : null);

        if (session.user_id) {
          setMyMark(nextMarks[session.user_id] ?? Mark.EMPTY);
        }
      } catch (_error) {
        setMatchError("Received an invalid state update from the server.");
      }
    };

    socket.onmatchpresence = (presenceEvent) => {
      setPlayers((currentPlayers) => {
        const existing = new Map(currentPlayers.map((presence) => [presence.user_id, presence]));
        const joins = presenceEvent.joins ?? [];
        const leaves = presenceEvent.leaves ?? [];
        joins.forEach((presence) => existing.set(presence.user_id, presence));
        leaves.forEach((presence) => existing.delete(presence.user_id));
        return Array.from(existing.values());
      });
    };

    const joinMatch = async () => {
      try {
        const pending = JSON.parse(sessionStorage.getItem("pendingMatch") || "{}");
        const pendingMatchId = pending.matchId as string | undefined;
        const token = pending.token as string | undefined;
        const joinById = pendingMatchId || (matchId !== "undefined" ? matchId : undefined);

        const joinedMatch: Match = token
          ? await socket.joinMatch(undefined, token)
          : await socket.joinMatch(joinById);

        activeMatchIdRef.current = joinedMatch.match_id;
        setActiveMatchId(joinedMatch.match_id);
        setPlayers(joinedMatch.presences ?? []);
        setMatchError(null);
        sessionStorage.removeItem("pendingMatch");
      } catch (error) {
        console.error("Failed to join match", error);
        router.push("/");
      }
    };

    void joinMatch();

    return () => {
      if (activeMatchIdRef.current) {
        void socket.leaveMatch(activeMatchIdRef.current).catch(() => {});
      }
      socket.onmatchdata = () => {};
      socket.onmatchpresence = () => {};
    };
  }, [matchId, router, session, socket]);

  useEffect(() => {
    if (matchMode !== "timed" || !turnDeadlineAt || !gameState || gameState.winner || gameState.isDraw || players.length < 2) {
      setTurnCountdown(null);
      return;
    }

    const updateCountdown = () => {
      const nextCountdown = Math.max(0, Math.ceil((turnDeadlineAt - Date.now()) / 1000));
      setTurnCountdown(nextCountdown);
      if (nextCountdown === 0 && !gameState.winner && !gameState.isDraw) {
        setAwaitingTimeoutResult(true);
      }
    };

    updateCountdown();
    const interval = window.setInterval(updateCountdown, 250);
    return () => window.clearInterval(interval);
  }, [gameState, matchMode, players.length, turnDeadlineAt]);

  const makeMove = async (index: number) => {
    if (!socket || !gameState || !activeMatchId) {
      return;
    }
    if (players.length < 2) {
      return;
    }
    if (awaitingTimeoutResult || turnCountdown === 0) {
      return;
    }
    if (gameState.currentTurn !== myMark) {
      return;
    }
    if (gameState.board[index] !== Mark.EMPTY) {
      return;
    }

    const payload = JSON.stringify({ index });
    await socket.sendMatchState(activeMatchId, 10, new TextEncoder().encode(payload));
  };

  const getMarkSymbol = (mark: Mark) => {
    if (mark === Mark.X) {
      return "X";
    }
    if (mark === Mark.O) {
      return "O";
    }
    return "";
  };

  const waitingForOpponent = players.length < 2;
  const isMyTurn = gameState?.currentTurn === myMark;

  const statusHeading = useMemo(() => {
    if (waitingForOpponent) {
      return "Waiting for Opponent";
    }
    return isMyTurn ? "Your Turn" : "Opponent's Turn";
  }, [isMyTurn, waitingForOpponent]);

  if (!gameState) {
    return (
      <div className="container" style={{ flexDirection: "column", textAlign: "center" }}>
        <div className="spinner" style={{ width: "56px", height: "56px", borderWidth: "5px" }}></div>
        <h2>Joining Match...</h2>
      </div>
    );
  }

  const resultMessage = gameState.winner === myMark ? "WINNER!" : gameState.isDraw ? "DRAW" : "YOU LOSE";
  const resultSubtext = resultReason === "timeout"
    ? (gameState.winner === myMark ? "Opponent forfeited on time." : "You ran out of time.")
    : resultReason === "opponent_left"
      ? "Opponent disconnected."
      : gameState.winner === myMark
        ? "+1 Win"
        : "";

  return (
    <main className="container game-container">
      <div className="header game-header">
        <div>
          <p className="eyebrow">Match {matchMode === "timed" ? "Timed" : "Classic"}</p>
          <h2 className={isMyTurn ? "turn-active" : ""}>{statusHeading}</h2>
          <p className="muted-copy">You are: {getMarkSymbol(myMark)}</p>
          <p className="muted-copy">Players connected: {players.length}/2</p>
        </div>

        {matchMode === "timed" && (
          <div className="timer-card">
            <span className="timer-label">Turn Timer</span>
            <strong>{turnCountdown ?? turnSeconds}s</strong>
          </div>
        )}
      </div>

      {matchError && <p className="error-text">{matchError}</p>}
      {awaitingTimeoutResult && !gameState.winner && !gameState.isDraw && (
        <p className="muted-copy">Timer expired. Waiting for the server to finalize the result.</p>
      )}

      <div className="board">
        {gameState.board.map((cell: Mark, index: number) => (
          <div key={index} className="cell" onClick={() => makeMove(index)}>
            <span style={{ color: cell === Mark.X ? "#38bdf8" : cell === Mark.O ? "#f43f5e" : "inherit" }}>
              {getMarkSymbol(cell)}
            </span>
          </div>
        ))}
      </div>

      {(gameState.winner || gameState.isDraw) && (
        <>
          <div className="result-overlay" />
          <div className="modal result-modal">
            <h2 className={`result-title ${gameState.winner === myMark ? "winner" : gameState.isDraw ? "" : "loser"}`}>
              {resultMessage}
            </h2>
            <p className="muted-copy">{resultSubtext}</p>
            <div className="result-actions">
              <button className="btn primary" onClick={() => router.push("/")}>Play Again</button>
              <button className="btn secondary-button" onClick={() => router.push("/")}>Back to Lobby</button>
            </div>
          </div>
        </>
      )}

      {!(gameState.winner || gameState.isDraw) && (
        <button className="btn secondary-button leave-button" onClick={() => router.push("/")}>Leave Room</button>
      )}
    </main>
  );
}
