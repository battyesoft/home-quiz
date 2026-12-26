/**
 * QuizGame Durable Object
 *
 * One instance per game PIN. Holds all player WebSockets, live game state
 * (in SQLite storage), and the question timer (via alarms).
 *
 * Single-threaded: no race conditions on answer recording or buzz-first logic.
 *
 * Message protocol (JSON over WebSocket):
 *
 * Client → server:
 *   { type: 'join',       playerName, avatar }
 *   { type: 'host_start', quizId }
 *   { type: 'answer',     optionIndex }          // -1 = timeout
 *   { type: 'next' }                             // host advances
 *
 * Server → client:
 *   { type: 'joined',          playerId, gamePin }
 *   { type: 'player_joined',   players, playerName? }
 *   { type: 'question',        questionIndex, text, options, timeLimit, totalQuestions,
 *                              timeRemaining?, alreadyAnswered?, questionEnded? }
 *   { type: 'answer_result',   correct, points, totalPoints, timedOut }
 *   { type: 'player_answered', playerName, questionIndex, optionIndex, correct }
 *   { type: 'player_disconnected', playerName }
 *   { type: 'player_reconnected',  playerName }
 *   { type: 'leaderboard',     leaderboard, questionIndex }
 *   { type: 'game_ended',      leaderboard }
 *   { type: 'error',           message }
 */

import { Env } from './index';

interface Player {
  id: string;
  name: string;
  avatar: string;
  totalPoints: number;
  socketSessionId: string | null; // null = disconnected
}

interface Answer {
  playerId: string;
  optionIndex: number;
  points: number;
  timestamp: number;
}

type AnswerRecord = Record<string, Answer>;

interface GameState {
  pin: string;
  quizId: string;
  state: 'waiting' | 'active' | 'ended';
  currentQuestionIndex: number;
  questionStartTime: number; // ms epoch
  showingLeaderboard: boolean;
  hostSessionId: string | null;
  questionOrder: number[]; // question indices in play order
}

export class QuizGame {
  private state: DurableObjectState;
  private env: Env;

  // In-memory maps keyed by Hibernation session ID
  private sockets = new Map<string, WebSocket>();
  private sessionToPlayerId = new Map<string, string>();
  private players = new Map<string, Player>(); // playerId → Player
  private answers = new Map<string, Answer>();  // playerId → Answer (current question)

  // Loaded once at game start, kept in memory for the life of the game
  private questions: Array<{
    id: string; text: string; imageUrl: string; videoUrl: string;
    musicUrl: string; musicStartTime: number; timeLimit: number;
    progressiveReveal: boolean;
    options: Array<{ id: string; text: string; isCorrect: boolean }>;
  }> = [];

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  // ── Entry point ─────────────────────────────────────────────────────────────

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // State-read endpoint: used by handleGetGame so the host can reconnect.
    if (request.method === 'GET' && url.pathname === '/state') {
      const gameState = await this.loadGameState();
      if (!gameState) {
        return new Response(JSON.stringify({ error: 'Game not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const stored = await this.state.storage.get<Record<string, Player>>('players');
      const players = stored ? Object.values(stored) : [];
      return new Response(JSON.stringify({
        state: gameState.state,
        pin:   gameState.pin,
        players: players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar })),
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const { 0: client, 1: server } = new WebSocketPair();

    // Assign a stable session ID as a tag — this persists across hibernation.
    // Tags are the ONLY way to identify a WebSocket after the DO wakes up.
    const sessionId = crypto.randomUUID();
    this.state.acceptWebSocket(server, [sessionId]);

    return new Response(null, { status: 101, webSocket: client });
  }

  // ── WebSocket Hibernation handlers ──────────────────────────────────────────

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(message); } catch { return; }

    // Tags are set at acceptWebSocket time — this is the stable session ID.
    const sessionId = this.state.getTags(ws)[0];
    if (!sessionId) return; // should never happen
    this.sockets.set(sessionId, ws);

    // Restore in-memory state that may have been cleared by DO hibernation.
    await this.restoreInMemoryState();

    const type = msg.type as string;

    switch (type) {
      case 'join':
        await this.handleJoin(ws, sessionId, msg);
        break;
      case 'host_init':
        await this.handleHostInit(ws, sessionId, msg);
        break;
      case 'host_start':
        await this.handleHostStart(ws, sessionId, msg);
        break;
      case 'answer':
        await this.handleAnswer(ws, sessionId, msg);
        break;
      case 'next':
        await this.handleNext(ws, sessionId);
        break;
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const sessionId = this.state.getTags(ws)[0];
    if (!sessionId) return;
    this.sockets.delete(sessionId);

    const playerId = this.sessionToPlayerId.get(sessionId);
    if (!playerId) return;

    const player = this.players.get(playerId);
    if (!player) return;

    player.socketSessionId = null;
    await this.persistPlayers();

    const gameState = await this.loadGameState();
    if (gameState?.state === 'active' && gameState.hostSessionId !== sessionId) {
      this.broadcastToHost(gameState, { type: 'player_disconnected', playerName: player.name });
    } else if (gameState?.state === 'waiting') {
      // Broadcast updated player list to the host so the lobby count is correct
      this.broadcastPlayerList(gameState);
    }
  }

  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    console.error('WebSocket error:', error);
    await this.webSocketClose(ws, 1011, 'error');
  }

  // ── Alarm (question timer) ───────────────────────────────────────────────────

  async alarm(): Promise<void> {
    // Restore in-memory state that may have been cleared by DO hibernation.
    await this.restoreInMemoryState();

    const gameState = await this.loadGameState();
    if (!gameState || gameState.state !== 'active' || gameState.showingLeaderboard) return;

    // Time's up — end the current question
    await this.endQuestion(gameState);
  }

  // ── Handlers ────────────────────────────────────────────────────────────────

  private async handleJoin(
    ws: WebSocket, sessionId: string, msg: Record<string, unknown>
  ): Promise<void> {
    const playerName = (msg.playerName as string)?.trim();
    const avatar     = (msg.avatar as string) ?? '🦁';
    const gameState  = await this.loadGameState();

    if (!playerName) {
      this.send(ws, { type: 'error', message: 'Player name required' });
      return;
    }
    if (playerName.length > 30) {
      this.send(ws, { type: 'error', message: 'Player name must be 30 characters or fewer' });
      return;
    }
    if (!gameState) {
      this.send(ws, { type: 'error', message: 'Game not found' });
      return;
    }
    if (gameState.state === 'ended') {
      this.send(ws, { type: 'error', message: 'Game already started' });
      return;
    }

    // Find existing player by name (reconnect path)
    let player = [...this.players.values()].find(p => p.name === playerName);

    if (player) {
      // Reconnect
      player.socketSessionId = sessionId;
      this.sessionToPlayerId.set(sessionId, player.id);
      await this.persistPlayers();

      // Include totalPoints so the Flutter client can restore myPoints on rejoin
      this.send(ws, { type: 'joined', playerId: player.id, gamePin: gameState.pin, totalPoints: player.totalPoints });
      this.broadcastPlayerList(gameState, playerName);

      // Send current game state to reconnecting player
      if (gameState.state === 'active') {
        await this.sendCurrentStateToPlayer(ws, gameState, player);
      }

      // Notify host of reconnect
      if (gameState.hostSessionId) {
        this.broadcastToHost(gameState, { type: 'player_reconnected', playerName });
      }
      return;
    }

    if (gameState.state !== 'waiting') {
      this.send(ws, { type: 'error', message: 'Game already started' });
      return;
    }

    // New player
    player = {
      id: crypto.randomUUID(),
      name: playerName,
      avatar,
      totalPoints: 0,
      socketSessionId: sessionId,
    };
    this.players.set(player.id, player);
    this.sessionToPlayerId.set(sessionId, player.id);
    await this.persistPlayers();

    this.send(ws, { type: 'joined', playerId: player.id, gamePin: gameState.pin });
    this.broadcastPlayerList(gameState);
    this.logEvent('info', 'player_joined', gameState.pin, { playerName });
  }

  private async handleHostInit(
    ws: WebSocket, sessionId: string, msg: Record<string, unknown>
  ): Promise<void> {
    const quizId = msg.quizId as string;
    if (!quizId) {
      this.send(ws, { type: 'error', message: 'quizId required' });
      return;
    }
    let gameState = await this.loadGameState();
    if (!gameState) {
      // First connection — create the waiting game state
      const pin = this.state.id.name ?? 'UNKNOWN';
      gameState = {
        pin, quizId, state: 'waiting',
        currentQuestionIndex: 0, questionStartTime: 0,
        showingLeaderboard: false, hostSessionId: sessionId,
        questionOrder: [],
      };
      await this.saveGameState(gameState);
    } else if (gameState.state === 'ended') {
      // PIN was reused — reset to a fresh waiting state for the new session
      this.players.clear();
      this.sessionToPlayerId.clear();
      this.answers.clear();
      this.questions = [];
      await this.state.storage.delete('players');
      await this.state.storage.deleteAlarm();
      gameState = {
        pin: gameState.pin, quizId, state: 'waiting',
        currentQuestionIndex: 0, questionStartTime: 0,
        showingLeaderboard: false, hostSessionId: sessionId,
        questionOrder: [],
      };
      await this.saveGameState(gameState);
    } else {
      // Reconnect — just update the host session ID
      gameState.hostSessionId = sessionId;
      await this.saveGameState(gameState);
    }
    // Reload any players persisted in storage
    const stored = await this.state.storage.get<Record<string, Player>>('players');
    if (stored) {
      for (const [id, p] of Object.entries(stored)) {
        if (!this.players.has(id)) this.players.set(id, p);
      }
    }
    const players = [...this.players.values()]
      .map(p => ({ id: p.id, name: p.name, avatar: p.avatar }));
    this.send(ws, { type: 'lobby_ready', players, gamePin: gameState.pin });
  }

  private async handleHostStart(
    ws: WebSocket, sessionId: string, msg: Record<string, unknown>
  ): Promise<void> {
    const quizId  = msg.quizId  as string;
    const shuffle = msg.shuffle as boolean | undefined;
    if (!quizId) {
      this.send(ws, { type: 'error', message: 'quizId required' });
      return;
    }

    const gameState = await this.loadGameState();
    if (!gameState) {
      this.send(ws, { type: 'error', message: 'Game not initialized' });
      return;
    }

    // Only the established host may start the game
    if (gameState.hostSessionId && gameState.hostSessionId !== sessionId) {
      this.send(ws, { type: 'error', message: 'Only the host can start the game' });
      return;
    }

    if (gameState.state !== 'waiting') {
      this.send(ws, { type: 'error', message: 'Game already started' });
      return;
    }

    gameState.hostSessionId = sessionId;
    gameState.state = 'active';
    gameState.currentQuestionIndex = 0;

    // Load quiz questions from D1
    await this.loadQuestions(quizId);
    const order = this.questions.map((_, i) => i);
    if (shuffle) {
      // Fisher-Yates shuffle
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    gameState.questionOrder = order;

    await this.saveGameState(gameState);
    await this.emitQuestion(gameState);
    this.logEvent('info', 'game_started', gameState.pin,
      { quizId, questions: this.questions.length, shuffle: !!shuffle });
  }

  private async handleAnswer(
    ws: WebSocket, sessionId: string, msg: Record<string, unknown>
  ): Promise<void> {
    const optionIndex = msg.optionIndex as number;
    const gameState   = await this.loadGameState();

    if (!gameState || gameState.state !== 'active' || gameState.showingLeaderboard) return;

    const playerId = this.sessionToPlayerId.get(sessionId);
    if (!playerId) return;
    if (this.answers.has(playerId)) return; // already answered

    const player = this.players.get(playerId);
    if (!player) return;

    const question = this.questions[gameState.questionOrder[gameState.currentQuestionIndex]];
    if (!question) return;

    const now = Date.now();
    const elapsed = now - gameState.questionStartTime;
    const timeLimit = question.timeLimit * 1000;
    const timedOut = optionIndex === -1;

    const isCorrect = !timedOut &&
      question.options[optionIndex]?.isCorrect === true;

    const points = isCorrect
      ? Math.max(0, Math.floor(1000 * Math.max(0, 1 - elapsed / timeLimit)))
      : 0;

    const answer: Answer = { playerId, optionIndex, points, timestamp: now };
    this.answers.set(playerId, answer);
    // Persist answers so they survive DO hibernation
    await this.state.storage.put<AnswerRecord>('answers', Object.fromEntries(this.answers));

    player.totalPoints += points;
    // Persist updated score so it survives DO hibernation (#18 complete fix)
    await this.persistPlayers();

    // Notify the answering player
    this.send(ws, {
      type: 'answer_result',
      correct: isCorrect,
      timedOut,
      points,
      totalPoints: player.totalPoints,
    });

    // Notify the host
    this.broadcastToHost(gameState, {
      type: 'player_answered',
      playerName: player.name,
      questionIndex: gameState.currentQuestionIndex,
      optionIndex,
      correct: isCorrect,
    });
  }

  private async handleNext(ws: WebSocket, sessionId: string): Promise<void> {
    const gameState = await this.loadGameState();
    if (!gameState || gameState.hostSessionId !== sessionId) return;

    if (gameState.showingLeaderboard) {
      // Advance to next question or end game
      const nextIndex = gameState.currentQuestionIndex + 1;
      if (nextIndex >= this.questions.length) {
        await this.endGame(gameState);
      } else {
        gameState.currentQuestionIndex = nextIndex;
        gameState.showingLeaderboard = false;
        await this.saveGameState(gameState);
        await this.emitQuestion(gameState);
      }
    } else {
      // Host skips to end of question early
      await this.state.storage.deleteAlarm();
      await this.endQuestion(gameState);
    }
  }

  // ── Game flow helpers ────────────────────────────────────────────────────────

  private async emitQuestion(gameState: GameState): Promise<void> {
    const q = this.questions[gameState.questionOrder[gameState.currentQuestionIndex]];
    if (!q) return;

    this.answers.clear();
    // Clear persisted answers for the new question (bug #18)
    await this.state.storage.delete('answers');
    gameState.questionStartTime = Date.now();
    await this.saveGameState(gameState);

    // Set alarm to fire at time limit
    await this.state.storage.setAlarm(Date.now() + q.timeLimit * 1000);

    // Payload WITHOUT correctIndex — sent to all clients including players (bug #23)
    const sharedPayload = {
      type: 'question',
      questionIndex: gameState.currentQuestionIndex,
      totalQuestions: this.questions.length,
      text: q.text,
      imageUrl: q.imageUrl,
      videoUrl: q.videoUrl,
      musicUrl: q.musicUrl,
      musicStartTime: q.musicStartTime,
      progressiveReveal: q.progressiveReveal,  // bug #21
      options: q.options.map(o => o.text),
      timeLimit: q.timeLimit,
    };

    this.broadcast(sharedPayload);

    // Send correctIndex only to the host (bug #23)
    this.broadcastToHost(gameState, {
      ...sharedPayload,
      correctIndex: q.options.findIndex(o => o.isCorrect),
    });
  }

  private async endQuestion(gameState: GameState): Promise<void> {
    gameState.showingLeaderboard = true;
    await this.saveGameState(gameState);

    const leaderboard = this.buildLeaderboard();
    this.broadcast({
      type: 'leaderboard',
      leaderboard,
      questionIndex: gameState.currentQuestionIndex,
    });
  }

  private async endGame(gameState: GameState): Promise<void> {
    gameState.state = 'ended';
    await this.saveGameState(gameState);

    const leaderboard = this.buildLeaderboard();
    this.broadcast({ type: 'game_ended', leaderboard });

    // Write results to D1 for history (best-effort)
    await this.writeResultsToD1(gameState, leaderboard);
  }

  private async sendCurrentStateToPlayer(
    ws: WebSocket, gameState: GameState, player: Player
  ): Promise<void> {
    if (gameState.showingLeaderboard) {
      this.send(ws, {
        type: 'leaderboard',
        leaderboard: this.buildLeaderboard(),
        questionIndex: gameState.currentQuestionIndex,
      });
      return;
    }

    const q = this.questions[gameState.questionOrder[gameState.currentQuestionIndex]];
    if (!q) return;

    const elapsed = Date.now() - gameState.questionStartTime;
    const timeRemaining = Math.max(0, Math.floor(q.timeLimit - elapsed / 1000));
    const alreadyAnswered = this.answers.has(player.id);
    const questionEnded = timeRemaining <= 0;

    // No correctIndex for players — sent only to host (bug #23)
    this.send(ws, {
      type: 'question',
      questionIndex: gameState.currentQuestionIndex,
      totalQuestions: this.questions.length,
      text: q.text,
      imageUrl: q.imageUrl,
      videoUrl: q.videoUrl,       // bug #21
      musicUrl: q.musicUrl,       // bug #21
      musicStartTime: q.musicStartTime, // bug #21
      progressiveReveal: q.progressiveReveal, // bug #21
      options: q.options.map(o => o.text),
      timeLimit: timeRemaining,
      alreadyAnswered: alreadyAnswered || questionEnded,
      questionEnded,
    });
  }

  // ── Broadcast helpers ────────────────────────────────────────────────────────

  private broadcast(data: unknown): void {
    const msg = JSON.stringify(data);
    for (const ws of this.state.getWebSockets()) {
      try { ws.send(msg); } catch { /* ignore closed */ }
    }
  }

  private broadcastToHost(gameState: GameState, data: unknown): void {
    if (!gameState.hostSessionId) return;
    // getWebSockets(tag) works across hibernation; this.sockets is in-memory only
    for (const ws of this.state.getWebSockets(gameState.hostSessionId)) {
      try { ws.send(JSON.stringify(data)); } catch { /* ignore closed */ }
    }
  }

  private send(ws: WebSocket, data: unknown): void {
    try { ws.send(JSON.stringify(data)); } catch { /* ignore */ }
  }

  private broadcastPlayerList(gameState: GameState, joinedName?: string): void {
    const players = [...this.players.values()]
      .filter(p => p.socketSessionId !== null)
      .map(p => ({ id: p.id, name: p.name, avatar: p.avatar }));
    this.broadcast({ type: 'player_joined', players, playerName: joinedName });
  }

  private buildLeaderboard(): Array<{ name: string; avatar: string; points: number; rank: number }> {
    return [...this.players.values()]
      .sort((a, b) => b.totalPoints - a.totalPoints)
      .map((p, i) => ({ name: p.name, avatar: p.avatar, points: p.totalPoints, rank: i + 1 }));
  }

  // ── Persistence helpers ──────────────────────────────────────────────────────

  /**
   * Rebuild in-memory maps from durable storage after a DO hibernation cycle.
   * Called at the top of webSocketMessage and alarm so every handler sees a
   * consistent view of players, sessionToPlayerId and questions.
   */
  private async restoreInMemoryState(): Promise<void> {
    if (this.players.size === 0) {
      const stored = await this.state.storage.get<Record<string, Player>>('players');
      if (stored) {
        for (const [id, p] of Object.entries(stored)) {
          this.players.set(id, p);
          if (p.socketSessionId) {
            this.sessionToPlayerId.set(p.socketSessionId, id);
          }
        }
      }
    }
    // Restore answers for the current question (bug #18)
    if (this.answers.size === 0) {
      const stored = await this.state.storage.get<AnswerRecord>('answers');
      if (stored) {
        for (const [playerId, answer] of Object.entries(stored)) {
          this.answers.set(playerId, answer);
        }
      }
    }
    if (this.questions.length === 0) {
      const gameState = await this.state.storage.get<GameState>('gameState');
      if (gameState?.state === 'active' && gameState.quizId) {
        await this.loadQuestions(gameState.quizId);
      }
    }
  }

  private async loadGameState(): Promise<GameState | null> {
    return (await this.state.storage.get<GameState>('gameState')) ?? null;
  }

  private async saveGameState(gs: GameState): Promise<void> {
    await this.state.storage.put('gameState', gs);
  }

  private async persistPlayers(): Promise<void> {
    await this.state.storage.put('players', Object.fromEntries(this.players));
  }

  private async loadQuestions(quizId: string): Promise<void> {
    if (this.questions.length > 0) return; // already loaded

    const rows = await this.env.DB.prepare(
      `SELECT q.id, q.text, q.image_url, q.video_url, q.music_url,
              q.music_start_time, q.time_limit, q.progressive_reveal,
              o.id AS opt_id, o.text AS opt_text, o.is_correct
         FROM questions q
         JOIN options o ON o.question_id = q.id
        WHERE q.quiz_id = ?
        ORDER BY q.order_index ASC, q.id ASC, o.rowid ASC`
    ).bind(quizId).all<{
      id: string; text: string; image_url: string; video_url: string;
      music_url: string; music_start_time: number; time_limit: number;
      progressive_reveal: number;
      opt_id: string; opt_text: string; is_correct: number;
    }>();

    const questionMap = new Map<string, typeof this.questions[0]>();
    for (const row of rows.results) {
      if (!questionMap.has(row.id)) {
        questionMap.set(row.id, {
          id: row.id, text: row.text,
          imageUrl: row.image_url, videoUrl: row.video_url,
          musicUrl: row.music_url, musicStartTime: row.music_start_time,
          timeLimit: row.time_limit,
          progressiveReveal: row.progressive_reveal === 1,
          options: [],
        });
      }
      questionMap.get(row.id)!.options.push({
        id: row.opt_id, text: row.opt_text, isCorrect: row.is_correct === 1,
      });
    }
    this.questions = [...questionMap.values()];
  }

  private async writeResultsToD1(
    gameState: GameState,
    leaderboard: Array<{ name: string; points: number; rank: number; avatar: string }>
  ): Promise<void> {
    try {
      const gameResultId = crypto.randomUUID();
      await this.env.DB.prepare(
        `INSERT INTO game_results (id, quiz_id, pin, started_at, ended_at, player_count)
         VALUES (?, ?, ?, datetime('now'), datetime('now'), ?)`
      ).bind(gameResultId, gameState.quizId, gameState.pin, leaderboard.length).run();

      const batch = leaderboard.map(p =>
        this.env.DB.prepare(
          `INSERT INTO player_results (id, game_result_id, player_name, avatar, total_points, rank)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(crypto.randomUUID(), gameResultId, p.name, p.avatar, p.points, p.rank)
      );
      await this.env.DB.batch(batch);
    } catch (err) {
      console.error('Failed to write game results to D1:', err);
      // Non-fatal — the game ran fine
    }
  }

  // ── Utility ──────────────────────────────────────────────────────────────────

  /** Fire-and-forget event to D1 for remote log tracing by game PIN. */
  private logEvent(
    level: 'info' | 'warn' | 'error',
    event: string,
    pin: string,
    data?: Record<string, unknown>
  ): void {
    const id = crypto.randomUUID();
    this.env.DB.prepare(
      `INSERT INTO app_events (id, source, level, event, game_pin, data)
       VALUES (?, 'worker', ?, ?, ?, ?)`
    ).bind(id, level, event, pin, data ? JSON.stringify(data) : null)
      .run().catch(() => { /* non-fatal */ });
  }
}
