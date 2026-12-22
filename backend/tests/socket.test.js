'use strict';

// Isolated in-memory DB — must be set before any require that touches the DB
process.env.DB_PATH = ':memory:';

const http = require('http');
const request = require('supertest');
const { io: clientIo } = require('socket.io-client');

const { app, server, io } = require('../src/index');

let port;
let hostSocket;
let playerSocket;

// ── Server lifecycle ───────────────────────────────────────────────────────

beforeAll((done) => {
  server.listen(0, () => {
    port = server.address().port;
    done();
  });
});

afterAll((done) => {
  // io.close() force-disconnects all sockets and closes the underlying HTTP server.
  // This prevents afterAll from hanging when a failed test leaves a socket open.
  io.close(done);
});

afterEach((done) => {
  // Disconnect any sockets left open by the test
  if (hostSocket?.connected) hostSocket.disconnect();
  if (playerSocket?.connected) playerSocket.disconnect();
  hostSocket = null;
  playerSocket = null;
  done();
});

// ── Helpers ────────────────────────────────────────────────────────────────

function connect(label) {
  return clientIo(`http://localhost:${port}`, {
    transports: ['websocket'],
    forceNew: true,
  });
}

/** Wait for an event on a socket, resolving with its data. */
function waitFor(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for '${event}'`)),
      timeoutMs,
    );
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/** Create a quiz with one question via REST and return { quizId, gamePin }. */
async function createGameFixture() {
  const { body: quiz } = await request(app)
    .post('/api/quizzes')
    .send({ title: 'Socket Test Quiz' });

  await request(app)
    .post(`/api/quizzes/${quiz.id}/questions`)
    .send({
      text: 'What is 1+1?',
      timeLimit: 20,
      options: [
        { text: '2', isCorrect: true },
        { text: '3', isCorrect: false },
        { text: '4', isCorrect: false },
        { text: '5', isCorrect: false },
      ],
    });

  const { body: game } = await request(app)
    .post('/api/games')
    .send({ quizId: quiz.id });

  return { quizId: quiz.id, gamePin: game.gamePin };
}

// ── Tests ──────────────────────────────────────────────────────────────────

test('host_join acknowledges with host_joined event', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');

  await new Promise((resolve) => hostSocket.on('connect', resolve));

  const joined = waitFor(hostSocket, 'host_joined');
  hostSocket.emit('host_join', { gamePin });
  const data = await joined;

  expect(data.gamePin).toBe(gamePin);
  expect(data.state).toBe('waiting');
});

test('player_join broadcasts player_joined to room and emits joined to player', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  const playerJoinedOnHost = waitFor(hostSocket, 'player_joined');
  const joinedConfirm = waitFor(playerSocket, 'joined');

  playerSocket.emit('player_join', { gamePin, playerName: 'Alice' });

  const [hostEvent, playerEvent] = await Promise.all([
    playerJoinedOnHost,
    joinedConfirm,
  ]);

  expect(hostEvent.playerName).toBe('Alice');
  expect(hostEvent.count).toBe(1);
  expect(playerEvent.playerName).toBe('Alice');
  expect(playerEvent.gamePin).toBe(gamePin);
});

test('full game flow: start → question → answer → next → game_ended', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  // Both join the room
  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  playerSocket.emit('player_join', { gamePin, playerName: 'Bob' });
  await waitFor(playerSocket, 'joined');

  // Host starts the game — both should receive the question event
  const hostQuestion = waitFor(hostSocket, 'question');
  const playerQuestion = waitFor(playerSocket, 'question');

  hostSocket.emit('host_start_game', { gamePin });

  const [hq, pq] = await Promise.all([hostQuestion, playerQuestion]);

  // question event structure
  expect(typeof hq.questionIndex).toBe('number');
  expect(hq.questionIndex).toBe(0);
  expect(hq.text).toBe('What is 1+1?');
  expect(Array.isArray(hq.options)).toBe(true);
  expect(hq.options).toHaveLength(4);
  // Options should be plain strings after our fix
  expect(typeof hq.options[0]).toBe('string');
  // correctIndex should be present for the host view
  expect(typeof hq.correctIndex).toBe('number');

  expect(pq.questionIndex).toBe(0);

  // Player answers correctly (index 0 → '2' → isCorrect)
  const answerResult = waitFor(playerSocket, 'answer_result');
  playerSocket.emit('player_answer', {
    gamePin,
    questionIndex: pq.questionIndex,
    optionIndex: 0,
  });

  const ar = await answerResult;
  expect(ar.correct).toBe(true);
  expect(ar.points).toBeGreaterThan(0);
  expect(typeof ar.totalPoints).toBe('number');

  // Host presses Next — first press shows leaderboard (new two-step flow)
  const hostLeaderboard = waitFor(hostSocket, 'leaderboard');
  const playerLeaderboard = waitFor(playerSocket, 'leaderboard');

  hostSocket.emit('host_next_question', { gamePin });

  const [hl, pl] = await Promise.all([hostLeaderboard, playerLeaderboard]);
  expect(Array.isArray(hl.leaderboard)).toBe(true);
  expect(hl.leaderboard[0].name).toBe('Bob');
  expect(Array.isArray(pl.leaderboard)).toBe(true);

  // Second press — only 1 question so this ends the game
  const hostEnded = waitFor(hostSocket, 'game_ended');
  const playerEnded = waitFor(playerSocket, 'game_ended');

  hostSocket.emit('host_next_question', { gamePin });

  const [he, pe] = await Promise.all([hostEnded, playerEnded]);

  // Both sides receive game_ended with a leaderboard
  expect(Array.isArray(he.leaderboard)).toBe(true);
  expect(he.leaderboard).toHaveLength(1);
  expect(he.leaderboard[0].name).toBe('Bob');
  expect(he.leaderboard[0].points).toBeGreaterThan(0);

  expect(Array.isArray(pe.leaderboard)).toBe(true);
});

test('host_show_leaderboard emits leaderboard event with leaderboard key', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  playerSocket.emit('player_join', { gamePin, playerName: 'Carol' });
  await waitFor(playerSocket, 'joined');

  // Start and get through a question first
  const q = waitFor(playerSocket, 'question');
  hostSocket.emit('host_start_game', { gamePin });
  const pq = await q;

  playerSocket.emit('player_answer', {
    gamePin,
    questionIndex: pq.questionIndex,
    optionIndex: 0,
  });
  await waitFor(playerSocket, 'answer_result');

  // Host shows leaderboard
  const lb = waitFor(hostSocket, 'leaderboard');
  hostSocket.emit('host_show_leaderboard', { gamePin });
  const data = await lb;

  expect(Array.isArray(data.leaderboard)).toBe(true);
  // 'players' key should NOT be present — we fixed this in gameEvents.js
  expect(data.players).toBeUndefined();
});

test('duplicate player_answer for same question index is ignored', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  playerSocket.emit('player_join', { gamePin, playerName: 'Dave' });
  await waitFor(playerSocket, 'joined');

  const q = waitFor(playerSocket, 'question');
  hostSocket.emit('host_start_game', { gamePin });
  const pq = await q;

  // First answer
  const result1 = waitFor(playerSocket, 'answer_result');
  playerSocket.emit('player_answer', { gamePin, questionIndex: pq.questionIndex, optionIndex: 0 });
  const r1 = await result1;
  const pts1 = r1.totalPoints;

  // Second answer for same question — should be ignored, no new answer_result
  let gotSecondResult = false;
  playerSocket.once('answer_result', () => { gotSecondResult = true; });
  playerSocket.emit('player_answer', { gamePin, questionIndex: pq.questionIndex, optionIndex: 1 });

  // Wait briefly; second event should NOT fire
  await new Promise((r) => setTimeout(r, 300));
  expect(gotSecondResult).toBe(false);
});

test('host sees empty player list when player disconnects in lobby', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  // Player joins — register host listener BEFORE emitting to avoid a race
  const firstJoin = waitFor(hostSocket, 'player_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Eve' });
  await waitFor(playerSocket, 'joined');
  const fj = await firstJoin;
  expect(fj.players).toHaveLength(1);

  // Player disconnects — host should receive updated list with 0 players
  const updateOnDisconnect = waitFor(hostSocket, 'player_joined');
  playerSocket.disconnect();
  playerSocket = null;

  const update = await updateOnDisconnect;
  expect(update.players).toHaveLength(0);
});

test('player reconnect reuses same DB record and shows only connected players', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');

  // First join — register host listener BEFORE emitting to avoid a race
  const firstJoin = waitFor(hostSocket, 'player_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Frank' });
  await waitFor(playerSocket, 'joined');
  await firstJoin;

  // Player disconnects
  const disconnectUpdate = waitFor(hostSocket, 'player_joined');
  playerSocket.disconnect();
  playerSocket = null;
  const du = await disconnectUpdate;
  expect(du.players).toHaveLength(0);

  // Player reconnects with same name
  const reconnectSocket = connect('player2');
  await new Promise((r) => reconnectSocket.on('connect', r));
  playerSocket = reconnectSocket;

  // Register the host listener BEFORE emitting so we don't miss the event
  const rejoinedOnHost = waitFor(hostSocket, 'player_joined');
  reconnectSocket.emit('player_join', { gamePin, playerName: 'Frank' });
  await waitFor(reconnectSocket, 'joined');

  const rh = await rejoinedOnHost;
  expect(rh.players).toHaveLength(1);
  expect(rh.players[0].name).toBe('Frank');

  // DB should have exactly one player record for 'Frank', not two
  const { body: gameData } = await request(app).get(`/api/games/${gamePin}`);
  const frankPlayers = gameData.players.filter((p) => p.name === 'Frank');
  expect(frankPlayers).toHaveLength(1);
});

// ── Regression: "Game already started" after re-join ─────────────────────
//
// When game_ended fires, the Flutter app disconnects. If the old socket
// reconnects (before the app fully clears it) and emits player_join to the
// now-ended game, the backend should return an error and NOT affect any
// other game. This test verifies the backend correctly rejects the stale
// join and that a NEW game can be joined cleanly immediately after.

test('joining ended game returns error; new game join still works', async () => {
  // Set up and end a game
  const { gamePin: endedPin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin: endedPin });
  await waitFor(hostSocket, 'host_joined');

  playerSocket.emit('player_join', { gamePin: endedPin, playerName: 'Eve' });
  await waitFor(playerSocket, 'joined');

  // End the game via starting it and immediately advancing past all questions
  hostSocket.emit('host_start_game', { gamePin: endedPin });
  await waitFor(hostSocket, 'question');
  hostSocket.emit('host_next_question', { gamePin: endedPin }); // → leaderboard
  await waitFor(hostSocket, 'leaderboard');
  hostSocket.emit('host_next_question', { gamePin: endedPin }); // → game_ended
  await waitFor(hostSocket, 'game_ended');

  // Now the old player socket tries to re-join the ENDED game
  const errorOnStaleJoin = waitFor(playerSocket, 'error');
  playerSocket.emit('player_join', { gamePin: endedPin, playerName: 'Eve' });
  const err = await errorOnStaleJoin;
  expect(err.message).toBe('Game already started');

  // Create a NEW game and verify the same socket can join it cleanly
  const { gamePin: freshPin } = await createGameFixture();
  const newHostSocket = connect('host2');
  await new Promise((r) => newHostSocket.on('connect', r));
  newHostSocket.emit('host_join', { gamePin: freshPin });
  await waitFor(newHostSocket, 'host_joined');

  const freshJoin = waitFor(newHostSocket, 'player_joined');
  playerSocket.emit('player_join', { gamePin: freshPin, playerName: 'Eve' });
  await waitFor(playerSocket, 'joined');
  const fj = await freshJoin;
  expect(fj.players).toHaveLength(1);
  expect(fj.players[0].name).toBe('Eve');

  newHostSocket.disconnect();
});

// ── Reconnect / rejoin mid-game scenarios ─────────────────────────────────

test('reconnect mid-question (not yet answered): receives question with remaining time', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Reconnect1' });
  await waitFor(playerSocket, 'joined');

  // Start the game
  hostSocket.emit('host_start_game', { gamePin });
  const q = await waitFor(playerSocket, 'question');
  expect(q.timeLimit).toBeGreaterThan(0);

  // Player disconnects and reconnects without answering
  playerSocket.disconnect();
  const player2 = connect('player2');
  await new Promise((r) => player2.on('connect', r));

  const rejoinQ = waitFor(player2, 'question');
  player2.emit('player_join', { gamePin, playerName: 'Reconnect1' });
  await waitFor(player2, 'joined');
  const rq = await rejoinQ;

  expect(rq.questionIndex).toBe(q.questionIndex);
  expect(rq.alreadyAnswered).toBeFalsy();         // hasn't answered yet
  expect(rq.questionEnded).toBeFalsy();           // question still active
  expect(rq.timeLimit).toBeGreaterThanOrEqual(0); // remaining time passed

  player2.disconnect();
});

test('reconnect mid-question after already answering: receives alreadyAnswered flag', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Reconnect2' });
  await waitFor(playerSocket, 'joined');

  hostSocket.emit('host_start_game', { gamePin });
  const q = await waitFor(playerSocket, 'question');

  // Player answers
  playerSocket.emit('player_answer', { gamePin, questionIndex: q.questionIndex, optionIndex: 0 });
  await waitFor(hostSocket, 'player_answered');

  // Player disconnects and reconnects
  playerSocket.disconnect();
  const player2 = connect('player2');
  await new Promise((r) => player2.on('connect', r));

  const rejoinQ = waitFor(player2, 'question');
  player2.emit('player_join', { gamePin, playerName: 'Reconnect2' });
  await waitFor(player2, 'joined');
  const rq = await rejoinQ;

  expect(rq.alreadyAnswered).toBe(true); // already answered -- should not be able to answer again

  player2.disconnect();
});

test('reconnect while leaderboard showing: receives leaderboard not question', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Reconnect3' });
  await waitFor(playerSocket, 'joined');

  hostSocket.emit('host_start_game', { gamePin });
  const q = await waitFor(playerSocket, 'question');
  playerSocket.emit('player_answer', { gamePin, questionIndex: q.questionIndex, optionIndex: 0 });
  await waitFor(hostSocket, 'player_answered');

  // Host shows leaderboard
  hostSocket.emit('host_next_question', { gamePin });
  await waitFor(hostSocket, 'leaderboard');

  // Player disconnects and reconnects while leaderboard is showing
  playerSocket.disconnect();
  const player2 = connect('player2');
  await new Promise((r) => player2.on('connect', r));

  const rejoinLb = waitFor(player2, 'leaderboard');
  player2.emit('player_join', { gamePin, playerName: 'Reconnect3' });
  await waitFor(player2, 'joined');
  const lb = await rejoinLb;

  expect(lb.leaderboard).toBeDefined();
  expect(lb.leaderboard.length).toBeGreaterThan(0);
  expect(lb.leaderboard[0].name).toBe('Reconnect3');

  player2.disconnect();
});

test('force-rejoin (new socket, same name+PIN): score preserved after answering Q1', async () => {
  const { gamePin } = await createGameFixture();
  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'Reconnect4' });
  await waitFor(playerSocket, 'joined');

  // Start game, player answers
  hostSocket.emit('host_start_game', { gamePin });
  const q = await waitFor(playerSocket, 'question');
  playerSocket.emit('player_answer', { gamePin, questionIndex: q.questionIndex, optionIndex: 0 });
  await waitFor(hostSocket, 'player_answered');

  // Player completely disconnects (simulates force close) BEFORE seeing result
  playerSocket.disconnect();

  // Player "relaunches" with a fresh socket using the same name+PIN
  const freshSocket = connect('fresh');
  await new Promise((r) => freshSocket.on('connect', r));

  // Register question listener BEFORE player_join: backend emits joined+question
  // in the same event loop tick, so a listener registered after awaiting joined
  // would miss the question event.
  const rejoinQ = waitFor(freshSocket, 'question');
  freshSocket.emit('player_join', { gamePin, playerName: 'Reconnect4' });
  const joinedEvent = await waitFor(freshSocket, 'joined');
  expect(joinedEvent.playerName).toBe('Reconnect4');

  // Reconnect should receive alreadyAnswered=true (already answered Q1)
  const rq = await rejoinQ;
  expect(rq.alreadyAnswered).toBe(true);

  freshSocket.disconnect();
});

test('reconnect after question timer expires: receives questionEnded flag', async () => {
  // Use a 1-second timeLimit so the question expires quickly
  const { body: quiz } = await require('supertest')(app)
    .post('/api/quizzes')
    .send({ title: 'Expiry Test Quiz' });
  await require('supertest')(app)
    .post(`/api/quizzes/${quiz.id}/questions`)
    .send({
      text: 'Expires fast?',
      timeLimit: 1,
      options: [
        { text: 'Yes', isCorrect: true },
        { text: 'No', isCorrect: false },
        { text: 'Maybe', isCorrect: false },
        { text: 'Never', isCorrect: false },
      ],
    });
  const { body: game } = await require('supertest')(app)
    .post('/api/games')
    .send({ quizId: quiz.id });
  const gamePin = game.gamePin;

  hostSocket = connect('host');
  playerSocket = connect('player');

  await Promise.all([
    new Promise((r) => hostSocket.on('connect', r)),
    new Promise((r) => playerSocket.on('connect', r)),
  ]);

  hostSocket.emit('host_join', { gamePin });
  await waitFor(hostSocket, 'host_joined');
  playerSocket.emit('player_join', { gamePin, playerName: 'ExpiryPlayer' });
  await waitFor(playerSocket, 'joined');

  hostSocket.emit('host_start_game', { gamePin });
  await waitFor(playerSocket, 'question');

  // Wait for the question to expire (timeLimit: 1s + buffer)
  await new Promise((r) => setTimeout(r, 1200));

  // Reconnect after question expired
  playerSocket.disconnect();
  const player2 = connect('player2');
  await new Promise((r) => player2.on('connect', r));

  const rejoinQ = waitFor(player2, 'question');
  player2.emit('player_join', { gamePin, playerName: 'ExpiryPlayer' });
  await waitFor(player2, 'joined');
  const rq = await rejoinQ;

  expect(rq.questionEnded).toBe(true);         // question timer has expired
  expect(rq.alreadyAnswered).toBe(true);        // treated as already answered when ended
  expect(rq.timeLimit).toBe(0);                 // no time remaining

  player2.disconnect();
});
