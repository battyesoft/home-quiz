'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');

const router = express.Router();

function generatePin() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// POST /api/games  { quizId }
router.post('/', (req, res) => {
  const { quizId } = req.body;
  if (!quizId) return res.status(400).json({ error: 'quizId is required' });

  const db = getDb();
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(quizId);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  // Generate a unique 6-digit PIN
  let pin;
  let attempts = 0;
  do {
    pin = generatePin();
    attempts++;
    if (attempts > 100) return res.status(500).json({ error: 'Could not generate unique PIN' });
  } while (db.prepare('SELECT id FROM games WHERE pin = ? AND state != ?').get(pin, 'ended'));

  const gameId = uuidv4();
  db.prepare(
    `INSERT INTO games (id, pin, quiz_id) VALUES (?, ?, ?)`
  ).run(gameId, pin, quizId);

  res.status(201).json({ gameId, gamePin: pin });
});

// GET /api/games/:pin
router.get('/:pin', (req, res) => {
  const db = getDb();
  const game = db.prepare('SELECT * FROM games WHERE pin = ?').get(req.params.pin);
  if (!game) return res.status(404).json({ error: 'Game not found' });

  const players = db
    .prepare('SELECT id, name, total_points FROM players WHERE game_id = ? ORDER BY total_points DESC')
    .all(game.id);

  res.json({ ...game, players });
});

module.exports = router;
