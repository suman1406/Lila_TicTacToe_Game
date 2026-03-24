import { matchInit, matchJoinAttempt, matchJoin, matchLeave, matchLoop, matchTerminate } from "./match_handler";

const rpcHealthcheck: nkruntime.RpcFunction = function (ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, payload: string): string {
    logger.info('Healthcheck RPC called');
    return JSON.stringify({ success: true });
}

function matchmakerMatched(context: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, matches: nkruntime.MatchmakerResult[]) {
    matches.forEach(function (match) {
        logger.info("Matched user: %s", match.presence.userId);
    });

    const matchId = nk.matchCreate("tic-tac-toe");
    return matchId;
}

export function InitModule(ctx: nkruntime.Context, logger: nkruntime.Logger, nk: nkruntime.Nakama, initializer: nkruntime.Initializer) {
    logger.info('Initializing Tic-Tac-Toe Module...');

    // Setup leaderboard
    try {
        nk.leaderboardCreate("tictactoe_wins", false, nkruntime.SortOrder.DESCENDING, nkruntime.Operator.BEST, "0 0 * * *", null);
        logger.info("Leaderboard tictactoe_wins initialized.");
    } catch(e) {
        logger.error("Error creating leaderboard: %s", e);
    }

    initializer.registerRpc('healthcheck', rpcHealthcheck);
    initializer.registerMatch('tic-tac-toe', {
        matchInit,
        matchJoinAttempt,
        matchJoin,
        matchLeave,
        matchLoop,
        matchTerminate,
        matchSignal: function(ctx, logger, nk, dispatcher, tick, state, data) { return { state, data: "" }; }
    });

    initializer.registerMatchmakerMatched(matchmakerMatched);

    logger.info('Tic-Tac-Toe Module Initialized Successfully!');
}
