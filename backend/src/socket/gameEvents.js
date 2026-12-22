'use strict';

const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');

// In-memory per-game timing state
// key: gamePin, value: { questionStartTime: number, timeLimit: number }
const gameTimers = new Map();

function registerGameEvents(io) {
  /**
   * Emit player_joined to a game room AND directly to the stored host socket,
   * so the host sees the update even if its socket reconnected and hasn't
   * re-joined the room yet.
   */
  function emitPlayerJoined(db, gamePin, payload) {
    io.to(gamePin).emit('player_joined', payload);
    const game = db.prepare('SELECT host_socket_id FROM games WHERE pin = ?').get(gamePin);
    if (game && game.host_socket_id) {
      io.to(game.host_socket_id).emit('player_joined', payload);
    }
  }
  io.on('connection', (socket) => {
    // ------------------------------------------------------------------ //
    //  host_join { gamePin }                                               //
    // ------------------------------------------------------------------ //
    socket.on('host_join', ({ gamePin } = {}) => {
      if (!gamePin) return;
      const db = getDb();
      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return socket.emit('error', { message: 'Game not found' });

      db.prepare('UPDATE games SET host_socket_id = ? WHERE pin = ?').run(socket.id, gamePin);
      socket.join(gamePin);
      socket.emit('host_joined', { gamePin, state: game.state });

      // Send only currently-connected players to the host on join.
      // Players who went back to the home screen have socket_id = '' (cleared on disconnect)
      // and should not appear in the lobby until they rejoin.
      const existingPlayers = db
        .prepare("SELECT id, name, avatar FROM players WHERE game_id = ? AND socket_id != '' ORDER BY rowid ASC")
        .all(game.id);
      if (existingPlayers.length > 0) {
        socket.emit('player_joined', { players: existingPlayers });
      }
    });

    // ------------------------------------------------------------------ //
    //  player_join { gamePin, playerName, playerAvatar }                   //
    // ------------------------------------------------------------------ //
    socket.on('player_join', ({ gamePin, playerName, playerAvatar } = {}) => {
      if (!gamePin || !playerName) return;
      const db = getDb();
      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return socket.emit('error', { message: 'Game not found' });
      // Handle reconnect: player with same name already in this game — update socket,
      // re-join the room, and notify the host so they see the reconnected player.
      const existing = db
        .prepare('SELECT id FROM players WHERE game_id = ? AND name = ?')
        .get(game.id, playerName);

      if (existing) {
        if (game.state === 'ended') return socket.emit('error', { message: 'Game already started' });
        db.prepare('UPDATE players SET socket_id = ? WHERE id = ?').run(socket.id, existing.id);
        socket.join(gamePin);
        socket.emit('joined', { playerId: existing.id, gamePin, playerName });
        const connectedPlayers = db
          .prepare("SELECT id, name, avatar FROM players WHERE game_id = ? AND socket_id != '' ORDER BY rowid ASC")
          .all(game.id);
        emitPlayerJoined(db, gamePin, { playerName, count: connectedPlayers.length, players: connectedPlayers });
        // If game is active (player reconnected mid-game), re-send the current question
        // so they get the right screen and can receive the leaderboard result.
        if (game.state === 'active') {
          if (game.showing_leaderboard) {
            // Host is on the leaderboard screen -- send them the leaderboard instead
            const players = db
              .prepare('SELECT name, total_points, avatar FROM players WHERE game_id = ? ORDER BY total_points DESC')
              .all(game.id);
            const leaderboard = players.map((p, i) => ({ name: p.name, points: p.total_points, rank: i + 1, avatar: p.avatar }));
            socket.emit('leaderboard', { leaderboard, questionIndex: game.current_question_index });
          } else {
            // Question is active -- calculate remaining time
            const timer = gameTimers.get(gamePin);
            const elapsed = timer ? Math.floor((Date.now() - timer.questionStartTime) / 1000) : 999;
            const timeLimit = timer ? (timer.timeLimit ?? 20) : 20;
            const timeRemaining = Math.max(0, timeLimit - elapsed);
            const questionEnded = timeRemaining <= 0;

            const alreadyAnswered = !!(db
              .prepare('SELECT id FROM answers WHERE game_id = ? AND player_id = ? AND question_index = ?')
              .get(game.id, existing.id, game.current_question_index));

            // Build a payload that overrides timeLimit with what's remaining, and flags state
            const payload = {
              alreadyAnswered: alreadyAnswered || questionEnded,
              questionEnded,
              timeLimit: timeRemaining,
            };
            emitQuestion(io, db, gamePin, game.current_question_index, { emit: (evt, data) => socket.emit(evt, { ...data, ...payload }) });
          }
        }
        return;
      }

      if (game.state !== 'waiting') return socket.emit('error', { message: 'Game already started' });

      const avatar = playerAvatar || '\uD83E\uDD81';
      const playerId = uuidv4();
      db.prepare(
        'INSERT INTO players (id, game_id, name, socket_id, avatar) VALUES (?, ?, ?, ?, ?)'
      ).run(playerId, game.id, playerName, socket.id, avatar);

      socket.join(gamePin);

      const count = db
        .prepare('SELECT COUNT(*) AS c FROM players WHERE game_id = ?')
        .get(game.id).c;

      const allPlayers = db
        .prepare('SELECT id, name, avatar FROM players WHERE game_id = ? ORDER BY rowid ASC')
        .all(game.id);

      emitPlayerJoined(db, gamePin, { playerName, count, players: allPlayers });
      socket.emit('player_registered', { playerId, gamePin });
      socket.emit('joined', { playerId, gamePin, playerName }); // confirms join to this player
    });

    // ------------------------------------------------------------------ //
    //  host_start_game { gamePin }                                         //
    // ------------------------------------------------------------------ //
    socket.on('host_start_game', ({ gamePin, shuffle } = {}) => {
      if (!gamePin) return;
      const db = getDb();
      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return socket.emit('error', { message: 'Game not found' });

      // Build question order: shuffled if requested, else natural order
      const allQuestions = db
        .prepare('SELECT id FROM questions WHERE quiz_id = ? ORDER BY order_index ASC, id ASC')
        .all(game.quiz_id);
      let questionIds = allQuestions.map(q => q.id);
      if (shuffle) {
        for (let i = questionIds.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [questionIds[i], questionIds[j]] = [questionIds[j], questionIds[i]];
        }
      }

      db.prepare(
        "UPDATE games SET state = 'active', current_question_index = 0, question_order = ? WHERE pin = ?"
      ).run(JSON.stringify(questionIds), gamePin);

      emitQuestion(io, db, gamePin, 0);
    });

    // ------------------------------------------------------------------ //
    //  player_answer { gamePin, questionIndex, optionIndex }               //
    // ------------------------------------------------------------------ //
    socket.on('player_answer', ({ gamePin, questionIndex, optionIndex } = {}) => {
      if (!gamePin || questionIndex == null || optionIndex == null) return;
      const db = getDb();

      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return;

      // Look up player by socket
      const player = db.prepare('SELECT * FROM players WHERE socket_id = ? AND game_id = ?').get(socket.id, game.id);
      if (!player) return;

      // Prevent double-answer for same question
      const existing = db
        .prepare('SELECT id FROM answers WHERE game_id = ? AND player_id = ? AND question_index = ?')
        .get(game.id, player.id, questionIndex);
      if (existing) return;

      // Fetch the question at this index (respecting shuffle order)
      let question;
      if (game.question_order) {
        const order = JSON.parse(game.question_order);
        const questionId = order[questionIndex];
        question = questionId != null
          ? db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId)
          : null;
      } else {
        question = db
          .prepare(
            'SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_index ASC, id ASC LIMIT 1 OFFSET ?'
          )
          .get(game.quiz_id, questionIndex);
      }
      if (!question) return;

      const timer = gameTimers.get(gamePin);
      const timeLimit = timer ? timer.timeLimit : question.time_limit;
      const elapsed = timer ? (Date.now() - timer.questionStartTime) / 1000 : timeLimit;
      const timeRemaining = Math.max(0, timeLimit - elapsed);

      // Check if chosen option is correct
      const options = db
        .prepare('SELECT * FROM options WHERE question_id = ? ORDER BY id ASC')
        .all(question.id);
      const chosenOption = options[optionIndex];
      const isCorrect = chosenOption ? chosenOption.is_correct === 1 : false;
      const timedOut = optionIndex === -1;

      const points = isCorrect ? Math.max(0, Math.floor(1000 * (timeRemaining / timeLimit))) : 0;

      // Save answer
      db.prepare(
        'INSERT INTO answers (id, game_id, player_id, question_index, option_index, points) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), game.id, player.id, questionIndex, optionIndex, points);

      // Update player total_points
      db.prepare('UPDATE players SET total_points = total_points + ? WHERE id = ?').run(points, player.id);

      const updatedPlayer = db.prepare('SELECT total_points FROM players WHERE id = ?').get(player.id);

      // Notify the host that this player has answered
      const freshGame = db.prepare('SELECT host_socket_id FROM games WHERE pin = ?').get(gamePin);
      if (freshGame && freshGame.host_socket_id) {
        io.to(freshGame.host_socket_id).emit('player_answered', {
          playerName: player.name,
          questionIndex,
          optionIndex,
          correct: isCorrect,
        });
      }

      socket.emit('answer_result', {
        correct: isCorrect,
        timedOut,
        points,
        totalPoints: updatedPlayer.total_points,
      });
    });

    // ------------------------------------------------------------------ //
    //  host_next_question { gamePin }                                      //
    //  First press → emit leaderboard to all                               //
    //  Second press → emit next question (or end game)                     //
    // ------------------------------------------------------------------ //
    socket.on('host_next_question', ({ gamePin } = {}) => {
      if (!gamePin) return;
      const db = getDb();
      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return;

      const totalQuestions = db
        .prepare('SELECT COUNT(*) AS c FROM questions WHERE quiz_id = ?')
        .get(game.quiz_id).c;

      const timer = gameTimers.get(gamePin) || {};

      if (!timer.showingLeaderboard) {
        // First press: show leaderboard
        const players = db
          .prepare('SELECT name, total_points, avatar FROM players WHERE game_id = ? ORDER BY total_points DESC')
          .all(game.id);
        const leaderboard = players.map((p, i) => ({
          name: p.name,
          points: p.total_points,
          rank: i + 1,
          avatar: p.avatar,
        }));
        io.to(gamePin).emit('leaderboard', { leaderboard, questionIndex: game.current_question_index });
        gameTimers.set(gamePin, { ...timer, showingLeaderboard: true });
        db.prepare("UPDATE games SET showing_leaderboard = 1 WHERE pin = ?").run(gamePin);
        return;
      }

      // Second press: advance to next question or end game
      gameTimers.set(gamePin, { ...timer, showingLeaderboard: false });
      db.prepare("UPDATE games SET showing_leaderboard = 0 WHERE pin = ?").run(gamePin);
      const nextIndex = game.current_question_index + 1;

      if (nextIndex < totalQuestions) {
        db.prepare('UPDATE games SET current_question_index = ? WHERE pin = ?').run(nextIndex, gamePin);
        emitQuestion(io, db, gamePin, nextIndex);
      } else {
        // End the game
        db.prepare("UPDATE games SET state = 'ended' WHERE pin = ?").run(gamePin);
        gameTimers.delete(gamePin);

        const players = db
          .prepare('SELECT name, total_points, avatar FROM players WHERE game_id = ? ORDER BY total_points DESC')
          .all(game.id);

        const leaderboard = players.map((p, i) => ({
          name: p.name,
          points: p.total_points,
          rank: i + 1,
          avatar: p.avatar,
        }));

        io.to(gamePin).emit('game_ended', { leaderboard });
      }
    });

    // ------------------------------------------------------------------ //
    //  host_show_leaderboard { gamePin }                                   //
    // ------------------------------------------------------------------ //
    socket.on('host_show_leaderboard', ({ gamePin } = {}) => {
      if (!gamePin) return;
      const db = getDb();
      const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
      if (!game) return;

      const players = db
        .prepare('SELECT name, total_points, avatar FROM players WHERE game_id = ? ORDER BY total_points DESC')
        .all(game.id);

      const ranked = players.map((p, i) => ({
        name: p.name,
        points: p.total_points,
        rank: i + 1,
        avatar: p.avatar,
      }));

      io.to(gamePin).emit('leaderboard', { leaderboard: ranked });
      db.prepare("UPDATE games SET showing_leaderboard = 1 WHERE pin = ?").run(gamePin);
    });

    // ------------------------------------------------------------------ //
    //  disconnect                                                          //
    // ------------------------------------------------------------------ //
    socket.on('disconnect', () => {
      const db = getDb();

      // Look up which waiting game this player was in BEFORE clearing socket_id,
      // so we can notify the host with an updated connected-player list.
      const record = db
        .prepare(
          `SELECT p.id AS playerId, g.pin, g.id AS gameId
             FROM players p
             JOIN games g ON p.game_id = g.id
            WHERE p.socket_id = ? AND g.state = 'waiting'`
        )
        .get(socket.id);

      // Also check for active game — emit player_disconnected to host so the
      // host panel can grey out the player's name in the sidebar.
      const activeRecord = db
        .prepare(
          `SELECT p.name, g.pin, g.host_socket_id
             FROM players p
             JOIN games g ON p.game_id = g.id
            WHERE p.socket_id = ? AND g.state = 'active'`
        )
        .get(socket.id);

      // Clear socket_id so the player can rejoin
      db.prepare("UPDATE players SET socket_id = '' WHERE socket_id = ?").run(socket.id);

      // Notify the room with the updated list of still-connected players
      if (record) {
        const connectedPlayers = db
          .prepare(
            "SELECT id, name, avatar FROM players WHERE game_id = ? AND socket_id != '' ORDER BY rowid ASC"
          )
          .all(record.gameId);
        // Emit to room + directly to host socket via helper
        emitPlayerJoined(db, record.pin, { players: connectedPlayers });
      }

      // Notify host panel that this player dropped during an active game
      if (activeRecord && activeRecord.host_socket_id) {
        io.to(activeRecord.host_socket_id).emit('player_disconnected', {
          playerName: activeRecord.name,
          gamePin: activeRecord.pin,
        });
      }
    });
  });
}

// Helper: emit the current question to a game room (or a single reconnecting socket)
function emitQuestion(io, db, gamePin, questionIndex, targetSocket = null) {
  const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(gamePin);
  if (!game) return;
  // Clear leaderboard phase when a question is (re)sent to the room
  if (!targetSocket) {
    db.prepare("UPDATE games SET showing_leaderboard = 0 WHERE pin = ?").run(gamePin);
  }

  // Use stored question order (shuffled or natural) if available
  let question;
  if (game.question_order) {
    const order = JSON.parse(game.question_order);
    const questionId = order[questionIndex];
    if (questionId == null) return;
    question = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  } else {
    question = db
      .prepare(
        'SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_index ASC, id ASC LIMIT 1 OFFSET ?'
      )
      .get(game.quiz_id, questionIndex);
  }

  if (!question) return;

  // Store timing
  gameTimers.set(gamePin, {
    questionStartTime: Date.now(),
    timeLimit: question.time_limit,
  });

  const optionRows = db
    .prepare('SELECT text, is_correct FROM options WHERE question_id = ? ORDER BY id ASC')
    .all(question.id);

  // Send plain strings so both web and Flutter clients can render them directly
  const options = optionRows.map(o => o.text);
  // correctIndex lets the host highlight the right answer
  const correctIndex = optionRows.findIndex(o => o.is_correct === 1);

  const totalQuestions = db
    .prepare('SELECT COUNT(*) AS c FROM questions WHERE quiz_id = ?')
    .get(game.quiz_id).c;

  const payload = {
    questionIndex,
    text: question.text,
    imageUrl: question.image_url,
    videoUrl: question.video_url,
    musicUrl: question.music_url || '',
    musicStartTime: question.music_start_time ?? 0,
    progressiveReveal: !!(question.progressive_reveal),
    options,
    correctIndex,
    timeLimit: question.time_limit,
    totalQuestions,
  };

  // Send to a single reconnecting player, or broadcast to the whole room
  if (targetSocket) {
    targetSocket.emit('question', payload);
  } else {
    io.to(gamePin).emit('question', payload);
  }
}

module.exports = { registerGameEvents };
