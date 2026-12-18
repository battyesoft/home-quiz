/**
 * Demo mode — 5 simulated players that join a game, auto-answer questions
 * with random timings, and appear on the leaderboard with real scores.
 */
import { io } from 'socket.io-client';

const DEMO_PLAYERS = [
  { name: 'Alice',   avatar: '🦁' },
  { name: 'Bob',     avatar: '🐯' },
  { name: 'Carol',   avatar: '🦊' },
  { name: 'Dave',    avatar: '🐸' },
  { name: 'Eve',     avatar: '🐧' },
];

/**
 * Starts 5 demo players for a game.
 * Returns a cleanup function — call it to disconnect all demo sockets.
 */
export function startDemoPlayers(gamePin) {
  const sockets = [];

  DEMO_PLAYERS.forEach(({ name, avatar }, idx) => {
    const sock = io(import.meta.env.VITE_SOCKET_URL ?? '', {
      transports: ['polling'],
    });
    sockets.push(sock);

    sock.on('connect', () => {
      // Stagger joins so the host sees players appearing one by one
      setTimeout(() => {
        sock.emit('player_join', { gamePin, playerName: name, playerAvatar: avatar });
      }, idx * 500);
    });

    sock.on('question', (data) => {
      const numOptions = (data.options || []).length || 4;
      // Bias toward the correct answer so players score something interesting
      const correctIdx = data.correctIndex ?? 0;
      const pickCorrect = Math.random() < 0.6; // 60% chance of correct answer
      const chosenIndex = pickCorrect
        ? correctIdx
        : (correctIdx + 1 + Math.floor(Math.random() * (numOptions - 1))) % numOptions;

      // Answer after 1–5 s — faster players score more points
      const delay = 1000 + Math.random() * 4000;
      setTimeout(() => {
        sock.emit('player_answer', {
          gamePin,
          questionIndex: data.questionIndex,
          optionIndex: chosenIndex,
        });
      }, delay);
    });
  });

  return () => sockets.forEach(s => s.disconnect());
}
