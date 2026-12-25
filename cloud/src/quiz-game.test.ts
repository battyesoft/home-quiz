/// <reference types="@cloudflare/vitest-plugin/types" />
import { env } from 'cloudflare:workers';
import { applyD1Migrations, runInDurableObject } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';

// ── Schema setup ─────────────────────────────────────────────────────────────
// applyD1Migrations executes each query individually (via db.batch), which
// avoids the multi-statement limitation of D1's exec().  The migration objects
// mirror cloud/migrations/ so the test DB matches production exactly.

const MIGRATIONS: { name: string; queries: string[] }[] = [
  {
    name: '0001_initial',
    queries: [
      `CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      `CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, text TEXT NOT NULL, image_url TEXT NOT NULL DEFAULT '', video_url TEXT NOT NULL DEFAULT '', music_url TEXT NOT NULL DEFAULT '', music_start_time INTEGER NOT NULL DEFAULT 0, progressive_reveal INTEGER NOT NULL DEFAULT 0, time_limit INTEGER NOT NULL DEFAULT 20, order_index INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS options (id TEXT PRIMARY KEY, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, text TEXT NOT NULL, is_correct INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS game_results (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL, pin TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT NOT NULL DEFAULT (datetime('now')), player_count INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE IF NOT EXISTS player_results (id TEXT PRIMARY KEY, game_result_id TEXT NOT NULL REFERENCES game_results(id) ON DELETE CASCADE, player_name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '', total_points INTEGER NOT NULL DEFAULT 0, rank INTEGER NOT NULL DEFAULT 0)`,
      `CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id)`,
      `CREATE INDEX IF NOT EXISTS idx_options_question ON options(question_id)`,
      `CREATE INDEX IF NOT EXISTS idx_results_quiz ON game_results(quiz_id)`,
      `CREATE INDEX IF NOT EXISTS idx_player_results ON player_results(game_result_id)`,
    ],
  },
  {
    name: '0002_app_events',
    queries: [
      `CREATE TABLE IF NOT EXISTS app_events (id TEXT PRIMARY KEY, ts TEXT NOT NULL DEFAULT (datetime('now')), source TEXT NOT NULL, level TEXT NOT NULL, event TEXT NOT NULL, game_pin TEXT, player_name TEXT, data TEXT)`,
      `CREATE INDEX IF NOT EXISTS app_events_ts ON app_events(ts DESC)`,
      `CREATE INDEX IF NOT EXISTS app_events_lvl ON app_events(level, ts DESC)`,
    ],
  },
];

beforeAll(async () => {
  await applyD1Migrations(env.DB, MIGRATIONS);
});

// ── Test helpers ──────────────────────────────────────────────────────────────

/**
 * Seed a quiz with one question that has four options.
 * Option at index 1 ('Two') is the correct answer.
 */
async function seedQuiz(): Promise<{ quizId: string }> {
  const quizId = crypto.randomUUID();
  const questionId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO quizzes (id, title) VALUES (?, ?)').bind(quizId, 'Test Quiz'),
    env.DB.prepare(
      'INSERT INTO questions (id, quiz_id, text, time_limit, order_index) VALUES (?, ?, ?, ?, ?)'
    ).bind(questionId, quizId, 'What is 1+1?', 20, 0),
    env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), questionId, 'One', 0),
    env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), questionId, 'Two', 1), // ← correct (index 1)
    env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), questionId, 'Three', 0),
    env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), questionId, 'Four', 0),
  ]);
  return { quizId };
}

/** Open a client WebSocket to the DO instance identified by pin. */
async function connectWS(pin: string): Promise<WebSocket> {
  const id = env.QUIZ_GAME.idFromName(pin);
  const stub = env.QUIZ_GAME.get(id);
  const response = await stub.fetch('https://home-quiz.test/ws', {
    headers: { Upgrade: 'websocket', Connection: 'Upgrade' },
  });
  if (response.status !== 101) {
    throw new Error(`Expected 101 from DO, got ${response.status}: ${await response.text()}`);
  }
  const ws = response.webSocket!;
  ws.accept();
  return ws;
}

/** Resolve with the first message whose type matches, or reject on timeout. */
function waitFor(ws: WebSocket, type: string, timeoutMs = 5000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for '${type}'`)), timeoutMs);
    ws.addEventListener('message', (event: MessageEvent) => {
      const msg = JSON.parse(event.data as string) as Record<string, unknown>;
      if (msg.type === type) {
        clearTimeout(timer);
        resolve(msg);
      }
    });
  });
}

/** Send a JSON message on a WebSocket. */
function send(ws: WebSocket, msg: Record<string, unknown>): void {
  ws.send(JSON.stringify(msg));
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('QuizGame Durable Object', () => {
  // ── 1. Player join ──────────────────────────────────────────────────────────
  describe('player join', () => {
    it('host gets lobby_ready, player gets joined with playerId and gamePin', async () => {
      const pin = 'JOIN-' + crypto.randomUUID();
      const { quizId } = await seedQuiz();

      const hostWs = await connectWS(pin);

      // Register listener BEFORE sending so we don't miss a synchronous reply
      const lobbyReadyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      const lobbyReady = await lobbyReadyP;

      expect(lobbyReady.type).toBe('lobby_ready');
      expect((lobbyReady.players as unknown[]).length).toBe(0);
      expect(lobbyReady.gamePin).toBe(pin);

      const playerWs = await connectWS(pin);
      const joinedP = waitFor(playerWs, 'joined');
      send(playerWs, { type: 'join', playerName: 'Alice', avatar: '🎮' });
      const joined = await joinedP;

      expect(joined.type).toBe('joined');
      expect(typeof joined.playerId).toBe('string');
      expect(joined.gamePin).toBe(pin);

      hostWs.close();
      playerWs.close();
    });
  });

  // ── 2. Score calculation ────────────────────────────────────────────────────
  describe('score calculation', () => {
    it('correct answer earns points; wrong answer earns zero', async () => {
      const { quizId } = await seedQuiz();

      // Correct answer
      {
        const pin = 'SCORE-CORRECT-' + crypto.randomUUID();
        const hostWs = await connectWS(pin);
        const lobbyP = waitFor(hostWs, 'lobby_ready');
        send(hostWs, { type: 'host_init', quizId });
        await lobbyP;

        const playerWs = await connectWS(pin);
        const joinedP = waitFor(playerWs, 'joined');
        send(playerWs, { type: 'join', playerName: 'Bob', avatar: '🦁' });
        await joinedP;

        const questionP = waitFor(playerWs, 'question');
        send(hostWs, { type: 'host_start', quizId });
        await questionP;

        const resultP = waitFor(playerWs, 'answer_result');
        send(playerWs, { type: 'answer', optionIndex: 1 }); // correct
        const result = await resultP;

        expect(result.correct).toBe(true);
        expect(result.points as number).toBeGreaterThan(0);
        expect(result.timedOut).toBe(false);

        hostWs.close();
        playerWs.close();
      }

      // Wrong answer
      {
        const pin = 'SCORE-WRONG-' + crypto.randomUUID();
        const hostWs = await connectWS(pin);
        const lobbyP = waitFor(hostWs, 'lobby_ready');
        send(hostWs, { type: 'host_init', quizId });
        await lobbyP;

        const playerWs = await connectWS(pin);
        const joinedP = waitFor(playerWs, 'joined');
        send(playerWs, { type: 'join', playerName: 'Carol', avatar: '🐱' });
        await joinedP;

        const questionP = waitFor(playerWs, 'question');
        send(hostWs, { type: 'host_start', quizId });
        await questionP;

        const resultP = waitFor(playerWs, 'answer_result');
        send(playerWs, { type: 'answer', optionIndex: 0 }); // wrong (index 0 = 'One')
        const result = await resultP;

        expect(result.correct).toBe(false);
        expect(result.points).toBe(0);

        hostWs.close();
        playerWs.close();
      }
    });

    it('late answer earns fewer points than an immediate answer', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'SCORE-LATE-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs = await connectWS(pin);
      const joinedP = waitFor(playerWs, 'joined');
      send(playerWs, { type: 'join', playerName: 'Dave', avatar: '🦊' });
      await joinedP;

      const questionP = waitFor(playerWs, 'question');
      send(hostWs, { type: 'host_start', quizId });
      await questionP;

      // Wind back questionStartTime by 15 s to simulate a late answer.
      // time_limit = 20 s → elapsed ≈ 15 s → points ≈ floor(1000 * 0.25) = 250.
      const id = env.QUIZ_GAME.idFromName(pin);
      const stub = env.QUIZ_GAME.get(id);
      await runInDurableObject(
        stub as unknown as DurableObjectStub<DurableObject>,
        async (_instance, state) => {
          const gs = await state.storage.get<{ questionStartTime: number; [k: string]: unknown }>('gameState');
          if (gs) {
            gs.questionStartTime = Date.now() - 15_000;
            await state.storage.put('gameState', gs);
          }
        }
      );

      const resultP = waitFor(playerWs, 'answer_result');
      send(playerWs, { type: 'answer', optionIndex: 1 }); // correct but late
      const result = await resultP;

      expect(result.correct).toBe(true);
      // Immediate answer earns ~1000 pts; at 15/20 s elapsed → ~250 pts
      expect(result.points as number).toBeGreaterThan(0);
      expect(result.points as number).toBeLessThan(500);

      hostWs.close();
      playerWs.close();
    });
  });

  // ── 3. Question broadcast ───────────────────────────────────────────────────
  describe('question broadcast', () => {
    it('both host and player receive a question message on host_start', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'BROADCAST-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs = await connectWS(pin);
      const joinedP = waitFor(playerWs, 'joined');
      send(playerWs, { type: 'join', playerName: 'Eve', avatar: '🌸' });
      await joinedP;

      // Both listeners registered before the trigger
      const hostQuestionP = waitFor(hostWs, 'question');
      const playerQuestionP = waitFor(playerWs, 'question');
      send(hostWs, { type: 'host_start', quizId });

      const [hostQ, playerQ] = await Promise.all([hostQuestionP, playerQuestionP]);

      expect(hostQ.type).toBe('question');
      expect(hostQ.questionIndex).toBe(0);
      expect(Array.isArray(hostQ.options)).toBe(true);
      expect((hostQ.options as string[]).length).toBe(4);
      expect(hostQ.text).toBe('What is 1+1?');

      expect(playerQ.type).toBe('question');
      expect(playerQ.questionIndex).toBe(0);
      expect(playerQ.text).toBe('What is 1+1?');

      hostWs.close();
      playerWs.close();
    });
  });

  // ── 4. Game end ─────────────────────────────────────────────────────────────
  describe('game end', () => {
    it('full flow: host_init → join → host_start → answer → next → next → game_ended', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'GAME-END-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs = await connectWS(pin);
      const joinedP = waitFor(playerWs, 'joined');
      send(playerWs, { type: 'join', playerName: 'Frank', avatar: '🐻' });
      await joinedP;

      // Start: both get question
      const hostQP = waitFor(hostWs, 'question');
      const playerQP = waitFor(playerWs, 'question');
      send(hostWs, { type: 'host_start', quizId });
      await Promise.all([hostQP, playerQP]);

      // Player answers
      const resultP = waitFor(playerWs, 'answer_result');
      send(playerWs, { type: 'answer', optionIndex: 1 });
      await resultP;

      // Host advances: question → leaderboard
      const hostLeaderP = waitFor(hostWs, 'leaderboard');
      const playerLeaderP = waitFor(playerWs, 'leaderboard');
      send(hostWs, { type: 'next' });
      await Promise.all([hostLeaderP, playerLeaderP]);

      // Host advances again: only 1 question, so leaderboard → game_ended
      const hostEndedP = waitFor(hostWs, 'game_ended');
      const playerEndedP = waitFor(playerWs, 'game_ended');
      send(hostWs, { type: 'next' });
      const [hostEnded, playerEnded] = await Promise.all([hostEndedP, playerEndedP]);

      expect(hostEnded.type).toBe('game_ended');
      expect(Array.isArray(hostEnded.leaderboard)).toBe(true);
      expect(playerEnded.type).toBe('game_ended');

      const board = hostEnded.leaderboard as Array<{ name: string; points: number; rank: number }>;
      expect(board.length).toBe(1);
      expect(board[0].name).toBe('Frank');
      expect(board[0].rank).toBe(1);

      hostWs.close();
      playerWs.close();
    });
  });

  // ── 5. Reconnect ────────────────────────────────────────────────────────────
  describe('reconnect', () => {
    it('player reconnects with same name and receives joined with the same playerId', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'RECONNECT-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      // First connection
      const playerWs1 = await connectWS(pin);
      const joinedP1 = waitFor(playerWs1, 'joined');
      send(playerWs1, { type: 'join', playerName: 'Grace', avatar: '🦋' });
      const joined1 = await joinedP1;
      const originalPlayerId = joined1.playerId as string;
      expect(typeof originalPlayerId).toBe('string');

      // Disconnect, give the DO a tick to process the close event
      playerWs1.close();
      await new Promise<void>(r => setTimeout(r, 50));

      // Reconnect with same name
      const playerWs2 = await connectWS(pin);
      const joinedP2 = waitFor(playerWs2, 'joined');
      send(playerWs2, { type: 'join', playerName: 'Grace', avatar: '🦋' });
      const joined2 = await joinedP2;

      expect(joined2.playerId).toBe(originalPlayerId);
      expect(joined2.gamePin).toBe(pin);

      hostWs.close();
      playerWs2.close();
    });

    it('reconnecting during an active game receives current question state', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'RECONNECT-ACTIVE-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs1 = await connectWS(pin);
      const joinedP1 = waitFor(playerWs1, 'joined');
      send(playerWs1, { type: 'join', playerName: 'Henry', avatar: '🐨' });
      await joinedP1;

      // Start game — player receives question
      const qP1 = waitFor(playerWs1, 'question');
      send(hostWs, { type: 'host_start', quizId });
      await qP1;

      // Disconnect mid-question
      playerWs1.close();
      await new Promise<void>(r => setTimeout(r, 50));

      // Reconnect: DO sends joined + current question via sendCurrentStateToPlayer.
      // Register both listeners before the join message so neither is missed.
      const playerWs2 = await connectWS(pin);
      const joinedP2 = waitFor(playerWs2, 'joined');
      const questionP2 = waitFor(playerWs2, 'question');
      send(playerWs2, { type: 'join', playerName: 'Henry', avatar: '🐨' });

      const joined2 = await joinedP2;
      const question2 = await questionP2;

      expect(joined2.type).toBe('joined');
      expect(question2.type).toBe('question');
      expect(question2.questionIndex).toBe(0);

      hostWs.close();
      playerWs2.close();
    });
  });
});
