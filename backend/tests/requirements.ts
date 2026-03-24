import assert from "node:assert/strict";
import { Client, Match, MatchData, MatchmakerMatched, Presence, Session, Socket } from "@heroiclabs/nakama-js";

type GameMode = "classic" | "timed";

enum Mark {
  EMPTY = 0,
  X = 1,
  O = 2,
}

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

interface TestPlayer {
  label: string;
  client: Client;
  session: Session;
  socket: Socket;
}

class MatchTracker {
  player: TestPlayer;
  match: Match | null = null;
  expectedMatchId: string | null = null;
  players: Presence[] = [];
  payloads: MatchPayload[] = [];
  errors: string[] = [];

  constructor(player: TestPlayer) {
    this.player = player;
  }

  attach(): void {
    this.player.socket.onmatchdata = (matchData: MatchData) => {
      const boundMatchId = this.match?.match_id || this.expectedMatchId;
      if (!boundMatchId || matchData.match_id !== boundMatchId) {
        return;
      }

      const payload = JSON.parse(new TextDecoder().decode(matchData.data)) as MatchPayload;
      if (matchData.op_code === 3) {
        this.errors.push(payload.error || "Server rejected the move.");
        return;
      }

      this.payloads.push(payload);
    };

    this.player.socket.onmatchpresence = (presenceEvent) => {
      const boundMatchId = this.match?.match_id || this.expectedMatchId;
      if (!boundMatchId || presenceEvent.match_id !== boundMatchId) {
        return;
      }

      const existing = new Map(this.players.map((presence) => [presence.user_id, presence]));
      (presenceEvent.joins ?? []).forEach((presence) => existing.set(presence.user_id, presence));
      (presenceEvent.leaves ?? []).forEach((presence) => existing.delete(presence.user_id));
      this.players = Array.from(existing.values());
    };
  }

  async join(matchId?: string, token?: string): Promise<void> {
    this.attach();
    this.expectedMatchId = matchId ?? null;
    this.match = token
      ? await this.player.socket.joinMatch(undefined, token)
      : await this.player.socket.joinMatch(matchId);
    this.expectedMatchId = this.match.match_id;
    this.players = this.match.presences ?? [];
  }

  latest(): MatchPayload | null {
    return this.payloads.length > 0 ? this.payloads[this.payloads.length - 1] : null;
  }

  myMark(): Mark {
    const latest = this.latest();
    if (!latest?.marks) {
      return Mark.EMPTY;
    }
    return latest.marks[this.player.session.user_id] ?? Mark.EMPTY;
  }

  async waitFor(predicate: (payload: MatchPayload) => boolean, timeoutMs: number, description: string): Promise<MatchPayload> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      for (let i = 0; i < this.payloads.length; i += 1) {
        if (predicate(this.payloads[i])) {
          return this.payloads[i];
        }
      }
      await sleep(100);
    }

    throw new Error(`${this.player.label}: timed out waiting for ${description}`);
  }
}

const HOST = process.env.NAKAMA_HOST || "127.0.0.1";
const PORT = process.env.NAKAMA_PORT || "7350";
const SERVER_KEY = process.env.NAKAMA_SERVER_KEY || "defaultkey";
const USE_SSL = process.env.NAKAMA_USE_SSL === "true";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePayload<T>(payload: unknown): T {
  return typeof payload === "string" ? JSON.parse(payload) as T : payload as T;
}

function createClient(): Client {
  return new Client(SERVER_KEY, HOST, PORT, USE_SSL);
}

async function createPlayer(prefix: string): Promise<TestPlayer> {
  const client = createClient();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const username = `${prefix}-${suffix}`.slice(0, 24);
  const session = await client.authenticateDevice(`device-${suffix}`, true, username);
  const socket = client.createSocket(USE_SSL, false);
  await socket.connect(session, true);
  return { label: username, client, session, socket };
}

async function rpc<T>(player: TestPlayer, id: string, payload: object): Promise<T> {
  const response = await player.client.rpc(player.session, id, payload);
  return parsePayload<T>(response.payload);
}

async function waitForMatchmaker(player: TestPlayer, mode: GameMode): Promise<MatchmakerMatched> {
  return new Promise<MatchmakerMatched>(async (resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${player.label}: matchmaking timed out`)), 15000);
    player.socket.onmatchmakermatched = (matched) => {
      clearTimeout(timeout);
      resolve(matched);
    };

    try {
      await player.socket.addMatchmaker("*", 2, 2, {
        game: "tic-tac-toe",
        mode,
        turnSeconds: mode === "timed" ? "30" : "0",
      });
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
}

async function sendMove(tracker: MatchTracker, index: number): Promise<void> {
  assert.ok(tracker.match, `${tracker.player.label} is not in a match`);
  await tracker.player.socket.sendMatchState(
    tracker.match.match_id,
    10,
    new TextEncoder().encode(JSON.stringify({ index }))
  );
}

async function playMove(active: MatchTracker, passive: MatchTracker, index: number, placedMark: Mark): Promise<void> {
  await sendMove(active, index);
  await Promise.all([
    active.waitFor((payload) => payload.state.board[index] === placedMark, 4000, `move ${index}`),
    passive.waitFor((payload) => payload.state.board[index] === placedMark, 4000, `move ${index}`),
  ]);
}

async function waitForReady(trackers: MatchTracker[], mode: GameMode, timeoutMs: number = 10000): Promise<void> {
  await Promise.all(
    trackers.map((tracker) => tracker.waitFor(
      (payload) => payload.playerCount === 2 && payload.mode === mode,
      timeoutMs,
      `${mode} match readiness`
    ))
  );
}

async function leaveMatch(tracker: MatchTracker): Promise<void> {
  if (tracker.match) {
    await tracker.player.socket.leaveMatch(tracker.match.match_id);
  }
}

async function waitForRooms(
  player: TestPlayer,
  expectedRoomIds: string[],
  timeoutMs: number
): Promise<Array<{ matchId: string; mode: GameMode; size: number }>> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const rooms = await rpc<{ matches: Array<{ matchId: string; mode: GameMode; size: number }> }>(player, "list_rooms", {});
    const listedIds = rooms.matches.map((match) => match.matchId);
    const allVisible = expectedRoomIds.every((roomId) => listedIds.includes(roomId));
    if (allVisible) {
      return rooms.matches;
    }
    await sleep(250);
  }

  throw new Error(`Timed out waiting for rooms: ${expectedRoomIds.join(", ")}`);
}

async function waitForPlayerStats(
  player: TestPlayer,
  predicate: (payload: { stats: any; rank: number | null }) => boolean,
  timeoutMs: number
): Promise<{ stats: any; rank: number | null }> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const payload = await rpc<{ stats: any; rank: number | null }>(player, "get_player_stats", {});
    if (predicate(payload)) {
      return payload;
    }
    await sleep(500);
  }

  throw new Error(`${player.label}: timed out waiting for persisted player stats`);
}

async function main(): Promise<void> {
  const createdPlayers: TestPlayer[] = [];
  const register = async (prefix: string) => {
    const player = await createPlayer(prefix);
    createdPlayers.push(player);
    return player;
  };

  try {
    const alice = await register("alice");
    const bob = await register("bob");
    const timedA = await register("timed-a");
    const timedB = await register("timed-b");
    const roomHostA = await register("room-host-a");
    const roomHostB = await register("room-host-b");
    const roomGuestA = await register("room-guest-a");
    const roomGuestB = await register("room-guest-b");
    const charlie = await register("charlie");

    const health = await rpc<{ success: boolean }>(alice, "healthcheck", {});
    assert.equal(health.success, true, "healthcheck RPC should return success");

    const [aliceMatched, bobMatched] = await Promise.all([
      waitForMatchmaker(alice, "classic"),
      waitForMatchmaker(bob, "classic"),
    ]);
    assert.equal(aliceMatched.match_id, bobMatched.match_id, "classic matchmaking should place both players in the same match");

    const classicAlice = new MatchTracker(alice);
    const classicBob = new MatchTracker(bob);
    await Promise.all([
      classicAlice.join(aliceMatched.match_id, aliceMatched.token || undefined),
      classicBob.join(bobMatched.match_id, bobMatched.token || undefined),
    ]);
    await waitForReady([classicAlice, classicBob], "classic");

    const classicX = classicAlice.myMark() === Mark.X ? classicAlice : classicBob;
    const classicO = classicX === classicAlice ? classicBob : classicAlice;

    await playMove(classicX, classicO, 0, Mark.X);
    await playMove(classicO, classicX, 3, Mark.O);
    await playMove(classicX, classicO, 1, Mark.X);
    await playMove(classicO, classicX, 4, Mark.O);
    await playMove(classicX, classicO, 2, Mark.X);

    const classicResult = await classicX.waitFor(
      (payload) => payload.state.winner === Mark.X && payload.winnerUserId === classicX.player.session.user_id,
      4000,
      "classic win"
    );
    assert.equal(classicResult.winnerUserId, classicX.player.session.user_id, "classic winner should match the X player");
    assert.equal(classicO.errors.length, 0, "classic loser should not receive protocol errors");
    console.log("PASS classic matchmaking and authoritative gameplay");

    const [timedMatchedA, timedMatchedB] = await Promise.all([
      waitForMatchmaker(timedA, "timed"),
      waitForMatchmaker(timedB, "timed"),
    ]);
    assert.equal(timedMatchedA.match_id, timedMatchedB.match_id, "timed matchmaking should place both players in the same match");

    const timedTrackerA = new MatchTracker(timedA);
    const timedTrackerB = new MatchTracker(timedB);
    await Promise.all([
      timedTrackerA.join(timedMatchedA.match_id, timedMatchedA.token || undefined),
      timedTrackerB.join(timedMatchedB.match_id, timedMatchedB.token || undefined),
    ]);
    const timedReady = await timedTrackerA.waitFor(
      (payload) => payload.playerCount === 2 && payload.mode === "timed" && typeof payload.turnDeadlineAt === "number",
      10000,
      "timed match readiness"
    );
    assert.equal(timedReady.mode, "timed", "timed matchmaking should propagate mode selection");
    console.log("PASS timed matchmaking mode selection");

    await Promise.all([leaveMatch(timedTrackerA), leaveMatch(timedTrackerB)]);

    const roomA = await rpc<{ matchId: string; mode: GameMode }>(roomHostA, "create_room", { mode: "classic" });
    const roomB = await rpc<{ matchId: string; mode: GameMode }>(roomHostB, "create_room", { mode: "classic" });

    const roomHostTrackerA = new MatchTracker(roomHostA);
    const roomHostTrackerB = new MatchTracker(roomHostB);
    await Promise.all([
      roomHostTrackerA.join(roomA.matchId),
      roomHostTrackerB.join(roomB.matchId),
    ]);
    await Promise.all([
      roomHostTrackerA.waitFor((payload) => payload.playerCount === 1 && payload.mode === "classic", 4000, "room A host join"),
      roomHostTrackerB.waitFor((payload) => payload.playerCount === 1 && payload.mode === "classic", 4000, "room B host join"),
    ]);

    const listedRooms = await waitForRooms(roomGuestA, [roomA.matchId, roomB.matchId], 8000);
    const targetRooms = listedRooms.filter((match) => match.matchId === roomA.matchId || match.matchId === roomB.matchId);
    assert.ok(targetRooms.every((match) => match.mode === "classic"), "listed test rooms should preserve classic mode");

    const roomGuestTrackerA = new MatchTracker(roomGuestA);
    const roomGuestTrackerB = new MatchTracker(roomGuestB);
    await Promise.all([
      roomGuestTrackerA.join(roomA.matchId),
      roomGuestTrackerB.join(roomB.matchId),
    ]);
    await waitForReady([roomHostTrackerA, roomGuestTrackerA], "classic");
    await waitForReady([roomHostTrackerB, roomGuestTrackerB], "classic");

    const isolatedMover = roomHostTrackerA.myMark() === Mark.X ? roomHostTrackerA : roomGuestTrackerA;
    const isolatedPassive = isolatedMover === roomHostTrackerA ? roomGuestTrackerA : roomHostTrackerA;
    await playMove(isolatedMover, isolatedPassive, 0, Mark.X);
    await sleep(1000);
    const roomBLatest = roomHostTrackerB.latest();
    assert.ok(roomBLatest, "room B should have initial state");
    assert.equal(roomBLatest.state.board[0], Mark.EMPTY, "room B board must remain isolated from room A moves");
    console.log("PASS room discovery, joins, and concurrent isolation");

    await Promise.all([
      leaveMatch(classicAlice),
      leaveMatch(classicBob),
      leaveMatch(roomHostTrackerA),
      leaveMatch(roomGuestTrackerA),
      leaveMatch(roomHostTrackerB),
      leaveMatch(roomGuestTrackerB),
    ]);

    const timedRoom = await rpc<{ matchId: string; mode: GameMode; turnSeconds: number }>(
      charlie,
      "create_room",
      { mode: "timed", turnSeconds: 2 }
    );
    const charlieTracker = new MatchTracker(charlie);
    const aliceTimedTracker = new MatchTracker(alice);
    await charlieTracker.join(timedRoom.matchId);
    await charlieTracker.waitFor((payload) => payload.playerCount === 1 && payload.mode === "timed", 4000, "timed host join");
    await aliceTimedTracker.join(timedRoom.matchId);

    await waitForReady([charlieTracker, aliceTimedTracker], "timed");
    const timeoutResult = await aliceTimedTracker.waitFor(
      (payload) => payload.reason === "timeout" && payload.state.winner !== null,
      7000,
      "timed timeout resolution"
    );
    assert.equal(timeoutResult.winnerUserId, alice.session.user_id, "Alice should win when Charlie times out");
    console.log("PASS timed room countdown and automatic forfeit");

    const aliceStats = await waitForPlayerStats(alice, (payload) => payload.stats.wins === 2, 6000);
    const bobStats = await rpc<{ stats: any; rank: number | null }>(bob, "get_player_stats", {});
    const charlieStats = await rpc<{ stats: any; rank: number | null }>(charlie, "get_player_stats", {});

    assert.equal(aliceStats.stats.wins, 2, "Alice should have two wins persisted");
    assert.equal(aliceStats.stats.losses, 0, "Alice should have zero losses");
    assert.equal(aliceStats.stats.currentWinStreak, 2, "Alice should have a two-game win streak");
    assert.equal(aliceStats.stats.bestWinStreak, 2, "Alice best streak should be persisted");
    assert.equal(aliceStats.stats.timeoutsWon, 1, "Alice timeout win should be tracked");
    assert.equal(bobStats.stats.losses, 1, "Bob loss should be persisted");
    assert.equal(charlieStats.stats.losses, 1, "Charlie timeout loss should be persisted");
    assert.equal(charlieStats.stats.timeoutsLost, 1, "Charlie timeout loss counter should be tracked");
    assert.ok(typeof aliceStats.rank === "number" || aliceStats.rank === null, "rank should be returned with player stats");

    const rankingRecords = await alice.client.listLeaderboardRecords(alice.session, "tictactoe_rankings", [alice.session.user_id], 1);
    const winsRecords = await alice.client.listLeaderboardRecords(alice.session, "tictactoe_wins", [alice.session.user_id], 1);
    const aliceRanking = rankingRecords.owner_records?.[0];
    const aliceWins = winsRecords.owner_records?.[0];

    assert.ok(aliceRanking, "Alice ranking record should exist");
    assert.ok(aliceWins, "Alice wins record should exist");
    assert.equal(aliceRanking?.score, 2, "ranking leaderboard should reflect persisted wins");
    assert.equal(aliceRanking?.subscore, 2, "ranking leaderboard tiebreaker should reflect best streak");
    assert.equal(aliceRanking?.metadata?.timeoutsWon, 1, "ranking metadata should expose timeout stats");
    assert.equal(aliceWins?.score, 2, "wins leaderboard should expose total wins");
    console.log("PASS persistent stats and leaderboard metadata");
  } finally {
    await Promise.all(createdPlayers.map(async (player) => {
      try {
        player.socket.disconnect(false);
      } catch (_error) {
        return;
      }
    }));
  }
}

main().catch((error) => {
  console.error("FAIL", error);
  process.exitCode = 1;
});
