'use strict';

const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

// PUT /api/questions/:id
router.put('/:id', (req, res) => {
  const { text, imageUrl, videoUrl, musicUrl, musicStartTime, progressiveReveal, timeLimit, orderIndex } = req.body;
  const db = getDb();
  const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id);
  if (!question) return res.status(404).json({ error: 'Question not found' });

  db.prepare(
    `UPDATE questions SET text = ?, image_url = ?, video_url = ?, music_url = ?, music_start_time = ?, progressive_reveal = ?, time_limit = ?, order_index = ? WHERE id = ?`
  ).run(
    text ?? question.text,
    imageUrl ?? question.image_url,
    videoUrl ?? question.video_url,
    musicUrl ?? question.music_url ?? '',
    musicStartTime ?? question.music_start_time ?? 0,
    progressiveReveal != null ? (progressiveReveal ? 1 : 0) : (question.progressive_reveal ?? 0),
    timeLimit ?? question.time_limit,
    orderIndex ?? question.order_index,
    question.id
  );

  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(question.id);
  updated.options = db.prepare('SELECT * FROM options WHERE question_id = ?').all(question.id);
  res.json(updated);
});

// DELETE /api/questions/:id
router.delete('/:id', (req, res) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM questions WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Question not found' });
  res.status(204).end();
});

module.exports = router;
