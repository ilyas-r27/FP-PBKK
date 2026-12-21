import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createApp, createUser, resetDatabase } from './utils';

describe('Auth & users (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: Awaited<ReturnType<typeof createApp>>['http'];

  const valid = {
    email: 'Andi@student.its.ac.id',
    name: 'Andi Pratama',
    nrpNip: '5025241001',
    password: 'Secret123',
  };

  /** The refresh cookie from a response, as "refresh_token=..." */
  const refreshCookie = (res: { headers: Record<string, unknown> }) => {
    const cookies = res.headers['set-cookie'] as string[];
    return cookies.find((c) => c.startsWith('refresh_token='))!.split(';')[0];
  };

  beforeAll(async () => {
    ({ app, prisma, http } = await createApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('POST /auth/register', () => {
    it('creates a student, returns an access token and sets the refresh cookie', async () => {
      const res = await http().post('/auth/register').send(valid).expect(201);

      expect(typeof res.body.access_token).toBe('string');
      expect(res.body).not.toHaveProperty('refresh_token'); // only in the cookie
      expect(res.body.user).toEqual({
        id: expect.any(String),
        email: 'andi@student.its.ac.id', // normalised to lower case
        name: 'Andi Pratama',
        nrpNip: '5025241001',
        role: 'STUDENT',
      });
      const cookie = (res.headers['set-cookie'] as unknown as string[]).join(
        ';',
      );
      expect(cookie).toContain('refresh_token=');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
    });

    it('stores a bcrypt hash, never the password', async () => {
      await http().post('/auth/register').send(valid).expect(201);
      const user = await prisma.user.findUniqueOrThrow({
        where: { email: 'andi@student.its.ac.id' },
      });
      expect(user.passwordHash).toMatch(/^\$2[aby]\$10\$/);
      expect(user.passwordHash).not.toContain(valid.password);
    });

    it.each([
      ['an invalid e-mail', { email: 'not-an-email' }],
      ['a short password', { password: 'Ab1' }],
      ['a password without a digit', { password: 'Secretpass' }],
      ['a password without upper case', { password: 'secret123' }],
      ['a non-numeric NRP', { nrpNip: 'abc' }],
      ['an empty name', { name: '   ' }],
      ['the ADMIN role', { role: 'ADMIN' }],
      ['an unknown field', { isAdmin: true }],
    ])('returns 400 for %s', async (_case, change) => {
      await http()
        .post('/auth/register')
        .send({ ...valid, ...change })
        .expect(400);
      expect(await prisma.user.count()).toBe(0);
    });

    it('returns 400 for missing required fields', async () => {
      const res = await http().post('/auth/register').send({}).expect(400);
      expect(res.body.message).toEqual(
        expect.arrayContaining([expect.stringContaining('email')]),
      );
    });

    it('returns 409 for an e-mail that is already registered', async () => {
      await http().post('/auth/register').send(valid).expect(201);
      await http()
        .post('/auth/register')
        .send({ ...valid, nrpNip: '5025249999' })
        .expect(409);
    });

    it('lets lecturers register only with the staff domain', async () => {
      await http()
        .post('/auth/register')
        .send({ ...valid, email: 'budi@gmail.com', role: 'LECTURER' })
        .expect(400);
      const res = await http()
        .post('/auth/register')
        .send({ ...valid, email: 'budi@its.ac.id', role: 'LECTURER' })
        .expect(201);
      expect(res.body.user.role).toBe('LECTURER');
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await http().post('/auth/register').send(valid).expect(201);
    });

    it('returns a token that opens protected routes', async () => {
      const res = await http()
        .post('/auth/login')
        .send({ email: valid.email, password: valid.password })
        .expect(200);
      const me = await http()
        .get('/auth/me')
        .set('Authorization', `Bearer ${res.body.access_token}`)
        .expect(200);
      expect(me.body.email).toBe('andi@student.its.ac.id');
      expect(me.body).not.toHaveProperty('passwordHash');
    });

    it('returns the same 401 for a wrong password and an unknown e-mail', async () => {
      const a = await http()
        .post('/auth/login')
        .send({ email: valid.email, password: 'Wrong1234' })
        .expect(401);
      const b = await http()
        .post('/auth/login')
        .send({ email: 'x@its.ac.id', password: 'Wrong1234' })
        .expect(401);
      expect(a.body.message).toBe(b.body.message);
    });

    it('returns 400 without a password', async () => {
      await http().post('/auth/login').send({ email: valid.email }).expect(400);
    });
  });

  describe('refresh tokens', () => {
    it('issues a new access token and rotates the cookie', async () => {
      const reg = await http().post('/auth/register').send(valid).expect(201);
      const first = refreshCookie(reg);

      const res = await http()
        .post('/auth/refresh')
        .set('Cookie', first)
        .expect(200);
      expect(typeof res.body.access_token).toBe('string');
      const second = refreshCookie(res);
      expect(second).not.toBe(first);

      // the old refresh token is no longer valid
      await http().post('/auth/refresh').set('Cookie', first).expect(401);
      await http().post('/auth/refresh').set('Cookie', second).expect(200);
    });

    it('returns 401 without a cookie or with a forged one', async () => {
      await http().post('/auth/refresh').expect(401);
      await http()
        .post('/auth/refresh')
        .set('Cookie', 'refresh_token=abc.def.ghi')
        .expect(401);
    });

    it('logout revokes the refresh token and clears the cookie', async () => {
      const reg = await http().post('/auth/register').send(valid).expect(201);
      const cookie = refreshCookie(reg);

      const res = await http()
        .post('/auth/logout')
        .set('Cookie', cookie)
        .expect(200);
      expect(
        (res.headers['set-cookie'] as unknown as string[]).join(';'),
      ).toMatch(/refresh_token=;/);
      await http().post('/auth/refresh').set('Cookie', cookie).expect(401);
    });

    it('logout without a cookie still answers 200', async () => {
      await http().post('/auth/logout').expect(200);
    });
  });

  describe('authentication on protected routes', () => {
    it.each([
      ['get', '/auth/me'],
      ['get', '/rooms'],
      ['get', '/bookings'],
      ['get', '/equipment'],
      ['get', '/dashboard'],
      ['post', '/bookings'],
    ])('%s %s returns 401 without a token', async (method, url) => {
      await (http() as any)[method](url).expect(401);
    });

    it('returns 401 for a token signed with another secret', async () => {
      const forged =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlLWlzLXdyb25n';
      await http()
        .get('/auth/me')
        .set('Authorization', `Bearer ${forged}`)
        .expect(401);
    });

    it('returns 401 when the user of the token was deleted', async () => {
      const user = await createUser(app, prisma, 'STUDENT');
      await prisma.user.delete({ where: { id: user.id } });
      await http().get('/auth/me').set(user.auth).expect(401);
    });
  });

  describe('users (RBAC)', () => {
    it('any user can list lecturers, with search and without hashes', async () => {
      const student = await createUser(app, prisma, 'STUDENT');
      await createUser(app, prisma, 'LECTURER', 'Dr. Budi');
      await createUser(app, prisma, 'LECTURER', 'Dr. Sari');

      const res = await http()
        .get('/users/lecturers?q=Budi')
        .set(student.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toEqual({
        id: expect.any(String),
        name: 'Dr. Budi',
        email: expect.any(String),
        nrpNip: expect.any(String),
      });
      expect(res.body.meta).toMatchObject({ page: 1, total: 1 });
    });

    it('only admins can list all users (403 for others)', async () => {
      const student = await createUser(app, prisma, 'STUDENT');
      const admin = await createUser(app, prisma, 'ADMIN');
      await http().get('/users').set(student.auth).expect(403);

      const res = await http()
        .get('/users?role=STUDENT&limit=1')
        .set(admin.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toEqual({
        page: 1,
        limit: 1,
        total: 1,
        totalPages: 1,
      });
    });

    it('an admin can change a role, and it applies to the next request', async () => {
      const admin = await createUser(app, prisma, 'ADMIN');
      const user = await createUser(app, prisma, 'STUDENT');
      await http().get('/users').set(user.auth).expect(403);

      const res = await http()
        .patch(`/users/${user.id}/role`)
        .set(admin.auth)
        .send({ role: 'ADMIN' })
        .expect(200);
      expect(res.body.role).toBe('ADMIN');
      // the same (old) token now has admin rights: the role is read per request
      await http().get('/users').set(user.auth).expect(200);
    });

    it('rejects an invalid role, the own role and unknown users', async () => {
      const admin = await createUser(app, prisma, 'ADMIN');
      const user = await createUser(app, prisma, 'STUDENT');
      await http()
        .patch(`/users/${user.id}/role`)
        .set(admin.auth)
        .send({ role: 'KING' })
        .expect(400);
      await http()
        .patch(`/users/${admin.id}/role`)
        .set(admin.auth)
        .send({ role: 'STUDENT' })
        .expect(400);
      await http()
        .patch('/users/00000000-0000-4000-8000-000000000000/role')
        .set(admin.auth)
        .send({ role: 'STUDENT' })
        .expect(404);
      await http()
        .patch(`/users/${admin.id}/role`)
        .set(user.auth)
        .send({ role: 'STUDENT' })
        .expect(403);
    });
  });
});
