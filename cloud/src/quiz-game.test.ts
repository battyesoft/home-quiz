/// <reference types="@cloudflare/vitest-plugin/types" />
import { env } from 'cloudflare:workers';
import { applyD1Migrations, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import migration1 from '../migrations/0001_initial.sql?raw';
import migration2 from '../migrations/0002_app_events.sql?raw';
import { handleAddQuestion, handleDeleteQuestion } from './routes/quizzes';

// ── Schema setup ─────────────────────────────────────────────────────────────
// applyD1Migrations executes each query individually (via db.batch), which
// avoids the multi-statement limitation of D1's exec().  Read from the real
// migration files via ?raw so the test schema always matches production.

function parseSql(raw: string): string[] {
  return raw
    .split(';')
    .map(s => s.replace(/--[^\n]*/g, '').trim())
    .filter(s => s.length > 0);
}

const MIGRATIONS: { name: string; queries: string[] }[] = [
  { name: '0001_initial',    queries: parseSql(migration1) },
  { name: '0002_app_events', queries: parseSql(migration2) },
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

/**
 * Seed a quiz with N questions, each with 2 options (index 1 is correct).
 * Used for shuffle tests that need at least 2 questions.
 */
async function seedQuizN(n: number): Promise<{ quizId: string; questionIds: string[] }> {
  const quizId = crypto.randomUUID();
  const questionIds: string[] = [];
  const stmts = [
    env.DB.prepare('INSERT INTO quizzes (id, title) VALUES (?, ?)').bind(quizId, `${n}-Q Quiz`),
  ];
  for (let i = 0; i < n; i++) {
    const qId = crypto.randomUUID();
    questionIds.push(qId);
    stmts.push(
      env.DB.prepare(
        'INSERT INTO questions (id, quiz_id, text, time_limit, order_index) VALUES (?, ?, ?, ?, ?)'
      ).bind(qId, quizId, `Q${i + 1}?`, 20, i)
    );
    stmts.push(
      env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), qId, 'Wrong', 0)
    );
    stmts.push(
      env.DB.prepare('INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), qId, 'Right', 1) // index 1 = correct
    );
  }
  await env.DB.batch(stmts);
  return { quizId, questionIds };
}

/** Minimal json() helper for direct route handler calls. */
function makeJson() {
  return (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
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

  // ── 5. Hibernation survival (issue #18) ─────────────────────────────────────
  describe('hibernation survival (issue #18)', () => {
    it('totalPoints survive a DO hibernation cycle', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'HIBER-SCORE-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs1 = await connectWS(pin);
      const joinedP = waitFor(playerWs1, 'joined');
      send(playerWs1, { type: 'join', playerName: 'Iris', avatar: '🌺' });
      await joinedP;

      const questionP1 = waitFor(playerWs1, 'question');
      send(hostWs, { type: 'host_start', quizId });
      await questionP1;

      // Answer correctly
      const resultP = waitFor(playerWs1, 'answer_result');
      send(playerWs1, { type: 'answer', optionIndex: 1 }); // correct = index 1
      const result = await resultP;
      const pointsEarned = result.points as number;
      expect(pointsEarned).toBeGreaterThan(0);

      // Simulate DO hibernation: wipe all in-memory maps so the DO must
      // reload from durable storage on the next message.
      const id = env.QUIZ_GAME.idFromName(pin);
      const stub = env.QUIZ_GAME.get(id);
      await runInDurableObject(
        stub as unknown as DurableObjectStub<DurableObject>,
        async (instance: DurableObject) => {
          (instance as any).players.clear();
          (instance as any).sessionToPlayerId.clear();
          (instance as any).answers.clear();
          (instance as any).questions = [];
        }
      );

      // Player reconnects — DO restores state from storage
      playerWs1.close();
      await new Promise<void>(r => setTimeout(r, 50));
      const playerWs2 = await connectWS(pin);
      const joinedP2 = waitFor(playerWs2, 'joined');
      const questionP2 = waitFor(playerWs2, 'question');
      send(playerWs2, { type: 'join', playerName: 'Iris', avatar: '🌺' });
      await joinedP2;
      await questionP2;

      // Host advances to leaderboard
      const leaderP = waitFor(playerWs2, 'leaderboard');
      send(hostWs, { type: 'next' });
      const leaderboard = await leaderP;

      const board = leaderboard.leaderboard as Array<{ name: string; points: number }>;
      const irisEntry = board.find(e => e.name === 'Iris');
      expect(irisEntry).toBeDefined();
      // Score must survive hibernation — was the bug in #18
      expect(irisEntry!.points).toBe(pointsEarned);

      hostWs.close();
      playerWs2.close();
    });

    it('answers for the current question survive hibernation (duplicate-answer guard)', async () => {
      const { quizId } = await seedQuiz();
      const pin = 'HIBER-ANS-' + crypto.randomUUID();

      const hostWs = await connectWS(pin);
      const lobbyP = waitFor(hostWs, 'lobby_ready');
      send(hostWs, { type: 'host_init', quizId });
      await lobbyP;

      const playerWs1 = await connectWS(pin);
      const joinedP = waitFor(playerWs1, 'joined');
      send(playerWs1, { type: 'join', playerName: 'Jack', avatar: '🦝' });
      await joinedP;

      const questionP1 = waitFor(playerWs1, 'question');
      send(hostWs, { type: 'host_start', quizId });
      await questionP1;

      // Answer correctly
      const resultP = waitFor(playerWs1, 'answer_result');
      send(playerWs1, { type: 'answer', optionIndex: 1 });
      const firstResult = await resultP;
      const originalPoints = firstResult.points as number;

      // Simulate hibernation
      const id = env.QUIZ_GAME.idFromName(pin);
      const stub = env.QUIZ_GAME.get(id);
      await runInDurableObject(
        stub as unknown as DurableObjectStub<DurableObject>,
        async (instance: DurableObject) => {
          (instance as any).players.clear();
          (instance as any).sessionToPlayerId.clear();
          (instance as any).answers.clear();
          (instance as any).questions = [];
        }
      );

      // Player reconnects after hibernation
      playerWs1.close();
      await new Promise<void>(r => setTimeout(r, 50));
      const playerWs2 = await connectWS(pin);
      const joinedP2 = waitFor(playerWs2, 'joined');
      const questionP2 = waitFor(playerWs2, 'question');
      send(playerWs2, { type: 'join', playerName: 'Jack', avatar: '🦝' });
      await joinedP2;
      const question2 = await questionP2;
      // Server should mark the question as already answered for this player
      expect(question2.alreadyAnswered).toBe(true);

      // Attempt a second answer — should be silently ignored (duplicate guard)
      let gotSecondResult = false;
      const secondAnswerListener = (event: MessageEvent) => {
        const msg = JSON.parse(event.data as string) as Record<string, unknown>;
        if (msg.type === 'answer_result') gotSecondResult = true;
      };
      playerWs2.addEventListener('message', secondAnswerListener);
      send(playerWs2, { type: 'answer', optionIndex: 0 }); // different, wrong option
      await new Promise<void>(r => setTimeout(r, 300));
      expect(gotSecondResult).toBe(false); // guard held — no second answer_result

      // Advance to leaderboard — score must equal the FIRST answer only
      const leaderP = waitFor(playerWs2, 'leaderboard');
      send(hostWs, { type: 'next' });
      const leaderboard = await leaderP;

      const board = leaderboard.leaderboard as Array<{ name: string; points: number }>;
      const jackEntry = board.find(e => e.name === 'Jack');
      expect(jackEntry).toBeDefined();
      // Points must not be doubled by the second (blocked) answer
      expect(jackEntry!.points).toBe(originalPoints);

      hostWs.close();
      playerWs2.close();
    });
  });

  // ── 6. Reconnect ────────────────────────────────────────────────────────────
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

// ── REST API tests (issues #19 / #21) ─────────────────────────────────────────
describe('REST API — question CRUD', () => {
  it('handleDeleteQuestion removes a question (and its options)', async () => {
    const { quizId } = await seedQuiz();
    const json = makeJson();

    const rows = await env.DB.prepare('SELECT id FROM questions WHERE quiz_id = ?')
      .bind(quizId).all<{ id: string }>();
    expect(rows.results.length).toBe(1);
    const questionId = rows.results[0].id;

    const req = new Request(
      `https://test/api/quizzes/${quizId}/questions/${questionId}`,
      { method: 'DELETE' }
    );
    const resp = await handleDeleteQuestion(req, env, json, quizId, questionId);
    expect(resp.status).toBe(200);
    const body = await resp.json() as { ok: boolean };
    expect(body.ok).toBe(true);

    const after = await env.DB.prepare('SELECT id FROM questions WHERE id = ?')
      .bind(questionId).all<{ id: string }>();
    expect(after.results.length).toBe(0);
  });

  it('handleDeleteQuestion returns 404 for a non-existent question', async () => {
    const { quizId } = await seedQuiz();
    const json = makeJson();
    const req = new Request(
      `https://test/api/quizzes/${quizId}/questions/no-such-id`,
      { method: 'DELETE' }
    );
    const resp = await handleDeleteQuestion(req, env, json, quizId, 'no-such-id');
    expect(resp.status).toBe(404);
  });

  it('handleAddQuestion stores progressive_reveal correctly', async () => {
    const { quizId } = await seedQuiz();
    const json = makeJson();
    const req = new Request(`https://test/api/quizzes/${quizId}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Progressive question?',
        progressiveReveal: true,
        options: [
          { text: 'No', isCorrect: false },
          { text: 'Yes', isCorrect: true },
        ],
      }),
    });
    const resp = await handleAddQuestion(req, env, json, quizId);
    expect(resp.status).toBe(201);
    const { id } = await resp.json() as { id: string };
    const row = await env.DB.prepare('SELECT progressive_reveal FROM questions WHERE id = ?')
      .bind(id).first<{ progressive_reveal: number }>();
    expect(row?.progressive_reveal).toBe(1);
  });
});

// ── Shuffle tests (issue #21) ──────────────────────────────────────────────────
describe('shuffle (issue #21)', () => {
  it('host_start with shuffle=true emits a question from a valid shuffled order', async () => {
    // 2-question quiz: Fisher-Yates loop runs (i > 0 for i = 1)
    const { quizId } = await seedQuizN(2);
    const pin = 'SHUFFLE-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    const hostQP = waitFor(hostWs, 'question');
    send(hostWs, { type: 'host_start', quizId, shuffle: true });
    const q = await hostQP;
    expect(q.type).toBe('question');
    expect(q.totalQuestions).toBe(2);

    // Inspect stored questionOrder — must be a valid permutation of [0, 1]
    const id = env.QUIZ_GAME.idFromName(pin);
    const stub = env.QUIZ_GAME.get(id);
    let storedOrder: number[] | null = null;
    await runInDurableObject(
      stub as unknown as DurableObjectStub<DurableObject>,
      async (_instance: DurableObject, state) => {
        const gs = await state.storage.get<{ questionOrder: number[]; [k: string]: unknown }>('gameState');
        if (gs) storedOrder = gs.questionOrder;
      }
    );

    expect(storedOrder).not.toBeNull();
    expect((storedOrder as unknown as number[]).length).toBe(2);
    // Both indices present (valid permutation, regardless of order)
    expect(new Set(storedOrder).size).toBe(2);

    hostWs.close();
  });
});

// ── 7. Alarm (question timer) ─────────────────────────────────────────────────
describe('alarm (question timer)', () => {
  it('alarm fires and broadcasts leaderboard when time runs out', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'ALARM-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    const playerWs = await connectWS(pin);
    const joinedP = waitFor(playerWs, 'joined');
    send(playerWs, { type: 'join', playerName: 'Timer', avatar: '⏰' });
    await joinedP;

    const qP = waitFor(playerWs, 'question');
    send(hostWs, { type: 'host_start', quizId });
    await qP;

    // Trigger the alarm directly — equivalent to time running out
    const id = env.QUIZ_GAME.idFromName(pin);
    const stub = env.QUIZ_GAME.get(id);
    const leaderP = waitFor(playerWs, 'leaderboard');
    await runDurableObjectAlarm(stub as unknown as DurableObjectStub<DurableObject>);
    const leaderboard = await leaderP;

    expect(leaderboard.type).toBe('leaderboard');
    expect(Array.isArray(leaderboard.leaderboard)).toBe(true);
    // Player who didn't answer gets 0 points
    const board = leaderboard.leaderboard as Array<{ name: string; points: number }>;
    const entry = board.find(e => e.name === 'Timer');
    expect(entry?.points).toBe(0);

    hostWs.close();
    playerWs.close();
  });

  it('alarm is a no-op when game is not active', async () => {
    // A DO that has never received host_init has no gameState; alarm must
    // return cleanly without throwing.
    const pin = 'ALARM-NOOP-' + crypto.randomUUID();
    const id = env.QUIZ_GAME.idFromName(pin);
    const stub = env.QUIZ_GAME.get(id);
    const ran = await runDurableObjectAlarm(stub as unknown as DurableObjectStub<DurableObject>);
    // No alarm was scheduled, so it cannot run
    expect(ran).toBe(false);
  });
});

// ── 8. Host-only guard ────────────────────────────────────────────────────────
describe('host-only guards', () => {
  it('"next" sent by a non-host is silently ignored — game does not advance', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'GUARD-NEXT-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    const playerWs = await connectWS(pin);
    const joinedP = waitFor(playerWs, 'joined');
    send(playerWs, { type: 'join', playerName: 'NonHost', avatar: '🐸' });
    await joinedP;

    const qP = waitFor(playerWs, 'question');
    send(hostWs, { type: 'host_start', quizId });
    await qP;

    // Player sends 'next' — must be silently ignored, no leaderboard broadcast
    let gotLeaderboard = false;
    const leaderListener = (event: MessageEvent) => {
      const msg = JSON.parse(event.data as string) as { type: string };
      if (msg.type === 'leaderboard') gotLeaderboard = true;
    };
    hostWs.addEventListener('message', leaderListener);
    playerWs.addEventListener('message', leaderListener);
    send(playerWs, { type: 'next' });
    await new Promise<void>(r => setTimeout(r, 300));
    expect(gotLeaderboard).toBe(false); // guard held — no leaderboard

    hostWs.close();
    playerWs.close();
  });

  it('"host_start" sent by a non-host is rejected with an error', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'GUARD-START-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    // A player joins then tries to start — must be rejected
    const playerWs = await connectWS(pin);
    const joinedP = waitFor(playerWs, 'joined');
    send(playerWs, { type: 'join', playerName: 'Hijacker', avatar: '🦹' });
    await joinedP;

    const errP = waitFor(playerWs, 'error');
    send(playerWs, { type: 'host_start', quizId });
    const err = await errP;
    expect(err.message).toMatch(/host/i);

    // Game must still be in waiting state
    const id = env.QUIZ_GAME.idFromName(pin);
    const stub = env.QUIZ_GAME.get(id);
    let gs: { state: string } | null = null;
    await runInDurableObject(
      stub as unknown as DurableObjectStub<DurableObject>,
      async (_inst: DurableObject, state) => {
        gs = await state.storage.get<{ state: string }>('gameState');
      }
    );
    expect(gs?.state).toBe('waiting');

    hostWs.close();
    playerWs.close();
  });
});

// ── 9. Join gating ────────────────────────────────────────────────────────────
describe('join gating', () => {
  it('new player cannot join after game has started', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'JOIN-STARTED-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    const playerWs1 = await connectWS(pin);
    const joinedP1 = waitFor(playerWs1, 'joined');
    send(playerWs1, { type: 'join', playerName: 'Early', avatar: '🐇' });
    await joinedP1;

    // Start the game
    const qP = waitFor(playerWs1, 'question');
    send(hostWs, { type: 'host_start', quizId });
    await qP;

    // Late-comer joins with a new name — must be rejected
    const lateWs = await connectWS(pin);
    const errP = waitFor(lateWs, 'error');
    send(lateWs, { type: 'join', playerName: 'LatePlayer', avatar: '🐌' });
    const err = await errP;
    expect(err.message).toMatch(/started/i);

    hostWs.close();
    playerWs1.close();
    lateWs.close();
  });

  it('join after game ended returns an error', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'JOIN-ENDED-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    const lobbyP = waitFor(hostWs, 'lobby_ready');
    send(hostWs, { type: 'host_init', quizId });
    await lobbyP;

    // Run through the full 1-question game
    const hostQP = waitFor(hostWs, 'question');
    send(hostWs, { type: 'host_start', quizId });
    await hostQP;

    const hostLeaderP = waitFor(hostWs, 'leaderboard');
    send(hostWs, { type: 'next' });
    await hostLeaderP;

    const hostEndedP = waitFor(hostWs, 'game_ended');
    send(hostWs, { type: 'next' });
    await hostEndedP;
    hostWs.close();

    // Post-game join attempt
    const lateWs = await connectWS(pin);
    const errP = waitFor(lateWs, 'error');
    send(lateWs, { type: 'join', playerName: 'PostGame', avatar: '👻' });
    const err = await errP;
    expect(err.message).toMatch(/started/i);
    lateWs.close();
  });
});

// ── 10. PIN reuse reset ───────────────────────────────────────────────────────
describe('PIN reuse reset', () => {
  it('host_init on an ended game resets to a fresh waiting state', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'REUSE-' + crypto.randomUUID();

    // First game: run to completion
    const hostWs1 = await connectWS(pin);
    send(hostWs1, { type: 'host_init', quizId });
    await waitFor(hostWs1, 'lobby_ready');

    const playerWs1 = await connectWS(pin);
    const joinedP1 = waitFor(playerWs1, 'joined');
    send(playerWs1, { type: 'join', playerName: 'Round1', avatar: '🏁' });
    await joinedP1;

    send(hostWs1, { type: 'host_start', quizId });
    await waitFor(playerWs1, 'question');
    send(hostWs1, { type: 'next' });
    await waitFor(hostWs1, 'leaderboard');
    send(hostWs1, { type: 'next' });
    await waitFor(hostWs1, 'game_ended');
    hostWs1.close();
    playerWs1.close();
    await new Promise<void>(r => setTimeout(r, 50));

    // Reuse the same PIN for a second game
    const hostWs2 = await connectWS(pin);
    const lobbyP2 = waitFor(hostWs2, 'lobby_ready');
    send(hostWs2, { type: 'host_init', quizId });
    const lobbyReady = await lobbyP2;

    expect(lobbyReady.type).toBe('lobby_ready');
    // Players from round 1 must be cleared
    expect((lobbyReady.players as unknown[]).length).toBe(0);

    // A new player can join
    const playerWs2 = await connectWS(pin);
    const joinedP2 = waitFor(playerWs2, 'joined');
    send(playerWs2, { type: 'join', playerName: 'Round2', avatar: '🔄' });
    const joined2 = await joinedP2;
    expect(joined2.type).toBe('joined');

    hostWs2.close();
    playerWs2.close();
  });
});

// ── 11. Duplicate answer guard (plain, no hibernation) ────────────────────────
describe('duplicate answer guard (no hibernation)', () => {
  it('a second answer on the same question is silently ignored', async () => {
    const { quizId } = await seedQuiz();
    const pin = 'DUP-' + crypto.randomUUID();

    const hostWs = await connectWS(pin);
    send(hostWs, { type: 'host_init', quizId });
    await waitFor(hostWs, 'lobby_ready');

    const playerWs = await connectWS(pin);
    send(playerWs, { type: 'join', playerName: 'DoubleClicker', avatar: '🖱️' });
    await waitFor(playerWs, 'joined');

    send(hostWs, { type: 'host_start', quizId });
    await waitFor(playerWs, 'question');

    // First correct answer
    const result1P = waitFor(playerWs, 'answer_result');
    send(playerWs, { type: 'answer', optionIndex: 1 }); // correct
    const result1 = await result1P;
    const pts1 = result1.points as number;
    expect(pts1).toBeGreaterThan(0);

    // Second answer attempt — must be silently ignored
    let gotSecond = false;
    playerWs.addEventListener('message', (evt: MessageEvent) => {
      const m = JSON.parse(evt.data as string) as { type: string };
      if (m.type === 'answer_result') gotSecond = true;
    });
    send(playerWs, { type: 'answer', optionIndex: 0 }); // different option
    await new Promise<void>(r => setTimeout(r, 300));
    expect(gotSecond).toBe(false);

    // Score must equal first answer only
    send(hostWs, { type: 'next' });
    const lb = await waitFor(playerWs, 'leaderboard');
    const board = lb.leaderboard as Array<{ name: string; points: number }>;
    const entry = board.find(e => e.name === 'DoubleClicker');
    expect(entry?.points).toBe(pts1);

    hostWs.close();
    playerWs.close();
  });
});
