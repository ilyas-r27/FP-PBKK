import { INestApplication } from '@nestjs/common';
import { JobsService } from '../src/jobs/jobs.service';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createApp,
  createEquipment,
  createRoom,
  createUser,
  localTime,
  PDF,
  resetDatabase,
  TestUser,
} from './utils';

describe('Scheduled jobs, dashboard and a complete user flow (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailService;
  let jobs: JobsService;
  let http: Awaited<ReturnType<typeof createApp>>['http'];
  let admin: TestUser;
  let lecturer: TestUser;
  let student: TestUser;

  const HOUR = 3600_000;

  beforeAll(async () => {
    ({ app, prisma, mail, http } = await createApp());
    jobs = app.get(JobsService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma, mail);
    admin = await createUser(app, prisma, 'ADMIN');
    lecturer = await createUser(app, prisma, 'LECTURER');
    student = await createUser(app, prisma, 'STUDENT');
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  const booking = async (
    status: string,
    start: Date,
    end: Date,
    roomId: string,
    extra: object = {},
  ) =>
    prisma.booking.create({
      data: {
        code: `BK-${Math.random().toString(36).slice(2, 8)}`,
        requesterId: student.id,
        supervisorId: lecturer.id,
        roomId,
        startAt: start,
        endAt: end,
        purpose: 'Meeting',
        attendees: 5,
        status,
        ...extra,
      },
    });

  describe('jobs', () => {
    it('marks approved bookings that are over as COMPLETED', async () => {
      const room = await createRoom(prisma);
      const now = new Date();
      const past = await booking(
        'APPROVED',
        new Date(now.getTime() - 3 * HOUR),
        new Date(now.getTime() - HOUR),
        room.id,
      );
      const future = await booking(
        'APPROVED',
        localTime(2, 9),
        localTime(2, 10),
        room.id,
      );

      expect(await jobs.completePastBookings(now)).toBe(1);
      expect(
        (await prisma.booking.findUniqueOrThrow({ where: { id: past.id } }))
          .status,
      ).toBe('COMPLETED');
      expect(
        (await prisma.booking.findUniqueOrThrow({ where: { id: future.id } }))
          .status,
      ).toBe('APPROVED');
      const entry = await prisma.bookingHistory.findFirstOrThrow({
        where: { bookingId: past.id },
      });
      expect(entry).toMatchObject({ actorId: null, toStatus: 'COMPLETED' });
    });

    it('sends one reminder for bookings in the next 24 hours, only once', async () => {
      const room = await createRoom(prisma);
      const now = new Date();
      await booking(
        'APPROVED',
        new Date(now.getTime() + 5 * HOUR),
        new Date(now.getTime() + 6 * HOUR),
        room.id,
      );
      await booking(
        'APPROVED',
        new Date(now.getTime() + 30 * HOUR),
        new Date(now.getTime() + 31 * HOUR),
        room.id,
      );
      await booking(
        'PENDING_ADMIN',
        new Date(now.getTime() + 5 * HOUR),
        new Date(now.getTime() + 6 * HOUR),
        room.id,
      );

      expect(await jobs.sendReminders(now)).toBe(1);
      expect(mail.sent).toHaveLength(1);
      expect(mail.sent[0].to).toEqual([student.email]);
      expect(mail.sent[0].subject).toContain('Reminder');

      expect(
        await jobs.sendReminders(new Date(now.getTime() + 10 * 60_000)),
      ).toBe(0);
    });

    it('sends the daily summary to admins and to lecturers with waiting requests', async () => {
      const room = await createRoom(prisma);
      await booking(
        'PENDING_ADMIN',
        localTime(2, 9),
        localTime(2, 10),
        room.id,
      );
      await booking(
        'PENDING_LECTURER',
        localTime(3, 9),
        localTime(3, 10),
        room.id,
      );

      expect(await jobs.sendDailySummaries()).toBe(2);
      expect(mail.sent.map((m) => m.to[0]).sort()).toEqual(
        [admin.email, lecturer.email].sort(),
      );
    });

    it('sends no summary when nothing is waiting', async () => {
      expect(await jobs.sendDailySummaries()).toBe(0);
    });

    it('the cron wrappers run without errors', async () => {
      await expect(jobs.completeJob()).resolves.toBeUndefined();
      await expect(jobs.reminderJob()).resolves.toBeUndefined();
      await expect(jobs.summaryJob()).resolves.toBeUndefined();
    });
  });

  describe('GET /dashboard', () => {
    it('is for admins only', async () => {
      await http().get('/dashboard').set(student.auth).expect(403);
      await http().get('/dashboard').set(lecturer.auth).expect(403);
      await http().get('/dashboard?period=year').set(admin.auth).expect(400);
    });

    it('computes counts, utilisation, top rooms/equipment and bookings per day', async () => {
      const a = await createRoom(prisma, { code: 'A' });
      const b = await createRoom(prisma, { code: 'B' });
      const mic = await createEquipment(prisma, 'Mic', 5);
      // today and yesterday (inside the last 7 days)
      await booking('COMPLETED', localTime(-1, 9), localTime(-1, 11), a.id, {
        equipment: { create: { equipmentId: mic.id, quantity: 3 } },
      });
      await booking('COMPLETED', localTime(-2, 8), localTime(-2, 12), a.id);
      await booking('COMPLETED', localTime(-1, 13), localTime(-1, 14), b.id);
      await booking('REJECTED', localTime(-1, 15), localTime(-1, 16), b.id);
      await booking('COMPLETED', localTime(-20, 9), localTime(-20, 10), b.id); // outside the week
      await booking('PENDING_ADMIN', localTime(5, 9), localTime(5, 10), a.id);

      const res = await http().get('/dashboard').set(admin.auth).expect(200);
      const d = res.body;

      expect(d.period.days).toBe(7);
      expect(d.totals).toEqual({
        bookings: 4,
        pendingAdmin: 1,
        pendingLecturer: 0,
      });
      expect(d.byStatus).toMatchObject({
        COMPLETED: 3,
        REJECTED: 1,
        APPROVED: 0,
      });
      // room A: 2 h + 4 h = 6 h of 7 days * 14 h = 98 h -> 6.1 %
      expect(d.utilization.find((u: any) => u.code === 'A')).toMatchObject({
        bookedHours: 6,
        percent: 6.1,
      });
      expect(d.topRooms[0]).toMatchObject({ code: 'A', count: 2 });
      expect(d.topEquipment).toEqual([{ name: 'Mic', quantity: 3 }]);
      expect(d.perDay).toHaveLength(7);
      const yesterday = d.perDay[5];
      expect(yesterday).toMatchObject({ total: 3, approved: 2 });

      const month = await http()
        .get('/dashboard?period=month')
        .set(admin.auth)
        .expect(200);
      expect(month.body.totals.bookings).toBe(5);
      expect(month.body.perDay).toHaveLength(30);
    });
  });

  describe('complete flow', () => {
    it('register -> login -> search room -> book with letter -> two approvals -> reminder -> completed', async () => {
      const room = await createRoom(prisma, { code: 'IF-FLOW', capacity: 30 });
      const projector = await createEquipment(prisma, 'Projector', 1);

      // 1. register + login
      await http()
        .post('/auth/register')
        .send({
          email: 'dina@student.its.ac.id',
          name: 'Dina',
          nrpNip: '5025241099',
          password: 'Secret123',
        })
        .expect(201);
      const login = await http()
        .post('/auth/login')
        .send({ email: 'dina@student.its.ac.id', password: 'Secret123' })
        .expect(200);
      const dina = { Authorization: `Bearer ${login.body.access_token}` };

      // 2. find a free room with enough seats
      const start = localTime(3, 13);
      const end = localTime(3, 15);
      const rooms = await http()
        .get(
          `/rooms?minCapacity=20&availableFrom=${start.toISOString()}&availableTo=${end.toISOString()}`,
        )
        .set(dina)
        .expect(200);
      expect(rooms.body.data.map((r: any) => r.code)).toEqual(['IF-FLOW']);

      // 3. pick a lecturer and check the equipment
      const lecturers = await http()
        .get('/users/lecturers')
        .set(dina)
        .expect(200);
      const availability = await http()
        .get(
          `/equipment/availability?start=${start.toISOString()}&end=${end.toISOString()}`,
        )
        .set(dina)
        .expect(200);
      expect(availability.body[0].available).toBe(1);

      // 4. book with the letter
      const created = await http()
        .post('/bookings')
        .set(dina)
        .field('roomId', room.id)
        .field('startAt', start.toISOString())
        .field('endAt', end.toISOString())
        .field('purpose', 'Final project rehearsal')
        .field('attendees', '12')
        .field('supervisorId', lecturers.body.data[0].id)
        .field(
          'equipment',
          JSON.stringify([{ equipmentId: projector.id, quantity: 1 }]),
        )
        .attach('letter', PDF, 'permission.pdf')
        .expect(201);
      const id = created.body[0].id;

      // 5. lecturer, then admin
      await http()
        .post(`/bookings/${id}/approve`)
        .set(lecturer.auth)
        .expect(200);
      const approved = await http()
        .post(`/bookings/${id}/approve`)
        .set(admin.auth)
        .expect(200);
      expect(approved.body.status).toBe('APPROVED');

      // the room is no longer free in that window, the projector is used up
      const after = await http()
        .get(
          `/rooms?availableFrom=${start.toISOString()}&availableTo=${end.toISOString()}`,
        )
        .set(dina)
        .expect(200);
      expect(after.body.data).toEqual([]);
      const used = await http()
        .get(
          `/equipment/availability?start=${start.toISOString()}&end=${end.toISOString()}`,
        )
        .set(dina)
        .expect(200);
      expect(used.body[0].available).toBe(0);

      // 6. a day before: reminder; afterwards: completed
      mail.sent.length = 0;
      await jobs.sendReminders(new Date(start.getTime() - 20 * HOUR));
      expect(mail.sent[0].to).toEqual(['dina@student.its.ac.id']);
      await jobs.completePastBookings(new Date(end.getTime() + HOUR));

      const final = await http().get(`/bookings/${id}`).set(dina).expect(200);
      expect(final.body.status).toBe('COMPLETED');
      expect(final.body.history.map((h: any) => h.toStatus)).toEqual([
        'PENDING_LECTURER',
        'PENDING_ADMIN',
        'APPROVED',
        'COMPLETED',
      ]);
    });
  });
});
