/**
 * Home Quiz — Cloudflare Worker router
 *
 * Routes:
 *   GET  /health                   → liveness check
 *   GET  /api/quizzes              → list all quizzes
 *   POST /api/quizzes              → create quiz
 *   GET  /api/quizzes/:id          → get quiz with questions + options
 *   POST /api/quizzes/:id/questions → add question
 *   POST /api/games                → create game, returns PIN
 *   GET  /api/games/:pin           → get game state
 *   GET  /api/server-info          → LAN IP for QR code (dev only)
 *   GET  /games/:pin/ws            → upgrade to WebSocket, routed to QuizGame DO
 */

import { QuizGame } from './quiz-game';
import { handleQuizzes, handleQuizById, handleAddQuestion } from './routes/quizzes';
import { handleCreateGame, handleGetGame } from './routes/games';

export { QuizGame };

export interface Env {
  QUIZ_GAME: DurableObjectNamespace;
  DB: D1Database;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method;

    // ── CORS headers ─────────────────────────────────────────────────────────
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    function json(data: unknown, status = 200): Response {
      return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    try {
      // ── Health ──────────────────────────────────────────────────────────────
      if (pathname === '/health') {
        return json({ status: 'ok' });
      }

      // ── WebSocket upgrade → Durable Object ─────────────────────────────────
      // /games/:pin/ws
      const wsMatch = pathname.match(/^\/games\/([A-Z0-9]{4,8})\/ws$/i);
      if (wsMatch) {
        const pin = wsMatch[1].toUpperCase();
        const id = env.QUIZ_GAME.idFromName(pin);
        const stub = env.QUIZ_GAME.get(id);
        return stub.fetch(request);
      }

      // ── REST API ────────────────────────────────────────────────────────────
      if (pathname === '/api/quizzes' || pathname === '/api/quizzes/') {
        return handleQuizzes(request, env, json);
      }

      const quizIdMatch = pathname.match(/^\/api\/quizzes\/([^/]+)$/);
      if (quizIdMatch && !pathname.endsWith('/questions')) {
        return handleQuizById(request, env, json, quizIdMatch[1]);
      }

      const addQMatch = pathname.match(/^\/api\/quizzes\/([^/]+)\/questions$/);
      if (addQMatch && method === 'POST') {
        return handleAddQuestion(request, env, json, addQMatch[1]);
      }

      if (pathname === '/api/games' && method === 'POST') {
        return handleCreateGame(request, env, json);
      }

      const gameMatch = pathname.match(/^\/api\/games\/([^/]+)$/);
      if (gameMatch) {
        return handleGetGame(request, env, json, gameMatch[1]);
      }

      // Server info (dev convenience — matches existing backend)
      if (pathname === '/api/server-info') {
        return json({ lanIp: url.hostname, port: parseInt(url.port || '8787') });
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: 'Internal server error' }, 500);
    }
  },
};
