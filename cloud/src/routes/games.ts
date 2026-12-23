import { Env } from '../index';

type JsonFn = (data: unknown, status?: number) => Response;

function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function handleCreateGame(
  request: Request, env: Env, json: JsonFn
): Promise<Response> {
  const body = await request.json<{ quizId?: string }>();
  if (!body.quizId) return json({ error: 'quizId is required' }, 400);

  const quiz = await env.DB.prepare(`SELECT id FROM quizzes WHERE id = ?`)
    .bind(body.quizId).first();
  if (!quiz) return json({ error: 'Quiz not found' }, 404);

  // Generate a unique PIN (the DO's storage is namespaced by PIN)
  const pin = generatePin();

  // The DO creates its state on first host_start WebSocket message.
  // Just return the PIN so the host can connect their WebSocket.

  return json({ gamePin: pin, quizId: body.quizId }, 201);
}

export async function handleGetGame(
  request: Request, env: Env, json: JsonFn, pin: string
): Promise<Response> {
  // Proxy the state read to the DO
  const id = env.QUIZ_GAME.idFromName(pin.toUpperCase());
  const stub = env.QUIZ_GAME.get(id);
  const resp = await stub.fetch(
    new Request(`${new URL(request.url).origin}/state`, { method: 'GET' })
  );
  if (!resp.ok) return json({ error: 'Game not found' }, 404);
  return resp;
}
