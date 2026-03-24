import {
  DEFAULT_TURN_SECONDS,
  GAME_NAME,
  RANKINGS_LEADERBOARD_ID,
  WINS_LEADERBOARD_ID,
  getPlayerRank,
  normalizeGameMode,
  normalizeTurnSeconds,
  parsePayload,
  readPlayerStats,
} from "./player_stats";
import {
  matchInit,
  matchJoinAttempt,
  matchJoin,
  matchLeave,
  matchLoop,
  matchTerminate,
  matchSignal,
} from "./match_handler";

const rpcHealthcheck: nkruntime.RpcFunction = function (_ctx, logger, _nk, _payload) {
  logger.info("Healthcheck RPC called");
  return JSON.stringify({ success: true });
};

const rpcCreateRoom: nkruntime.RpcFunction = function (_ctx, logger, nk, payload) {
  const data = parsePayload(payload);
  const mode = normalizeGameMode(data.mode);
  const turnSeconds = mode === "timed" ? normalizeTurnSeconds(data.turnSeconds, DEFAULT_TURN_SECONDS) : DEFAULT_TURN_SECONDS;

  const matchId = nk.matchCreate(GAME_NAME, {
    mode,
    turnSeconds,
  });

  logger.info("Created %s room %s", mode, matchId);
  return JSON.stringify({ matchId, mode, turnSeconds });
};

const rpcListRooms: nkruntime.RpcFunction = function (_ctx, logger, nk, payload) {
  const data = parsePayload(payload);
  const modeFilter = data.mode ? normalizeGameMode(data.mode) : null;
  const matches = nk.matchList(50, true, null, null, 1, null);

  return JSON.stringify({
    matches: matches
      .filter((match) => {
        try {
          const label = JSON.parse(match.label);
          if (label.game !== GAME_NAME || label.open !== 1) {
            return false;
          }

          return modeFilter ? label.mode === modeFilter : true;
        } catch (error) {
          logger.error("Invalid room label: %s", error);
          return false;
        }
      })
      .map((match) => {
        const label = JSON.parse(match.label);
        return {
          matchId: match.matchId,
          size: match.size,
          mode: label.mode || "classic",
          label: match.label,
        };
      }),
  });
};

const rpcGetPlayerStats: nkruntime.RpcFunction = function (ctx, _logger, nk, _payload) {
  if (!ctx.userId) {
    throw new Error("Unauthenticated.");
  }

  return JSON.stringify({
    stats: readPlayerStats(nk, ctx.userId),
    rank: getPlayerRank(nk, ctx.userId),
  });
};

function ensureLeaderboard(
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  id: string,
  sortOrder: nkruntime.SortOrder,
  operator: nkruntime.Operator
): void {
  try {
    nk.leaderboardCreate(id, false, sortOrder, operator, "0 0 * * *", null);
    logger.info("Leaderboard %s initialized.", id);
  } catch (error) {
    logger.info("Leaderboard %s already exists or could not be created: %s", id, error);
  }
}

function matchmakerMatched(_ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, matches: nkruntime.MatchmakerResult[]) {
  logger.info("Creating authoritative match for %d matched players.", matches.length);

  const first = matches[0];
  const mode = normalizeGameMode(first && first.properties ? first.properties.mode : undefined);
  const turnSeconds = mode === "timed"
    ? normalizeTurnSeconds(first && first.properties ? first.properties.turnSeconds : undefined, DEFAULT_TURN_SECONDS)
    : DEFAULT_TURN_SECONDS;

  return nk.matchCreate(GAME_NAME, {
    mode,
    turnSeconds,
  });
}

function InitModule(_ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, initializer: nkruntime.Initializer) {
  logger.info("Initializing Tic-Tac-Toe Module...");

  ensureLeaderboard(nk, logger, WINS_LEADERBOARD_ID, nkruntime.SortOrder.DESCENDING, nkruntime.Operator.SET);
  ensureLeaderboard(nk, logger, RANKINGS_LEADERBOARD_ID, nkruntime.SortOrder.DESCENDING, nkruntime.Operator.SET);

  initializer.registerRpc("healthcheck", rpcHealthcheck);
  initializer.registerRpc("create_room", rpcCreateRoom);
  initializer.registerRpc("list_rooms", rpcListRooms);
  initializer.registerRpc("get_player_stats", rpcGetPlayerStats);
  initializer.registerMatch(GAME_NAME, {
    matchInit,
    matchJoinAttempt,
    matchJoin,
    matchLeave,
    matchLoop,
    matchTerminate,
    matchSignal,
  });

  initializer.registerMatchmakerMatched(matchmakerMatched);

  logger.info("Tic-Tac-Toe Module Initialized Successfully!");
}

!InitModule && InitModule.bind(null);
