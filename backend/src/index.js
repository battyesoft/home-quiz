'use strict';

require('dotenv').config();

const express = require('express');
const http = require('http');
const os = require('os');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const quizzesRouter = require('./routes/quizzes');
const questionsRouter = require('./routes/questions');
const gamesRouter = require('./routes/games');
const { registerGameEvents } = require('./socket/gameEvents');

const PORT = process.env.PORT || 3001;
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

/** Returns the first non-loopback IPv4 address on this machine. */
function getLanIp() {
  // Allow overriding via env (needed when running inside Docker)
  if (process.env.HOST_LAN_IP) return process.env.HOST_LAN_IP;
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: true,  // allow all origins for local LAN play
    methods: ['GET', 'POST'],
  },
});

// Middleware
app.use(cors({
  origin: true,  // allow all origins for local LAN play
}));
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));

// Routes
app.use('/api/quizzes', quizzesRouter);
app.use('/api/questions', questionsRouter);
app.use('/api/games', gamesRouter);

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Server info — used by the host UI to build a LAN-accessible QR code
app.get('/api/server-info', (_req, res) => {
  res.json({ lanIp: getLanIp(), port: PORT });
});

// Socket.IO
registerGameEvents(io);

// Start only when run directly (not when required by tests)
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Home Quiz backend running on http://0.0.0.0:${PORT}`);
  });
}

module.exports = { app, server, io };
