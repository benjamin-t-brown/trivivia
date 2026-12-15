import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { getTestApp } from '../appFactory';

function parseBody(res: request.Response) {
  try {
    return JSON.parse(res.text || '{}');
  } catch {
    return {};
  }
}

async function getAuthCookies(
  app: Awaited<ReturnType<typeof getTestApp>>,
  suffix: string
) {
  const email = `${suffix}-${Date.now()}@example.com`;
  const password = 'password123';
  await request(app).post('/api/account').send({ email, password });
  const loginRes = await request(app)
    .post('/api/account/login')
    .send({ email, password });
  return loginRes.headers['set-cookie'] || [];
}

describe('security hardening', () => {
  let app: Awaited<ReturnType<typeof getTestApp>>;
  let ownerCookies: string[];
  let attackerCookies: string[];
  let quizId: string;
  let roundId: string;
  let questionId: string;
  let liveQuizId: string;

  beforeAll(async () => {
    app = await getTestApp();
    ownerCookies = await getAuthCookies(app, 'owner');
    attackerCookies = await getAuthCookies(app, 'attacker');

    const quizRes = await request(app)
      .post('/api/template/quiz')
      .set('Cookie', ownerCookies)
      .send({ name: `Owner quiz ${Date.now()}` });
    quizId = parseBody(quizRes).id;

    const roundRes = await request(app)
      .post('/api/template/round')
      .set('Cookie', ownerCookies)
      .send({
        quizTemplateId: quizId,
        title: 'Round 1',
        description: 'Test round',
      });
    roundId = parseBody(roundRes).id;

    const questionRes = await request(app)
      .post('/api/template/question')
      .set('Cookie', ownerCookies)
      .send({
        roundTemplateId: roundId,
        text: 'What is 2 + 2?',
        answers: JSON.stringify({ answer1: '4' }),
        answerType: 'input1',
      });
    questionId = parseBody(questionRes).id;

    const liveRes = await request(app)
      .post(`/api/live-quiz-admin/create/${quizId}`)
      .set('Cookie', ownerCookies)
      .send({ name: `Owner live ${Date.now()}` });
    liveQuizId = parseBody(liveRes).id;
  });

  it('blocks cross-account template access and mutation', async () => {
    const asAttacker = (req: request.Test) =>
      req.set('Cookie', attackerCookies);

    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/quiz/${quizId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).put(`/api/template/quiz/${quizId}`).send({
            name: 'hijacked',
            allowStaticRender: true,
          })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).delete(`/api/template/quiz/${quizId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/all/round/${quizId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/round/${roundId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).delete(`/api/template/round/${roundId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/all/question/${roundId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/question/${questionId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).delete(`/api/template/question/${questionId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/template/export/quiz/${quizId}/json`)
        )
      ).status
    ).toBe(404);

    const ownerRes = await request(app)
      .get(`/api/template/quiz/${quizId}`)
      .set('Cookie', ownerCookies);
    expect(ownerRes.status).toBe(200);
  });

  it('blocks cross-account live quiz admin access', async () => {
    const asAttacker = (req: request.Test) =>
      req.set('Cookie', attackerCookies);

    expect(
      (
        await asAttacker(
          request(app).get(`/api/live-quiz-admin/quiz/${liveQuizId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app)
            .put(`/api/live-quiz-admin/quiz/${liveQuizId}/update`)
            .send({ name: 'hijacked' })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).delete(`/api/live-quiz-admin/quiz/${liveQuizId}`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app)
            .put(`/api/live-quiz-admin/quiz/${liveQuizId}/update-scores`)
            .send({ upToRoundNum: 0 })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app)
            .put(`/api/live-quiz-admin/quiz/${liveQuizId}/grade`)
            .send({ gradeState: {} })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app).get(`/api/live-quiz-admin/quiz/${liveQuizId}/export`)
        )
      ).status
    ).toBe(404);
    expect(
      (
        await asAttacker(
          request(app)
            .put(`/api/live-quiz-admin/quiz/${liveQuizId}/autograde`)
            .send({ roundIds: [roundId] })
        )
      ).status
    ).toBe(404);

    const ownerRes = await request(app)
      .get(`/api/live-quiz-admin/quiz/${liveQuizId}`)
      .set('Cookie', ownerCookies);
    expect(ownerRes.status).toBe(200);
  });

  it('cannot delete a team from another live quiz', async () => {
    const liveRes = await request(app)
      .get(`/api/live-quiz-admin/quiz/${liveQuizId}`)
      .set('Cookie', ownerCookies);
    const livePayload = parseBody(liveRes);
    const joinRes = await request(app)
      .post(`/api/live/${livePayload.userFriendlyId}/join`)
      .send({ teamName: 'Team One', numberOfPlayers: 2 });
    const teamId = parseBody(joinRes).id;

    const attackerQuizRes = await request(app)
      .post('/api/template/quiz')
      .set('Cookie', attackerCookies)
      .send({ name: `Attacker quiz ${Date.now()}` });
    const attackerQuizId = parseBody(attackerQuizRes).id;
    const attackerLiveRes = await request(app)
      .post(`/api/live-quiz-admin/create/${attackerQuizId}`)
      .set('Cookie', attackerCookies)
      .send({ name: `Attacker live ${Date.now()}` });
    const attackerLiveId = parseBody(attackerLiveRes).id;

    const deleteRes = await request(app)
      .delete(
        `/api/live-quiz-admin/quiz/${attackerLiveId}/team/${teamId}`
      )
      .set('Cookie', attackerCookies);
    expect(deleteRes.status).not.toBe(200);
  });

  it('blocks encoded path traversal through the release route', async () => {
    const res = await request(app).get(
      '/release/..%2f..%2fserver%2fpackage.json'
    );
    expect(res.status).not.toBe(200);
    expect(res.text).not.toContain('trivivia-server');
  });

  it('sets security headers and restricts CORS/unsafe origins', async () => {
    const res = await request(app).get('/res/logo.png');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain(
      "default-src 'self'"
    );

    const evilCors = await request(app)
      .get('/api/live/nonexistent/meta')
      .set('Origin', 'https://evil.example');
    expect(evilCors.headers['access-control-allow-origin']).toBeUndefined();

    const allowedCors = await request(app)
      .get('/api/live/nonexistent/meta')
      .set('Origin', 'http://localhost:3005');
    expect(allowedCors.headers['access-control-allow-origin']).toBe(
      'http://localhost:3005'
    );

    const evilPost = await request(app)
      .post('/api/account/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'user@example.com', password: 'password' });
    expect(evilPost.status).toBe(403);
  });

  it('sets SameSite and HttpOnly on login cookies', async () => {
    const email = `cookie-${Date.now()}@example.com`;
    await request(app)
      .post('/api/account')
      .send({ email, password: 'password123' });
    const loginRes = await request(app)
      .post('/api/account/login')
      .send({ email, password: 'password123' });
    const setCookie = loginRes.headers['set-cookie'];
    const joined = Array.isArray(setCookie)
      ? setCookie.join(';')
      : String(setCookie || '');
    expect(joined).toMatch(/HttpOnly/i);
    expect(joined).toMatch(/SameSite=Lax/i);
  });
});
