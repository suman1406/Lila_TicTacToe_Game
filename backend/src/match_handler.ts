import { GameState, Mark, createInitialState, makeMove } from "./domain/tic_tac_toe";
import {
  DEFAULT_TURN_SECONDS,
  GAME_NAME,
  GameEndReason,
  GameMode,
  MatchResultUpdate,
  PlayerIdentity,
  normalizeGameMode,
  normalizeTurnSeconds,
  updatePlayerStatsAndLeaderboards,
} from "./player_stats";

interface TicTacToeState {
  gameState: GameState;
  presences: nkruntime.Presence[];
  marks: { [userId: string]: Mark };
  emptyTicks: number;
  mode: GameMode;
  turnSeconds: number;
  turnDeadlineAt: number | null;
  resultRecorded: boolean;
}

function buildLabel(state: TicTacToeState): string {
  return JSON.stringify({
    game: GAME_NAME,
    mode: state.mode,
    open: state.presences.length < 2 ? 1 : 0,
  });
}

function assignMarks(presences: nkruntime.Presence[]): { [userId: string]: Mark } {
  const marks: { [userId: string]: Mark } = {};
  if (presences[0]) {
    marks[presences[0].userId] = Mark.X;
  }
  if (presences[1]) {
    marks[presences[1].userId] = Mark.O;
  }
  return marks;
}

function playerIdentity(presence: nkruntime.Presence): PlayerIdentity {
  return {
    userId: presence.userId,
    username: presence.username,
  };
}

function getPresenceForMark(state: TicTacToeState, mark: Mark): nkruntime.Presence | null {
  for (let i = 0; i < state.presences.length; i += 1) {
    const presence = state.presences[i];
    if (state.marks[presence.userId] === mark) {
      return presence;
    }
  }

  return null;
}

function resetBoardIfReady(state: TicTacToeState): void {
  if (state.presences.length === 2) {
    state.marks = assignMarks(state.presences);
    state.gameState = createInitialState(Mark.X);
    state.resultRecorded = false;
  }
}

function refreshTurnDeadline(state: TicTacToeState): void {
  if (state.mode !== "timed" || state.presences.length < 2 || state.gameState.winner || state.gameState.isDraw) {
    state.turnDeadlineAt = null;
    return;
  }

  state.turnDeadlineAt = Date.now() + state.turnSeconds * 1000;
}

function updateWaitingState(state: TicTacToeState): void {
  if (state.presences.length === 0) {
    state.marks = {};
    state.turnDeadlineAt = null;
    return;
  }

  if (state.presences.length === 1) {
    state.marks = assignMarks(state.presences);
    state.turnDeadlineAt = null;
  }
}

function broadcastState(
  dispatcher: nkruntime.MatchDispatcher,
  opCode: number,
  state: TicTacToeState,
  extra: { [key: string]: unknown } = {}
): void {
  const payload: { [key: string]: unknown } = {
    state: state.gameState,
    marks: state.marks,
    playerCount: state.presences.length,
    mode: state.mode,
    turnSeconds: state.turnSeconds,
    turnDeadlineAt: state.turnDeadlineAt,
  };

  Object.keys(extra).forEach((key) => {
    payload[key] = extra[key];
  });

  dispatcher.broadcastMessage(opCode, JSON.stringify(payload));
}

function recordResults(
  state: TicTacToeState,
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  results: MatchResultUpdate[]
): void {
  if (state.resultRecorded || results.length === 0) {
    return;
  }

  state.resultRecorded = true;
  state.turnDeadlineAt = null;
  updatePlayerStatsAndLeaderboards(nk, logger, results);
}

function finishDraw(
  state: TicTacToeState,
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  dispatcher: nkruntime.MatchDispatcher
): void {
  recordResults(
    state,
    nk,
    logger,
    state.presences.map((presence) => ({
      player: playerIdentity(presence),
      outcome: "draw",
      reason: "draw",
    }))
  );

  broadcastState(dispatcher, 2, state, { reason: "draw" });
}

function finishWin(
  state: TicTacToeState,
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  dispatcher: nkruntime.MatchDispatcher,
  winner: nkruntime.Presence,
  loser: nkruntime.Presence,
  reason: GameEndReason
): void {
  recordResults(state, nk, logger, [
    {
      player: playerIdentity(winner),
      outcome: "win",
      reason,
    },
    {
      player: playerIdentity(loser),
      outcome: "loss",
      reason,
    },
  ]);

  broadcastState(dispatcher, 2, state, {
    reason,
    winnerUserId: winner.userId,
  });
}

export const matchInit: nkruntime.MatchInitFunction = function (_ctx, logger, _nk, params) {
  logger.info("MatchInit called");

  const mode = normalizeGameMode(params && params.mode);
  const turnSeconds = mode === "timed"
    ? normalizeTurnSeconds(params && params.turnSeconds, DEFAULT_TURN_SECONDS)
    : DEFAULT_TURN_SECONDS;

  const state: TicTacToeState = {
    gameState: createInitialState(),
    presences: [],
    marks: {},
    emptyTicks: 0,
    mode,
    turnSeconds,
    turnDeadlineAt: null,
    resultRecorded: false,
  };

  return {
    state,
    tickRate: 1,
    label: buildLabel(state),
  };
};

export const matchJoinAttempt: nkruntime.MatchJoinAttemptFunction = function (_ctx, _logger, _nk, _dispatcher, _tick, state, _presence, _metadata) {
  const s = state as TicTacToeState;

  if (s.presences.length >= 2) {
    return { state: s, accept: false, rejectMessage: "Match full" };
  }

  return { state: s, accept: true };
};

export const matchJoin: nkruntime.MatchJoinFunction = function (_ctx, _logger, _nk, dispatcher, _tick, state, presences) {
  const s = state as TicTacToeState;
  const existingIds: { [userId: string]: boolean } = {};

  s.presences.forEach((presence) => {
    existingIds[presence.userId] = true;
  });

  presences.forEach((presence) => {
    if (!existingIds[presence.userId]) {
      s.presences.push(presence);
      existingIds[presence.userId] = true;
    }
  });

  if (s.presences.length === 2) {
    resetBoardIfReady(s);
    refreshTurnDeadline(s);
  } else {
    updateWaitingState(s);
  }

  dispatcher.matchLabelUpdate(buildLabel(s));
  broadcastState(dispatcher, 1, s);

  return { state: s };
};

export const matchLeave: nkruntime.MatchLeaveFunction = function (_ctx, logger, nk, dispatcher, _tick, state, presences) {
  const s = state as TicTacToeState;
  const leavingIds: { [userId: string]: boolean } = {};

  presences.forEach((presence) => {
    leavingIds[presence.userId] = true;
  });

  const remaining = s.presences.filter((presence) => !leavingIds[presence.userId]);

  if (!s.resultRecorded && !s.gameState.winner && !s.gameState.isDraw && remaining.length === 1 && presences.length >= 1) {
    const winner = remaining[0];
    const loser = presences[0];
    s.gameState.winner = s.marks[winner.userId];
    finishWin(s, nk, logger, dispatcher, winner, loser, "opponent_left");
  }

  s.presences = remaining;
  updateWaitingState(s);
  dispatcher.matchLabelUpdate(buildLabel(s));

  if (s.presences.length === 0) {
    s.emptyTicks += 1;
  } else if (!s.gameState.winner && !s.gameState.isDraw) {
    broadcastState(dispatcher, 1, s);
  }

  return { state: s };
};

export const matchLoop: nkruntime.MatchLoopFunction = function (_ctx, logger, nk, dispatcher, _tick, state, messages) {
  const s = state as TicTacToeState;

  if (s.presences.length === 0) {
    s.emptyTicks += 1;
    if (s.emptyTicks > 10) {
      return null;
    }
  } else {
    s.emptyTicks = 0;
  }

  if (
    s.mode === "timed" &&
    !s.resultRecorded &&
    !s.gameState.winner &&
    !s.gameState.isDraw &&
    s.turnDeadlineAt &&
    s.presences.length === 2 &&
    Date.now() >= s.turnDeadlineAt
  ) {
    const losingPresence = getPresenceForMark(s, s.gameState.currentTurn);
    const winningMark = s.gameState.currentTurn === Mark.X ? Mark.O : Mark.X;
    const winningPresence = getPresenceForMark(s, winningMark);

    if (losingPresence && winningPresence) {
      s.gameState.winner = winningMark;
      finishWin(s, nk, logger, dispatcher, winningPresence, losingPresence, "timeout");
      return { state: s };
    }
  }

  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (message.opCode !== 10) {
      continue;
    }

    if (s.presences.length < 2) {
      dispatcher.broadcastMessage(3, JSON.stringify({ error: "Waiting for an opponent to join." }), [message.sender]);
      continue;
    }

    const data = JSON.parse(nk.binaryToString(message.data));
    const mark = s.marks[message.sender.userId];
    const moveResult = makeMove(s.gameState, data.index, mark);

    if (!moveResult.success) {
      dispatcher.broadcastMessage(3, JSON.stringify({ error: moveResult.error }), [message.sender]);
      continue;
    }

    s.gameState = moveResult.state;
    refreshTurnDeadline(s);
    broadcastState(dispatcher, 1, s);

    if (s.gameState.winner) {
      const winner = getPresenceForMark(s, s.gameState.winner);
      const loserMark = s.gameState.winner === Mark.X ? Mark.O : Mark.X;
      const loser = getPresenceForMark(s, loserMark);

      if (winner && loser) {
        finishWin(s, nk, logger, dispatcher, winner, loser, "win");
      }
    } else if (s.gameState.isDraw) {
      finishDraw(s, nk, logger, dispatcher);
    }
  }

  return { state: s };
};

export const matchTerminate: nkruntime.MatchTerminateFunction = function (_ctx, _logger, _nk, _dispatcher, _tick, state, _graceSeconds) {
  return { state };
};

export const matchSignal: nkruntime.MatchSignalFunction = function (_ctx, _logger, _nk, _dispatcher, _tick, state, _data) {
  return { state, data: "" };
};
