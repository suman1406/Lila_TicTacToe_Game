export type GameMode = "classic" | "timed";

export type GameEndReason = "win" | "draw" | "timeout" | "opponent_left";

export type PlayerOutcome = "win" | "loss" | "draw";

export interface PlayerIdentity {
  userId: string;
  username: string;
}

export interface PlayerStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  currentWinStreak: number;
  bestWinStreak: number;
  timeoutsWon: number;
  timeoutsLost: number;
  lastResult: string | null;
  updatedAt: string;
}

export interface MatchResultUpdate {
  player: PlayerIdentity;
  outcome: PlayerOutcome;
  reason: GameEndReason;
}

export const GAME_NAME = "tic-tac-toe";
export const PLAYER_STATS_COLLECTION = "player_stats";
export const PLAYER_STATS_KEY = "summary";
export const WINS_LEADERBOARD_ID = "tictactoe_wins";
export const RANKINGS_LEADERBOARD_ID = "tictactoe_rankings";
export const DEFAULT_TURN_SECONDS = 30;

function createDefaultStats(): PlayerStats {
  return {
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    timeoutsWon: 0,
    timeoutsLost: 0,
    lastResult: null,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeGameMode(value: unknown): GameMode {
  return value === "timed" ? "timed" : "classic";
}

export function normalizeTurnSeconds(value: unknown, fallback: number = DEFAULT_TURN_SECONDS): number {
  const parsed = typeof value === "number" ? value : parseInt(String(value ?? fallback), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(120, Math.max(2, parsed));
}

export function parsePayload(payload: string): Record<string, unknown> {
  if (!payload) {
    return {};
  }

  const tryParse = function (value: string): Record<string, unknown> | null {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object") {
        return parsed as Record<string, unknown>;
      }

      if (typeof parsed === "string" && parsed) {
        return tryParse(parsed);
      }
    } catch (_error) {
      return null;
    }

    return null;
  };

  const candidates = [payload];
  if (payload.charAt(0) === "\"" && payload.charAt(payload.length - 1) === "\"") {
    candidates.push(payload.slice(1, payload.length - 1));
  }

  const unescaped = payload.replace(/\\"/g, "\"");
  if (unescaped !== payload) {
    candidates.push(unescaped);
  }

  const withoutBackslashes = payload.replace(/\\/g, "");
  if (withoutBackslashes !== payload) {
    candidates.push(withoutBackslashes);
  }

  const objectStart = unescaped.indexOf("{");
  const objectEnd = unescaped.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    candidates.push(unescaped.slice(objectStart, objectEnd + 1));
  }

  const strippedObjectStart = withoutBackslashes.indexOf("{");
  const strippedObjectEnd = withoutBackslashes.lastIndexOf("}");
  if (strippedObjectStart >= 0 && strippedObjectEnd > strippedObjectStart) {
    candidates.push(withoutBackslashes.slice(strippedObjectStart, strippedObjectEnd + 1));
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const parsed = tryParse(candidates[i]);
    if (parsed) {
      return parsed;
    }
  }

  const extracted: { [key: string]: unknown } = {};
  const normalized = payload.replace(/\\/g, "");
  const modeMatch = normalized.match(/"mode"\s*:\s*"([^"]+)"/);
  const turnSecondsMatch = normalized.match(/"turnSeconds"\s*:\s*(\d+)/);

  if (modeMatch) {
    extracted.mode = modeMatch[1];
  }

  if (turnSecondsMatch) {
    extracted.turnSeconds = parseInt(turnSecondsMatch[1], 10);
  }

  if (Object.keys(extracted).length > 0) {
    return extracted;
  }

  return {};
}

export function readPlayerStats(nk: nkruntime.Nakama, userId: string): PlayerStats {
  const objects = nk.storageRead([
    {
      collection: PLAYER_STATS_COLLECTION,
      key: PLAYER_STATS_KEY,
      userId,
    },
  ]);

  const stored = objects[0] ? (objects[0].value as Partial<PlayerStats>) : undefined;
  if (!stored) {
    return createDefaultStats();
  }

  const merged = createDefaultStats() as unknown as { [key: string]: unknown };
  Object.keys(stored).forEach((key) => {
    merged[key] = (stored as { [key: string]: unknown })[key];
  });
  return merged as unknown as PlayerStats;
}

function buildStatsMetadata(stats: PlayerStats): { [key: string]: unknown } {
  const gamesPlayed = stats.gamesPlayed || 0;

  return {
    wins: stats.wins,
    losses: stats.losses,
    draws: stats.draws,
    gamesPlayed,
    currentWinStreak: stats.currentWinStreak,
    bestWinStreak: stats.bestWinStreak,
    timeoutsWon: stats.timeoutsWon,
    timeoutsLost: stats.timeoutsLost,
    winRate: gamesPlayed === 0 ? 0 : Number(((stats.wins / gamesPlayed) * 100).toFixed(2)),
    updatedAt: stats.updatedAt,
  };
}

function applyResult(current: PlayerStats, outcome: PlayerOutcome, reason: GameEndReason): PlayerStats {
  const next = createDefaultStats();
  next.gamesPlayed = current.gamesPlayed + 1;
  next.wins = current.wins;
  next.losses = current.losses;
  next.draws = current.draws;
  next.currentWinStreak = current.currentWinStreak;
  next.bestWinStreak = current.bestWinStreak;
  next.timeoutsWon = current.timeoutsWon;
  next.timeoutsLost = current.timeoutsLost;
  next.updatedAt = new Date().toISOString();
  next.lastResult = outcome + ":" + reason;

  if (outcome === "win") {
    next.wins += 1;
    next.currentWinStreak += 1;
    next.bestWinStreak = Math.max(next.bestWinStreak, next.currentWinStreak);
    if (reason === "timeout") {
      next.timeoutsWon += 1;
    }
    return next;
  }

  if (outcome === "loss") {
    next.losses += 1;
    next.currentWinStreak = 0;
    if (reason === "timeout") {
      next.timeoutsLost += 1;
    }
    return next;
  }

  next.draws += 1;
  next.currentWinStreak = 0;
  return next;
}

export function getPlayerRank(nk: nkruntime.Nakama, userId: string): number | null {
  try {
    const list = nk.leaderboardRecordsHaystack(RANKINGS_LEADERBOARD_ID, userId, 1, "", 0);
    const ownerRecord = list.ownerRecords && list.ownerRecords.length > 0 ? list.ownerRecords[0] : null;
    return ownerRecord ? ownerRecord.rank : null;
  } catch (_error) {
    return null;
  }
}

export function updatePlayerStatsAndLeaderboards(
  nk: nkruntime.Nakama,
  logger: nkruntime.Logger,
  updates: MatchResultUpdate[]
): void {
  const uniqueUpdates = new Map<string, MatchResultUpdate>();
  updates.forEach((update) => uniqueUpdates.set(update.player.userId, update));

  uniqueUpdates.forEach((update) => {
    const stats = applyResult(readPlayerStats(nk, update.player.userId), update.outcome, update.reason);

    nk.storageWrite([
      {
        collection: PLAYER_STATS_COLLECTION,
        key: PLAYER_STATS_KEY,
        userId: update.player.userId,
        value: stats,
        permissionRead: 2,
        permissionWrite: 0,
      },
    ]);

    const metadata = buildStatsMetadata(stats);

    nk.leaderboardRecordWrite(
      WINS_LEADERBOARD_ID,
      update.player.userId,
      update.player.username,
      stats.wins,
      0,
      metadata,
      nkruntime.OverrideOperator.SET
    );

    // Use gamesPlayed as subscore so that every result (win, loss, draw)
    // produces a unique score+subscore pair, forcing Nakama to always
    // update the leaderboard metadata even when wins hasn't changed.
    nk.leaderboardRecordWrite(
      RANKINGS_LEADERBOARD_ID,
      update.player.userId,
      update.player.username,
      stats.wins,
      stats.gamesPlayed,
      metadata,
      nkruntime.OverrideOperator.SET
    );

    logger.info(
      "Updated stats for %s: wins=%d losses=%d draws=%d streak=%d best=%d",
      update.player.userId,
      stats.wins,
      stats.losses,
      stats.draws,
      stats.currentWinStreak,
      stats.bestWinStreak
    );
  });
}
