import { Env } from '../index';

type JsonFn = (data: unknown, status?: number) => Response;

export async function handleQuizzes(request: Request, env: Env, json: JsonFn): Promise<Response> {
  if (request.method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT q.id, q.title, q.description, q.created_at,
              COUNT(qs.id) AS question_count
         FROM quizzes q
         LEFT JOIN questions qs ON qs.quiz_id = q.id
        GROUP BY q.id
        ORDER BY q.created_at DESC`
    ).all();
    return json(rows.results);
  }

  if (request.method === 'POST') {
    const body = await request.json<{ title?: string; description?: string }>();
    if (!body.title) return json({ error: 'title is required' }, 400);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO quizzes (id, title, description) VALUES (?, ?, ?)`
    ).bind(id, body.title, body.description ?? '').run();
    return json({ id, title: body.title, description: body.description ?? '' }, 201);
  }

  return json({ error: 'Method not allowed' }, 405);
}

export async function handleQuizById(
  request: Request, env: Env, json: JsonFn, quizId: string
): Promise<Response> {
  if (request.method === 'GET') {
    const quiz = await env.DB.prepare(
      `SELECT * FROM quizzes WHERE id = ?`
    ).bind(quizId).first();
    if (!quiz) return json({ error: 'Quiz not found' }, 404);

    const questions = await env.DB.prepare(
      `SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_index ASC, id ASC`
    ).bind(quizId).all();

    const result: Record<string, unknown>[] = [];
    for (const q of questions.results as Record<string, unknown>[]) {
      const opts = await env.DB.prepare(
        `SELECT id, text, is_correct FROM options WHERE question_id = ? ORDER BY id ASC`
      ).bind(q.id).all();
      result.push({
        id: q.id,
        quizId: q.quiz_id,
        text: q.text,
        imageUrl: q.image_url ?? '',
        videoUrl: q.video_url ?? '',
        musicUrl: q.music_url ?? '',
        musicStartTime: q.music_start_time ?? 0,
        progressiveReveal: Boolean(q.progressive_reveal),
        timeLimit: q.time_limit ?? 20,
        orderIndex: q.order_index ?? 0,
        options: (opts.results as Array<{ id: string; text: string; is_correct: number }>)
          .map(o => ({ id: o.id, text: o.text, isCorrect: o.is_correct === 1 })),
      });
    }

    return json({ ...quiz, questions: result });
  }

  if (request.method === 'PUT') {
    const body = await request.json<{ title?: string; description?: string }>();
    await env.DB.prepare(
      `UPDATE quizzes SET title = COALESCE(?, title), description = COALESCE(?, description)
        WHERE id = ?`
    ).bind(body.title ?? null, body.description ?? null, quizId).run();
    return json({ ok: true });
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare(`DELETE FROM quizzes WHERE id = ?`).bind(quizId).run();
    return json({ ok: true });
  }

  return json({ error: 'Method not allowed' }, 405);
}

export async function handleAddQuestion(
  request: Request, env: Env, json: JsonFn, quizId: string
): Promise<Response> {
  const body = await request.json<{
    text: string;
    options: Array<{ text: string; isCorrect: boolean }>;
    imageUrl?: string;
    videoUrl?: string;
    musicUrl?: string;
    musicStartTime?: number;
    progressiveReveal?: boolean;
    timeLimit?: number;
    orderIndex?: number;
  }>();

  if (!body.text) return json({ error: 'text is required' }, 400);
  if (!body.options?.length) return json({ error: 'options are required' }, 400);

  // Auto-assign orderIndex if not provided
  const maxOrder = await env.DB.prepare(
    `SELECT COALESCE(MAX(order_index), -1) AS m FROM questions WHERE quiz_id = ?`
  ).bind(quizId).first<{ m: number }>();

  const orderIndex = body.orderIndex ?? (maxOrder?.m ?? -1) + 1;
  const questionId = crypto.randomUUID();

  await env.DB.prepare(
    `INSERT INTO questions
       (id, quiz_id, text, image_url, video_url, music_url, music_start_time, progressive_reveal, time_limit, order_index)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    questionId, quizId, body.text,
    body.imageUrl ?? '', body.videoUrl ?? '', body.musicUrl ?? '',
    body.musicStartTime ?? 0, body.progressiveReveal ? 1 : 0,
    body.timeLimit ?? 20, orderIndex
  ).run();

  const batch = body.options.map(opt =>
    env.DB.prepare(
      `INSERT INTO options (id, question_id, text, is_correct) VALUES (?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), questionId, opt.text, opt.isCorrect ? 1 : 0)
  );
  await env.DB.batch(batch);

  return json({ id: questionId, quizId, text: body.text, orderIndex }, 201);
}

export async function handleDeleteQuestion(
  request: Request, env: Env, json: JsonFn, quizId: string, questionId: string
): Promise<Response> {
  // Verify the question belongs to this quiz
  const existing = await env.DB.prepare(
    `SELECT id FROM questions WHERE id = ? AND quiz_id = ?`
  ).bind(questionId, quizId).first();
  if (!existing) return json({ error: 'Question not found' }, 404);

  // Delete options first (FK constraint), then the question
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM options WHERE question_id = ?`).bind(questionId),
    env.DB.prepare(`DELETE FROM questions WHERE id = ? AND quiz_id = ?`).bind(questionId, quizId),
  ]);

  return json({ ok: true });
}
