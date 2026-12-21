import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createApp,
  createEquipment,
  createRoom,
  createUser,
  localTime,
  PDF,
  PNG,
  resetDatabase,
  TestUser,
} from './utils';

describe('Equipment (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: Awaited<ReturnType<typeof createApp>>['http'];
  let admin: TestUser;
  let student: TestUser;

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

  it('admin CRUD: create, read, update, delete', async () => {
    const created = await http()
      .post('/equipment')
      .set(admin.auth)
      .send({ name: 'Projector', description: 'Epson', totalQuantity: 3 })
      .expect(201);
    const id = created.body.id;

    await http().get(`/equipment/${id}`).set(student.auth).expect(200);
    const updated = await http()
      .patch(`/equipment/${id}`)
      .set(admin.auth)
      .send({ totalQuantity: 5 })
      .expect(200);
    expect(updated.body.totalQuantity).toBe(5);
    await http().delete(`/equipment/${id}`).set(admin.auth).expect(200);
    await http().get(`/equipment/${id}`).set(student.auth).expect(404);
  });

  it('validates input (400), duplicates (409) and roles (403)', async () => {
    await http()
      .post('/equipment')
      .set(admin.auth)
      .send({ name: '', totalQuantity: 1 })
      .expect(400);
    await http()
      .post('/equipment')
      .set(admin.auth)
      .send({ name: 'Mic', totalQuantity: -1 })
      .expect(400);
    await http()
      .post('/equipment')
      .set(admin.auth)
      .send({ name: 'Mic', totalQuantity: 2 })
      .expect(201);
    await http()
      .post('/equipment')
      .set(admin.auth)
      .send({ name: 'Mic', totalQuantity: 2 })
      .expect(409);
    await http()
      .post('/equipment')
      .set(student.auth)
      .send({ name: 'Cam', totalQuantity: 1 })
      .expect(403);
  });

  it('searches and paginates, hiding inactive items from users', async () => {
    await createEquipment(prisma, 'Speaker', 2);
    await createEquipment(prisma, 'Speaker Stand', 2);
    await prisma.equipment.create({
      data: { name: 'Old Speaker', totalQuantity: 1, isActive: false },
    });

    const res = await http()
      .get('/equipment?q=Speaker&limit=1')
      .set(student.auth)
      .expect(200);
    expect(res.body.meta).toMatchObject({ total: 2, totalPages: 2 });
    const all = await http()
      .get('/equipment?q=Speaker&includeInactive=true')
      .set(admin.auth)
      .expect(200);
    expect(all.body.meta.total).toBe(3);
  });

  it('replaces the photo and rejects non-images', async () => {
    const item = await createEquipment(prisma, 'Camera', 1);
    const first = await http()
      .put(`/equipment/${item.id}/photo`)
      .set(admin.auth)
      .attach('photo', PNG, 'cam.png')
      .expect(200);
    const second = await http()
      .put(`/equipment/${item.id}/photo`)
      .set(admin.auth)
      .attach('photo', PNG, 'cam2.png')
      .expect(200);
    expect(second.body.photoFileName).not.toBe(first.body.photoFileName);
    await http()
      .get(`/files/equipment/${first.body.photoFileName}`)
      .expect(404); // old one deleted
    await http()
      .get(`/files/equipment/${second.body.photoFileName}`)
      .expect(200);
    await http()
      .put(`/equipment/${item.id}/photo`)
      .set(admin.auth)
      .attach('photo', PDF, 'x.pdf')
      .expect(400);
    await http().put(`/equipment/${item.id}/photo`).set(admin.auth).expect(400);
  });

  describe('availability (sweep line)', () => {
    it('subtracts the peak concurrent use, not the sum', async () => {
      const projector = await createEquipment(prisma, 'Projector', 5);
      const room = await createRoom(prisma);
      const book = (
        code: string,
        from: number,
        to: number,
        quantity: number,
        status = 'APPROVED',
      ) =>
        prisma.booking.create({
          data: {
            code,
            requesterId: admin.id,
            roomId: room.id,
            startAt: localTime(2, from),
            endAt: localTime(2, to),
            purpose: 'x',
            attendees: 1,
            status,
            equipment: { create: { equipmentId: projector.id, quantity } },
          },
        });
      await book('BK-1', 8, 9, 3);
      await book('BK-2', 10, 11, 3); // never at the same time as BK-1
      await book('BK-3', 10, 11, 5, 'PENDING_ADMIN'); // pending does not count

      const q = (from: number, to: number) =>
        `/equipment/availability?start=${localTime(2, from).toISOString()}&end=${localTime(2, to).toISOString()}`;
      const res = await http().get(q(8, 12)).set(student.auth).expect(200);
      // a plain sum would say 5 - 6 = 0
      expect(res.body[0]).toMatchObject({
        name: 'Projector',
        totalQuantity: 5,
        inUse: 3,
        available: 2,
      });

      const free = await http().get(q(12, 13)).set(student.auth).expect(200);
      expect(free.body[0].available).toBe(5);

      await http().get(q(12, 11)).set(student.auth).expect(400);
      await http().get('/equipment/availability').set(student.auth).expect(400);
    });

    it('refuses (409) to delete equipment used by upcoming bookings', async () => {
      const mic = await createEquipment(prisma, 'Mic', 2);
      const room = await createRoom(prisma);
      await prisma.booking.create({
        data: {
          code: 'BK-M',
          requesterId: admin.id,
          roomId: room.id,
          startAt: localTime(2, 9),
          endAt: localTime(2, 10),
          purpose: 'x',
          attendees: 1,
          status: 'PENDING_ADMIN',
          equipment: { create: { equipmentId: mic.id, quantity: 1 } },
        },
      });
      await http().delete(`/equipment/${mic.id}`).set(admin.auth).expect(409);
    });
  });
});
