'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');

const router = express.Router();

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads');

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});
const upload = multer({ storage });

// GET /api/quizzes
router.get('/', (_req, res) => {
  const db = getDb();
  const quizzes = db.prepare(`
    SELECT q.*, COUNT(qs.id) AS question_count
    FROM quizzes q
    LEFT JOIN questions qs ON qs.quiz_id = q.id
    GROUP BY q.id
    ORDER BY q.created_at DESC
  `).all();
  res.json(quizzes);
});

// POST /api/quizzes
router.post('/', (req, res) => {
  const { title, description = '' } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  const db = getDb();
  const result = db.prepare('INSERT INTO quizzes (title, description) VALUES (?, ?)').run(title, description);
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(quiz);
});

// GET /api/quizzes/:id  (includes questions + options)
router.get('/:id', (req, res) => {
  const db = getDb();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const questions = db
    .prepare('SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_index ASC, id ASC')
    .all(quiz.id);

  for (const q of questions) {
    const opts = db.prepare('SELECT * FROM options WHERE question_id = ?').all(q.id);
    q.options = opts.map(o => ({ id: o.id, text: o.text, isCorrect: !!o.is_correct }));
    // Normalise to camelCase so the frontend receives consistent field names
    q.imageUrl = q.image_url || '';
    q.videoUrl = q.video_url || '';
    q.musicUrl = q.music_url || '';
    q.musicStartTime = q.music_start_time ?? 0;
    q.progressiveReveal = !!(q.progressive_reveal);
    q.timeLimit = q.time_limit ?? 20;
    delete q.image_url; delete q.video_url; delete q.music_url; delete q.music_start_time; delete q.progressive_reveal; delete q.time_limit;
  }

  res.json({ ...quiz, questions });
});

// PUT /api/quizzes/:id
router.put('/:id', (req, res) => {
  const { title, description } = req.body;
  const db = getDb();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  db.prepare('UPDATE quizzes SET title = ?, description = ? WHERE id = ?').run(
    title ?? quiz.title,
    description ?? quiz.description,
    quiz.id
  );
  res.json(db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quiz.id));
});

// DELETE /api/quizzes/:id
// Manually cascade: games -> players/answers don't have ON DELETE CASCADE in the
// existing schema, so we remove them in order before deleting the quiz itself.
router.delete('/:id', (req, res) => {
  const db = getDb();
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const games = db.prepare('SELECT id FROM games WHERE quiz_id = ?').all(req.params.id);
  for (const game of games) {
    const players = db.prepare('SELECT id FROM players WHERE game_id = ?').all(game.id);
    for (const player of players) {
      db.prepare('DELETE FROM answers WHERE player_id = ?').run(player.id);
    }
    db.prepare('DELETE FROM players WHERE game_id = ?').run(game.id);
    db.prepare('DELETE FROM answers WHERE game_id = ?').run(game.id);
    db.prepare('DELETE FROM games WHERE id = ?').run(game.id);
  }

  db.prepare('DELETE FROM quizzes WHERE id = ?').run(req.params.id);
  res.status(204).end();
});

// POST /api/quizzes/:id/questions
router.post('/:id/questions', (req, res) => {
  const { text, imageUrl = '', videoUrl = '', musicUrl = '', musicStartTime = 0, progressiveReveal = false, timeLimit = 20, options = [] } = req.body;
  if (!text) return res.status(400).json({ error: 'text is required' });

  const db = getDb();
  const quiz = db.prepare('SELECT id FROM quizzes WHERE id = ?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(order_index), -1) AS m FROM questions WHERE quiz_id = ?')
    .get(quiz.id).m;

  const qResult = db
    .prepare(
      `INSERT INTO questions (quiz_id, text, image_url, video_url, music_url, music_start_time, progressive_reveal, time_limit, order_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(quiz.id, text, imageUrl, videoUrl, musicUrl, musicStartTime, progressiveReveal ? 1 : 0, timeLimit, maxOrder + 1);

  const questionId = qResult.lastInsertRowid;

  const insertOption = db.prepare(
    'INSERT INTO options (question_id, text, is_correct) VALUES (?, ?, ?)'
  );
  for (const opt of options) {
    insertOption.run(questionId, opt.text, opt.isCorrect ? 1 : 0);
  }

  const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  question.options = db.prepare('SELECT * FROM options WHERE question_id = ?').all(questionId);
  res.status(201).json(question);
});

// PUT /api/questions/:id
router.put('/questions/:id', (req, res) => {
  // Note: mounted at /api/quizzes so this is /api/quizzes/questions/:id
  // but spec says PUT /questions/:id — handled via separate mount in index.js
  res.status(501).json({ error: 'Use /api/questions/:id' });
});

// POST /api/quizzes/:id/upload
router.post('/:id/upload', upload.single('media'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

module.exports = router;
