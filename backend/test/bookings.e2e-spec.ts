import { INestApplication } from '@nestjs/common';
import { Equipment, Room } from '@prisma/client';
import { MailService } from '../src/mail/mail.service';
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

describe('Bookings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: MailService;
  let http: Awaited<ReturnType<typeof createApp>>['http'];

  let admin: TestUser;
  let lecturer: TestUser;
  let otherLecturer: TestUser;
  let student: TestUser;
  let otherStudent: TestUser;
  let room: Room;
  let room2: Room;
  let projector: Equipment;

  /** A valid request body; times are 3 days ahead (students need 24 h). */
  const body = (change: Record<string, unknown> = {}) => ({
    roomId: room.id,
    startAt: localTime(3, 9).toISOString(),
    endAt: localTime(3, 11).toISOString(),
    purpose: 'Study group',
    attendees: 10,
    ...change,
  });

  /** POST /bookings as multipart/form-data with a letter, like the frontend does. */
  const multipart = (
    user: TestUser,
    fields: Record<string, unknown>,
    letter: [Buffer, string] | null = [PDF, 'letter.pdf'],
  ) => {
    const req = http().post('/bookings').set(user.auth);
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      // strings as they are; numbers and arrays/objects as JSON text
      req.field(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
    if (letter) req.attach('letter', letter[0], letter[1]);
    return req;
  };

  /** A student request (PENDING_LECTURER) supervised by `lecturer`. */
  const studentRequest = async (change: Record<string, unknown> = {}) =>
    (
      await multipart(
        student,
        body({ supervisorId: lecturer.id, ...change }),
      ).expect(201)
    ).body[0];

  /** A lecturer request (PENDING_ADMIN), JSON without a letter. */
  const lecturerRequest = async (
    change: Record<string, unknown> = {},
    by = lecturer,
  ) =>
    (await http().post('/bookings').set(by.auth).send(body(change)).expect(201))
      .body[0];

  const mailsTo = (email: string) =>
    mail.sent.filter((m) => m.to.includes(email));

  beforeAll(async () => {
    ({ app, prisma, mail, http } = await createApp());
  });

  beforeEach(async () => {
    await resetDatabase(prisma, mail);
    admin = await createUser(app, prisma, 'ADMIN');
    lecturer = await createUser(app, prisma, 'LECTURER');
    otherLecturer = await createUser(app, prisma, 'LECTURER');
    student = await createUser(app, prisma, 'STUDENT');
    otherStudent = await createUser(app, prisma, 'STUDENT');
    room = await createRoom(prisma, { code: 'IF-101', capacity: 40 });
    room2 = await createRoom(prisma, { code: 'IF-102', capacity: 40 });
    projector = await createEquipment(prisma, 'Projector', 2);
    mail.sent.length = 0;
  });

  afterAll(async () => {
    await resetDatabase(prisma);
    await app.close();
  });

  // ---------------------------------------------------------------------------
  describe('POST /bookings (create)', () => {
    it('student: multipart with letter and equipment -> PENDING_LECTURER, e-mail to the lecturer', async () => {
      const res = await multipart(
        student,
        body({
          supervisorId: lecturer.id,
          equipment: [{ equipmentId: projector.id, quantity: 1 }],
        }),
      ).expect(201);

      expect(res.body).toHaveLength(1);
      const booking = res.body[0];
      expect(booking).toMatchObject({
        status: 'PENDING_LECTURER',
        attendees: 10,
        room: { code: 'IF-101' },
        requester: { id: student.id },
        supervisor: { id: lecturer.id },
        equipment: [{ quantity: 1, equipment: { name: 'Projector' } }],
      });
      expect(booking.code).toMatch(/^BK-\d{8}-[0-9A-F]{6}$/);
      expect(booking.letterFileName).toMatch(/\.pdf$/);
      expect(booking.requester).not.toHaveProperty('passwordHash');

      const mails = mailsTo(lecturer.email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toContain(booking.code);
    });

    it('lecturer: JSON without letter -> PENDING_ADMIN, e-mail to the admins', async () => {
      const booking = await lecturerRequest();
      expect(booking.status).toBe('PENDING_ADMIN');
      expect(booking.supervisor).toBeNull();
      expect(mailsTo(admin.email)).toHaveLength(1);
    });

    it('admin: approved immediately', async () => {
      const res = await http()
        .post('/bookings')
        .set(admin.auth)
        .send(body())
        .expect(201);
      expect(res.body[0].status).toBe('APPROVED');
      expect(mailsTo(admin.email)[0].subject).toContain('approved');
    });

    it('students need a letter and a lecturer as supervisor (400)', async () => {
      await multipart(
        student,
        body({ supervisorId: lecturer.id }),
        null,
      ).expect(400);
      await multipart(student, body()).expect(400);
      await multipart(student, body({ supervisorId: otherStudent.id })).expect(
        400,
      );
      expect(await prisma.booking.count()).toBe(0);
    });

    it.each([
      [
        'a start in the past',
        {
          startAt: localTime(-1, 9).toISOString(),
          endAt: localTime(-1, 10).toISOString(),
        },
      ],
      ['an end before the start', { endAt: localTime(3, 8).toISOString() }],
      [
        'a time outside 07:00-21:00',
        {
          startAt: localTime(3, 20).toISOString(),
          endAt: localTime(3, 22).toISOString(),
        },
      ],
      [
        'more than 4 hours',
        {
          startAt: localTime(3, 8).toISOString(),
          endAt: localTime(3, 13).toISOString(),
        },
      ],
      ['more attendees than the capacity', { attendees: 41 }],
      ['a missing purpose', { purpose: undefined }],
      ['a bad date', { startAt: 'tomorrow' }],
      ['an unknown field', { status: 'APPROVED' }],
      [
        'equipment listed twice',
        { equipment: [{ equipmentId: 'x', quantity: 1 }] },
      ],
      ['a repeat of 13 weeks', { repeatWeeks: 13 }],
    ])('returns 400 for %s', async (_case, change) => {
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body(change))
        .expect(400);
      expect(await prisma.booking.count()).toBe(0);
    });

    it('returns 400 when the same equipment is listed twice', async () => {
      const item = { equipmentId: projector.id, quantity: 1 };
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body({ equipment: [item, item] }))
        .expect(400);
    });

    it('returns 404 for an unknown room or equipment, 400 for a room under maintenance', async () => {
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body({ roomId: '00000000-0000-4000-8000-000000000000' }))
        .expect(404);
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(
          body({
            equipment: [
              {
                equipmentId: '00000000-0000-4000-8000-000000000000',
                quantity: 1,
              },
            ],
          }),
        )
        .expect(404);
      await prisma.room.update({
        where: { id: room.id },
        data: { isActive: false },
      });
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body())
        .expect(400);
    });

    it('rejects a letter that is not a PDF (400) or a fake PDF (400)', async () => {
      await multipart(student, body({ supervisorId: lecturer.id }), [
        PNG,
        'letter.png',
      ]).expect(400);
      const res = await multipart(
        student,
        body({ supervisorId: lecturer.id }),
        [Buffer.from('hello'), 'x.pdf'],
      ).expect(400);
      expect(res.body.message).toContain('does not match');
      expect(await prisma.booking.count()).toBe(0);
    });

    it('returns 413 for a letter over 2 MB', async () => {
      const big = Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024)]);
      await multipart(student, body({ supervisorId: lecturer.id }), [
        big,
        'big.pdf',
      ]).expect(413);
    });
  });

  // ---------------------------------------------------------------------------
  describe('conflicts', () => {
    it('returns 409 when the room is taken by an approved booking', async () => {
      await http().post('/bookings').set(admin.auth).send(body()).expect(201);
      const res = await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(
          body({
            startAt: localTime(3, 10).toISOString(),
            endAt: localTime(3, 12).toISOString(),
          }),
        )
        .expect(409);
      expect(res.body.message).toContain('already booked');
    });

    it('allows back-to-back bookings (11:00 end, 11:00 start)', async () => {
      await http().post('/bookings').set(admin.auth).send(body()).expect(201);
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(
          body({
            startAt: localTime(3, 11).toISOString(),
            endAt: localTime(3, 12).toISOString(),
          }),
        )
        .expect(201);
    });

    it('lets pending requests overlap (they compete until one is approved)', async () => {
      await lecturerRequest();
      await lecturerRequest({}, otherLecturer);
      expect(await prisma.booking.count()).toBe(2);
    });

    it('returns 409 when not enough equipment is left', async () => {
      await http()
        .post('/bookings')
        .set(admin.auth)
        .send(
          body({
            roomId: room2.id,
            equipment: [{ equipmentId: projector.id, quantity: 2 }],
          }),
        )
        .expect(201);
      const res = await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body({ equipment: [{ equipmentId: projector.id, quantity: 1 }] }))
        .expect(409);
      expect(res.body.message).toContain('Projector: 0 available, 1 requested');
    });
  });

  // ---------------------------------------------------------------------------
  describe('recurring bookings', () => {
    it('creates one booking per week with the same series id', async () => {
      const res = await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body({ repeatWeeks: 3 }))
        .expect(201);
      expect(res.body).toHaveLength(3);
      const [a, b, c] = res.body;
      expect(a.seriesId).toBeTruthy();
      expect(new Set([a.seriesId, b.seriesId, c.seriesId]).size).toBe(1);
      const week = 7 * 24 * 3600_000;
      expect(Date.parse(b.startAt) - Date.parse(a.startAt)).toBe(week);
      expect(Date.parse(c.startAt) - Date.parse(a.startAt)).toBe(2 * week);
    });

    it('creates none of them if one week clashes (all or nothing)', async () => {
      await http()
        .post('/bookings')
        .set(admin.auth)
        .send(
          body({
            startAt: localTime(10, 9).toISOString(),
            endAt: localTime(10, 10).toISOString(),
          }),
        )
        .expect(201);
      await http()
        .post('/bookings')
        .set(lecturer.auth)
        .send(body({ repeatWeeks: 3 }))
        .expect(409);
      expect(await prisma.booking.count()).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  describe('two-step approval', () => {
    it('lecturer -> admin -> APPROVED, with history and e-mails', async () => {
      const booking = await studentRequest();

      // step 1: only the chosen lecturer
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(otherLecturer.auth)
        .expect(403);
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(admin.auth)
        .expect(403);
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(student.auth)
        .expect(403);
      mail.sent.length = 0;
      const step1 = await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(lecturer.auth)
        .send({ note: 'Fine for me' })
        .expect(200);
      expect(step1.body.status).toBe('PENDING_ADMIN');
      expect(mailsTo(admin.email)).toHaveLength(1);
      expect(mailsTo(student.email)).toHaveLength(1);

      // step 2: only an admin
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(lecturer.auth)
        .expect(403);
      const step2 = await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(admin.auth)
        .expect(200);
      expect(step2.body.status).toBe('APPROVED');
      expect(mailsTo(student.email).at(-1)!.subject).toContain('approved');

      // not waiting any more
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(admin.auth)
        .expect(409);

      const detail = await http()
        .get(`/bookings/${booking.id}`)
        .set(student.auth)
        .expect(200);
      expect(
        detail.body.history.map((h: any) => [h.fromStatus, h.toStatus]),
      ).toEqual([
        [null, 'PENDING_LECTURER'],
        ['PENDING_LECTURER', 'PENDING_ADMIN'],
        ['PENDING_ADMIN', 'APPROVED'],
      ]);
      expect(detail.body.history[1]).toMatchObject({
        note: 'Fine for me',
        actor: { id: lecturer.id },
      });
    });

    it('approving rejects the overlapping pending requests that can no longer be served', async () => {
      const a = await lecturerRequest({
        equipment: [{ equipmentId: projector.id, quantity: 1 }],
      });
      // same room, overlapping -> rejected
      const b = await lecturerRequest(
        {
          startAt: localTime(3, 10).toISOString(),
          endAt: localTime(3, 12).toISOString(),
        },
        otherLecturer,
      );
      // other room, needs 2 projectors but only 1 will be left -> rejected
      const c = await lecturerRequest(
        {
          roomId: room2.id,
          equipment: [{ equipmentId: projector.id, quantity: 2 }],
        },
        otherLecturer,
      );
      // other room, 1 projector still fits -> stays pending
      const d = await lecturerRequest(
        {
          roomId: room2.id,
          equipment: [{ equipmentId: projector.id, quantity: 1 }],
        },
        otherLecturer,
      );
      // same room but later -> stays pending
      const e = await lecturerRequest({
        startAt: localTime(3, 13).toISOString(),
        endAt: localTime(3, 14).toISOString(),
      });
      mail.sent.length = 0;

      await http()
        .post(`/bookings/${a.id}/approve`)
        .set(admin.auth)
        .expect(200);

      const status = async (id: string) =>
        (await prisma.booking.findUniqueOrThrow({ where: { id } })).status;
      expect(await status(a.id)).toBe('APPROVED');
      expect(await status(b.id)).toBe('REJECTED');
      expect(await status(c.id)).toBe('REJECTED');
      expect(await status(d.id)).toBe('PENDING_ADMIN');
      expect(await status(e.id)).toBe('PENDING_ADMIN');

      const rejectedB = await prisma.booking.findUniqueOrThrow({
        where: { id: b.id },
      });
      expect(rejectedB.rejectionReason).toContain(
        `the room was given to ${a.code}`,
      );
      const rejectedC = await prisma.booking.findUniqueOrThrow({
        where: { id: c.id },
      });
      expect(rejectedC.rejectionReason).toContain('not enough equipment');
      // a system history entry (no actor) and an e-mail per rejected request
      const history = await prisma.bookingHistory.findFirstOrThrow({
        where: { bookingId: b.id, toStatus: 'REJECTED' },
      });
      expect(history.actorId).toBeNull();
      expect(
        mailsTo(otherLecturer.email).filter((m) =>
          m.subject.includes('rejected'),
        ),
      ).toHaveLength(2);
    });

    it('re-checks at final approval (409 if the slot was taken meanwhile)', async () => {
      const pending = await lecturerRequest();
      // an admin books the same slot directly; it auto-rejects `pending`...
      await http().post('/bookings').set(admin.auth).send(body()).expect(201);
      // ...so approving it now is not possible any more
      await http()
        .post(`/bookings/${pending.id}/approve`)
        .set(admin.auth)
        .expect(409);
    });

    it('reject needs a reason and e-mails it to the requester', async () => {
      const booking = await studentRequest();
      await http()
        .post(`/bookings/${booking.id}/reject`)
        .set(lecturer.auth)
        .send({})
        .expect(400);
      await http()
        .post(`/bookings/${booking.id}/reject`)
        .set(otherLecturer.auth)
        .send({ reason: 'No' })
        .expect(403);

      const res = await http()
        .post(`/bookings/${booking.id}/reject`)
        .set(lecturer.auth)
        .send({ reason: 'Please use the lab instead <b>now</b>' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Please use the lab instead <b>now</b>',
      });
      const sent = mailsTo(student.email).at(-1)!;
      // user text is escaped in the HTML e-mail
      expect(sent.html).toContain('&lt;b&gt;now&lt;/b&gt;');
      expect(sent.html).not.toContain('<b>now</b>');
    });
  });

  // ---------------------------------------------------------------------------
  describe('cancel, edit and delete', () => {
    it('the requester cancels a pending booking; others cannot (403); twice is 409', async () => {
      const booking = await studentRequest();
      await http()
        .post(`/bookings/${booking.id}/cancel`)
        .set(otherStudent.auth)
        .send({})
        .expect(403);
      const res = await http()
        .post(`/bookings/${booking.id}/cancel`)
        .set(student.auth)
        .send({})
        .expect(200);
      expect(res.body.status).toBe('CANCELLED');
      await http()
        .post(`/bookings/${booking.id}/cancel`)
        .set(student.auth)
        .send({})
        .expect(409);
    });

    it('an admin cancels an approved booking; the admins are told the room is free', async () => {
      const [booking] = (
        await http()
          .post('/bookings')
          .set(lecturer.auth)
          .send(body())
          .expect(201)
      ).body;
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(admin.auth)
        .expect(200);
      mail.sent.length = 0;
      await http()
        .post(`/bookings/${booking.id}/cancel`)
        .set(admin.auth)
        .send({ reason: 'Exam week' })
        .expect(200);
      expect(mailsTo(lecturer.email)[0].subject).toContain('cancelled');
      expect(mailsTo(admin.email)[0].subject).toContain('free again');
    });

    it('the requester edits a pending booking; it goes back to the first step', async () => {
      const booking = await studentRequest();
      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(lecturer.auth)
        .expect(200);

      const res = await http()
        .patch(`/bookings/${booking.id}`)
        .set(student.auth)
        .send({
          startAt: localTime(4, 13).toISOString(),
          endAt: localTime(4, 15).toISOString(),
          attendees: 20,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'PENDING_LECTURER',
        attendees: 20,
      });
      expect(mailsTo(lecturer.email).at(-1)!.subject).toContain('changed');
    });

    it('editing: 403 for others, 409 once approved, 409 on a clash, 400 for bad times', async () => {
      const booking = await lecturerRequest();
      await http()
        .patch(`/bookings/${booking.id}`)
        .set(otherLecturer.auth)
        .send({ attendees: 5 })
        .expect(403);
      await http()
        .patch(`/bookings/${booking.id}`)
        .set(lecturer.auth)
        .send({ endAt: localTime(3, 8).toISOString() })
        .expect(400);

      await http()
        .post('/bookings')
        .set(admin.auth)
        .send(
          body({
            startAt: localTime(5, 9).toISOString(),
            endAt: localTime(5, 10).toISOString(),
          }),
        )
        .expect(201);
      await http()
        .patch(`/bookings/${booking.id}`)
        .set(lecturer.auth)
        .send({
          startAt: localTime(5, 9).toISOString(),
          endAt: localTime(5, 10).toISOString(),
        })
        .expect(409);

      await http()
        .post(`/bookings/${booking.id}/approve`)
        .set(admin.auth)
        .expect(200);
      await http()
        .patch(`/bookings/${booking.id}`)
        .set(lecturer.auth)
        .send({ attendees: 5 })
        .expect(409);
    });

    it('replaces the letter when a new one is uploaded', async () => {
      const booking = await studentRequest();
      const res = await http()
        .patch(`/bookings/${booking.id}`)
        .set(student.auth)
        .field('purpose', 'Updated purpose')
        .attach('letter', PDF, 'new.pdf')
        .expect(200);
      expect(res.body.letterFileName).not.toBe(booking.letterFileName);
      expect(res.body.purpose).toBe('Updated purpose');
    });

    it('delete: only rejected/cancelled for the requester, anything for an admin', async () => {
      const booking = await studentRequest();
      await http()
        .delete(`/bookings/${booking.id}`)
        .set(student.auth)
        .expect(409);
      await http()
        .delete(`/bookings/${booking.id}`)
        .set(otherStudent.auth)
        .expect(403);
      await http()
        .post(`/bookings/${booking.id}/cancel`)
        .set(student.auth)
        .send({})
        .expect(200);
      await http()
        .delete(`/bookings/${booking.id}`)
        .set(student.auth)
        .expect(200);
      await http().get(`/bookings/${booking.id}`).set(student.auth).expect(404);

      const other = await studentRequest({
        startAt: localTime(4, 9).toISOString(),
        endAt: localTime(4, 10).toISOString(),
      });
      await http().delete(`/bookings/${other.id}`).set(admin.auth).expect(200);
      await http().delete(`/bookings/${other.id}`).set(admin.auth).expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('reading', () => {
    it('only the requester, the supervisor and admins can view a booking and its letter', async () => {
      const booking = await studentRequest();
      for (const user of [student, lecturer, admin]) {
        await http().get(`/bookings/${booking.id}`).set(user.auth).expect(200);
      }
      await http()
        .get(`/bookings/${booking.id}`)
        .set(otherStudent.auth)
        .expect(403);
      await http()
        .get(`/bookings/${booking.id}`)
        .set(otherLecturer.auth)
        .expect(403);

      const letter = await http()
        .get(`/bookings/${booking.id}/letter`)
        .set(lecturer.auth)
        .expect(200);
      expect(letter.headers['content-type']).toContain('application/pdf');
      expect(Buffer.compare(letter.body, PDF)).toBe(0);
      await http()
        .get(`/bookings/${booking.id}/letter`)
        .set(otherStudent.auth)
        .expect(403);
      await http().get(`/bookings/${booking.id}/letter`).expect(401);
    });

    it('404 for an unknown booking or a booking without letter', async () => {
      await http()
        .get('/bookings/00000000-0000-4000-8000-000000000000')
        .set(admin.auth)
        .expect(404);
      const booking = await lecturerRequest();
      await http()
        .get(`/bookings/${booking.id}/letter`)
        .set(lecturer.auth)
        .expect(404);
    });

    it('lists my bookings with status filter, search and pagination', async () => {
      await studentRequest({ purpose: 'Robotics club' });
      const b = await studentRequest({
        purpose: 'Chess club',
        startAt: localTime(4, 9).toISOString(),
        endAt: localTime(4, 10).toISOString(),
      });
      await studentRequest({
        purpose: 'Chess finals',
        startAt: localTime(5, 9).toISOString(),
        endAt: localTime(5, 10).toISOString(),
      });
      await http()
        .post(`/bookings/${b.id}/cancel`)
        .set(student.auth)
        .send({})
        .expect(200);
      await lecturerRequest(); // someone else's

      const mine = await http().get('/bookings').set(student.auth).expect(200);
      expect(mine.body.meta.total).toBe(3);

      const chess = await http()
        .get('/bookings?q=Chess&sort=startAt&order=asc')
        .set(student.auth)
        .expect(200);
      expect(chess.body.data.map((x: any) => x.purpose)).toEqual([
        'Chess club',
        'Chess finals',
      ]);

      const cancelled = await http()
        .get('/bookings?status=CANCELLED')
        .set(student.auth)
        .expect(200);
      expect(cancelled.body.data.map((x: any) => x.id)).toEqual([b.id]);

      const page = await http()
        .get('/bookings?limit=2&page=2')
        .set(student.auth)
        .expect(200);
      expect(page.body.data).toHaveLength(1);
      expect(page.body.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });

      const window = await http()
        .get(
          `/bookings?from=${localTime(4, 0).toISOString()}&to=${localTime(5, 0).toISOString()}&roomId=${room.id}`,
        )
        .set(student.auth)
        .expect(200);
      expect(window.body.data.map((x: any) => x.purpose)).toEqual([
        'Chess club',
      ]);

      await http().get('/bookings?status=WRONG').set(student.auth).expect(400);
    });

    it('scope=all is for admins only; scope=supervising shows my students', async () => {
      await studentRequest();
      await lecturerRequest();
      await http().get('/bookings?scope=all').set(student.auth).expect(403);
      const all = await http()
        .get('/bookings?scope=all')
        .set(admin.auth)
        .expect(200);
      expect(all.body.meta.total).toBe(2);
      const sup = await http()
        .get('/bookings?scope=supervising')
        .set(lecturer.auth)
        .expect(200);
      expect(sup.body.meta.total).toBe(1);
    });

    it('approvals: each decider sees only their own queue', async () => {
      const s = await studentRequest();
      const l = await lecturerRequest({
        startAt: localTime(4, 9).toISOString(),
        endAt: localTime(4, 10).toISOString(),
      });

      const forLecturer = await http()
        .get('/bookings/approvals')
        .set(lecturer.auth)
        .expect(200);
      expect(forLecturer.body.data.map((x: any) => x.id)).toEqual([s.id]);
      const forOther = await http()
        .get('/bookings/approvals')
        .set(otherLecturer.auth)
        .expect(200);
      expect(forOther.body.data).toEqual([]);
      const forAdmin = await http()
        .get('/bookings/approvals')
        .set(admin.auth)
        .expect(200);
      expect(forAdmin.body.data.map((x: any) => x.id)).toEqual([l.id]);
    });
  });
});
