'use strict';

require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const quizzesRouter = require('./routes/quizzes');
const questionsRouter = require('./routes/questions');
const gamesRouter = require('./routes/games');
const { registerGameEvents } = require('./socket/gameEvents');

const PORT = process.env.PORT || 3001;
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: ['http://localhost:3000', 'http://localhost:5173'],
    methods: ['GET', 'POST'],
  },
});

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:5173'],
}));
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));

// Routes
app.use('/api/quizzes', quizzesRouter);
app.use('/api/questions', questionsRouter);
app.use('/api/games', gamesRouter);

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Socket.IO
registerGameEvents(io);

// Start only when run directly (not when required by tests)
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Home Quiz backend running on http://0.0.0.0:${PORT}`);
  });
}

module.exports = { app, server, io };
