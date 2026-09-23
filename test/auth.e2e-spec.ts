import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '@App/app.module';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  const testUser = {
    email: `test-${Date.now()}@example.com`,
    password: 'password123',
    name: 'Test User',
  };
  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /users -> 201 (register)', async () => {
    const res = await request(app.getHttpServer())
      .post('/users')
      .send(testUser);
    expect(res.status).toBe(201);
    expect(res.body.data.email).toBe(testUser.email);
  });

  it('GET /users tanpa token -> 401', async () => {
    const res = await request(app.getHttpServer()).get('/users');
    expect(res.status).toBe(401);
  });

  it('POST /auth/login -> 200, dapat accessToken + refreshToken + uuid', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: testUser.email, password: testUser.password });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.uuid).toBeDefined();
    expect(res.body.data.email).toBeUndefined(); // pastikan payload memang minim

    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;
  });

  it('GET /users dengan token -> 200, list user (paginated)', async () => {
    const res = await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.meta).toEqual(
      expect.objectContaining({ page: 1, limit: 10 }),
    );
  });

  it('GET /auth/action-login dengan token -> 200, data user lengkap', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/action-login')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(testUser.email);
    expect(res.body.data.password).toBeUndefined();
  });

  it('POST /auth/refresh dengan refreshToken lama -> 200, dapat pasangan token baru; token lama tidak bisa dipakai lagi', async () => {
    const oldRefreshToken = refreshToken;

    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: oldRefreshToken });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();

    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;

    // refresh token lama sudah di-rotate — kalau dipakai lagi harus ditolak
    const reuseRes = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: oldRefreshToken });
    expect(reuseRes.status).toBe(401);
  });

  it('POST /auth/logout -> 200, refreshToken jadi tidak valid lagi', async () => {
    const logoutRes = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(logoutRes.status).toBe(200);

    const refreshRes = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(401);
  });
});
