import { GameState, Mark, createInitialState, makeMove } from "./domain/tic_tac_toe";

type Context = nkruntime.Context;
type Logger = nkruntime.Logger;
type MatchState = nkruntime.MatchState;
type MatchDispatcher = nkruntime.MatchDispatcher;
type Presence = nkruntime.Presence;

interface TicTacToeState {
    gameState: GameState;
    presences: Presence[];
    marks: { [userId: string]: Mark };
    emptyTicks: number;
}

export const matchInit = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, params: {[key: string]: string}): {state: MatchState, tickRate: number, label: string} {
    logger.info('MatchInit called');

    const state: TicTacToeState = {
        gameState: createInitialState(),
        presences: [],
        marks: {},
        emptyTicks: 0,
    };

    return {
        state,
        tickRate: 1, 
        label: 'tic-tac-toe'
    };
};

export const matchJoinAttempt = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, dispatcher: MatchDispatcher, tick: number, state: MatchState, presence: Presence, metadata: {[key: string]: any }): {state: MatchState, accept: boolean, rejectMessage?: string} | boolean {
    const s = state as TicTacToeState;
    
    if (s.presences.length >= 2) {
        return { state: s, accept: false, rejectMessage: 'Match full' };
    }

    return { state: s, accept: true };
};

export const matchJoin = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, dispatcher: MatchDispatcher, tick: number, state: MatchState, presences: Presence[]): {state: MatchState} | null {
    const s = state as TicTacToeState;
    
    for (const presence of presences) {
        s.presences.push(presence);
        if (!s.marks[presence.userId]) {
            s.marks[presence.userId] = Object.keys(s.marks).length === 0 ? Mark.X : Mark.O;
        }
    }

    dispatcher.broadcastMessage(1, JSON.stringify({ state: s.gameState, marks: s.marks }));

    return { state: s };
};

export const matchLeave = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, dispatcher: MatchDispatcher, tick: number, state: MatchState, presences: Presence[]): {state: MatchState} | null {
    const s = state as TicTacToeState;
    
    s.presences = s.presences.filter(p => !presences.some(lp => lp.userId === p.userId));

    if (!s.gameState.winner && !s.gameState.isDraw && s.presences.length === 1) {
        s.gameState.winner = s.marks[s.presences[0].userId];
        dispatcher.broadcastMessage(2, JSON.stringify(s.gameState)); 
        
        try {
            nk.leaderboardRecordWrite("tictactoe_wins", s.presences[0].userId, s.presences[0].username, 1);
        } catch(e) { /* leaderboard might not be set up yet */ }
    }

    if (s.presences.length === 0) {
        s.emptyTicks++;
    }

    return { state: s };
};

export const matchLoop = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, dispatcher: MatchDispatcher, tick: number, state: MatchState, messages: nkruntime.MatchMessage[]): {state: MatchState} | null {
    const s = state as TicTacToeState;

    if (s.presences.length === 0) {
        s.emptyTicks++;
        if (s.emptyTicks > 10) {
            return null; 
        }
    } else {
        s.emptyTicks = 0;
    }

    for (const message of messages) {
        if (message.opCode === 10) { 
            const data = JSON.parse(nk.binaryToString(message.data));
            const mark = s.marks[message.sender.userId];
            const moveResult = makeMove(s.gameState, data.index, mark);

            if (moveResult.success) {
                s.gameState = moveResult.state;
                dispatcher.broadcastMessage(1, JSON.stringify({ state: s.gameState, marks: s.marks }));

                if (s.gameState.winner) {
                    dispatcher.broadcastMessage(2, JSON.stringify({ state: s.gameState, marks: s.marks }));
                    const winnerId = Object.keys(s.marks).find(key => s.marks[key] === s.gameState.winner);
                    if (winnerId) {
                        try {
                            nk.leaderboardRecordWrite("tictactoe_wins", winnerId, "winner", 1);
                        } catch(e) {}
                    }
                } else if (s.gameState.isDraw) {
                    dispatcher.broadcastMessage(2, JSON.stringify({ state: s.gameState, marks: s.marks }));
                }
            } else {
                dispatcher.broadcastMessage(3, JSON.stringify({error: moveResult.error}), [message.sender]);
            }
        }
    }

    return { state: s };
};

export const matchTerminate = function (ctx: Context, logger: Logger, nk: nkruntime.Nakama, dispatcher: MatchDispatcher, tick: number, state: MatchState, graceSeconds: number): {state: MatchState} | null {
    return { state };
};
