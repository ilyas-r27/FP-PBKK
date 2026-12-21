import { INestApplication } from '@nestjs/common';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createApp,
  createRoom,
  createUser,
  localTime,
  PDF,
  PNG,
  resetDatabase,
  TestUser,
} from './utils';

describe('Rooms & photos (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: Awaited<ReturnType<typeof createApp>>['http'];
  let admin: TestUser;
  let student: TestUser;

  const newRoom = {
    code: 'if-105',
    name: 'Classroom 105',
    building: 'Informatics Tower',
    floor: 1,
    capacity: 45,
    facilities: ['AC', 'Projector'],
  };

  beforeAll(async () => {
    ({ app, prisma, http } = await createApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await createUser(app, prisma, 'ADMIN');
    student = await createUser(app, prisma, 'STUDENT');
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  describe('CRUD (admin)', () => {
    it('creates a room with facilities (201)', async () => {
      const res = await http()
        .post('/rooms')
        .set(admin.auth)
        .send(newRoom)
        .expect(201);
      expect(res.body).toMatchObject({
        code: 'IF-105',
        capacity: 45,
        isActive: true,
      });
      expect(res.body.facilities.map((f: any) => f.name)).toEqual([
        'AC',
        'Projector',
      ]);
    });

    it('returns 403 when a student creates a room', async () => {
      await http().post('/rooms').set(student.auth).send(newRoom).expect(403);
      expect(await prisma.room.count()).toBe(0);
    });

    it.each([
      ['a missing name', { name: undefined }],
      ['a zero capacity', { capacity: 0 }],
      ['a bad code', { code: 'room #1' }],
      ['facilities that are not a list', { facilities: 5 }],
    ])('returns 400 for %s', async (_c, change) => {
      await http()
        .post('/rooms')
        .set(admin.auth)
        .send({ ...newRoom, ...change })
        .expect(400);
    });

    it('returns 409 for a duplicate code', async () => {
      await http().post('/rooms').set(admin.auth).send(newRoom).expect(201);
      await http().post('/rooms').set(admin.auth).send(newRoom).expect(409);
    });

    it('reads one room (200) and 404 for an unknown id', async () => {
      const room = await createRoom(prisma);
      await http().get(`/rooms/${room.id}`).set(student.auth).expect(200);
      await http()
        .get('/rooms/00000000-0000-4000-8000-000000000000')
        .set(student.auth)
        .expect(404);
      await http().get('/rooms/not-a-uuid').set(student.auth).expect(400);
    });

    it('updates fields and replaces the facility list', async () => {
      const room = await createRoom(prisma, { facilities: ['AC'] });
      const res = await http()
        .patch(`/rooms/${room.id}`)
        .set(admin.auth)
        .send({ capacity: 80, facilities: ['Whiteboard'] })
        .expect(200);
      expect(res.body.capacity).toBe(80);
      expect(res.body.facilities.map((f: any) => f.name)).toEqual([
        'Whiteboard',
      ]);
    });

    it('hides inactive rooms from students (404) but not from admins', async () => {
      const room = await createRoom(prisma, { isActive: false });
      await http().get(`/rooms/${room.id}`).set(student.auth).expect(404);
      await http().get(`/rooms/${room.id}`).set(admin.auth).expect(200);
      const list = await http()
        .get('/rooms?includeInactive=true')
        .set(admin.auth)
        .expect(200);
      expect(list.body.meta.total).toBe(1);
      const forStudent = await http()
        .get('/rooms?includeInactive=true')
        .set(student.auth)
        .expect(200);
      expect(forStudent.body.meta.total).toBe(0);
    });

    it('deletes a room without upcoming bookings', async () => {
      const room = await createRoom(prisma);
      await http().delete(`/rooms/${room.id}`).set(admin.auth).expect(200);
      await http().delete(`/rooms/${room.id}`).set(admin.auth).expect(404);
    });

    it('refuses (409) to delete a room with upcoming bookings', async () => {
      const room = await createRoom(prisma);
      await prisma.booking.create({
        data: {
          code: 'BK-X-1',
          requesterId: admin.id,
          roomId: room.id,
          startAt: localTime(2, 9),
          endAt: localTime(2, 10),
          purpose: 'Class',
          attendees: 10,
          status: 'APPROVED',
        },
      });
      await http().delete(`/rooms/${room.id}`).set(admin.auth).expect(409);
    });
  });

  describe('search, filters and pagination', () => {
    beforeEach(async () => {
      await createRoom(prisma, {
        code: 'A-1',
        capacity: 20,
        building: 'North',
        facilities: ['AC'],
      });
      await createRoom(prisma, {
        code: 'A-2',
        capacity: 60,
        building: 'North',
        facilities: ['AC', 'Projector'],
      });
      await createRoom(prisma, {
        code: 'B-1',
        capacity: 100,
        building: 'South',
        facilities: ['Projector', 'Stage'],
      });
    });

    const codes = (res: any) => res.body.data.map((r: any) => r.code);

    it('searches by code', async () => {
      const res = await http().get('/rooms?q=A-').set(student.auth).expect(200);
      expect(codes(res)).toEqual(['A-1', 'A-2']);
    });

    it('filters by building and minimum capacity', async () => {
      const res = await http()
        .get('/rooms?building=North&minCapacity=50')
        .set(student.auth)
        .expect(200);
      expect(codes(res)).toEqual(['A-2']);
    });

    it('requires ALL selected facilities', async () => {
      const res = await http()
        .get('/rooms?facilities=AC,Projector')
        .set(student.auth)
        .expect(200);
      expect(codes(res)).toEqual(['A-2']);
    });

    it('sorts and paginates', async () => {
      const page1 = await http()
        .get('/rooms?sort=capacity&order=desc&limit=2')
        .set(student.auth)
        .expect(200);
      expect(codes(page1)).toEqual(['B-1', 'A-2']);
      expect(page1.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      const page2 = await http()
        .get('/rooms?sort=capacity&order=desc&limit=2&page=2')
        .set(student.auth)
        .expect(200);
      expect(codes(page2)).toEqual(['A-1']);
    });

    it('returns 400 for invalid query values', async () => {
      await http().get('/rooms?limit=500').set(student.auth).expect(400);
      await http().get('/rooms?sort=password').set(student.auth).expect(400);
      await http()
        .get('/rooms?availableFrom=yesterday&availableTo=x')
        .set(student.auth)
        .expect(400);
    });

    it('lists buildings and facilities for the filter form', async () => {
      const b = await http()
        .get('/rooms/buildings')
        .set(student.auth)
        .expect(200);
      expect(b.body).toEqual(['North', 'South']);
      const f = await http().get('/facilities').set(student.auth).expect(200);
      expect(f.body).toEqual(['AC', 'Projector', 'Stage']);
    });

    it('finds only rooms that are free in a time window', async () => {
      const a2 = await prisma.room.findUniqueOrThrow({
        where: { code: 'A-2' },
      });
      const b1 = await prisma.room.findUniqueOrThrow({
        where: { code: 'B-1' },
      });
      const base = { requesterId: admin.id, purpose: 'Class', attendees: 10 };
      // approved 09-11 in A-2 blocks it; pending 09-11 in B-1 does not
      await prisma.booking.create({
        data: {
          ...base,
          code: 'BK-1',
          roomId: a2.id,
          startAt: localTime(3, 9),
          endAt: localTime(3, 11),
          status: 'APPROVED',
        },
      });
      await prisma.booking.create({
        data: {
          ...base,
          code: 'BK-2',
          roomId: b1.id,
          startAt: localTime(3, 9),
          endAt: localTime(3, 11),
          status: 'PENDING_ADMIN',
        },
      });

      const window = (from: Date, to: Date) =>
        `/rooms?availableFrom=${from.toISOString()}&availableTo=${to.toISOString()}`;
      const clash = await http()
        .get(window(localTime(3, 10), localTime(3, 12)))
        .set(student.auth)
        .expect(200);
      expect(codes(clash)).toEqual(['A-1', 'B-1']);
      // back-to-back (11:00) is not a clash
      const after = await http()
        .get(window(localTime(3, 11), localTime(3, 12)))
        .set(student.auth)
        .expect(200);
      expect(codes(after)).toEqual(['A-1', 'A-2', 'B-1']);
      await http()
        .get(window(localTime(3, 12), localTime(3, 11)))
        .set(student.auth)
        .expect(400);
    });
  });

  describe('schedule', () => {
    it('returns the bookings of a room in a window', async () => {
      const room = await createRoom(prisma);
      await prisma.booking.create({
        data: {
          code: 'BK-S',
          requesterId: admin.id,
          roomId: room.id,
          startAt: localTime(1, 9),
          endAt: localTime(1, 10),
          purpose: 'Class',
          attendees: 10,
          status: 'APPROVED',
        },
      });
      const q = `from=${localTime(0, 7).toISOString()}&to=${localTime(7, 7).toISOString()}`;
      const res = await http()
        .get(`/rooms/${room.id}/schedule?${q}`)
        .set(student.auth)
        .expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({
        code: 'BK-S',
        requester: { name: expect.any(String) },
      });

      await http()
        .get(`/rooms/${room.id}/schedule`)
        .set(student.auth)
        .expect(400);
      const tooLong = `from=${localTime(0, 7).toISOString()}&to=${localTime(60, 7).toISOString()}`;
      await http()
        .get(`/rooms/${room.id}/schedule?${tooLong}`)
        .set(student.auth)
        .expect(400);
    });
  });

  describe('photo upload', () => {
    let roomId: string;
    beforeEach(async () => {
      roomId = (await createRoom(prisma)).id;
    });

    const upload = (user: TestUser | null, files: [Buffer, string][]) => {
      const req = http().post(`/rooms/${roomId}/photos`);
      if (user) req.set(user.auth);
      for (const [buffer, name] of files) req.attach('photos', buffer, name);
      return req;
    };

    it('uploads several photos (201) and serves them publicly', async () => {
      const res = await upload(admin, [
        [PNG, 'a.png'],
        [PNG, 'b.png'],
      ]).expect(201);
      expect(res.body.photos).toHaveLength(2);

      const file = await http()
        .get(`/files/rooms/${res.body.photos[0].fileName}`)
        .expect(200);
      expect(file.headers['content-type']).toContain('image/png');
      expect(Buffer.compare(file.body, PNG)).toBe(0);
    });

    it('returns 401 without a token and 403 for a student', async () => {
      await upload(null, [[PNG, 'a.png']]).expect(401);
      await upload(student, [[PNG, 'a.png']]).expect(403);
    });

    it('returns 400 for a non-image file', async () => {
      const res = await upload(admin, [[PDF, 'doc.pdf']]).expect(400);
      expect(res.body.message).toContain(
        'Only .jpg, .jpeg, .png, .webp files are allowed',
      );
    });

    it('returns 400 when the content is not really an image (and deletes it)', async () => {
      const dir = join('test-uploads', 'rooms');
      const count = () => (existsSync(dir) ? readdirSync(dir).length : 0);
      const before = count();
      const res = await upload(admin, [
        [Buffer.from('just text'), 'fake.png'],
      ]).expect(400);
      expect(res.body.message).toContain('does not match');
      expect(await prisma.roomPhoto.count()).toBe(0);
      expect(count()).toBe(before); // nothing left behind on disk
    });

    it('returns 413 for a file over 2 MB', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
      const res = await upload(admin, [[big, 'big.png']]).expect(413);
      expect(res.body.message).toContain('File too large');
    });

    it('returns 400 without files and when there would be more than 5', async () => {
      await http().post(`/rooms/${roomId}/photos`).set(admin.auth).expect(400);
      await upload(admin, [
        [PNG, '1.png'],
        [PNG, '2.png'],
        [PNG, '3.png'],
      ]).expect(201);
      await upload(admin, [
        [PNG, '4.png'],
        [PNG, '5.png'],
        [PNG, '6.png'],
      ]).expect(400);
    });

    it('deletes a photo, and 404 for unknown photos or files', async () => {
      const res = await upload(admin, [[PNG, 'a.png']]).expect(201);
      const photo = res.body.photos[0];
      await http()
        .delete(`/rooms/${roomId}/photos/${photo.id}`)
        .set(admin.auth)
        .expect(200);
      await http()
        .delete(`/rooms/${roomId}/photos/${photo.id}`)
        .set(admin.auth)
        .expect(404);
      await http().get(`/files/rooms/${photo.fileName}`).expect(404);
      await http().get('/files/rooms/..%2F..%2Fpackage.json').expect(404);
    });
  });
});
