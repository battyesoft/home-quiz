/**
 * Home Quiz — Cloudflare Worker router
 *
 * Routes:
 *   GET  /health                   → liveness check
 *   GET  /api/quizzes              → list all quizzes
 *   POST /api/quizzes              → create quiz
 *   GET  /api/quizzes/:id          → get quiz with questions + options
 *   POST /api/quizzes/:id/questions → add question
 *   POST /api/quizzes/:id/upload   → upload image/video (stored as base64 data URL)
 *   POST /api/games                → create game, returns PIN
 *   GET  /api/games/:pin           → get game state
 *   GET  /api/server-info          → LAN IP for QR code (dev only)
 *   GET  /games/:pin/ws            → upgrade to WebSocket, routed to QuizGame DO
 */

import { QuizGame } from './quiz-game';
import { handleQuizzes, handleQuizById, handleAddQuestion, handleDeleteQuestion } from './routes/quizzes';
import { handleCreateGame, handleGetGame } from './routes/games';
import * as Sentry from '@sentry/cloudflare';

export { QuizGame };

export interface Env {
  QUIZ_GAME: DurableObjectNamespace;
  DB: D1Database;
  ASSETS: Fetcher;
  SENTRY_DSN?: string;
  SENTRY_ENV?: string;
}

const workerHandler = {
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

      const delQMatch = pathname.match(/^\/api\/quizzes\/([^/]+)\/questions\/([^/]+)$/);
      if (delQMatch && method === 'DELETE') {
        return handleDeleteQuestion(request, env, json, delQMatch[1], delQMatch[2]);
      }

      // ── File upload → stored as base64 data URL in D1 ────────────────────
      const uploadMatch = pathname.match(/^\/api\/quizzes\/([^/]+)\/upload$/);
      if (uploadMatch && method === 'POST') {
        try {
          const formData = await request.formData();
          const file = formData.get('file') as File | null;
          if (!file) return json({ error: 'No file provided' }, 400);

          const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
          if (file.size > MAX_SIZE) {
            return json({ error: 'File too large (max 2 MB for cloud storage)' }, 413);
          }

          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
          const base64 = btoa(binary);
          const dataUrl = `data:${file.type};base64,${base64}`;

          return json({ url: dataUrl });
        } catch (err) {
          console.error('Upload error:', err);
          return json({ error: 'Upload failed' }, 500);
        }
      }

      if (pathname === '/api/games' && method === 'POST') {
        return handleCreateGame(request, env, json);
      }

      const gameMatch = pathname.match(/^\/api\/games\/([^/]+)$/);
      if (gameMatch) {
        return handleGetGame(request, env, json, gameMatch[1]);
      }

      // ── App event logging ───────────────────────────────────────────────
      if (pathname === '/api/events') {
        if (method === 'POST') {
          const body = await request.json<{
            source?: string; level?: string; event?: string;
            gamePin?: string; playerName?: string; data?: unknown;
          }>();
          const id = crypto.randomUUID();
          await env.DB.prepare(
            `INSERT INTO app_events (id, source, level, event, game_pin, player_name, data)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            id,
            body.source ?? 'unknown',
            body.level ?? 'info',
            body.event ?? 'unknown',
            body.gamePin ?? null,
            body.playerName ?? null,
            body.data ? JSON.stringify(body.data) : null,
          ).run();
          return json({ ok: true, id });
        }
        if (method === 'GET') {
          const level  = url.searchParams.get('level');
          const rawLimit = parseInt(url.searchParams.get('limit') ?? '100', 10);
          const limit  = Number.isNaN(rawLimit) ? 100 : Math.min(rawLimit, 500);
          const source = url.searchParams.get('source');
          let q = `SELECT * FROM app_events`;
          const where: string[] = [];
          if (level)  where.push(`level = '${level.replace(/'/g, '')}'`);
          if (source) where.push(`source = '${source.replace(/'/g, '')}'`);
          if (where.length) q += ` WHERE ${where.join(' AND ')}`;
          q += ` ORDER BY ts DESC LIMIT ${limit}`;
          const rows = await env.DB.prepare(q).all();
          return json(rows.results);
        }
      }

      // Server info (dev convenience — matches existing backend)
      if (pathname === '/api/server-info') {
        return json({ lanIp: url.hostname, port: parseInt(url.port || '443') });
      }

      // Not an API or WebSocket route — pass through to static assets (SPA)
      if (pathname.startsWith('/api/') || pathname.startsWith('/games/')) {
        return json({ error: 'Not found' }, 404);
      }
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      Sentry.captureException(err);
      return json({ error: 'Internal server error' }, 500);
    }
  },
};

export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN ?? '',
    tracesSampleRate: 0.1,
    environment: env.SENTRY_ENV ?? 'local',
  }),
  workerHandler
);

