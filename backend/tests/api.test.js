'use strict';

// Use an isolated in-memory database so tests never touch quiz.db
process.env.DB_PATH = ':memory:';

const request = require('supertest');
// resetDb must be called BEFORE requiring index so the DB singleton
// always starts fresh for this test file.
const { resetDb } = require('../src/db');
const { app, server } = require('../src/index');

beforeEach(() => {
  // Each test gets a clean DB (new schema + no data)
  resetDb();
});

afterAll((done) => {
  // server is only started when this module is the main entry point.
  // In supertest tests we pass app directly, so the server never listens.
  if (server.listening) {
    server.close(done);
  } else {
    done();
  }
});

// ── Quizzes ────────────────────────────────────────────────────────────────

describe('POST /api/quizzes', () => {
  test('creates a quiz and returns it with an id', async () => {
    const res = await request(app)
      .post('/api/quizzes')
      .send({ title: 'My Quiz' })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.title).toBe('My Quiz');
  });

  test('returns 400 when title is missing', async () => {
    await request(app).post('/api/quizzes').send({}).expect(400);
  });
});

describe('GET /api/quizzes', () => {
  test('returns an array', async () => {
    const res = await request(app).get('/api/quizzes').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  test('includes newly created quiz', async () => {
    await request(app).post('/api/quizzes').send({ title: 'Find Me' });
    const res = await request(app).get('/api/quizzes').expect(200);
    expect(res.body.some(q => q.title === 'Find Me')).toBe(true);
  });
});

describe('GET /api/quizzes/:id', () => {
  test('returns quiz with questions array', async () => {
    const { body: quiz } = await request(app)
      .post('/api/quizzes')
      .send({ title: 'With Questions' });

    // Add a question
    await request(app)
      .post(`/api/quizzes/${quiz.id}/questions`)
      .send({
        text: 'Q1',
        timeLimit: 15,
        options: [
          { text: 'A', isCorrect: true },
          { text: 'B', isCorrect: false },
          { text: 'C', isCorrect: false },
          { text: 'D', isCorrect: false },
        ],
      });

    const res = await request(app)
      .get(`/api/quizzes/${quiz.id}`)
      .expect(200);

    expect(res.body.id).toBe(quiz.id);
    expect(Array.isArray(res.body.questions)).toBe(true);
    expect(res.body.questions).toHaveLength(1);
    expect(res.body.questions[0].text).toBe('Q1');
    expect(Array.isArray(res.body.questions[0].options)).toBe(true);
    expect(res.body.questions[0].options).toHaveLength(4);
  });

  test('returns 404 for unknown quiz id', async () => {
    await request(app).get('/api/quizzes/99999').expect(404);
  });
});

// ── Questions ──────────────────────────────────────────────────────────────

describe('POST /api/quizzes/:id/questions', () => {
  test('creates a question with options', async () => {
    const { body: quiz } = await request(app)
      .post('/api/quizzes')
      .send({ title: 'Quiz Q' });

    const res = await request(app)
      .post(`/api/quizzes/${quiz.id}/questions`)
      .send({
        text: 'What is 2+2?',
        timeLimit: 20,
        options: [
          { text: '3', isCorrect: false },
          { text: '4', isCorrect: true },
          { text: '5', isCorrect: false },
          { text: '6', isCorrect: false },
        ],
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.text).toBe('What is 2+2?');
  });
});

// ── Games ──────────────────────────────────────────────────────────────────

describe('POST /api/games', () => {
  test('creates a game and returns a 6-digit PIN', async () => {
    const { body: quiz } = await request(app)
      .post('/api/quizzes')
      .send({ title: 'Game Quiz' });

    const res = await request(app)
      .post('/api/games')
      .send({ quizId: quiz.id })
      .expect(201);

    expect(res.body.gamePin).toMatch(/^\d{6}$/);
    expect(res.body.gameId).toBeDefined();
  });

  test('returns 400 when quizId is missing', async () => {
    await request(app).post('/api/games').send({}).expect(400);
  });

  test('returns 404 for unknown quizId', async () => {
    await request(app).post('/api/games').send({ quizId: 99999 }).expect(404);
  });
});

describe('GET /api/games/:pin', () => {
  test('returns game state including players array', async () => {
    const { body: quiz } = await request(app)
      .post('/api/quizzes')
      .send({ title: 'State Quiz' });

    const { body: game } = await request(app)
      .post('/api/games')
      .send({ quizId: quiz.id });

    const res = await request(app)
      .get(`/api/games/${game.gamePin}`)
      .expect(200);

    expect(res.body.pin).toBe(game.gamePin);
    expect(res.body.state).toBe('waiting');
    expect(Array.isArray(res.body.players)).toBe(true);
  });

  test('returns 404 for unknown PIN', async () => {
    await request(app).get('/api/games/000000').expect(404);
  });
});
