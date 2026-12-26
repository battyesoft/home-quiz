/// <reference types="@cloudflare/vitest-plugin/types" />
import { applyD1Migrations, SELF } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import migration1 from '../migrations/0001_initial.sql?raw';
import migration2 from '../migrations/0002_app_events.sql?raw';

/**
 * Split a raw SQL migration file into the individual statements that
 * applyD1Migrations needs.  Strips line comments first so a comment-only
 * "statement" is never emitted.
 */
function parseSql(raw: string): string[] {
  return raw
    .split(';')
    .map(s => s.replace(/--[^\n]*/g, '').trim())
    .filter(s => s.length > 0);
}

const MIGRATIONS = [
  { name: '0001_initial',    queries: parseSql(migration1) },
  { name: '0002_app_events', queries: parseSql(migration2) },
];

beforeAll(async () => {
  await applyD1Migrations(env.DB, MIGRATIONS);
});

/** Convenience wrapper: call the Worker's own fetch handler via SELF. */
function w(path: string, init?: RequestInit): Promise<Response> {
  return SELF.fetch(`https://home-quiz.test${path}`, init);
}

// ── Health ───────────────────────────────────────────────────────────────────

describe('GET /health', () => {
  it('returns 200 { status: "ok" }', async () => {
    const r = await w('/health');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ status: 'ok' });
  });
});

// ── CORS preflight ───────────────────────────────────────────────────────────

describe('OPTIONS preflight', () => {
  it('returns 200 with CORS headers on any path', async () => {
    const r = await w('/api/quizzes', { method: 'OPTIONS' });
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const methods = r.headers.get('Access-Control-Allow-Methods') ?? '';
    expect(methods).toContain('GET');
    expect(methods).toContain('POST');
  });
});

// ── Quizzes CRUD ─────────────────────────────────────────────────────────────

describe('GET /api/quizzes', () => {
  it('returns an array (may be empty)', async () => {
    const r = await w('/api/quizzes');
    expect(r.status).toBe(200);
    const data = await r.json();
    expect(Array.isArray(data)).toBe(true);
  });
});

describe('POST /api/quizzes', () => {
  it('creates a quiz and returns 201 with an id', async () => {
    const r = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Router Test Quiz', description: 'desc' }),
    });
    expect(r.status).toBe(201);
    const data = await r.json() as { id: string; title: string };
    expect(typeof data.id).toBe('string');
    expect(data.title).toBe('Router Test Quiz');
  });

  it('returns 400 when title is missing', async () => {
    const r = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'no title here' }),
    });
    expect(r.status).toBe(400);
  });

  it('GET /api/quizzes includes the new quiz', async () => {
    // Create one so the list is non-empty
    await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'List Check' }),
    });
    const r = await w('/api/quizzes');
    const data = await r.json() as Array<{ title: string }>;
    expect(data.some(q => q.title === 'List Check')).toBe(true);
  });
});

describe('GET /api/quizzes/:id', () => {
  it('returns 404 for an unknown id', async () => {
    const r = await w('/api/quizzes/no-such-id');
    expect(r.status).toBe(404);
  });

  it('returns the quiz with its questions', async () => {
    // Create quiz
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Quiz With Questions' }),
    });
    const { id } = await cr.json() as { id: string };

    // Add a question
    await w(`/api/quizzes/${id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'What is 2+2?',
        options: [{ text: '3', isCorrect: false }, { text: '4', isCorrect: true }],
      }),
    });

    const r = await w(`/api/quizzes/${id}`);
    expect(r.status).toBe(200);
    const data = await r.json() as { title: string; questions: unknown[] };
    expect(data.title).toBe('Quiz With Questions');
    expect(data.questions.length).toBe(1);
  });
});

describe('PUT /api/quizzes/:id', () => {
  it('updates the title and returns 200', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Old Title' }),
    });
    const { id } = await cr.json() as { id: string };

    const r = await w(`/api/quizzes/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'New Title' }),
    });
    expect(r.status).toBe(200);

    const gr = await w(`/api/quizzes/${id}`);
    const data = await gr.json() as { title: string };
    expect(data.title).toBe('New Title');
  });
});

describe('DELETE /api/quizzes/:id', () => {
  it('deletes a quiz and subsequent GET returns 404', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'To Delete' }),
    });
    const { id } = await cr.json() as { id: string };

    const dr = await w(`/api/quizzes/${id}`, { method: 'DELETE' });
    expect(dr.status).toBe(200);

    const gr = await w(`/api/quizzes/${id}`);
    expect(gr.status).toBe(404);
  });
});

describe('DELETE /api/quizzes/:id/questions/:qid', () => {
  it('deletes a question via the router', async () => {
    // Create quiz + question
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Del-Q Quiz' }),
    });
    const { id } = await cr.json() as { id: string };
    const qr = await w(`/api/quizzes/${id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Q?', options: [{ text: 'A', isCorrect: true }] }),
    });
    const { id: qid } = await qr.json() as { id: string };

    const dr = await w(`/api/quizzes/${id}/questions/${qid}`, { method: 'DELETE' });
    expect(dr.status).toBe(200);

    // Question gone from quiz
    const gr = await w(`/api/quizzes/${id}`);
    const data = await gr.json() as { questions: unknown[] };
    expect(data.questions.length).toBe(0);
  });

  it('returns 404 for a non-existent question via the router', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Del-Q 404' }),
    });
    const { id } = await cr.json() as { id: string };
    const r = await w(`/api/quizzes/${id}/questions/no-such-qid`, { method: 'DELETE' });
    expect(r.status).toBe(404);
  });
});

describe('POST /api/quizzes/:id/questions', () => {
  it('returns 400 when text is missing', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Q-Error Quiz' }),
    });
    const { id } = await cr.json() as { id: string };

    const r = await w(`/api/quizzes/${id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ options: [{ text: 'x', isCorrect: true }] }),
    });
    expect(r.status).toBe(400);
  });

  it('returns 400 when options are missing', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Q-No-Opts Quiz' }),
    });
    const { id } = await cr.json() as { id: string };

    const r = await w(`/api/quizzes/${id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'A question?' }),
    });
    expect(r.status).toBe(400);
  });
});

describe('Method not allowed on /api/quizzes and /api/quizzes/:id', () => {
  it('POST to /api/quizzes with invalid method (PATCH) returns 405', async () => {
    const r = await w('/api/quizzes', { method: 'PATCH' });
    expect(r.status).toBe(405);
  });
});

// ── Upload ────────────────────────────────────────────────────────────────────

describe('POST /api/quizzes/:id/upload', () => {
  it('stores a small file and returns a data URL', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Upload Quiz' }),
    });
    const { id } = await cr.json() as { id: string };

    const form = new FormData();
    form.append('file', new Blob(['hi'], { type: 'image/png' }), 'img.png');
    const r = await w(`/api/quizzes/${id}/upload`, { method: 'POST', body: form });
    expect(r.status).toBe(200);
    const data = await r.json() as { url: string };
    expect(data.url).toMatch(/^data:image\/png;base64,/);
  });

  it('returns 400 when no file field is present', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Upload Empty' }),
    });
    const { id } = await cr.json() as { id: string };

    const form = new FormData();
    // no 'file' field
    const r = await w(`/api/quizzes/${id}/upload`, { method: 'POST', body: form });
    expect(r.status).toBe(400);
  });

  it('returns 413 for a file over 2 MB', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Upload Big' }),
    });
    const { id } = await cr.json() as { id: string };

    const bigFile = new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/png' });
    const form = new FormData();
    form.append('file', bigFile, 'big.png');
    const r = await w(`/api/quizzes/${id}/upload`, { method: 'POST', body: form });
    expect(r.status).toBe(413);
  });
});

// ── Games ─────────────────────────────────────────────────────────────────────

describe('POST /api/games', () => {
  it('returns 400 when quizId is missing', async () => {
    const r = await w('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(r.status).toBe(400);
  });

  it('returns 404 for a quiz that does not exist', async () => {
    const r = await w('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quizId: 'no-such-quiz' }),
    });
    expect(r.status).toBe(404);
  });

  it('creates a game and returns 201 with a 6-digit PIN', async () => {
    const cr = await w('/api/quizzes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Game Quiz' }),
    });
    const { id: quizId } = await cr.json() as { id: string };

    const r = await w('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quizId }),
    });
    expect(r.status).toBe(201);
    const data = await r.json() as { gamePin: string; quizId: string };
    expect(data.quizId).toBe(quizId);
    expect(/^\d{6}$/.test(data.gamePin)).toBe(true);
  });
});

describe('GET /api/games/:pin', () => {
  it('returns 404 for a PIN whose DO has no game state', async () => {
    // A PIN for a DO that has never received host_init has no stored gameState
    const r = await w('/api/games/999999');
    expect(r.status).toBe(404);
  });
});

// ── App events ────────────────────────────────────────────────────────────────

describe('POST /api/events', () => {
  it('stores an event and returns 200 { ok: true, id }', async () => {
    const r = await w('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'web',
        level: 'info',
        event: 'router_test',
        gamePin: 'TEST01',
      }),
    });
    expect(r.status).toBe(200);
    const data = await r.json() as { ok: boolean; id: string };
    expect(data.ok).toBe(true);
    expect(typeof data.id).toBe('string');
  });
});

describe('GET /api/events', () => {
  it('returns an array', async () => {
    const r = await w('/api/events');
    expect(r.status).toBe(200);
    expect(Array.isArray(await r.json())).toBe(true);
  });

  it('filters by level', async () => {
    // Insert a warn event
    await w('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'flutter', level: 'warn', event: 'level_filter_test' }),
    });
    const r = await w('/api/events?level=warn');
    expect(r.status).toBe(200);
    const rows = await r.json() as Array<{ level: string }>;
    expect(rows.every(row => row.level === 'warn')).toBe(true);
  });

  it('returns 200 (not 500) when limit param is non-numeric (NaN fix)', async () => {
    // BUG: parseInt('abc') = NaN → Math.min(NaN, 500) = NaN → "LIMIT NaN" SQL error → 500
    const r = await w('/api/events?limit=abc');
    expect(r.status).toBe(200); // fails before the NaN fix
  });

  it('honours a valid numeric limit', async () => {
    const r = await w('/api/events?limit=2');
    expect(r.status).toBe(200);
    const rows = await r.json() as unknown[];
    expect(rows.length).toBeLessThanOrEqual(2);
  });
});

// ── Unknown API and passthrough paths ────────────────────────────────────────

describe('unknown API paths', () => {
  it('/api/unknown returns 404', async () => {
    const r = await w('/api/unknown');
    expect(r.status).toBe(404);
  });

  it('/games/XXXX/ws without Upgrade header returns 426', async () => {
    // The DO requires a WebSocket upgrade; a plain HTTP request gets 426
    const r = await w('/games/ABC123/ws');
    expect(r.status).toBe(426);
  });
});
